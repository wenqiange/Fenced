import type { LocalTask, SessionHistoryEntry } from "./local-store";

export type CsvExportKind = "tasks" | "sessions" | "insights";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Formats a single RFC 4180 CSV cell and neutralises spreadsheet formula
 * injection when a string value starts with `=`, `+`, `-`, `@`, tab, or CR.
 */
export function escapeCsvCell(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>,
): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\r\n");
}

/** Exports tasks as an RFC 4180 CSV spreadsheet. */
export function buildTasksCsv(tasks: readonly LocalTask[]): string {
  const headers = [
    "id",
    "title",
    "completed",
    "completed_at",
    "priority",
    "due_at",
    "estimate_minutes",
    "tags",
    "rrule",
    "created_at",
    "updated_at",
  ] as const;

  const rows = tasks.map((t) => [
    t.id,
    t.title,
    t.completed,
    t.completedAt,
    t.priority,
    t.dueAt,
    t.estimateMinutes,
    t.tags.join(" "),
    t.rrule,
    t.createdAt,
    t.updatedAt,
  ]);

  return toCsv(headers, rows);
}

/** Exports focus session history as an RFC 4180 CSV spreadsheet. */
export function buildSessionsCsv(
  history: readonly SessionHistoryEntry[],
): string {
  const headers = [
    "id",
    "started_at",
    "completed_at",
    "status",
    "duration_minutes",
    "planned_minutes",
    "strict_delay_minutes",
    "shield_hits",
    "preset_label",
    "practice",
  ] as const;

  const rows = history.map((s) => [
    s.id,
    s.startedAt,
    s.completedAt,
    s.status,
    s.durationMinutes,
    s.plannedMinutes,
    s.strictDelayMinutes,
    s.shieldHits,
    s.presetLabel,
    s.practice,
  ]);

  return toCsv(headers, rows);
}

interface DayRollup {
  date: string;
  completedSessions: number;
  abandonedSessions: number;
  focusedMinutes: number;
  shieldHits: number;
}

/**
 * Exports daily aggregated focus insights (excluding practice/tutorial demos)
 * sorted chronologically by UTC date `YYYY-MM-DD`.
 */
export function buildInsightsCsv(
  history: readonly SessionHistoryEntry[],
): string {
  const headers = [
    "date",
    "completed_sessions",
    "abandoned_sessions",
    "focused_minutes",
    "shield_hits",
    "completion_rate_pct",
  ] as const;

  const byDay = new Map<string, DayRollup>();
  for (const s of history) {
    if (s.practice) continue;
    const date = (s.completedAt || s.startedAt).slice(0, 10);
    if (!date) continue;
    const cur = byDay.get(date) ?? {
      date,
      completedSessions: 0,
      abandonedSessions: 0,
      focusedMinutes: 0,
      shieldHits: 0,
    };
    if (s.status === "completed") {
      cur.completedSessions += 1;
      cur.focusedMinutes += s.durationMinutes;
    } else {
      cur.abandonedSessions += 1;
    }
    cur.shieldHits += s.shieldHits;
    byDay.set(date, cur);
  }

  const sorted = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  const rows = sorted.map((d) => {
    const total = d.completedSessions + d.abandonedSessions;
    const rate = total > 0 ? Math.round((d.completedSessions / total) * 100) : 0;
    return [
      d.date,
      d.completedSessions,
      d.abandonedSessions,
      d.focusedMinutes,
      d.shieldHits,
      rate,
    ];
  });

  return toCsv(headers, rows);
}
