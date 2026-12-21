import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeEnergyCurve, rebuildDay } from "../index";

// Local-time ISO strings: getHours() in computeEnergyCurve reads the local
// hour, so building from local Date parts keeps this TZ-independent.
const at = (hour: number) => new Date(2026, 2, 10, hour, 0).toISOString();
const completed = (hour: number) => ({ startedAt: at(hour), durationMinutes: 45, status: "completed" as const, shieldHits: 0 });
const abandoned = (hour: number) => ({ startedAt: at(hour), durationMinutes: 10, status: "abandoned" as const, shieldHits: 3 });

describe("energy curve: a personal peak only comes from real data", () => {
  it("sampleSessions counts completed sessions only", () => {
    const profile = computeEnergyCurve([completed(9), completed(10), abandoned(15), abandoned(16)]);
    assert.equal(profile.sampleSessions, 2);
  });

  it("one attempt per hour is not a personal peak", () => {
    const profile = computeEnergyCurve([completed(9), completed(21)]);
    assert.equal(profile.hasPersonalPeak, false);
    assert.equal(profile.chronotype, "balanced");
  });

  it("20 sessions at 21:00 are a Night Owl peak, not the morning baseline", () => {
    const profile = computeEnergyCurve(Array.from({ length: 20 }, () => completed(21)));
    assert.equal(profile.hasPersonalPeak, true);
    assert.equal(profile.peakHour, 21);
    assert.equal(profile.chronotype, "night_owl");
    assert.equal(profile.sampleSessions, 20);
  });

  it("the peak ignores untouched hours even when their baseline is higher", () => {
    // 12 sessions at 21:00 (blends to 0.72) + one at 9:00 (baseline 0.95 but
    // only 1 attempt). The baseline must not win the personal-peak claim.
    const profile = computeEnergyCurve([...Array.from({ length: 12 }, () => completed(21)), completed(9)]);
    assert.equal(profile.hasPersonalPeak, true);
    assert.equal(profile.peakHour, 21);
    assert.equal(profile.chronotype, "night_owl");
  });

  it("two attempts in one hour make it personal even amid a spread", () => {
    const profile = computeEnergyCurve([
      completed(9), completed(11), completed(15), completed(20),
      completed(11), // second attempt at 11:00
    ]);
    assert.equal(profile.hasPersonalPeak, true);
    assert.equal(profile.peakHour, 11);
  });

  it("a heavily focused hour beats a thin one whose baseline is higher", () => {
    // 20 completed at 21:00 vs 2 at 09:00: volume wins, no Morning Lark.
    const profile = computeEnergyCurve([
      ...Array.from({ length: 20 }, () => completed(21)),
      completed(9), completed(9),
    ]);
    assert.equal(profile.hasPersonalPeak, true);
    assert.equal(profile.peakHour, 21);
    assert.equal(profile.chronotype, "night_owl");
  });

  it("volume beats a marginal hour with a partial success rate", () => {
    // 20 completed at 23:00 vs 1-of-2 at 09:00.
    const profile = computeEnergyCurve([
      ...Array.from({ length: 20 }, () => completed(23)),
      completed(9), abandoned(9),
    ]);
    assert.equal(profile.peakHour, 23);
    assert.equal(profile.chronotype, "night_owl");
  });

  it("an hour the user never finished is never named, even with attempts", () => {
    // Five singles elsewhere + two ABANDONED at 09:00: no hour has 2
    // completions, so nothing personal may be claimed (and the UI gate
    // holding 5 completed sessions must not rescue it).
    const profile = computeEnergyCurve([
      completed(8), completed(11), completed(14), completed(17), completed(20),
      abandoned(9), abandoned(9),
    ]);
    assert.equal(profile.hasPersonalPeak, false);
    assert.equal(profile.chronotype, "balanced");
    assert.equal(profile.sampleSessions, 5);
  });

  it("an hour that mostly fails is never the peak", () => {
    // Five singles elsewhere + 2 completed out of 20 attempts at 14:00.
    const profile = computeEnergyCurve([
      completed(8), completed(10), completed(12), completed(16), completed(20),
      completed(14), completed(14),
      ...Array.from({ length: 18 }, () => abandoned(14)),
    ]);
    assert.equal(profile.hasPersonalPeak, false);
    assert.equal(profile.chronotype, "balanced");
    // ...and the urgent task goes to untouched 09:00, not the 10%-success hour.
    const [slot] = rebuildDay([{ id: "t", title: "Urgent", estimateMinutes: 60, priority: "urgent" }], 8, 20, profile);
    assert.equal(slot.startHour, 9);
  });

  it("a success rate of exactly 50% still counts", () => {
    const profile = computeEnergyCurve([completed(15), completed(15), abandoned(15), abandoned(15)]);
    assert.equal(profile.hasPersonalPeak, true);
    assert.equal(profile.peakHour, 15);
  });
});