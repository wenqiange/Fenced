import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWeeklyRecap, formatWeeklyRecapShareText } from "../weekly-recap";
import type { HistorySession } from "../stats";

const NOW = new Date(2026, 2, 11, 20);

function s(day: number, minutes: number, hits = 1, practice = false): HistorySession {
  const start = new Date(2026, 2, day, 10);
  return {
    startedAt: start.toISOString(),
    completedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    durationMinutes: minutes,
    shieldHits: hits,
    status: "completed",
    practice,
  };
}

test("computeWeeklyRecap excludes practice demos and formats shareable text", () => {
  const recap = computeWeeklyRecap([s(10, 45, 2), s(11, 45, 1), s(11, 10, 5, true)], [], NOW);
  assert.equal(recap.weekFocusMinutes, 90);
  assert.equal(recap.weekSessions, 2);
  assert.equal(recap.weekShieldHits, 3);
  assert.equal(recap.streakDays, 2);
  assert.equal(recap.fenceProgressPct, 50);

  const text = formatWeeklyRecapShareText(recap);
  assert.ok(text.includes("1.5h (90 min)"));
  assert.ok(text.includes("Streak: 2d"));
});
