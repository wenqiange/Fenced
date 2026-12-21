import { test } from "node:test";
import assert from "node:assert/strict";
import { isOverdue, overdueTasks, rescheduleOffset } from "../tasks";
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