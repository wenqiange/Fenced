import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adjacentKanbanColumn,
  groupTasksForKanban,
  resolveKanbanColumn,
} from "../kanban";

test("resolveKanbanColumn maps completed, explicit, and checklist-started tasks", () => {
  assert.equal(resolveKanbanColumn({ id: "1", completed: true }), "done");
  assert.equal(resolveKanbanColumn({ id: "2", completed: false }), "todo");
  assert.equal(
    resolveKanbanColumn({ id: "3", completed: false, kanbanColumn: "doing" }),
    "doing",
  );
  assert.equal(
    resolveKanbanColumn({
      id: "4",
      completed: false,
      checklist: [
        { done: true },
        { done: false },
      ],
    }),
    "doing",
  );
});

test("groupTasksForKanban partitions tasks across todo, doing, and done", () => {
  const grouped = groupTasksForKanban([
    { id: "a", completed: false },
    { id: "b", completed: false, kanbanColumn: "doing" as const },
    { id: "c", completed: true },
  ]);
  assert.deepEqual(grouped.todo.map((t) => t.id), ["a"]);
  assert.deepEqual(grouped.doing.map((t) => t.id), ["b"]);
  assert.deepEqual(grouped.done.map((t) => t.id), ["c"]);
});

test("adjacentKanbanColumn steps left and right within bounds", () => {
  assert.equal(adjacentKanbanColumn("todo", -1), null);
  assert.equal(adjacentKanbanColumn("todo", 1), "doing");
  assert.equal(adjacentKanbanColumn("doing", -1), "todo");
  assert.equal(adjacentKanbanColumn("doing", 1), "done");
  assert.equal(adjacentKanbanColumn("done", 1), null);
});
