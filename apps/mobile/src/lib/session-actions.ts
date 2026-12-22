import { FencedBlocking } from "@fenced/blocking";
import { localId } from "./ids";
import {
  getAppState,
  getDefaultFence,
  recordEmergencyPassUse,
  recordSession,
  setActiveSession,
  setUnacknowledgedCompletedSession,
  toggleTask,
  updateLocalCirclePresence,
  type SessionHistoryEntry,
} from "./local-store";
import { getOnboardingState } from "./onboarding-state";
import {
  applyEmergencyPass,
  EMERGENCY_PASS_SECONDS,
  emergencyPassesLeft,
  focusedMinutes,
  focusedSeconds,
  shieldWindows,
  startSession,
  totalFocusMinutes,
  type ActiveSession,
  type SessionPlan,
} from "./session-engine";
import { playAmbient, playSfx, stopAmbient } from "./sound-engine";
import { standingShield } from "./standing-shield";
import { isTutorialDemo } from "./tutorial-state";

export function shieldSelectionFor(fenceId: string | null) {
  const fence = getAppState().fences.find((f) => f.id === fenceId) ?? getDefaultFence();
  return {
    appTokens: fence?.appTokens ?? [],
    categoryTokens: fence?.categoryTokens ?? getOnboardingState().categories,
  };
}

function raiseShield(session: ActiveSession) {
  const selection = shieldSelectionFor(session.fenceId);
  const windows = shieldWindows(session);
  // The app may be closed when the session ends, so the scheduled blocks that
  // follow travel with it.
  // shortcut: only when they use the same block list; otherwise they are armed the next time the app opens.
  const end = windows[windows.length - 1];
  const next = standingShield(getAppState(), new Date(end));
  if (next && JSON.stringify(shieldSelectionFor(next.fenceId)) === JSON.stringify(selection)) {
    windows.push(...next.windows.map((at) => Math.max(at, end)));
  }
  void FencedBlocking.applyShield(selection, windows);
}

/** Arms a session: persists it first, so a crash right after still resumes. */
export function beginSession(plan: SessionPlan): ActiveSession {
  const session = startSession(
    { ...plan, fenceId: plan.fenceId ?? getDefaultFence()?.id ?? null },
    localId("live"),
    new Date(),
  );
  // A summary nobody opened belongs to the previous session; showing it now
  // would hide the session that was just started.
  setUnacknowledgedCompletedSession(null);
  setActiveSession(session);
  raiseShield(session);
  const sound = getAppState().settings.focusSound;
  if (sound !== "silence") void playAmbient(sound);

  const circleId = plan.circleId ?? getAppState().activeCircleId;
  if (circleId) {
    updateLocalCirclePresence(circleId, {
      userId: "me",
      displayName: "You",
      isFocusing: true,
      currentSubject: plan.subject ?? plan.presetLabel,
      isSelf: true,
    });
  }

  return session;
}

/** Re-applies the platform shield after a cold start mid-session. */
export function resumeShield(session: ActiveSession) {
  if (session.phase === "focus") raiseShield(session);
}

/** The platform already follows the breaks; the sandbox only knows on and off. */
export function setBreakShield(onBreak: boolean, session: ActiveSession) {
  if (!onBreak) raiseShield(session);
  else if (FencedBlocking.isSandbox()) void FencedBlocking.clearShield();
}

export function finishSession(
  session: ActiveSession,
  status: SessionHistoryEntry["status"],
  now = new Date(),
): SessionHistoryEntry {
  void FencedBlocking.clearShield();
  void stopAmbient();
  void playSfx(status === "completed" ? "panel" : "release");

  const circleId = session.circleId ?? getAppState().activeCircleId;
  if (circleId) {
    updateLocalCirclePresence(circleId, {
      userId: "me",
      isFocusing: false,
      isSelf: true,
    });
  }
  const entry = recordSession({
    startedAt: session.startedAt,
    completedAt: now.toISOString(),
    durationMinutes: status === "completed" ? totalFocusMinutes(session) : focusedMinutes(session, now),
    focusedSeconds: focusedSeconds(session, now),
    plannedMinutes: totalFocusMinutes(session),
    strictDelayMinutes: session.strictDelayMinutes,
    // The demo's interceptions are simulated; they must not reach the stats.
    shieldHits: isTutorialDemo(session) ? 0 : session.shieldHits,
    presetLabel: session.presetLabel,
    practice: session.practice,
    linkedTaskId: session.taskId,
    fenceId: session.fenceId,
    status,
    emergencyPassesUsed: session.emergencyPassesUsed,
  });
  return entry;
}

export function passesLeft(now = new Date()): number {
  const s = getAppState();
  return emergencyPassesLeft(s.emergencyPassUses, s.settings.emergencyPassesPerWeek, now);
}

/** Lowers the shield for exactly 180 s; the platform re-arms it itself. */
export function spendEmergencyPass(session: ActiveSession, now = new Date()): ActiveSession | null {
  if (passesLeft(now) <= 0) return null;
  const next = applyEmergencyPass(session, now);
  recordEmergencyPassUse(now.toISOString());
  setActiveSession(next);
  void FencedBlocking.pauseShield(EMERGENCY_PASS_SECONDS);
  return next;
}

export function markTaskDone(taskId: string | null) {
  if (!taskId) return;
  const task = getAppState().tasks.find((t) => t.id === taskId);
  // Through toggleTask so a recurring task spawns its next occurrence.
  if (task && !task.completed) toggleTask(taskId);
}
