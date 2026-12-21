import type { LocalCircle } from "./local-store";

/** The seeded sample room that ships with every install. */
export const GLOBAL_LIBRARY_ROOM_ID = "fenced-global-library";

/**
 * Rooms saved before demo labelling existed keep their old invented numbers
 * ("14 studying now · 840 members"). On load, refresh the seeded room:
 * derive counts and subjects from its member list and flag it as a demo, so
 * fake activity is never presented as real.
 */
export function refreshDemoRoom(circle: LocalCircle): LocalCircle {
  if (circle.id !== GLOBAL_LIBRARY_ROOM_ID) return circle;
  const members = circle.members ?? [];
  if (members.length === 0) return { ...circle, demo: true };
  const focusing = members.filter((m) => m.isFocusing);
  const subjects = [...new Set(members.map((m) => m.currentSubject).filter((s): s is string => !!s))];
  return {
    ...circle,
    demo: true,
    activeCount: focusing.length,
    totalMembers: members.length,
    focusingSubjects: subjects.length ? subjects : circle.focusingSubjects,
  };
}