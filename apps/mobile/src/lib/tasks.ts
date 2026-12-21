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

/**
 * A repeating task whose rule floats off its due date ("weekly", "monthly"
 * typed in plain language, or any multi-step INTERVAL cycle). The series is
 * anchored at `dueAt`, so moving the date would silently shift every future
 * occurrence. Quick and bulk reschedules (overdue list, rituals) must not
 * offer moves for these; an explicit date edit on the task's own screen is
 * allowed, with a warning. Daily rules without an interval are exempt
 * (shifting a daily series changes nothing about the pattern).
 */
export function isFloatingRecurring(task: Pick<LocalTask, "rrule">): boolean {
  if (!task.rrule) return false;
  const upper = task.rrule.toUpperCase();
  // "Every 3 days" / "every other Monday": occurrences count from the anchor,
  // so the anchor date matters even when a weekday is fixed.
  const interval = upper.match(/INTERVAL=(\d+)/);
  if (interval && Number(interval[1]) > 1) return true;
  if (upper.includes("BYDAY") || upper.includes("BYMONTHDAY")) return false;
  return !upper.includes("FREQ=DAILY");
}

/**
 * rescheduleOffset for the "Today"/"Tomorrow" actions. A one-off task moved to
 * today at a time already past would sit in the past, where Deadline Gravity
 * rejects it, so it lands 30 minutes from now instead, capped at 23:59 so
 * "today" never becomes tomorrow. Recurring tasks keep their time of day:
 * changing it would shift every future occurrence.
 */
export function rescheduleWithNudge(
  task: Pick<LocalTask, "dueAt" | "rrule">,
  dayOffset: number,
  now: Date = new Date(),
): string {
  const iso = rescheduleOffset(task, dayOffset, now);
  if (dayOffset !== 0 || task.rrule || new Date(iso) > now) return iso;
  const lastMinute = new Date(now);
  lastMinute.setHours(23, 59, 0, 0);
  return new Date(Math.min(now.getTime() + 30 * 60_000, lastMinute.getTime())).toISOString();
}

/**
 * Whether "Today" is worth offering: the move must land later than now. Hides
 * it for a recurring task whose own hour has passed (its time never shifts),
 * for floating series, and in the last minute of the day.
 */
export function todayMoveIsOfferable(task: Pick<LocalTask, "dueAt" | "rrule">, now: Date = new Date()): boolean {
  return !isFloatingRecurring(task) && new Date(rescheduleWithNudge(task, 0, now)) > now;
}
