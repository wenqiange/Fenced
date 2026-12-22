import { test } from "node:test";
import assert from "node:assert/strict";
import type { FencedHourSchedule, LocalAppState } from "../local-store";
import { upcomingNotices } from "../notices";
import { startSession } from "../session-engine";
import { standingShield } from "../standing-shield";

// Monday 7 December 2026, local time.
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);
const ms = (day: number, h: number, m = 0) => at(day, h, m).getTime();

const hour = (over: Partial<FencedHourSchedule>): FencedHourSchedule => ({
  id: "h1",
  remoteId: null,
  label: "Study",
  fenceId: null,
  daysOfWeek: [1],
  startTime: "14:00",
  endTime: "15:00",
  strictDelayMinutes: 0,
  enabled: true,
  skippedDates: [],
  updatedAt: "",
  ...over,
});

const fence = (id: string, isDefault: boolean) => ({
  id,
  remoteId: null,
  name: id,
  categoryTokens: [],
  appTokens: [],
  isDefault,
  updatedAt: "",
});

const state = (over: Partial<LocalAppState>) =>
  ({
    fencedHours: [],
    classSchedule: null,
    fences: [fence("main", true), fence("other", false)],
    calendarEvents: [],
    tasks: [],
    activeSession: null,
    settings: { notifications: { sessionReminders: true, scheduledHoursAlerts: true } },
    ...over,
  }) as LocalAppState;

test("nothing scheduled means no standing shield", () => {
  assert.equal(standingShield(state({}), at(7, 9)), null);
  assert.equal(standingShield(state({ fencedHours: [hour({ enabled: false })] }), at(7, 9)), null);
});

test("covers the running block and the coming week, joining overlaps", () => {
  const s = state({
    fencedHours: [hour({}), hour({ id: "h2", fenceId: "main", startTime: "14:30", endTime: "16:00" })],
  });
  assert.deepEqual(standingShield(s, at(7, 14, 10)), {
    fenceId: "main",
    windows: [ms(7, 14), ms(7, 16), ms(14, 14), ms(14, 16)],
  });
});

test("a skipped day is left out and a night block ends the next morning", () => {
  const skipped = state({ fencedHours: [hour({ skippedDates: ["2026-12-07"] })] });
  assert.deepEqual(standingShield(skipped, at(7, 14, 10))?.windows, [ms(14, 14), ms(14, 15)]);
  const night = state({ fencedHours: [hour({ startTime: "23:00", endTime: "07:00" })] });
  assert.deepEqual(standingShield(night, at(8, 6))?.windows.slice(0, 2), [ms(7, 23), ms(8, 7)]);
});

test("stops at the first block that uses another block list", () => {
  const s = state({ fencedHours: [hour({}), hour({ id: "h2", fenceId: "other", startTime: "18:00", endTime: "19:00" })] });
  assert.deepEqual(standingShield(s, at(7, 9)), { fenceId: "main", windows: [ms(7, 14), ms(7, 15)] });
});

test("notices: session end, planned block and five minutes before a schedule", () => {
  const event = (id: string, h: number, linkedTaskId: string | null, source = "time-block") => ({
    id,
    title: id,
    startAt: at(7, h).toISOString(),
    endAt: at(7, h + 1).toISOString(),
    linkedTaskId,
    source,
  });
  const s = state({
    activeSession: startSession({ presetLabel: "Focus", durationMinutes: 25, breakMinutes: 5, cycles: 2 }, "s", at(7, 9)),
    calendarEvents: [
      event("essay", 11, null),
      event("done", 12, "t1"),
      event("dentist", 13, null, "local"),
      event("past", 8, null),
    ] as LocalAppState["calendarEvents"],
    tasks: [{ id: "t1", completed: true }] as LocalAppState["tasks"],
    fencedHours: [hour({})],
  });
  assert.deepEqual(upcomingNotices(s, at(7, 9, 1)), [
    { kind: "sessionEnd", at: ms(7, 9, 55), label: "Focus" },
    { kind: "blockStart", at: ms(7, 11), label: "essay" },
    { kind: "scheduleSoon", at: ms(7, 13, 55), label: "Study" },
  ]);
  s.settings.notifications = { sessionReminders: false, scheduledHoursAlerts: false };
  assert.deepEqual(upcomingNotices(s, at(7, 9, 1)), []);
});
