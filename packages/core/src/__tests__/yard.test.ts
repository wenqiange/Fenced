import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeYardProgression } from "../index";

const completed = (minutes = 45) => ({ status: "completed" as const, durationMinutes: minutes });
const early = (minutes = 10) => ({ status: "left-early" as const, durationMinutes: minutes });

describe("yard durability decays gently", () => {
  it("a single early exit keeps 70% credit, never collapses to 0", () => {
    const yard = computeYardProgression([early()]);
    assert.equal(yard.durabilityScore, 70);
  });

  it("ten early exits in a row still hold the 70% floor", () => {
    const yard = computeYardProgression(Array.from({ length: 10 }, () => early()));
    assert.equal(yard.durabilityScore, 70);
  });

  it("all-completed history holds 100%", () => {
    const yard = computeYardProgression(Array.from({ length: 10 }, () => completed()));
    assert.equal(yard.durabilityScore, 100);
  });

  it("empty history starts at full durability", () => {
    assert.equal(computeYardProgression([]).durabilityScore, 100);
  });

  it("the window is the 10 newest sessions; older ones do not count", () => {
    // Newest-first (recordSession prepends): one early exit, nine completed,
    // then five OLD early exits that fall outside the window.
    const history = [early(), ...Array.from({ length: 9 }, () => completed()), ...Array.from({ length: 5 }, () => early())];
    const yard = computeYardProgression(history);
    // (9 * 1.0 + 1 * 0.7) / 10 = 0.97
    assert.equal(yard.durabilityScore, 97);
  });
});