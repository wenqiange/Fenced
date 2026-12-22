import { isDateOnly } from "@fenced/nlp";
import type { Language } from "./language";

/**
 * Dates and times in the app's language, not the device's.
 *
 * Clock times are composed by hand: Hermes, browsers and Node disagree on the
 * hour cycle and on the space before AM/PM, and 24h (es/ca) versus 12h (en) is
 * a product rule here. Intl is only trusted with names and date order, which
 * Hermes supports on both platforms (the app already relied on it).
 */

const DEFAULT_TAG: Record<Language, string> = { en: "en-US", es: "es-ES", ca: "ca-ES" };

let language: Language = "en";
let tag = DEFAULT_TAG.en;

/** Keeps the device's regional variant (en-GB, es-MX) when it matches the language. */
export function setFormatLocale(next: Language, deviceTags: readonly string[] = []) {
  language = next;
  tag = deviceTags.find((d) => d.toLowerCase().split(/[-_]/)[0] === next) ?? DEFAULT_TAG[next];
}

/** BCP 47 tag for Intl calls that are not dates (e.g. country names). */
export function formatLocaleTag(): string {
  return tag;
}

const pad = (n: number) => String(n).padStart(2, "0");
const hour12 = (h: number) => h % 12 || 12;
const meridiem = (h: number) => (h < 12 ? "AM" : "PM");

/** "5:05 PM" / "17:05" */
export function formatTime(d: Date): string {
  const h = d.getHours();
  const m = pad(d.getMinutes());
  return language === "en" ? `${hour12(h)}:${m} ${meridiem(h)}` : `${h}:${m}`;
}

/** A whole hour, for axes and "around 5 PM" copy: "5 PM" / "17:00" */
export function formatHour(h: number): string {
  return language === "en" ? `${hour12(h)} ${meridiem(h)}` : `${h}:00`;
}

/**
 * Prepends the Spanish/Catalan definite article before a clock time so 1:xx
 * takes singular ("la 1:00") and every other hour takes plural ("las 15:00" /
 * "les 15:00"). Returns the clock unchanged in English.
 */
export function formatClockWithArticle(clock: string): string {
  if (language === "en") return clock;
  const hourMatch = /^\s*(\d{1,2})(?::\d{2})?\b/.exec(clock);
  const isOne = hourMatch != null && Number(hourMatch[1]) === 1;
  if (isOne) return `la ${clock}`;
  return language === "ca" ? `les ${clock}` : `las ${clock}`;
}

/** "1:05 AM" / "la 1:05" / "las 17:05" / "les 17:05" */
export function formatTimeWithArticle(d: Date): string {
  return formatClockWithArticle(formatTime(d));
}

/** "1 AM" / "la 1:00" / "las 17:00" / "les 17:00" */
export function formatHourWithArticle(h: number): string {
  return formatClockWithArticle(formatHour(h));
}

type DateParts = Pick<Intl.DateTimeFormatOptions, "weekday" | "day" | "month" | "year">;

export function formatDate(d: Date, parts: DateParts): string {
  return d.toLocaleDateString(tag, parts);
}

/** "Dec 21, 5:05 PM", or "Mon 5:05 PM" when only a weekday is asked for. */
export function formatDateTime(d: Date, parts: DateParts): string {
  return `${formatDate(d, parts)}${parts.day ? "," : ""} ${formatTime(d)}`;
}

/** Like formatDateTime, without the hour when the task was given only a day. */
export function formatDue(d: Date, parts: DateParts): string {
  return isDateOnly(d) ? formatDate(d, parts) : formatDateTime(d, parts);
}

// Catalan day names all start with "d", so its narrow form is two letters and
// overflows the fence line's 10-15px columns. The second letter is distinct
// enough in sequence: dl dt dc dj dv ds dg.
const CATALAN_INITIALS = "GLTCJVS";

/** One-letter weekday for tight columns. */
export function formatWeekdayInitial(d: Date): string {
  return language === "ca" ? CATALAN_INITIALS[d.getDay()] : formatDate(d, { weekday: "narrow" });
}
