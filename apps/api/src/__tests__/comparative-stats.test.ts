import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeComparativeBenchmark,
  MIN_COHORT_SIZE,
} from "../comparative-stats";

test("computeComparativeBenchmark refuses cohorts smaller than MIN_COHORT_SIZE (k-anonymity)", () => {
  const res = computeComparativeBenchmark(120, [30, 60, 90, 120]);
  assert.equal(MIN_COHORT_SIZE, 5);
  assert.equal(res.eligible, false);
  assert.equal(res.percentile, null);
  assert.equal(res.medianMinutes, null);
  assert.equal(res.cohortSize, 4);
});

test("computeComparativeBenchmark computes percentile, top bracket, and median", () => {
  // 10 peers with weekly focus minutes 10..100
  const cohort = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const top = computeComparativeBenchmark(95, cohort);
  assert.equal(top.eligible, true);
  assert.equal(top.percentile, 90);
  assert.equal(top.topBracketPct, 11);
  assert.equal(top.medianMinutes, 55);
  assert.equal(top.cohortSize, 10);

  const medianUser = computeComparativeBenchmark(55, cohort);
  assert.equal(medianUser.eligible, true);
  assert.equal(medianUser.percentile, 50);
});
