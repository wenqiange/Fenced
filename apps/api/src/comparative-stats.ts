/**
 * Anonymous comparative focus benchmarks (Phase 5c, Wave 5c).
 *
 * Strictly privacy-preserving:
 * - Never available to `child` accounts (COPPA / Children's Code).
 * - Available to `adult` accounts and opt-in `teen` accounts (via `leaderboards` policy).
 * - Enforces k-anonymity (`MIN_COHORT_SIZE = 5`): if fewer than 5 peers completed
 *   focus sessions in the window, returns `eligible: false` with zero peer figures
 *   so no individual can ever be inferred.
 */

export const MIN_COHORT_SIZE = 5;

export interface ComparativeBenchmark {
  eligible: boolean;
  userMinutes: number;
  /** Percentage of cohort peers at or below the user's weekly minutes (0..100). */
  percentile: number | null;
  /** Top-N% bracket for calm UI display (e.g. 10 means "Top 10%"), null if ineligible. */
  topBracketPct: number | null;
  medianMinutes: number | null;
  cohortSize: number;
}

export function computeComparativeBenchmark(
  userMinutes: number,
  cohortMinutes: readonly number[],
): ComparativeBenchmark {
  const cohortSize = cohortMinutes.length;
  if (cohortSize < MIN_COHORT_SIZE) {
    return {
      eligible: false,
      userMinutes,
      percentile: null,
      topBracketPct: null,
      medianMinutes: null,
      cohortSize,
    };
  }

  const sorted = [...cohortMinutes].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMinutes =
    sorted.length % 2 === 1
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2);

  const atOrBelow = sorted.filter((m) => m <= userMinutes).length;
  const percentile = Math.round((atOrBelow / cohortSize) * 100);
  const topBracketPct = Math.max(1, Math.min(100, 100 - percentile + 1));

  return {
    eligible: true,
    userMinutes,
    percentile,
    topBracketPct,
    medianMinutes,
    cohortSize,
  };
}
