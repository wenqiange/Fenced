import type { LocalTask } from "./local-store";
import { dateKey } from "./stats";

/** A task whose due date falls on an earlier calendar day (day-level, same rule as the agenda). */
export function isOverdue(task: Pick<LocalTask, "completed" | "dueAt">, now: Date = new Date()): boolean {
  if (task.completed || task.dueAt == null) return false;
  return dateKey(new Date(task.dueAt)) < dateKey(now);
}

export function overdueTasks(tasks: readonly LocalTask[], now: Date = new Date()): LocalTask[] {
  return tasks.filter((t) => isOverdue(t, now));
}

/**
 * Move a task's due date to `dayOffset` days from today, keeping its time of
 * day. A task without a date is anchored at 17:00 — the app's planning hour.
 */
export function rescheduleOffset(task: Pick<LocalTask, "dueAt">, dayOffset: number, now: Date = new Date()): string {
  const base = task.dueAt ? new Date(task.dueAt) : null;
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(base?.getHours() ?? 17, base?.getMinutes() ?? 0, 0, 0);
  return d.toISOString();
}