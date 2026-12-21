export type BlockingProfileKind = "study" | "work" | "sleep";

export interface ContextualBlockingProfile {
  kind: BlockingProfileKind;
  icon: "book-outline" | "briefcase-outline" | "moon-outline";
  /** Canonical schedule label stored on the FencedHourSchedule so profiles are recognisable across languages. */
  scheduleTag: string;
  defaultCategories: readonly string[];
  defaultDurationMinutes: number;
  defaultStrictDelayMinutes: number;
  defaultSchedule: {
    daysOfWeek: readonly number[];
    startTime: string;
    endTime: string;
  };
}

export const CONTEXTUAL_PROFILES: readonly ContextualBlockingProfile[] = [
  {
    kind: "study",
    icon: "book-outline",
    scheduleTag: "Study profile",
    defaultCategories: ["social", "video", "games"],
    defaultDurationMinutes: 45,
    defaultStrictDelayMinutes: 5,
    defaultSchedule: {
      daysOfWeek: [1, 2, 3, 4, 5],
      startTime: "15:00",
      endTime: "17:30",
    },
  },
  {
    kind: "work",
    icon: "briefcase-outline",
    scheduleTag: "Work profile",
    defaultCategories: ["social", "news", "video"],
    defaultDurationMinutes: 50,
    defaultStrictDelayMinutes: 5,
    defaultSchedule: {
      daysOfWeek: [1, 2, 3, 4, 5],
      startTime: "09:00",
      endTime: "12:00",
    },
  },
  {
    kind: "sleep",
    icon: "moon-outline",
    scheduleTag: "Sleep profile",
    defaultCategories: ["social", "video", "games", "shopping", "news"],
    defaultDurationMinutes: 60,
    defaultStrictDelayMinutes: 10,
    defaultSchedule: {
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: "22:30",
      endTime: "23:59",
    },
  },
];

export function getBlockingProfile(
  kind: BlockingProfileKind,
): ContextualBlockingProfile {
  return CONTEXTUAL_PROFILES.find((p) => p.kind === kind)!;
}

/**
 * Returns true if the user already has an enabled Fenced Hour schedule
 * created from this contextual profile (matched by canonical tag or localized label).
 */
export function isProfileActive(
  kind: BlockingProfileKind,
  fencedHours: ReadonlyArray<{ label: string; enabled: boolean }>,
  localizedLabel?: string,
): boolean {
  const profile = getBlockingProfile(kind);
  const targets = new Set<string>([profile.scheduleTag.toLowerCase()]);
  if (localizedLabel) targets.add(localizedLabel.toLowerCase());
  return fencedHours.some(
    (h) => h.enabled && targets.has(h.label.trim().toLowerCase()),
  );
}
