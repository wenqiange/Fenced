import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_FIRST_SESSION_MINUTES,
  INTENT_DEFAULTS,
  inferLegacyOnboardingFlags,
  needsDeferredSetup,
  reconcileRemoteOnboardingPatch,
  resolveDefaultSessionMinutes,
  resolveFirstSessionDurations,
  resolveInitialRoute,
  resolveNextDeferredRoute,
  resolvePostSessionRoute,
  shouldAutoShowTutorial,
  shouldCompleteFirstSession,
  type OnboardingFlowSlice,
} from "../onboarding-flow";

const fresh: OnboardingFlowSlice = {
  intent: null,
  completed: false,
  firstSessionCompleted: false,
  deferredSetupCompleted: false,
  firstSessionMinutes: null,
};

test("resolveDefaultSessionMinutes prefers quick-start choice, then intent, then 25m", () => {
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: null, intent: null }), DEFAULT_FIRST_SESSION_MINUTES);
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: null, intent: "study" }), INTENT_DEFAULTS.study.sessionMinutes);
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: null, intent: "deep-work" }), INTENT_DEFAULTS["deep-work"].sessionMinutes);
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: 15, intent: "study" }), 15);
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: 45, intent: null }), 45);
  assert.equal(resolveDefaultSessionMinutes({ firstSessionMinutes: 0, intent: "phone-less" }), 25);
});

test("resolveFirstSessionDurations includes and preselects parsed task estimate", () => {
  const plain = resolveFirstSessionDurations(null);
  assert.deepEqual(plain.options, [5, 15, 25, 45]);
  assert.equal(plain.initial, 25);

  const presetMatch = resolveFirstSessionDurations(45);
  assert.deepEqual(presetMatch.options, [5, 15, 25, 45]);
  assert.equal(presetMatch.initial, 45);

  const customEstimate = resolveFirstSessionDurations(30);
  assert.deepEqual(customEstimate.options, [5, 15, 25, 30, 45]);
  assert.equal(customEstimate.initial, 30);

  // Out-of-range estimates are ignored so we never offer a 9-hour first session.
  const huge = resolveFirstSessionDurations(600);
  assert.deepEqual(huge.options, [5, 15, 25, 45]);
  assert.equal(huge.initial, 25);
});

test("initial route gates on sign-in, then quick-start before tabs", () => {
  assert.equal(resolveInitialRoute({ isSignedIn: false, onboarding: fresh }), "/(onboarding)/auth");
  assert.equal(resolveInitialRoute({ isSignedIn: true, onboarding: fresh }), "/(onboarding)");
  assert.equal(
    resolveInitialRoute({
      isSignedIn: true,
      onboarding: { ...fresh, firstSessionCompleted: true, completed: true },
    }),
    "/(tabs)",
  );
  assert.equal(
    resolveInitialRoute({
      isSignedIn: true,
      onboarding: { ...fresh, intent: "study" },
    }),
    "/(tabs)",
  );
});

test("post-session route hands off to deferred setup once after the onboarding first session", () => {
  assert.equal(
    resolvePostSessionRoute({
      isOnboardingSession: true,
      onboarding: { deferredSetupCompleted: false },
    }),
    "/(onboarding)/age",
  );
  assert.equal(
    resolvePostSessionRoute({
      isOnboardingSession: true,
      onboarding: { deferredSetupCompleted: true },
    }),
    "/(tabs)",
  );
  assert.equal(
    resolvePostSessionRoute({
      isOnboardingSession: false,
      onboarding: { deferredSetupCompleted: false },
    }),
    "/(tabs)",
  );
});

test("deferred setup walks age -> [guardian] -> sources -> explainer -> calendar -> tabs", () => {
  assert.equal(resolveNextDeferredRoute("age", "adult"), "/(onboarding)/sources");
  assert.equal(resolveNextDeferredRoute("age", "teen"), "/(onboarding)/sources");
  assert.equal(resolveNextDeferredRoute("age", "child"), "/(onboarding)/guardian");
  assert.equal(resolveNextDeferredRoute("guardian", "child"), "/(onboarding)/sources");
  assert.equal(resolveNextDeferredRoute("sources"), "/(onboarding)/explainer");
  assert.equal(resolveNextDeferredRoute("explainer"), "/(onboarding)/calendar-setup");
  assert.equal(resolveNextDeferredRoute("calendar"), "/(tabs)");
});

test("deferred setup gate opens only after the first session and closes once completed", () => {
  assert.equal(needsDeferredSetup(fresh), false);
  assert.equal(needsDeferredSetup({ firstSessionCompleted: true, deferredSetupCompleted: false }), true);
  assert.equal(needsDeferredSetup({ firstSessionCompleted: true, deferredSetupCompleted: true }), false);
});

