import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import { getAppState, subscribeAppState } from "../local-store";
import { setFormatLocale } from "./format";
import { isLanguage, resolveLanguage, type Language } from "./language";
import { resources } from "./resources";

export { LANGUAGE_NAMES, type Language, type LanguagePreference } from "./language";

function deviceTags(): string[] {
  try {
    return getLocales().map((l) => l.languageTag);
  } catch {
    return [];
  }
}

/** What "auto" means on this device right now. */
export function deviceLanguage(): Language {
  return resolveLanguage("auto", deviceTags());
}

export function activeLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : "en";
}

/** Runs before i18next notifies React, so dates never render one language behind the copy. */
function applySideEffects(language: Language) {
  setFormatLocale(language, deviceTags());
  if (typeof document !== "undefined") document.documentElement.lang = language;
}

const initial = resolveLanguage(getAppState().settings.language, deviceTags());
applySideEffects(initial);

// Catalogs are bundled, so init and every later switch are synchronous.
void i18n.use(initReactI18next).init({
  lng: initial,
  fallbackLng: "en",
  resources,
  defaultNS: "common",
  // React escapes text already; escaping here would show "&amp;" in titles.
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// The stored preference is the single source of truth. Listening to the store
// (rather than from an effect) covers hydration, the picker and a data reset,
// and switches before the first frame that uses the new value.
let preference = getAppState().settings.language;
subscribeAppState(() => {
  const next = getAppState().settings.language;
  if (next === preference) return;
  preference = next;
  const language = resolveLanguage(next, deviceTags());
  if (language === i18n.language) return;
  applySideEffects(language);
  void i18n.changeLanguage(language);
});

/** Re-renders the caller on a language change; for screens that only format dates. */
export function useLanguage(): Language {
  useTranslation();
  return activeLanguage();
}

export { useTranslation };
export default i18n;
