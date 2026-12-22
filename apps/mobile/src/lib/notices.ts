import type { LocalAppState } from "./local-store";
import { shieldWindows } from "./session-engine";
import { upcomingBlocks } from "./standing-shield";

export interface Notice {
  kind: "sessionEnd" | "blockStart" | "scheduleSoon";
  /** Epoch milliseconds. */
  at: number;
  /** What it is about: the session, task or schedule label. */
  label: string;
}

const HORIZON_MS = 7 * 24 * 60 * 60_000;
const SCHEDULE_LEAD_MS = 5 * 60_000;
/** iOS keeps the 64 soonest local notifications of an app and drops the rest. */
const MAX_NOTICES = 60;

type State = Pick<
  LocalAppState,
  "activeSession" | "calendarEvents" | "tasks" | "fencedHours" | "classSchedule" | "fences" | "settings"
>;

/** Everything worth telling the user about in the next week, soonest first. */
export function upcomingNotices(state: State, now: Date): Notice[] {
  const { sessionReminders, scheduledHoursAlerts } = state.settings.notifications;
  const out: Notice[] = [];
  if (sessionReminders) {
    const session = state.activeSession;
    if (session) out.push({ kind: "sessionEnd", at: shieldWindows(session).at(-1)!, label: session.presetLabel });
    const done = new Set(state.tasks.filter((t) => t.completed).map((t) => t.id));
    for (const e of state.calendarEvents) {
      if (e.source !== "time-block" || (e.linkedTaskId && done.has(e.linkedTaskId))) continue;
      out.push({ kind: "blockStart", at: new Date(e.startAt).getTime(), label: e.title });
    }
  }
  if (scheduledHoursAlerts) {
    // Class periods are the school's timetable; nobody needs nine reminders a day.
    for (const b of upcomingBlocks({ ...state, classSchedule: null }, now)) {
      out.push({ kind: "scheduleSoon", at: b.start - SCHEDULE_LEAD_MS, label: b.label });
    }
  }
  const from = now.getTime();
  return out
    .filter((n) => n.at > from && n.at < from + HORIZON_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_NOTICES);
}