test("legacy completed installs migrate without re-triggering deferred setup", () => {
  assert.deepEqual(inferLegacyOnboardingFlags({ completed: true }), {
    firstSessionCompleted: true,
    deferredSetupCompleted: true,
  });
  assert.deepEqual(inferLegacyOnboardingFlags({ completed: false }), {
    firstSessionCompleted: false,
    deferredSetupCompleted: false,
  });
  assert.deepEqual(
    inferLegacyOnboardingFlags({
      completed: true,
      firstSessionCompleted: true,
      deferredSetupCompleted: false,
    }),
    {
      firstSessionCompleted: true,
      deferredSetupCompleted: false,
    },
  );
});

test("remote profile pull with completed: true marks a returning user fully onboarded", () => {
  const reconciled = reconcileRemoteOnboardingPatch(fresh, { completed: true });
  assert.equal(reconciled.firstSessionCompleted, true);
  assert.equal(reconciled.deferredSetupCompleted, true);

  // Local first-session completion explicitly keeps deferredSetupCompleted open.
  const localFirst = reconcileRemoteOnboardingPatch(
    { ...fresh, firstSessionCompleted: true },
    { completed: true },
  );
  assert.equal(localFirst.deferredSetupCompleted, undefined);
});

test('"Not now" followed by cold-start profile pull keeps deferred setup pending', () => {
  // User tapped "Not now" on first-session: only `completed` is set locally.
  const afterNotNow: OnboardingFlowSlice = {
    ...fresh,
    completed: true,
    firstSessionCompleted: false,
    deferredSetupCompleted: false,
  };

  // Cold start hydrates the persisted payload without misclassifying it as legacy.
  const hydrated: OnboardingFlowSlice = {
    ...afterNotNow,
    ...inferLegacyOnboardingFlags(afterNotNow),
  };
  assert.equal(hydrated.firstSessionCompleted, false);
  assert.equal(hydrated.deferredSetupCompleted, false);

  // SyncBootstrap pulls the profile, which patches `completed: true` without phase flags.
  const patch = reconcileRemoteOnboardingPatch(hydrated, { completed: true });
  const afterPull: OnboardingFlowSlice = { ...hydrated, ...patch };

  assert.equal(afterPull.firstSessionCompleted, false);
  assert.equal(afterPull.deferredSetupCompleted, false);
  // Tutorial must stay gated and setup banner must remain eligible.
  assert.equal(
    shouldAutoShowTutorial({ hasSeenTutorial: false, onboarding: afterPull }),
    false,
  );
});

test("tutorial auto-shows only after deferred setup is complete and unseen", () => {
  assert.equal(shouldAutoShowTutorial({ hasSeenTutorial: false, onboarding: { deferredSetupCompleted: false } }), false);
  assert.equal(shouldAutoShowTutorial({ hasSeenTutorial: false, onboarding: { deferredSetupCompleted: true } }), true);
  assert.equal(shouldAutoShowTutorial({ hasSeenTutorial: true, onboarding: { deferredSetupCompleted: true } }), false);
});

test("restarting mid-first-session resumes in tabs instead of welcome and keeps deferred setup open", () => {
  // Starting the first session marks `completed: true` while leaving both phases false.
  const midFirstSession: OnboardingFlowSlice = {
    ...fresh,
    completed: true,
    firstSessionCompleted: false,
    deferredSetupCompleted: false,
  };

  // Cold start never drops the user back to the welcome screen.
  assert.equal(resolveInitialRoute({ isSignedIn: true, onboarding: midFirstSession }), "/(tabs)");

  // A remote profile pull during that restart must not mark deferred setup done (P1 guard).
  const patch = reconcileRemoteOnboardingPatch(midFirstSession, { completed: true });
  const afterPull: OnboardingFlowSlice = { ...midFirstSession, ...patch };
  assert.equal(afterPull.firstSessionCompleted, false);
  assert.equal(afterPull.deferredSetupCompleted, false);
});

test("a session without the onboarding route param still completes the first session from stored state", () => {
  const beforeFinish: OnboardingFlowSlice = {
    ...fresh,
    completed: true,
    firstSessionCompleted: false,
    deferredSetupCompleted: false,
  };

  // Resumed from ActiveSessionBanner or started from Today after "Not now" (no onboarding=1 param).
  assert.equal(shouldCompleteFirstSession(beforeFinish), true);

  const afterFinish: OnboardingFlowSlice = {
    ...beforeFinish,
    firstSessionCompleted: true,
  };
  assert.equal(shouldCompleteFirstSession(afterFinish), false);
  assert.equal(needsDeferredSetup(afterFinish), true);

  // That first session hands off into deferred setup even without the route param.
  assert.equal(
    resolvePostSessionRoute({
      isOnboardingSession: false,
      completedFirstSession: true,
      onboarding: afterFinish,
    }),
    "/(onboarding)/age",
  );

  // Subsequent normal sessions do not force the user back into deferred setup.
  assert.equal(
    resolvePostSessionRoute({
      isOnboardingSession: false,
      completedFirstSession: false,
      onboarding: afterFinish,
    }),
    "/(tabs)",
  );
});
