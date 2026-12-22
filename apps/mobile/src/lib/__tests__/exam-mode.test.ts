import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExamStudyPlan, isFutureDateKey, parseExamTopics } from "../exam-mode";

const NOW = new Date(2026, 0, 5, 10, 0); // 2026-01-05

test("parseExamTopics splits commas and newlines and deduplicates", () => {
  assert.deepEqual(parseExamTopics("Tema 1, Tema 2\nTema 1; Tema 3"), [
    "Tema 1",
    "Tema 2",
    "Tema 3",
  ]);
});

test("buildExamStudyPlan spreads study and spaced-repetition review blocks before exam day", () => {
  const plan = buildExamStudyPlan(
    {
      subject: "Bases de Datos",
      examDate: "2026-01-15",
      topics: ["Tema 1", "Tema 2", "Tema 3"],
      minutesPerTopic: 45,
    },
    NOW,
  );

  assert.equal(plan.daysUntilExam, 10);
  // 3 initial study blocks + 3 spaced review blocks
  assert.equal(plan.blocks.length, 6);
  assert.equal(plan.blocks.filter((b) => b.kind === "study").length, 3);
  assert.equal(plan.blocks.filter((b) => b.kind === "review").length, 3);
  // Every block must land strictly before exam day
  assert.ok(plan.blocks.every((b) => b.dateKey < "2026-01-15"));
  assert.equal(plan.totalMinutes, 3 * 45 + 3 * 23);
});

test("buildExamStudyPlan returns empty blocks when exam date is in the past", () => {
  const plan = buildExamStudyPlan(
    { subject: "History", examDate: "2026-01-01", topics: ["Ch 1"] },
    NOW,
  );
  assert.equal(plan.daysUntilExam, 0);
  assert.equal(plan.blocks.length, 0);
});

test("blocks avoid the past, busy time and each other", () => {
  const now = new Date(2026, 0, 5, 18, 5);
  const busy = [
    { startAt: new Date(2026, 0, 5, 19, 0).toISOString(), endAt: new Date(2026, 0, 5, 20, 0).toISOString() },
  ];
  const plan = buildExamStudyPlan(
    {
      subject: "Mates",
      examDate: "2026-01-08",
      topics: ["a", "b", "c", "d", "e", "f"],
      busy,
      reviewLabel: "repaso",
    },
    now,
  );
  const spans = [...plan.blocks, ...busy]
    .map((b) => [Date.parse(b.startAt), Date.parse(b.endAt)])
    .sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1]);
  for (const b of plan.blocks) {
    assert.ok(Date.parse(b.startAt) >= now.getTime());
    assert.ok(new Date(b.endAt).getHours() <= 21);
    assert.ok(b.dateKey < "2026-01-08");
  }
  assert.equal(plan.blocks.filter((b) => b.kind === "study").length, 6);
  assert.ok(plan.blocks.some((b) => b.title === "Mates (repaso): a"));
});

test("isFutureDateKey rejects impossible, past and same-day dates", () => {
  assert.equal(isFutureDateKey("2026-02-31", NOW), false);
  assert.equal(isFutureDateKey("2026-01-05", NOW), false);
  assert.equal(isFutureDateKey("2025-12-31", NOW), false);
  assert.equal(isFutureDateKey("2026-01-06", NOW), true);
});
