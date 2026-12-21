import { currentStreak, weekStats, type HistorySession } from "./stats";

export interface WeeklyRecapSummary {
  weekFocusMinutes: number;
  weekSessions: number;
  weekShieldHits: number;
  streakDays: number;
  fenceProgressPct: number;
}

export function computeWeeklyRecap(
  history: readonly HistorySession[],
  frozenDates: readonly string[] = [],
  now = new Date(),
): WeeklyRecapSummary {
  const real = history.filter((h) => !h.practice);
  const week = weekStats(real, now);
  const streakDays = currentStreak(real, now, frozenDates);
  // 10-picket visual fence fills up at 180 min/week (3h of deep focus)
  const fenceProgressPct = Math.min(100, Math.round((week.focusMinutes / 180) * 100));
  return {
    weekFocusMinutes: week.focusMinutes,
    weekSessions: week.sessions,
    weekShieldHits: week.shieldHits,
    streakDays,
    fenceProgressPct,
  };
}

export function formatWeeklyRecapShareText(recap: WeeklyRecapSummary): string {
  const hours = (recap.weekFocusMinutes / 60).toFixed(1);
  return [
    "FENCED — WEEKLY FOCUS RECAP",
    `Focused: ${hours}h (${recap.weekFocusMinutes} min)`,
    `Sessions: ${recap.weekSessions}`,
    `Streak: ${recap.streakDays}d`,
    `Distractions blocked: ${recap.weekShieldHits}`,
    "Built calmly with Fenced — no guilt, just focus.",
  ].join("\n");
}
