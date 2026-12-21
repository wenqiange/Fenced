import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWeeklyChallenges } from "../challenges";
import type { HistorySession } from "../stats";

const NOW = new Date(2026, 2, 11, 20); // Wed 11 Mar 2026 (ISO week starts Mon Mar 9)

function sess(
  day: number,
  minutes: number,
  opts?: { practice?: boolean; status?: "completed" | "abandoned"; passes?: number },
): HistorySession {
  const start = new Date(2026, 2, day, 10);
  return {
    startedAt: start.toISOString(),
    completedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    durationMinutes: minutes,
    shieldHits: 1,
    status: opts?.status ?? "completed",
    practice: opts?.practice ?? false,
    emergencyPassesUsed: opts?.passes ?? 0,
  };
}

test("computeWeeklyChallenges ignores last week, practice demos, and abandoned sessions", () => {
  const h = [
    sess(8, 60), // Sunday before this ISO week
    sess(9, 45, { practice: true }),
    sess(10, 30, { status: "abandoned" }),
  ];
  const res = computeWeeklyChallenges(h, NOW);
  assert.equal(res.length, 3);
  assert.ok(res.every((c) => c.progress === 0 && !c.completed));
});

test("computeWeeklyChallenges tracks progress and unlocks cosmetic rewards", () => {
  const h = [
    sess(9, 45, { passes: 0 }),
    sess(10, 30, { passes: 1 }),
    sess(11, 25, { passes: 0 }),
  ];
  const byId = Object.fromEntries(
    computeWeeklyChallenges(h, NOW).map((c) => [c.id, c]),
  );

  // 3/3 completed sessions → unlocked
  assert.equal(byId["steady-builder"].progress, 3);
  assert.equal(byId["steady-builder"].completed, true);
  assert.equal(byId["steady-builder"].rewardId, "pine-crest");

  // 100m >= 90m → capped at 90, unlocked
  assert.equal(byId["deep-focus"].progress, 90);
  assert.equal(byId["deep-focus"].completed, true);

  // 2/2 zero-pass sessions → unlocked
  assert.equal(byId["calm-guard"].progress, 2);
  assert.equal(byId["calm-guard"].completed, true);
});
