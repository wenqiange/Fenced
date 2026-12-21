import assert from "node:assert/strict";
import { test } from "node:test";
import { startSession } from "../session-engine";
import {
  TUTORIAL_MINI_SESSION_LABEL,
  TUTORIAL_MINI_SESSION_MINUTES,
  TUTORIAL_MINI_SESSION_PRESET_ID,
  TUTORIAL_ROUTE,
  TUTORIAL_TOTAL_STEPS,
  buildTutorialMiniSessionPlan,
  canLaunchTutorialMiniSession,
  isTutorialDemo,
  isTutorialMiniSession,
  nextTutorialStep,
  prevTutorialStep,
  resolveTutorialCloseAction,
  resolveTutorialSessionMode,
  shouldResetTutorialOnOpen,
} from "../tutorial-state";

const T0 = new Date("2026-12-21T10:00:00Z");

test("buildTutorialMiniSessionPlan creates a real 1-minute session plan", () => {
  const plan = buildTutorialMiniSessionPlan();
  assert.equal(plan.presetId, TUTORIAL_MINI_SESSION_PRESET_ID);
  assert.equal(plan.presetLabel, TUTORIAL_MINI_SESSION_LABEL);
  assert.equal(plan.durationMinutes, TUTORIAL_MINI_SESSION_MINUTES);
  assert.equal(plan.durationMinutes, 1);
  assert.equal(plan.cycles, 1);
  assert.equal(plan.strictDelayMinutes, 0);
  assert.equal(plan.practice, true);

  const live = startSession(plan, "tut-1", T0);
  assert.equal(isTutorialMiniSession(live), true);
  assert.equal(new Date(live.endsAt).getTime() - T0.getTime(), 60_000);
});

test("resolveTutorialSessionMode never clobbers another active focus session", () => {
  const tutorialLive = startSession(buildTutorialMiniSessionPlan(), "tut-1", T0);
  const realLive = startSession({ presetLabel: "Biology", durationMinutes: 25 }, "real-1", T0);

  assert.equal(resolveTutorialSessionMode({ activeSession: null, completedResult: null }), "idle");
  assert.equal(resolveTutorialSessionMode({ activeSession: tutorialLive, completedResult: null }), "running");
  assert.equal(resolveTutorialSessionMode({ activeSession: realLive, completedResult: null }), "other-active");
  assert.equal(
    resolveTutorialSessionMode({ activeSession: null, completedResult: { status: "completed" } }),
    "completed",
  );

  assert.equal(canLaunchTutorialMiniSession(null), true);
  assert.equal(canLaunchTutorialMiniSession(realLive), false);
  assert.equal(canLaunchTutorialMiniSession(tutorialLive), false);
});

test("tutorial step navigation clamps within 0..3 and resets on relaunch", () => {
  assert.equal(TUTORIAL_TOTAL_STEPS, 4);
  assert.equal(prevTutorialStep(0), 0);
  assert.equal(nextTutorialStep(0), 1);
  assert.equal(nextTutorialStep(3), 3);
  assert.equal(prevTutorialStep(3), 2);

  assert.equal(shouldResetTutorialOnOpen(false, true), true);
  assert.equal(shouldResetTutorialOnOpen(true, true), false);
  assert.equal(shouldResetTutorialOnOpen(true, false), false);
});

test("relaunch route and close action return to caller or fall back to tabs", () => {
  assert.equal(TUTORIAL_ROUTE, "/tutorial");
  assert.equal(resolveTutorialCloseAction(true), "back");
  assert.equal(resolveTutorialCloseAction(false), "tabs");
});

test("isTutorialDemo flags the mini-session in live and history forms", () => {
  const live = startSession(buildTutorialMiniSessionPlan(), "tut-1", T0);
  assert.equal(isTutorialDemo(live), true);
  // History entries only store the preset label, never the preset id.
  assert.equal(isTutorialDemo({ presetLabel: TUTORIAL_MINI_SESSION_LABEL }), true);
  const realLive = startSession({ presetLabel: "Biology", durationMinutes: 25 }, "real-1", T0);
  assert.equal(isTutorialDemo(realLive), false);
  assert.equal(isTutorialDemo({ presetLabel: "Biology" }), false);
  assert.equal(isTutorialDemo(null), false);
  assert.equal(isTutorialDemo(undefined), false);
});
