import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTEXTUAL_PROFILES,
  getBlockingProfile,
  isProfileActive,
} from "../blocking-profiles";

test("CONTEXTUAL_PROFILES defines study, work, and sleep presets with valid schedules", () => {
  assert.deepEqual(
    CONTEXTUAL_PROFILES.map((p) => p.kind),
    ["study", "work", "sleep"],
  );
  for (const p of CONTEXTUAL_PROFILES) {
    assert.ok(p.defaultCategories.length >= 3);
    assert.ok(p.defaultDurationMinutes >= 25);
    assert.ok(p.defaultSchedule.daysOfWeek.length >= 5);
    assert.match(p.defaultSchedule.startTime, /^\d{2}:\d{2}$/);
    assert.match(p.defaultSchedule.endTime, /^\d{2}:\d{2}$/);
    assert.ok(p.defaultSchedule.startTime < p.defaultSchedule.endTime);
  }
});

test("isProfileActive matches enabled schedules by canonical tag or localized label", () => {
  const study = getBlockingProfile("study");
  assert.equal(isProfileActive("study", []), false);
  assert.equal(
    isProfileActive("study", [{ label: study.scheduleTag, enabled: false }]),
    false,
  );
  assert.equal(
    isProfileActive("study", [{ label: study.scheduleTag, enabled: true }]),
    true,
  );
  assert.equal(
    isProfileActive("study", [{ label: "Estudio", enabled: true }], "Estudio"),
    true,
  );
});
