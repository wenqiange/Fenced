import { startOfWeek, type HistorySession } from "./stats";

export type ChallengeId = "steady-builder" | "deep-focus" | "calm-guard";
export type RewardId = "pine-crest" | "timber-seal" | "quiet-latch";

export interface WeeklyChallengeProgress {
  id: ChallengeId;
  rewardId: RewardId;
  icon: "hammer-outline" | "flame-outline" | "shield-checkmark-outline";
  progress: number;
  target: number;
  pct: number;
  completed: boolean;
}

/**
 * Computes weekly focus challenges with cosmetic rewards for the current ISO
 * week. Strictly positive, descriptive progress — zero loss framing so all age
 * bands (child, teen, adult) can participate safely.
 */
export function computeWeeklyChallenges(
  history: readonly HistorySession[],
  now = new Date(),
): WeeklyChallengeProgress[] {
  const weekStartMs = startOfWeek(now).getTime();
  const thisWeek = history.filter(
    (s) =>
      !s.practice &&
      s.status === "completed" &&
      new Date(s.completedAt).getTime() >= weekStartMs,
  );

  const completedSessions = thisWeek.length;
  const focusedMinutes = thisWeek.reduce((sum, s) => sum + s.durationMinutes, 0);
  const calmSessions = thisWeek.filter(
    (s) => (s.emergencyPassesUsed ?? 0) === 0,
  ).length;

  const make = (
    id: ChallengeId,
    rewardId: RewardId,
    icon: WeeklyChallengeProgress["icon"],
    raw: number,
    target: number,
  ): WeeklyChallengeProgress => {
    const progress = Math.min(raw, target);
    return {
      id,
      rewardId,
      icon,
      progress,
      target,
      pct: Math.min(100, Math.round((progress / target) * 100)),
      completed: raw >= target,
    };
  };

  return [
    make("steady-builder", "pine-crest", "hammer-outline", completedSessions, 3),
    make("deep-focus", "timber-seal", "flame-outline", focusedMinutes, 90),
    make("calm-guard", "quiet-latch", "shield-checkmark-outline", calmSessions, 2),
  ];
}
