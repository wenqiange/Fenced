import type { AgeBand } from "@fenced/core";

export interface ProgressiveDisclosureInput {
  ageBand: AgeBand | null;
  totalFocusedMinutes: number;
  hasClassSchedule: boolean;
}

export interface VisibleFeatures {
  /** Family Pact is only relevant for minor accounts (<18). */
  showFamilyPact: boolean;
  /** Focus Certificate unlocks once the user has logged at least 10 hours (600 min) of focus. */
  showCertificate: boolean;
  /** Class Mode surfaces once a timetable is configured or for students. */
  showClassMode: boolean;
  /** Hours still needed before Focus Certificate unlocks (0 when unlocked). */
  certificateMinutesRemaining: number;
}

export const CERTIFICATE_UNLOCK_MINUTES = 600;

/**
 * Progressive disclosure rules (Fase 3): keeps the core loop clean for new
 * users and reveals advanced/specialized features when they make sense.
 */
export function resolveVisibleFeatures(
  input: ProgressiveDisclosureInput,
): VisibleFeatures {
  const showFamilyPact = input.ageBand === "child" || input.ageBand === "teen";
  const showCertificate = input.totalFocusedMinutes >= CERTIFICATE_UNLOCK_MINUTES;
  const certificateMinutesRemaining = Math.max(
    0,
    CERTIFICATE_UNLOCK_MINUTES - input.totalFocusedMinutes,
  );
  const showClassMode = input.hasClassSchedule || input.ageBand !== "adult";

  return {
    showFamilyPact,
    showCertificate,
    showClassMode,
    certificateMinutesRemaining,
  };
}
