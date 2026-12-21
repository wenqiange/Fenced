import i18n from "./i18n";
import { formatHour } from "./i18n/format";

// Labels the app itself gives a session. They are stored and synced in
// English, so history reads right in whatever language is active later.
const KEYS = {
  Focus: "session:label.focus",
  "First panel": "session:label.firstPanel",
  "Focus block": "session:label.focusBlock",
  "Tutorial mini-session": "session:label.tutorialMini",
  "Study for exams": "onboarding:intent.options.study.label",
  "Deep work": "onboarding:intent.options.deep-work.label",
  "Use my phone less": "onboarding:intent.options.phone-less.label",
} as const;

const FENCED_HOUR_KEYS = {
  "Fenced hour": "fencedHours.defaultLabel",
  "Study for exams block": "fencedHours.seed.study",
  "Deep work block": "fencedHours.seed.deepWork",
  "Use my phone less block": "fencedHours.seed.phoneLess",
} as const;

/**
 * A stored session label in the active language; call it from a component that
 * uses `useTranslation`, or it won't update.
 * shortcut: matches on text, so a task titled exactly "Focus" is translated too; store a label id if that matters.
 */
export function sessionLabel(label: string): string {
  if (!Object.hasOwn(KEYS, label)) return label;
  return i18n.getFixedT(null, ["session", "onboarding"])(KEYS[label as keyof typeof KEYS]);
}

/**
 * Render-time localization for the seeded default block list ("Everyday fence").
 * Leaves user-named block lists untouched.
 */
export function fenceDisplayName(name: string): string {
  if (name !== "Everyday fence") return name;
  return i18n.getFixedT(null, "session")("fence.defaultName");
}

/**
 * Render-time localization for seeded default scheduled blocks (e.g.
 * "Study for exams block", "Fenced hour", or legacy "14:00 guard").
 */
export function fencedHourDisplayLabel(label: string): string {
  if (Object.hasOwn(FENCED_HOUR_KEYS, label)) {
    return i18n.getFixedT(null, "today")(FENCED_HOUR_KEYS[label as keyof typeof FENCED_HOUR_KEYS]);
  }
  const guard = /^(\d{1,2}):00\s+guard$/i.exec(label);
  if (guard) {
    const hour = parseInt(guard[1], 10);
    if (hour >= 0 && hour <= 23) {
      return i18n.getFixedT(null, "insights")("radar.guardLabel", { hour: formatHour(hour) });
    }
  }
  return label;
}
