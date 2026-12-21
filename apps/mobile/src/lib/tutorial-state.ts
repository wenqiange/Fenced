import type { ActiveSession, SessionPlan } from "./session-engine";

export const TUTORIAL_TOTAL_STEPS = 4;
export const TUTORIAL_MINI_SESSION_PRESET_ID = "tutorial-mini";
export const TUTORIAL_MINI_SESSION_LABEL = "Tutorial mini-session";
export const TUTORIAL_MINI_SESSION_MINUTES = 1;
export const TUTORIAL_MINI_SESSION_PICKETS = 6;
export const TUTORIAL_ROUTE = "/tutorial" as const;

export type TutorialSessionMode = "idle" | "running" | "completed" | "other-active";

/**
 * Builds the real `SessionPlan` launched from Tutorial Step 1.
 * Uses the real session engine, shield lifecycle, and wall-clock runtime with a
 * 1-minute duration in practice mode so the user feels actual pickets drop.
 */
export function buildTutorialMiniSessionPlan(): SessionPlan {
  return {
    presetId: TUTORIAL_MINI_SESSION_PRESET_ID,
    presetLabel: TUTORIAL_MINI_SESSION_LABEL,
    durationMinutes: TUTORIAL_MINI_SESSION_MINUTES,
    cycles: 1,
    breakMinutes: 0,
    strictDelayMinutes: 0,
    practice: true,
  };
}

export function isTutorialMiniSession(
  session: Pick<ActiveSession, "presetId"> | null | undefined,
): boolean {
  return session?.presetId === TUTORIAL_MINI_SESSION_PRESET_ID;
}

/**
 * Identifies a recorded tutorial demo. A live mini-session carries the preset id,
 * but a history entry only stores the preset label — check both, so the 1-minute
 * demo never counts as the user's first focus session (session.tsx acknowledges
 * finished sessions here, after the runtime already excluded them by preset id).
 */
export function isTutorialDemo(
  entry: { presetId?: string | null; presetLabel?: string } | null | undefined,
): boolean {
  return (
    entry?.presetId === TUTORIAL_MINI_SESSION_PRESET_ID ||
    entry?.presetLabel === TUTORIAL_MINI_SESSION_LABEL
  );
}

export function canLaunchTutorialMiniSession(
  activeSession: Pick<ActiveSession, "presetId"> | null | undefined,
): boolean {
  return !activeSession;
}

/**
 * Resolves what Step 1's live session card should display without ever
 * overwriting an unrelated focus session the user already started.
 */
export function resolveTutorialSessionMode(args: {
  activeSession: Pick<ActiveSession, "presetId"> | null | undefined;
  completedResult: { status: "completed" | "abandoned" } | null | undefined;
}): TutorialSessionMode {
  if (args.activeSession) {
    return isTutorialMiniSession(args.activeSession) ? "running" : "other-active";
  }
  if (args.completedResult) return "completed";
  return "idle";
}

export function nextTutorialStep(step: number): number {
  return Math.min(TUTORIAL_TOTAL_STEPS - 1, Math.max(0, step + 1));
}

export function prevTutorialStep(step: number): number {
  return Math.max(0, Math.min(TUTORIAL_TOTAL_STEPS - 1, step - 1));
}

/**
 * When the tutorial is reopened (including relaunches from You / Help), reset
 * to step 0 so the user always starts from the interactive 1-minute session.
 */
export function shouldResetTutorialOnOpen(wasVisible: boolean, isVisible: boolean): boolean {
  return !wasVisible && isVisible;
}

/**
 * Determines how the `/tutorial` screen closes: go back to You / Help when
 * pushed onto a stack, or fall back to Today when opened as a deep link.
 */
export function resolveTutorialCloseAction(canGoBack: boolean): "back" | "tabs" {
  return canGoBack ? "back" : "tabs";
}

