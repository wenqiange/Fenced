import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseTaskInput, type DateLocale } from "../parser";

const THURSDAY = new Date(2026, 1, 12, 10, 0);
const MONDAY = new Date(2026, 1, 16, 10, 0);

/** Local "month-day hour:minute", so the assertions hold in any time zone. */
function due(date: Date | null): string | null {
  return date && `${date.getMonth() + 1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Checks title and due date under every app language: the setting must never stop a phrase from parsing. */
function expectDue(input: string, title: string, expected: string | null, ref = THURSDAY) {
  for (const locale of ["en", "es", "ca"] as DateLocale[]) {
    const res = parseTaskInput(input, ref, locale);
    assert.deepEqual([res.title, due(res.dueAt)], [title, expected], `"${input}" in ${locale}`);
  }
}

describe("@fenced/nlp - Spanish, Catalan and English dates", () => {
  it("parses today and tomorrow", () => {
    expectDue("comprar pan hoy", "comprar pan", "2-12 10:00");
    expectDue("comprar pa avui", "comprar pa", "2-12 10:00");
    expectDue("comprar pan mañana", "comprar pan", "2-13 10:00");
    expectDue("comprar pa demà", "comprar pa", "2-13 10:00");
    expectDue("buy bread tomorrow", "buy bread", "2-13 10:00");
  });

  it("parses the day after tomorrow", () => {
    expectDue("llamar a Ana pasado mañana", "llamar a Ana", "2-14 10:00");
    expectDue("trucar a l'Anna passat demà", "trucar a l'Anna", "2-14 10:00");
    expectDue("trucar a l'Anna demà passat", "trucar a l'Anna", "2-14 10:00");
    expectDue("call Ana the day after tomorrow", "call Ana", "2-14 10:00");
  });

  it("strips a capitalized date, as phone keyboards write the first word", () => {
    expectDue("Pasado mañana llamar", "llamar", "2-14 10:00");
    expectDue("Demà trucar", "trucar", "2-13 10:00");
    expectDue("Tomorrow submit PR", "submit PR", "2-13 10:00");
  });

  it("parses a weekday as its next occurrence", () => {
    expectDue("dentista el lunes", "dentista", "2-16 10:00");
    expectDue("dentista para el miércoles", "dentista", "2-18 10:00");
    expectDue("dentista dilluns", "dentista", "2-16 10:00");
    expectDue("informe per dimecres", "informe", "2-18 10:00");
    expectDue("dentist on monday", "dentist", "2-16 10:00");
  });

  it("reads a weekday named on that same weekday as next week's", () => {
    expectDue("dentista el lunes", "dentista", "2-23 10:00", MONDAY);
    expectDue("dentista dilluns", "dentista", "2-23 10:00", MONDAY);
    expectDue("dentist on monday", "dentist", "2-23 10:00", MONDAY);
    expectDue("dentista el martes", "dentista", "2-17 10:00", MONDAY);
  });

  it("parses relative days", () => {
    expectDue("entregar en 2 días", "entregar", "2-14 10:00");
    expectDue("lliurar en 2 dies", "lliurar", "2-14 10:00");
    expectDue("lliurar d'aquí a tres dies", "lliurar", "2-15 10:00");
    expectDue("entregar en 1 día", "entregar", "2-13 10:00");
    expectDue("submit in 2 days", "submit", "2-14 10:00");
    expectDue("leer el libro en un día", "leer el libro en un día", null);
  });

  it("parses months by their full names", () => {
    expectDue("pagar el 15 de agosto", "pagar", "8-15 0:00");
    expectDue("pagar el 15 de diciembre", "pagar", "12-15 0:00");
    expectDue("pagar el 3 de març", "pagar", "3-3 0:00");
    expectDue("pagar el 3 d'abril", "pagar", "4-3 0:00");
    expectDue("pay on 3 september", "pay", "9-3 0:00");
  });

  it("does not take the morning for tomorrow", () => {
    expectDue("meditar cada mañana", "meditar cada mañana", null);
    expectDue("correr por la mañana", "correr por la mañana", null);
  });
});

describe("@fenced/nlp - Language resolution", () => {
  const parse = (input: string, locale: DateLocale) => {
    const res = parseTaskInput(input, THURSDAY, locale);
    return [res.title, due(res.dueAt)];
  };

  it("tries the app language's words before the others", () => {
    assert.deepEqual(parse("ver Today Show mañana", "es"), ["ver Today Show", "2-13 10:00"]);
    assert.deepEqual(parse("veure Today Show demà", "ca"), ["veure Today Show", "2-13 10:00"]);
    assert.deepEqual(parse("read Hoy magazine tomorrow", "en"), ["read Hoy magazine", "2-13 10:00"]);
  });

  it("falls back from Catalan to Spanish before English, and from Spanish to Catalan", () => {
    assert.deepEqual(parse("Today Show mañana", "ca"), ["Today Show", "2-13 10:00"]);
    assert.deepEqual(parse("Today Show demà", "es"), ["Today Show", "2-13 10:00"]);
  });

  it("reads a numeric end date in the app language's order", () => {
    const until = (locale: DateLocale) => parseTaskInput("yoga cada semana hasta 3/11", THURSDAY, locale).recurrence?.until;
    assert.equal(until("es")?.getMonth(), 10);
    assert.equal(until("en")?.getMonth(), 2);
  });

  it("consumes the whole Catalan end date", () => {
    const res = parseTaskInput("nedar cada setmana fins al 3 de juny", THURSDAY, "ca");
    assert.equal(res.title, "nedar");
    assert.equal(res.dueAt, null);
    assert.equal(res.recurrence?.until?.getMonth(), 5);
  });
});
