import type { LocalAppState } from "./local-store";
import { dateKey } from "./stats";

export interface ScheduledBlock {
  id: string;
  label: string;
  fenceId: string | null;
  /** Epoch milliseconds. */
  start: number;
  end: number;
}

type Schedules = Pick<LocalAppState, "fencedHours" | "classSchedule" | "fences">;

function at(day: Date, time: string): number {
  const [h, m] = time.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
}

/** Every scheduled block and class period that ends in the next `days` days, by start. */
export function upcomingBlocks(state: Schedules, now: Date, days = 7): ScheduledBlock[] {
  const out: ScheduledBlock[] = [];
  const add = (day: Date, id: string, label: string, fenceId: string | null, from: string, to: string) => {
    const start = at(day, from);
    let end = at(day, to);
    // 23:00–07:00 ends the next morning.
    if (end <= start) end = at(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1), to);
    if (end > now.getTime()) out.push({ id, label, fenceId, start, end });
  };
  // From yesterday: last night's block may still be running.
  for (let i = -1; i <= days; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    for (const h of state.fencedHours) {
      if (!h.enabled || !h.daysOfWeek.includes(day.getDay()) || h.skippedDates.includes(dateKey(day))) continue;
      add(day, h.id, h.label, h.fenceId, h.startTime, h.endTime);
    }
    if (!state.classSchedule?.enabled) continue;
    for (const p of state.classSchedule.periods) {
      if (!p.isBreak && p.daysOfWeek.includes(day.getDay())) add(day, p.id, p.name, null, p.startTime, p.endTime);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * The shield that should be armed while no focus session runs, as flat
 * [start, end, …] epoch milliseconds for the platform to follow alone.
 * shortcut: the platform holds one block list, so it stops at the first block that uses another; the app arms that one when it next opens.
 */
export function standingShield(state: Schedules, now: Date): { fenceId: string | null; windows: number[] } | null {
  const defaultId = (state.fences.find((f) => f.isDefault) ?? state.fences[0])?.id ?? null;
  const fenceOf = (b: ScheduledBlock) => (state.fences.some((f) => f.id === b.fenceId) ? b.fenceId : defaultId);
  const blocks = upcomingBlocks(state, now);
  if (blocks.length === 0) return null;
  const fenceId = fenceOf(blocks[0]);
  const windows: number[] = [];
  for (const b of blocks) {
    if (fenceOf(b) !== fenceId) break;
    const last = windows.length - 1;
    if (last > 0 && b.start <= windows[last]) windows[last] = Math.max(windows[last], b.end);
    else windows.push(b.start, b.end);
  }
  return { fenceId, windows };
}
