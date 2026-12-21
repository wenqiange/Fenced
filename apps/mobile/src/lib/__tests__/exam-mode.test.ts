import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExamStudyPlan, parseExamTopics } from "../exam-mode";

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
