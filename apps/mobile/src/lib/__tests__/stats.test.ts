import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeReachMap,
  currentStreak,
  fenceLine,
  focusedDurationLabel,
  hourlyBreaches,
  streakFreezeStatus,
  timeReclaimedMinutes,
  vulnerableHour,
  weekStats,
  type HistorySession,
} from "../stats";

function s(
  day: number,
  hour: number,
  minutes: number,
  hits = 0,
  status: "completed" | "abandoned" = "completed",
): HistorySession {
  const start = new Date(2026, 2, day, hour);
  return {
    startedAt: start.toISOString(),
    completedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    durationMinutes: minutes,
    shieldHits: hits,
    status,
    practice: false,
  };
}

const NOW = new Date(2026, 2, 11, 20); // Wed 11 Mar

test("week stats only count this ISO week and skip abandoned focus", () => {
  const h = [s(8, 10, 50, 1), s(9, 10, 25, 2), s(10, 10, 30, 4, "abandoned")];
  assert.deepEqual(weekStats(h, NOW), { focusMinutes: 25, shieldHits: 6, sessions: 1 });
});

test("streak counts back from today, or yesterday if today is still open", () => {
  assert.equal(currentStreak([s(9, 10, 25), s(10, 10, 25), s(11, 10, 25)], NOW), 3);
  assert.equal(currentStreak([s(9, 10, 25), s(10, 10, 25)], NOW), 2);
  assert.equal(currentStreak([s(8, 10, 25), s(10, 10, 25)], NOW), 1);
  assert.equal(currentStreak([s(8, 10, 25)], NOW), 0);
});

test("fence line is oldest-first and marks repaired days", () => {
  const repaired = { ...s(10, 9, 25), emergencyPassesUsed: 1 };
  const line = fenceLine([repaired, s(11, 9, 30), s(11, 14, 30)], 3, NOW);
  assert.deepEqual(
    line.map((d) => [d.minutes, d.repaired]),
    [
      [0, false],
      [25, true],
      [60, false],
    ],
  );
});

test("vulnerable hour needs evidence", () => {
  const b = hourlyBreaches([s(9, 15, 25, 2), s(10, 15, 25, 3), s(10, 9, 50, 0)]);
  assert.equal(vulnerableHour(b)?.hour, 15);
  assert.equal(vulnerableHour(hourlyBreaches([s(9, 15, 25, 2)])), null);
});

test("time reclaimed estimate", () => {
  assert.equal(timeReclaimedMinutes([s(9, 15, 25, 2), s(10, 15, 25, 3)]), 30);
});

test("focused duration label never rounds a short session to 0m", () => {
  assert.equal(focusedDurationLabel(0, 20), "<1m");
  assert.equal(focusedDurationLabel(0, 59), "<1m");
  assert.equal(focusedDurationLabel(0, 0), "0m");
  assert.equal(focusedDurationLabel(25), "25m");
  assert.equal(focusedDurationLabel(2, 90), "2m");
});

test("computeReachMap populates 7x24 grid and computes max density cell", () => {
  const h = [s(9, 10, 50, 4), s(9, 10, 25, 1), s(10, 14, 30, 2)];
  const map = computeReachMap(h);
  assert.equal(map.grid.length, 7);
  assert.equal(map.grid[0].length, 24);
  assert.equal(map.totalReclaimedMinutes, (4 + 1 + 2) * 6);
  assert.ok(map.maxDensityCell);
  assert.equal(map.maxDensityCell?.hour, 10);
});

test("streak freeze bridges a rest day without inflating completed-day count", () => {
  // Completed Mar 8 and Mar 9; missed Mar 10 (yesterday); today is Mar 11.
  const h = [s(8, 10, 25), s(9, 10, 25)];
  assert.equal(currentStreak(h, NOW), 0);

  const status = streakFreezeStatus(h, [], NOW);
  assert.equal(status.available, true);
  assert.equal(status.targetDate, "2026-03-10");
  assert.equal(status.usedThisWeek, 0);

  // After freezing 2026-03-10, streak recovers to 2 completed days (not 3).
  const frozen = ["2026-03-10"];
  assert.equal(currentStreak(h, NOW, frozen), 2);
  // Adding a session today grows it to 3.
  assert.equal(currentStreak([...h, s(11, 10, 25)], NOW, frozen), 3);
  // Weekly budget (1/week) is now spent.
  assert.equal(streakFreezeStatus(h, frozen, NOW).available, false);
  // Fence line marks Mar 10 as frozen.
  const line = fenceLine(h, 4, NOW, frozen);
  assert.deepEqual(
    line.map((d) => [d.key, d.frozen]),
    [
      ["2026-03-08", false],
      ["2026-03-09", false],
      ["2026-03-10", true],
      ["2026-03-11", false],
    ],
  );
});
