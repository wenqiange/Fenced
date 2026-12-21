import type { AgeBand } from "@fenced/core";

export type Intent = "study" | "deep-work" | "phone-less";

export type DistractionCategory =
  | "social"
  | "video"
  | "games"
  | "messaging"
  | "news"
  | "shopping";

export const INTENT_DEFAULTS: Record<
  Intent,
  { sessionMinutes: number; label: string; description: string }
> = {
  study: {
    sessionMinutes: 50,
    label: "Study for exams",
    description: "Longer blocks with social, video, and games fenced",
  },
  "deep-work": {
    sessionMinutes: 90,
    label: "Deep work",
    description: "Extended focus with social, news, and messaging fenced",
  },
  "phone-less": {
    sessionMinutes: 25,
    label: "Use my phone less",
    description: "Shorter sessions targeting social and video",
  },
};

export const DISTRACTION_CATEGORIES: {
  id: DistractionCategory;
  label: string;
}[] = [
  { id: "social", label: "Social" },
  { id: "video", label: "Video" },
  { id: "games", label: "Games" },
  { id: "messaging", label: "Messaging" },
  { id: "news", label: "News" },
  { id: "shopping", label: "Shopping" },
];

export const FIRST_SESSION_DURATION_OPTIONS = [5, 15, 25, 45] as const;
export const DEFAULT_FIRST_SESSION_MINUTES = 25;

export interface OnboardingFlowSlice {
  intent: Intent | null;
  completed: boolean;
  firstSessionCompleted: boolean;
  deferredSetupCompleted: boolean;
  firstSessionMinutes: number | null;
}

export type DeferredSetupStep = "age" | "guardian" | "sources" | "explainer" | "calendar";

/**
 * Resolves the user's default focus duration.
 * Priority: duration chosen during quick-start -> legacy intent preset -> 25 min.
 */
export function resolveDefaultSessionMinutes(
  state: Pick<OnboardingFlowSlice, "firstSessionMinutes" | "intent">,
): number {
  if (
    state.firstSessionMinutes != null &&
    Number.isFinite(state.firstSessionMinutes) &&
    state.firstSessionMinutes > 0
  ) {
    return Math.round(state.firstSessionMinutes);
  }
  if (state.intent) return INTENT_DEFAULTS[state.intent].sessionMinutes;
  return DEFAULT_FIRST_SESSION_MINUTES;
}

/**
 * Builds the duration chips for the quick-start "¿Cuánto tiempo?" step.
 * If the natural-language task parser extracted a reasonable estimate, include
 * and preselect it so the user can launch in one tap.
 */
export function resolveFirstSessionDurations(parsedEstimateMinutes: number | null): {
  options: number[];
  initial: number;
} {
  const options: number[] = [...FIRST_SESSION_DURATION_OPTIONS];
  const validEstimate =
    parsedEstimateMinutes != null &&
    Number.isFinite(parsedEstimateMinutes) &&
    parsedEstimateMinutes >= 1 &&
    parsedEstimateMinutes <= 180
      ? Math.round(parsedEstimateMinutes)
      : null;

  if (validEstimate != null && !options.includes(validEstimate)) {
    options.push(validEstimate);
    options.sort((a, b) => a - b);
  }

  return {
    options,
    initial: validEstimate ?? DEFAULT_FIRST_SESSION_MINUTES,
  };
}

/**
 * Migrates persisted onboarding payloads from earlier builds that only tracked
 * `completed`. Existing completed installs are treated as having finished both
 * their first session and the deferred setup so they are never re-prompted.
 */
export function inferLegacyOnboardingFlags<T extends Partial<OnboardingFlowSlice>>(
  raw: T,
): Pick<OnboardingFlowSlice, "firstSessionCompleted" | "deferredSetupCompleted"> {
  const legacyCompleted = Boolean(raw.completed || raw.intent);
  const firstSessionCompleted =
    raw.firstSessionCompleted !== undefined ? Boolean(raw.firstSessionCompleted) : legacyCompleted;
  const deferredSetupCompleted =
    raw.deferredSetupCompleted !== undefined ? Boolean(raw.deferredSetupCompleted) : legacyCompleted;
  return { firstSessionCompleted, deferredSetupCompleted };
}

