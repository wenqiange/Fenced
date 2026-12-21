export type Language = "en" | "es" | "ca";
export type LanguagePreference = "auto" | Language;

/** Each language named in itself, so the picker is readable whatever is active. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  es: "Español",
  ca: "Català",
};

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(LANGUAGE_NAMES, value);
}

/**
 * The language to show. An explicit choice wins; "auto" (or an unknown stored
 * value) takes the first device language we have a catalog for, so a phone set
 * to Basque then Spanish gets Spanish rather than English.
 */
export function resolveLanguage(
  preference: LanguagePreference | undefined,
  deviceTags: readonly string[],
): Language {
  if (isLanguage(preference)) return preference;
  for (const tag of deviceTags) {
    const code = tag.toLowerCase().split(/[-_]/)[0];
    if (isLanguage(code)) return code;
  }
  return "en";
}
