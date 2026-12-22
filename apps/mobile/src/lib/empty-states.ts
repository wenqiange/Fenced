import type { LocalCircle, LocalTask } from "./local-store";
import { partitionRooms } from "./rooms";

export type TodayEmptyKind = "none" | "no-tasks" | "clear-today";
export type TasksEmptyKind = "none" | "no-tasks" | "all-done" | "none-done" | "no-matches";
export type CalendarEmptyKind = "none" | "day-empty" | "week-empty" | "month-empty";
export type InsightsEmptyKind = "none" | "no-sessions";
export type RoomsEmptyKind = "none" | "no-rooms" | "demo-only";
export type TimeBlockEmptyKind = "none" | "no-open-tasks" | "no-gaps-today" | "no-gaps-week";

/**
 * Decides which empty state, if any, appears in Today's agenda card.
 * Never hides real agenda items; distinguishes having zero open tasks anywhere
 * from simply having nothing dated for today yet.
 */
export function getTodayEmptyState({
  tasks,
  agendaCount,
}: {
  tasks: readonly Pick<LocalTask, "completed">[];
  agendaCount: number;
}): TodayEmptyKind {
  if (agendaCount > 0) return "none";
  const hasOpenTasks = tasks.some((task) => !task.completed);
  return hasOpenTasks ? "clear-today" : "no-tasks";
}

/**
 * Distinguishes a brand-new empty task list, a list where every task is
 * already completed (with no active filter), and an active search/filter that
 * matched zero rows. The bare "Done" view with nothing finished yet is its own
 * case, not a failed search.
 */
export function getTasksEmptyState({
  totalTasks,
  openTasks,
  hasActiveFilters = false,
  doneOnly = false,
  visibleSectionsCount,
}: {
  totalTasks: number;
  openTasks?: number;
  hasActiveFilters?: boolean;
  doneOnly?: boolean;
  visibleSectionsCount: number;
}): TasksEmptyKind {
  if (visibleSectionsCount > 0) return "none";
  if (totalTasks === 0) return "no-tasks";
  if (doneOnly) return "none-done";
  if (!hasActiveFilters && openTasks === 0) return "all-done";
  return "no-matches";
}

/**
 * Decides whether the current calendar view has no scheduled blocks/events to
 * display. Scheduled Fenced Hours count as planned coverage in day view.
 */
export function getCalendarEmptyState({
  mode,
  dayEventCount,
  dayAllDayCount,
  dayFencedCount,
  periodEventCount,
}: {
  mode: "day" | "week" | "month";
  dayEventCount: number;
  dayAllDayCount: number;
  dayFencedCount: number;
  periodEventCount: number;
}): CalendarEmptyKind {
  if (mode === "day") {
    return dayEventCount === 0 && dayAllDayCount === 0 && dayFencedCount === 0 ? "day-empty" : "none";
  }
  if (mode === "week") {
    return periodEventCount === 0 ? "week-empty" : "none";
  }
  return periodEventCount === 0 ? "month-empty" : "none";
}

/**
 * Insights shows its full dashboard as soon as at least one session exists;
 * with zero sessions it consolidates into a single intentional empty state.
 */
export function getInsightsEmptyState(sessionCount: number): InsightsEmptyKind {
  return sessionCount === 0 ? "no-sessions" : "none";
}

/**
 * Study rooms never treat seeded demo rooms as real joined rooms. If only demo
 * rooms exist, returns "demo-only" so the UI explains the sample clearly and
 * steers the user to create or join a real room.
 */
export function getRoomsEmptyState(circles: readonly Pick<LocalCircle, "demo">[]): RoomsEmptyKind {
  const { realRooms, demoRooms } = partitionRooms(circles);
  if (realRooms.length > 0) return "none";
  return demoRooms.length > 0 ? "demo-only" : "no-rooms";
}

/**
 * Auto-schedule / Time-block empty state: separates having no open tasks from
 * having no free gaps in the chosen horizon.
 */
export function getTimeBlockEmptyState({
  proposedBlockCount,
  openTaskCount,
  horizon,
}: {
  proposedBlockCount: number;
  openTaskCount: number;
  horizon: "today" | "week";
}): TimeBlockEmptyKind {
  if (proposedBlockCount > 0) return "none";
  if (openTaskCount === 0) return "no-open-tasks";
  return horizon === "today" ? "no-gaps-today" : "no-gaps-week";
}
