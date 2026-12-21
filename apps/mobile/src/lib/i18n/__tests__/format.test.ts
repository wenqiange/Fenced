import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  formatClockWithArticle,
  formatDate,
  formatDateTime,
  formatHour,
  formatHourWithArticle,
  formatTime,
  formatTimeWithArticle,
  formatWeekdayInitial,
  setFormatLocale,
} from "../format";

// Local-time constructor on purpose: the expected values must not depend on the machine's zone.
const monday = new Date(2026, 11, 21, 17, 5);
const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m);

afterEach(() => setFormatLocale("en"));

test("English uses a 12-hour clock", () => {
  setFormatLocale("en");
  assert.equal(formatTime(monday), "5:05 PM");
  assert.equal(formatTime(at(0, 30)), "12:30 AM");
  assert.equal(formatTime(at(12)), "12:00 PM");
  assert.equal(formatHour(0), "12 AM");
  assert.equal(formatHour(17), "5 PM");
});

test("Spanish and Catalan use a 24-hour clock", () => {
  for (const lang of ["es", "ca"] as const) {
    setFormatLocale(lang);
    assert.equal(formatTime(monday), "17:05");
    assert.equal(formatTime(at(0, 30)), "0:30");
    assert.equal(formatTime(at(9, 5)), "9:05");
    assert.equal(formatHour(17), "17:00");
  }
});

test("weekday and month names follow the language", () => {
  const names = (lang: "en" | "es" | "ca") => {
    setFormatLocale(lang);
    return [formatDate(monday, { weekday: "long" }), formatDate(monday, { month: "long" })];
  };
  assert.deepEqual(names("en"), ["Monday", "December"]);
  assert.deepEqual(names("es"), ["lunes", "diciembre"]);
  assert.deepEqual(names("ca"), ["dilluns", "desembre"]);
});

test("date and time are joined as before in English", () => {
  setFormatLocale("en");
  assert.equal(formatDateTime(monday, { month: "short", day: "numeric" }), "Dec 21, 5:05 PM");
  assert.equal(formatDateTime(monday, { weekday: "short" }), "Mon 5:05 PM");
});

test("the device's region is kept only when it matches the language", () => {
  setFormatLocale("en", ["en-GB"]);
  assert.equal(formatDate(monday, { month: "short", day: "numeric" }), "21 Dec");
  setFormatLocale("en", ["es-ES"]);
  assert.equal(formatDate(monday, { month: "short", day: "numeric" }), "Dec 21");
});

test("weekday initials are a single letter in every language", () => {
  const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 21 + i));
  const initials = (lang: "en" | "es" | "ca") => {
    setFormatLocale(lang);
    return week.map(formatWeekdayInitial).join("");
  };
  assert.equal(initials("en"), "MTWTFSS");
  assert.equal(initials("es"), "LMXJVSD");
  assert.equal(initials("ca"), "LTCJVSG");
});

test("Spanish and Catalan time articles use singular for 1:xx and plural for other hours", () => {
  setFormatLocale("en");
  assert.equal(formatTimeWithArticle(at(1, 0)), "1:00 AM");
  assert.equal(formatHourWithArticle(1), "1 AM");
  assert.equal(formatClockWithArticle("01:00"), "01:00");

  setFormatLocale("es");
  assert.equal(formatTimeWithArticle(at(1, 0)), "la 1:00");
  assert.equal(formatTimeWithArticle(at(1, 30)), "la 1:30");
  assert.equal(formatHourWithArticle(1), "la 1:00");
  assert.equal(formatClockWithArticle("01:00"), "la 01:00");
  assert.equal(formatTimeWithArticle(at(0, 0)), "las 0:00");
  assert.equal(formatTimeWithArticle(at(13, 0)), "las 13:00");
  assert.equal(formatHourWithArticle(17), "las 17:00");
  assert.equal(formatClockWithArticle("09:00"), "las 09:00");

  setFormatLocale("ca");
  assert.equal(formatTimeWithArticle(at(1, 0)), "la 1:00");
  assert.equal(formatTimeWithArticle(at(1, 30)), "la 1:30");
  assert.equal(formatHourWithArticle(1), "la 1:00");
  assert.equal(formatClockWithArticle("01:00"), "la 01:00");
  assert.equal(formatTimeWithArticle(at(0, 0)), "les 0:00");
  assert.equal(formatTimeWithArticle(at(13, 0)), "les 13:00");
  assert.equal(formatHourWithArticle(17), "les 17:00");
  assert.equal(formatClockWithArticle("09:00"), "les 09:00");
});
