export type KanbanColumnId = "todo" | "doing" | "done";

export const KANBAN_COLUMNS: readonly KanbanColumnId[] = ["todo", "doing", "done"];

export interface KanbanTaskLike {
  id: string;
  completed: boolean;
  kanbanColumn?: KanbanColumnId;
  checklist?: readonly { done: boolean }[];
}

/**
 * Resolves the Kanban column for a task.
 * Completed tasks always sit in `done`; open tasks honour an explicit
 * `kanbanColumn` or default to `doing` when checklist progress has started.
 */
export function resolveKanbanColumn(task: KanbanTaskLike): KanbanColumnId {
  if (task.completed) return "done";
  if (task.kanbanColumn === "doing" || task.kanbanColumn === "todo") {
    return task.kanbanColumn;
  }
  if (task.checklist && task.checklist.some((item) => item.done)) {
    return "doing";
  }
  return "todo";
}

export function groupTasksForKanban<T extends KanbanTaskLike>(
  tasks: readonly T[],
): Record<KanbanColumnId, T[]> {
  const cols: Record<KanbanColumnId, T[]> = { todo: [], doing: [], done: [] };
  for (const task of tasks) {
    cols[resolveKanbanColumn(task)].push(task);
  }
  return cols;
}

export function adjacentKanbanColumn(
  col: KanbanColumnId,
  direction: -1 | 1,
): KanbanColumnId | null {
  const idx = KANBAN_COLUMNS.indexOf(col);
  const next = idx + direction;
  if (next < 0 || next >= KANBAN_COLUMNS.length) return null;
  return KANBAN_COLUMNS[next];
}
