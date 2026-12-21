import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CERTIFICATE_UNLOCK_MINUTES,
  resolveVisibleFeatures,
} from "../feature-flags";

test("resolveVisibleFeatures gates Family Pact to minors and Certificate to 10h focused", () => {
  const newAdult = resolveVisibleFeatures({
    ageBand: "adult",
    totalFocusedMinutes: 120,
    hasClassSchedule: false,
  });
  assert.equal(newAdult.showFamilyPact, false);
  assert.equal(newAdult.showCertificate, false);
  assert.equal(newAdult.certificateMinutesRemaining, 480);
  assert.equal(newAdult.showClassMode, false);

  const veteranTeen = resolveVisibleFeatures({
    ageBand: "teen",
    totalFocusedMinutes: CERTIFICATE_UNLOCK_MINUTES,
    hasClassSchedule: false,
  });
  assert.equal(veteranTeen.showFamilyPact, true);
  assert.equal(veteranTeen.showCertificate, true);
  assert.equal(veteranTeen.certificateMinutesRemaining, 0);
  assert.equal(veteranTeen.showClassMode, true);
});
