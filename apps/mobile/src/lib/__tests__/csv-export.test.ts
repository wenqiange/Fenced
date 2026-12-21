import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildInsightsCsv,
  buildSessionsCsv,
  buildTasksCsv,
  escapeCsvCell,
} from "../csv-export";
import type { LocalTask, SessionHistoryEntry } from "../local-store";

test("escapeCsvCell quotes commas, quotes, and newlines and neutralises formulas", () => {
  assert.equal(escapeCsvCell("plain"), "plain");
  assert.equal(escapeCsvCell('a, "b"'), '"a, ""b"""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(escapeCsvCell("-10"), "'-10");
  assert.equal(escapeCsvCell("@evil"), "'@evil");
  assert.equal(escapeCsvCell(-10), "-10");
  assert.equal(escapeCsvCell(null), "");
});

test("buildTasksCsv outputs RFC 4180 rows with safe escaping", () => {
  const tasks: LocalTask[] = [
    {
      id: "t1",
      remoteId: null,
      title: '=Read "Chapter 1", notes',
      notes: "",
      completed: true,
      completedAt: "2026-12-20T10:00:00Z",
      priority: "high",
      tags: ["study", "bio"],
      dueAt: "2026-12-21T18:00:00Z",
      estimateMinutes: 45,
      rrule: null,
      blockedByTaskIds: [],
      projectId: null,
      checklist: [],
      createdAt: "2026-12-19T09:00:00Z",
      updatedAt: "2026-12-20T10:00:00Z",
    },
  ];
  const csv = buildTasksCsv(tasks);
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 2);
  assert.equal(
    lines[0],
    "id,title,completed,completed_at,priority,due_at,estimate_minutes,tags,rrule,created_at,updated_at",
  );
  assert.ok(lines[1].includes('"\'=Read ""Chapter 1"", notes"'));
  assert.ok(lines[1].includes(",true,2026-12-20T10:00:00Z,high,"));
  assert.ok(lines[1].includes(",45,study bio,"));
});

test("buildSessionsCsv and buildInsightsCsv aggregate non-practice sessions by day", () => {
  const history: SessionHistoryEntry[] = [
    {
      id: "s1",
      remoteId: null,
      startedAt: "2026-12-20T09:00:00Z",
      completedAt: "2026-12-20T09:25:00Z",
      durationMinutes: 25,
      plannedMinutes: 25,
      strictDelayMinutes: 5,
      shieldHits: 2,
      presetLabel: "Deep Work",
      practice: false,
      linkedTaskId: null,
      fenceId: null,
      status: "completed",
      emergencyPassesUsed: 0,
    },
    {
      id: "s2",
      remoteId: null,
      startedAt: "2026-12-20T11:00:00Z",
      completedAt: "2026-12-20T11:10:00Z",
      durationMinutes: 10,
      plannedMinutes: 30,
      strictDelayMinutes: 0,
      shieldHits: 3,
      presetLabel: "Study",
      practice: false,
      linkedTaskId: null,
      fenceId: null,
      status: "abandoned",
      emergencyPassesUsed: 0,
    },
    {
      id: "s3",
      remoteId: null,
      startedAt: "2026-12-19T14:00:00Z",
      completedAt: "2026-12-19T14:45:00Z",
      durationMinutes: 45,
      plannedMinutes: 45,
      strictDelayMinutes: 0,
      shieldHits: 1,
      presetLabel: "Focus",
      practice: false,
      linkedTaskId: null,
      fenceId: null,
      status: "completed",
      emergencyPassesUsed: 0,
    },
    {
      id: "demo",
      remoteId: null,
      startedAt: "2026-12-20T08:00:00Z",
      completedAt: "2026-12-20T08:01:00Z",
      durationMinutes: 1,
      plannedMinutes: 1,
      strictDelayMinutes: 0,
      shieldHits: 0,
      presetLabel: "Demo",
      practice: true,
      linkedTaskId: null,
      fenceId: null,
      status: "completed",
      emergencyPassesUsed: 0,
    },
  ];

  const sessionsCsv = buildSessionsCsv(history);
  assert.equal(sessionsCsv.split("\r\n").length, 5);

  const insightsCsv = buildInsightsCsv(history);
  const lines = insightsCsv.split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(
    lines[0],
    "date,completed_sessions,abandoned_sessions,focused_minutes,shield_hits,completion_rate_pct",
  );
  // Sorted chronologically: Dec 19 first, then Dec 20 (practice demo excluded)
  assert.equal(lines[1], "2026-12-19,1,0,45,1,100");
  assert.equal(lines[2], "2026-12-20,1,1,25,5,50");
});
