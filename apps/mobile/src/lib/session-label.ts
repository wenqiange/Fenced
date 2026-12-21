import i18n from "./i18n";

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

/**
 * A stored session label in the active language; call it from a component that
 * uses `useTranslation`, or it won't update.
 * shortcut: matches on text, so a task titled exactly "Focus" is translated too; store a label id if that matters.
 */
export function sessionLabel(label: string): string {
  if (!Object.hasOwn(KEYS, label)) return label;
  return i18n.getFixedT(null, ["session", "onboarding"])(KEYS[label as keyof typeof KEYS]);
}
