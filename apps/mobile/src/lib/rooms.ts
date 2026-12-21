import type { LocalCircle } from "./local-store";

/** The seeded sample room that ships with every install. */
export const GLOBAL_LIBRARY_ROOM_ID = "fenced-global-library";

/**
 * Splits study rooms into real rooms the user created or joined versus seeded
 * demo/sample rooms so UI never counts demo rooms as real activity.
 */
export function partitionRooms<T extends Pick<LocalCircle, "demo">>(circles: readonly T[]): {
  realRooms: T[];
  demoRooms: T[];
} {
  const realRooms: T[] = [];
  const demoRooms: T[] = [];
  for (const circle of circles) {
    if (circle.demo) demoRooms.push(circle);
    else realRooms.push(circle);
  }
  return { realRooms, demoRooms };
}

/**
 * Rooms saved before demo labelling existed keep their old invented numbers
 * ("14 studying now · 840 members"). On load, refresh the seeded room:
 * derive counts and subjects from its member list and flag it as a demo, so
 * fake activity is never presented as real.
 */
export function refreshDemoRoom(circle: LocalCircle): LocalCircle {
  if (circle.id !== GLOBAL_LIBRARY_ROOM_ID) return circle;
  const members = circle.members ?? [];
  // Nothing in the app credits this room with real focus minutes, so any
  // stored figure is invented — reset it to zero along with the counts.
  if (members.length === 0) return { ...circle, demo: true, circleFocusMinutes: 0 };
  const focusing = members.filter((m) => m.isFocusing);
  const subjects = [...new Set(members.map((m) => m.currentSubject).filter((s): s is string => !!s))];
  return {
    ...circle,
    demo: true,
    circleFocusMinutes: 0,
    activeCount: focusing.length,
    totalMembers: members.length,
    focusingSubjects: subjects.length ? subjects : circle.focusingSubjects,
  };
}