/**
 * When a remote profile sync marks `completed: true` on a fresh device (without
 * touching the local two-phase flags), treat that returning account as already
 * through both phases so it lands straight in the main app.
 *
 * Requires `!current.completed` so a device that already marked `completed: true`
 * locally (e.g. via "Not now" or starting the first session) never has its open
 * deferred setup overwritten by a subsequent cold-start profile pull.
 */
export function reconcileRemoteOnboardingPatch<T extends OnboardingFlowSlice>(
  current: T,
  patch: Partial<T>,
): Partial<T> {
  if (
    patch.completed === true &&
    patch.firstSessionCompleted === undefined &&
    patch.deferredSetupCompleted === undefined &&
    !current.completed &&
    !current.firstSessionCompleted
  ) {
    return {
      ...patch,
      firstSessionCompleted: true,
      deferredSetupCompleted: true,
    };
  }
  return patch;
}

/** Where `app/index.tsx` sends the user on cold start. */
export function resolveInitialRoute(args: {
  isSignedIn: boolean;
  onboarding: Pick<OnboardingFlowSlice, "completed" | "firstSessionCompleted" | "intent">;
}): "/(onboarding)/auth" | "/(tabs)" | "/(onboarding)" {
  if (!args.isSignedIn) return "/(onboarding)/auth";
  if (
    args.onboarding.completed ||
    args.onboarding.firstSessionCompleted ||
    args.onboarding.intent
  ) {
    return "/(tabs)";
  }
  return "/(onboarding)";
}

/**
 * True when completing or ending a focus session should mark the user's first
 * session done. Driven by persisted onboarding state rather than a route param,
 * so a session resumed from the banner after a restart or a normal session
 * started after "Not now" still advances onboarding.
 */
export function shouldCompleteFirstSession(
  onboarding: Pick<OnboardingFlowSlice, "firstSessionCompleted">,
): boolean {
  return !onboarding.firstSessionCompleted;
}

/**
 * Where `SessionSummary` routes when the user taps Done / Continue.
 * Right after the user's first session (whether launched from onboarding,
 * resumed after a restart, or started from Today after "Not now"), route into
 * the deferred setup (age band, privacy notice, permissions, calendar) if it
 * has not been done yet.
 */
export function resolvePostSessionRoute(args: {
  isOnboardingSession?: boolean;
  completedFirstSession?: boolean;
  onboarding: Pick<OnboardingFlowSlice, "deferredSetupCompleted">;
}): "/(onboarding)/age" | "/(tabs)" {
  const handOff = Boolean(args.isOnboardingSession || args.completedFirstSession);
  if (handOff && !args.onboarding.deferredSetupCompleted) {
    return "/(onboarding)/age";
  }
  return "/(tabs)";
}

/** Next screen inside the deferred post-first-session onboarding flow. */
export function resolveNextDeferredRoute(
  step: DeferredSetupStep,
  ageBand?: AgeBand | null,
): "/(onboarding)/guardian" | "/(onboarding)/sources" | "/(onboarding)/explainer" | "/(onboarding)/calendar-setup" | "/(tabs)" {
  switch (step) {
    case "age":
      return ageBand === "child" ? "/(onboarding)/guardian" : "/(onboarding)/sources";
    case "guardian":
      return "/(onboarding)/sources";
    case "sources":
      return "/(onboarding)/explainer";
    case "explainer":
      return "/(onboarding)/calendar-setup";
    case "calendar":
      return "/(tabs)";
  }
}

/** True when the user finished the first session but still has deferred questions open. */
export function needsDeferredSetup(
  onboarding: Pick<OnboardingFlowSlice, "firstSessionCompleted" | "deferredSetupCompleted">,
): boolean {
  return onboarding.firstSessionCompleted && !onboarding.deferredSetupCompleted;
}

/**
 * The Today tab only auto-launches the tutorial once the user has completed
 * onboarding (including deferred setup), so it never interrupts quick-start.
 */
export function shouldAutoShowTutorial(args: {
  hasSeenTutorial: boolean | undefined;
  onboarding: Pick<OnboardingFlowSlice, "deferredSetupCompleted">;
}): boolean {
  return !args.hasSeenTutorial && args.onboarding.deferredSetupCompleted;
}
