import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getCalendarEmptyState,
  getInsightsEmptyState,
  getRoomsEmptyState,
  getTasksEmptyState,
  getTimeBlockEmptyState,
  getTodayEmptyState,
} from "../empty-states";
import { partitionRooms } from "../rooms";

describe("empty-state conditions", () => {
  it("Today returns no-tasks when there are no open tasks and no agenda items", () => {
    assert.equal(getTodayEmptyState({ tasks: [], agendaCount: 0 }), "no-tasks");
    assert.equal(getTodayEmptyState({ tasks: [{ completed: true }], agendaCount: 0 }), "no-tasks");
  });

  it("Today returns clear-today when open tasks exist elsewhere but today's agenda is empty", () => {
    assert.equal(getTodayEmptyState({ tasks: [{ completed: false }], agendaCount: 0 }), "clear-today");
  });

  it("Today returns none whenever agenda has at least one item", () => {
    assert.equal(getTodayEmptyState({ tasks: [], agendaCount: 1 }), "none");
    assert.equal(getTodayEmptyState({ tasks: [{ completed: false }], agendaCount: 2 }), "none");
  });

  it("Tasks distinguishes an empty list, all tasks completed, and a filter with zero matches", () => {
    assert.equal(
      getTasksEmptyState({ totalTasks: 0, openTasks: 0, hasActiveFilters: false, visibleSectionsCount: 0 }),
      "no-tasks",
    );
    assert.equal(
      getTasksEmptyState({ totalTasks: 3, openTasks: 0, hasActiveFilters: false, visibleSectionsCount: 0 }),
      "all-done",
    );
    assert.equal(
      getTasksEmptyState({ totalTasks: 3, openTasks: 0, hasActiveFilters: true, visibleSectionsCount: 0 }),
      "no-matches",
    );
    assert.equal(
      getTasksEmptyState({ totalTasks: 4, openTasks: 2, hasActiveFilters: true, visibleSectionsCount: 0 }),
      "no-matches",
    );
    assert.equal(
      getTasksEmptyState({ totalTasks: 4, openTasks: 2, hasActiveFilters: false, visibleSectionsCount: 1 }),
      "none",
    );
  });

  it("Calendar detects empty day, week, and month views without hiding real blocks", () => {
    assert.equal(
      getCalendarEmptyState({ mode: "day", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 0 }),
      "day-empty",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "day", dayEventCount: 1, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 1 }),
      "none",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "day", dayEventCount: 0, dayAllDayCount: 1, dayFencedCount: 0, periodEventCount: 1 }),
      "none",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "day", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 1, periodEventCount: 0 }),
      "none",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "week", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 0 }),
      "week-empty",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "week", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 2 }),
      "none",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "month", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 0 }),
      "month-empty",
    );
    assert.equal(
      getCalendarEmptyState({ mode: "month", dayEventCount: 0, dayAllDayCount: 0, dayFencedCount: 0, periodEventCount: 1 }),
      "none",
    );
  });

  it("Insights only shows its empty state when session history is completely empty", () => {
    assert.equal(getInsightsEmptyState(0), "no-sessions");
    assert.equal(getInsightsEmptyState(1), "none");
    assert.equal(getInsightsEmptyState(5), "none");
  });

  it("Rooms distinguishes no-rooms, demo-only, and real joined rooms", () => {
    assert.equal(getRoomsEmptyState([]), "no-rooms");
    assert.equal(getRoomsEmptyState([{ demo: true }]), "demo-only");
    assert.equal(getRoomsEmptyState([{ demo: true }, { demo: false }]), "none");
    assert.equal(getRoomsEmptyState([{ demo: undefined }]), "none");

    const split = partitionRooms([{ id: "demo", demo: true }, { id: "real" }]);
    assert.equal(split.realRooms.length, 1);
    assert.equal(split.demoRooms.length, 1);
  });

  it("Time-block distinguishes no open tasks from full schedules by horizon", () => {
    assert.equal(getTimeBlockEmptyState({ proposedBlockCount: 2, openTaskCount: 2, horizon: "today" }), "none");
    assert.equal(getTimeBlockEmptyState({ proposedBlockCount: 0, openTaskCount: 0, horizon: "today" }), "no-open-tasks");
    assert.equal(getTimeBlockEmptyState({ proposedBlockCount: 0, openTaskCount: 3, horizon: "today" }), "no-gaps-today");
    assert.equal(getTimeBlockEmptyState({ proposedBlockCount: 0, openTaskCount: 3, horizon: "week" }), "no-gaps-week");
  });
});
