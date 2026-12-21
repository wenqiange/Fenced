import { test } from "node:test";
import assert from "node:assert/strict";
import { isFloatingRecurring, isOverdue, overdueTasks, rescheduleOffset } from "../tasks";
import type { LocalTask } from "../local-store";

const NOW = new Date(2026, 11, 21, 10, 30); // Dec 21 2026, 10:30 local

const task = (over: { completed?: boolean; dueAt?: string | null }) => ({
  completed: over.completed ?? false,
  dueAt: over.dueAt ?? null,
});

test("a task due on an earlier day is overdue", () => {
  const t = task({ dueAt: new Date(2026, 10, 19, 9, 0).toISOString() });
  assert.equal(isOverdue(t, NOW), true);
});

test("today's and future tasks are not overdue", () => {
  assert.equal(isOverdue(task({ dueAt: new Date(2026, 11, 21, 9, 0).toISOString() }), NOW), false);
  assert.equal(isOverdue(task({ dueAt: new Date(2026, 11, 22, 9, 0).toISOString() }), NOW), false);
});

test("completed and undated tasks are never overdue", () => {
  assert.equal(isOverdue(task({ completed: true, dueAt: new Date(2026, 10, 19, 9, 0).toISOString() }), NOW), false);
  assert.equal(isOverdue(task({}), NOW), false);
});

test("overdueTasks filters a list", () => {
  const list = [
    task({ dueAt: new Date(2026, 10, 19, 9, 0).toISOString() }),
    task({ dueAt: new Date(2026, 11, 21, 9, 0).toISOString() }),
  ] as LocalTask[];
  assert.equal(overdueTasks(list, NOW).length, 1);
});

test("reschedule keeps the time of day and shifts the day", () => {
  const due = new Date(2026, 10, 19, 17, 45);
  const today = new Date(rescheduleOffset({ dueAt: due.toISOString() }, 0, NOW));
  assert.equal(today.getDate(), 21);
  assert.equal(today.getMonth(), 11);
  assert.equal(today.getHours(), 17);
  assert.equal(today.getMinutes(), 45);
  const tomorrow = new Date(rescheduleOffset({ dueAt: due.toISOString() }, 1, NOW));
  assert.equal(tomorrow.getDate(), 22);
});

test("floating recurring tasks re-anchor when moved, fixed-day ones do not", () => {
  // Plain-language "weekly"/"monthly" rules float off the due date: moving it
  // would shift every future occurrence, so the UI hides date-move actions.
  assert.equal(isFloatingRecurring({ rrule: "FREQ=WEEKLY" }), true);
  assert.equal(isFloatingRecurring({ rrule: "FREQ=MONTHLY" }), true);
  assert.equal(isFloatingRecurring({ rrule: "FREQ=MONTHLY;INTERVAL=3" }), true);
  // Fixed weekday / day-of-month rules stay anchored in the rule itself.
  assert.equal(isFloatingRecurring({ rrule: "FREQ=WEEKLY;BYDAY=MO" }), false);
  assert.equal(isFloatingRecurring({ rrule: "FREQ=MONTHLY;BYMONTHDAY=1" }), false);
  // Daily series and one-off tasks are safe to move.
  assert.equal(isFloatingRecurring({ rrule: "FREQ=DAILY" }), false);
  assert.equal(isFloatingRecurring({ rrule: null }), false);
  // Multi-step INTERVAL cycles count occurrences from the anchor, so the
  // anchor date matters even with a fixed weekday ("every other Monday"
  // drifts from Dec 28 to Jan 4 when moved; "every 3 days" likewise).
  assert.equal(isFloatingRecurring({ rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO" }), true);
  assert.equal(isFloatingRecurring({ rrule: "FREQ=DAILY;INTERVAL=3" }), true);
  assert.equal(isFloatingRecurring({ rrule: "FREQ=DAILY;INTERVAL=1" }), false);
});