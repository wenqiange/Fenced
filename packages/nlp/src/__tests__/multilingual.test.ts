import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeRrule } from "../describe";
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
    expectDue("comprar pan hoy", "comprar pan", "2-12 23:59");
    expectDue("comprar pa avui", "comprar pa", "2-12 23:59");
    expectDue("comprar pan mañana", "comprar pan", "2-13 23:59");
    expectDue("comprar pa demà", "comprar pa", "2-13 23:59");
    expectDue("buy bread tomorrow", "buy bread", "2-13 23:59");
  });

  it("parses the day after tomorrow", () => {
    expectDue("llamar a Ana pasado mañana", "llamar a Ana", "2-14 23:59");
    expectDue("trucar a l'Anna passat demà", "trucar a l'Anna", "2-14 23:59");
    expectDue("trucar a l'Anna demà passat", "trucar a l'Anna", "2-14 23:59");
    expectDue("call Ana the day after tomorrow", "call Ana", "2-14 23:59");
  });

  it("strips a capitalized date, as phone keyboards write the first word", () => {
    expectDue("Pasado mañana llamar", "llamar", "2-14 23:59");
    expectDue("Demà trucar", "trucar", "2-13 23:59");
    expectDue("Tomorrow submit PR", "submit PR", "2-13 23:59");
  });

  it("parses a weekday as its next occurrence", () => {
    expectDue("dentista el lunes", "dentista", "2-16 23:59");
    expectDue("dentista para el miércoles", "dentista", "2-18 23:59");
    expectDue("dentista dilluns", "dentista", "2-16 23:59");
    expectDue("informe per dimecres", "informe", "2-18 23:59");
    expectDue("dentist on monday", "dentist", "2-16 23:59");
  });

  it("reads a weekday named on that same weekday as next week's", () => {
    expectDue("dentista el lunes", "dentista", "2-23 23:59", MONDAY);
    expectDue("dentista dilluns", "dentista", "2-23 23:59", MONDAY);
    expectDue("dentist on monday", "dentist", "2-23 23:59", MONDAY);
    expectDue("dentista el martes", "dentista", "2-17 23:59", MONDAY);
  });

  it("parses relative days", () => {
    expectDue("entregar en 2 días", "entregar", "2-14 23:59");
    expectDue("lliurar en 2 dies", "lliurar", "2-14 23:59");
    expectDue("lliurar d'aquí a tres dies", "lliurar", "2-15 23:59");
    expectDue("entregar en 1 día", "entregar", "2-13 23:59");
    expectDue("submit in 2 days", "submit", "2-14 23:59");
    expectDue("leer el libro en un día", "leer el libro en un día", null);
  });

  it("parses months by their full names", () => {
    expectDue("pagar el 15 de agosto", "pagar", "8-15 23:59");
    expectDue("pagar el 15 de diciembre", "pagar", "12-15 23:59");
    expectDue("pagar el 3 de març", "pagar", "3-3 23:59");
    expectDue("pagar el 3 d'abril", "pagar", "4-3 23:59");
    expectDue("pay on 3 september", "pay", "9-3 23:59");
  });

  it("reads yesterday, a weekday next to its date, tonight and hours from now", () => {
    expectDue("pagar ayer", "pagar", "2-11 23:59");
    expectDue("pagar ahir", "pagar", "2-11 23:59");
    expectDue("pay yesterday", "pay", "2-11 23:59");
    expectDue("dentista lunes 28/12", "dentista", "12-28 23:59");
    expectDue("dentista el lunes 28 de diciembre a las 17", "dentista", "12-28 17:00");
    expectDue("cenar esta noche", "cenar", "2-12 21:00");
    expectDue("sopar aquesta nit a les 10", "sopar", "2-12 22:00");
    expectDue("call Ana in 2 hours", "call Ana", "2-12 12:00");
    expectDue("llamar en 30 minutos", "llamar", "2-12 10:30");
    expectDue("trucar d'aquí a dues hores", "trucar", "2-12 12:00");
  });

  it("keeps today's own date in this year", () => {
    assert.equal(parseTaskInput("pagar 12/2", THURSDAY, "es").dueAt?.getFullYear(), 2026);
  });

  it("starts a series on its next occurrence", () => {
    expectDue("yoga cada lunes 10:00", "yoga", "2-16 10:00");
    expectDue("yoga cada jueves 18:00", "yoga", "2-12 18:00");
    expectDue("yoga cada jueves 9:00", "yoga", "2-19 9:00");
    expectDue("regar cada día 9:00", "regar", "2-13 9:00");
    expectDue("retro every 2 weeks on monday 10:00", "retro", "2-16 10:00");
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
    assert.deepEqual(parse("ver Today Show mañana", "es"), ["ver Today Show", "2-13 23:59"]);
    assert.deepEqual(parse("veure Today Show demà", "ca"), ["veure Today Show", "2-13 23:59"]);
    assert.deepEqual(parse("read Hoy magazine tomorrow", "en"), ["read Hoy magazine", "2-13 23:59"]);
  });

  it("falls back from Catalan to Spanish before English, and from Spanish to Catalan", () => {
    assert.deepEqual(parse("Today Show mañana", "ca"), ["Today Show", "2-13 23:59"]);
    assert.deepEqual(parse("Today Show demà", "es"), ["Today Show", "2-13 23:59"]);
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

describe("@fenced/nlp - Spanish, Catalan and English times", () => {
  it("parses an explicit hour without asking which half of the day it is", () => {
    expectDue("estudiar a las 17", "estudiar", "2-12 17:00");
    expectDue("estudiar a les 17", "estudiar", "2-12 17:00");
    expectDue("estudiar a las 17:30", "estudiar", "2-12 17:30");
    expectDue("study at 17", "study", "2-12 17:00");
    assert.deepEqual(parseTaskInput("estudiar a las 17", THURSDAY, "es").ambiguities, []);
  });

  it("combines a date with a time", () => {
    expectDue("dentista el lunes a las 17", "dentista", "2-16 17:00");
    expectDue("dentista dilluns a les 17", "dentista", "2-16 17:00");
    expectDue("dentista pasado mañana a las 9:15", "dentista", "2-14 9:15");
  });

  it("reads the spoken half of the day, not as tomorrow", () => {
    expectDue("correr a las 9 de la mañana", "correr", "2-12 9:00");
    expectDue("cenar a las 9 de la noche", "cenar", "2-12 21:00");
    expectDue("sopar a les 9:30 del vespre", "sopar", "2-12 21:30");
    expectDue("córrer a les 5 del matí", "córrer", "2-12 5:00");
    expectDue("volver a la 1 de la noche", "volver", "2-12 1:00");
    expectDue("volver a las 12 de la noche", "volver", "2-12 0:00");
    assert.deepEqual(parseTaskInput("correr a las 9 de la mañana", THURSDAY, "es").ambiguities, []);
  });

  it("parses bare HH:MM times without a preposition while skipping book/ratio/duration contexts", () => {
    expectDue("reunión 15:00", "reunión", "2-12 15:00");
    expectDue("call Ana 09:30", "call Ana", "2-12 9:30");
    expectDue("dentista demà 9:15", "dentista", "2-13 9:15");
    assert.deepEqual(parseTaskInput("reunión 15:00", THURSDAY, "es").ambiguities, []);

    for (const nonTime of ["read chapter 12:30 pages", "aspect ratio 16:09", "watch clip 04:30 min"]) {
      const res = parseTaskInput(nonTime, THURSDAY, "en");
      assert.equal(res.dueAt, null, nonTime);
      assert.equal(res.title, nonTime, nonTime);
    }
  });

  it("parses time ranges, prepositions and trailing h, and skips scripture references", () => {
    // "15:00-16:30" is one span: the start is the due time, the whole match leaves the title.
    expectDue("clase 15:00-16:30", "clase", "2-12 15:00");
    expectDue("estudi a les 17:30-19:00", "estudi", "2-12 17:30");
    expectDue("study 9:00-10:30", "study", "2-12 9:00");
    // A preposition can introduce the time: "en 22:30" after a distance.
    expectDue("correr 10k en 22:30", "correr 10k", "2-12 22:30");
    expectDue("córrer 5K a les 6:30", "córrer 5K", "2-12 6:30");
    // The trailing h marks a clock time when minutes are present.
    expectDue("reunión 15:00h", "reunión", "2-12 15:00");
    expectDue("a las 15:00h empezar", "empezar", "2-12 15:00");
    // Without minutes the bare h reads as a duration, not a clock time.
    assert.equal(parseTaskInput("estudiar 3h", THURSDAY, "es").dueAt, null);

    // Plural book nouns and scripture references are not clock times.
    for (const nonTime of [
      "read chapters 12:30",
      "ver capítulos 12:30",
      "leer Juan 3:16",
      "read Salmos 23:16",
    ]) {
      const res = parseTaskInput(nonTime, THURSDAY, "es");
      assert.equal(res.dueAt, null, nonTime);
      assert.equal(res.title, nonTime, nonTime);
    }
  });
});

describe("@fenced/nlp - Localized priority flags & app example tasks", () => {
  it("parses Spanish, Catalan, and English priority flags", () => {
    const cases: Array<[string, string, string]> = [
      ["revisar apuntes !alta", "revisar apuntes", "high"],
      ["revisar apuntes !baja", "revisar apuntes", "low"],
      ["revisar apunts !baixa", "revisar apunts", "low"],
      ["revisar apuntes !media", "revisar apuntes", "medium"],
      ["revisar apunts !mitjana", "revisar apunts", "medium"],
      ["entregar informe !urgente", "entregar informe", "urgent"],
      ["lliurar informe !urgent", "lliurar informe", "urgent"],
      ["leer !ninguna", "leer", "none"],
      ["llegir !cap", "llegir", "none"],
      ["submit !high", "submit", "high"],
      ["submit !low", "submit", "low"],
    ];
    for (const [input, title, priority] of cases) {
      const res = parseTaskInput(input, THURSDAY, "es");
      assert.deepEqual([res.title, res.priority], [title, priority], input);
    }
  });

  it("parses every example task shown in the en, es, and ca UI catalogs", () => {
    const esFull = parseTaskInput("redacción mañana 15:00 #uni !alta 45m", THURSDAY, "es");
    assert.equal(esFull.title, "redacción");
    assert.equal(due(esFull.dueAt), "2-13 15:00");
    assert.deepEqual(esFull.tags, ["uni"]);
    assert.equal(esFull.priority, "high");
    assert.equal(esFull.estimateMinutes, 45);
    assert.equal(esFull.isAmbiguous, false);

    const caFull = parseTaskInput("redacció demà 15:00 #uni !alta 45m", THURSDAY, "ca");
    assert.equal(caFull.title, "redacció");
    assert.equal(due(caFull.dueAt), "2-13 15:00");
    assert.deepEqual(caFull.tags, ["uni"]);
    assert.equal(caFull.priority, "high");
    assert.equal(caFull.estimateMinutes, 45);
    assert.equal(caFull.isAmbiguous, false);

    const esShort = parseTaskInput("redacción mañana 15:00 45m", THURSDAY, "es");
    assert.equal(esShort.title, "redacción");
    assert.equal(due(esShort.dueAt), "2-13 15:00");
    assert.equal(esShort.estimateMinutes, 45);
    assert.equal(esShort.isAmbiguous, false);

    const caShort = parseTaskInput("redacció demà 15:00 45m", THURSDAY, "ca");
    assert.equal(caShort.title, "redacció");
    assert.equal(due(caShort.dueAt), "2-13 15:00");
    assert.equal(caShort.estimateMinutes, 45);
    assert.equal(caShort.isAmbiguous, false);

    const enFull = parseTaskInput("essay tomorrow 3pm #uni !high 45m", THURSDAY, "en");
    assert.equal(enFull.title, "essay");
    assert.equal(due(enFull.dueAt), "2-13 15:00");
    assert.deepEqual(enFull.tags, ["uni"]);
    assert.equal(enFull.priority, "high");
    assert.equal(enFull.estimateMinutes, 45);
    assert.equal(enFull.isAmbiguous, false);
  });
});

describe("@fenced/nlp - Spanish, Catalan and English recurrence", () => {
  const rules: Array<[string, string, string]> = [
    ["yoga cada martes", "yoga", "FREQ=WEEKLY;BYDAY=TU"],
    ["yoga cada dilluns", "yoga", "FREQ=WEEKLY;BYDAY=MO"],
    ["yoga todos los lunes", "yoga", "FREQ=WEEKLY;BYDAY=MO"],
    ["yoga tots els dilluns", "yoga", "FREQ=WEEKLY;BYDAY=MO"],
    ["yoga cada martes y jueves", "yoga", "FREQ=WEEKLY;BYDAY=TU,TH"],
    ["yoga cada dimarts i dijous", "yoga", "FREQ=WEEKLY;BYDAY=TU,TH"],
    ["yoga every tuesday", "yoga", "FREQ=WEEKLY;BYDAY=TU"],
    ["regar cada día", "regar", "FREQ=DAILY"],
    ["regar todos los días", "regar", "FREQ=DAILY"],
    ["regar tots els dies", "regar", "FREQ=DAILY"],
    ["correr cada fin de semana", "correr", "FREQ=WEEKLY;BYDAY=SA,SU"],
    ["córrer cada cap de setmana", "córrer", "FREQ=WEEKLY;BYDAY=SA,SU"],
    ["fichar todos los días laborables", "fichar", "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
    ["pagar el 1 de cada mes", "pagar", "FREQ=MONTHLY;BYMONTHDAY=1"],
    ["pagar el día 1 y 15 de cada mes", "pagar", "FREQ=MONTHLY;BYMONTHDAY=1,15"],
    ["pagar l'últim dia del mes", "pagar", "FREQ=MONTHLY;BYMONTHDAY=-1"],
    ["nedar cada setmana durant 6 setmanes", "nedar", "FREQ=WEEKLY;COUNT=6"],
  ];

  it("parses the same rule whatever the app language", () => {
    for (const [input, title, rrule] of rules) {
      for (const locale of ["en", "es", "ca"] as DateLocale[]) {
        const res = parseTaskInput(input, THURSDAY, locale);
        assert.deepEqual([res.title, res.rrule, res.dueAt], [title, rrule, null], `"${input}" in ${locale}`);
      }
    }
  });

  it("does not turn a date in one particular month into a series", () => {
    for (const input of ["reunión el 15 del mes que viene", "reunió el 15 del mes vinent", "informe el 15 del mes de agosto"]) {
      assert.equal(parseTaskInput(input, THURSDAY, "es").rrule, null, input);
    }
  });

  it("describes a parsed rule in the app language, not the typed one", () => {
    const { rrule } = parseTaskInput("yoga cada martes", THURSDAY, "en");
    assert.equal(describeRrule(rrule, "en"), "Every Tue");
    assert.equal(describeRrule(rrule, "es"), "Cada martes");
    assert.equal(describeRrule(rrule, "ca"), "Cada dimarts");
  });
});

describe("@fenced/nlp - Estimates next to accented words", () => {
  it("does not read the start of an accented word as hours or minutes", () => {
    for (const input of ["leer 2 hábitos", "comprar 2 más", "arreglar 2 mòbils"]) {
      const res = parseTaskInput(input, THURSDAY, "es");
      assert.deepEqual([res.title, res.estimateMinutes], [input, null]);
    }
    assert.equal(parseTaskInput("leer 1h 30m", THURSDAY, "es").estimateMinutes, 90);
    assert.equal(parseTaskInput("read 45m", THURSDAY, "en").estimateMinutes, 45);
  });
});

describe("@fenced/nlp - Localized clarification messages", () => {
  it("localizes meridiem clarification and uses 24h options in es/ca", () => {
    const en = parseTaskInput("Journal at 9", THURSDAY, "en").ambiguities.find((a) => a.kind === "meridiem");
    const es = parseTaskInput("Estudiar a las 9", THURSDAY, "es").ambiguities.find((a) => a.kind === "meridiem");
    const ca = parseTaskInput("Estudiar a les 9", THURSDAY, "ca").ambiguities.find((a) => a.kind === "meridiem");

    assert.ok(en && es && ca);
    assert.match(en.message, /morning or evening/i);
    assert.deepEqual(en.options, ["9:00 AM", "9:00 PM"]);

    assert.match(es.message, /mañana|tarde\/noche/i);
    assert.deepEqual(es.options, ["09:00", "21:00"]);

    assert.match(ca.message, /matí|tarda\/vespre/i);
    assert.deepEqual(ca.options, ["09:00", "21:00"]);
  });

  it("localizes empty-title clarification across en, es, and ca", () => {
    const en = parseTaskInput("tomorrow", THURSDAY, "en").ambiguities.find((a) => a.kind === "empty-title");
    const es = parseTaskInput("mañana", THURSDAY, "es").ambiguities.find((a) => a.kind === "empty-title");
    const ca = parseTaskInput("demà", THURSDAY, "ca").ambiguities.find((a) => a.kind === "empty-title");

    assert.ok(en && es && ca);
    assert.match(en.message, /What should the task be called/i);
    assert.match(es.message, /Cómo debería llamarse la tarea/i);
    assert.match(ca.message, /Com s'hauria de dir la tasca/i);
  });

  it("localizes dangling-temporal clarification across en, es, and ca", () => {
    const en = parseTaskInput("Send invoice on", THURSDAY, "en").ambiguities.find((a) => a.kind === "dangling-temporal");
    const es = parseTaskInput("Send invoice on", THURSDAY, "es").ambiguities.find((a) => a.kind === "dangling-temporal");
    const ca = parseTaskInput("Send invoice on", THURSDAY, "ca").ambiguities.find((a) => a.kind === "dangling-temporal");

    assert.ok(en && es && ca);
    assert.match(en.message, /start of a date/i);
    assert.match(es.message, /inicio de una fecha/i);
    assert.match(ca.message, /inici d'una data/i);
  });

  it("localizes recurrence-end clarification and formatted date across en, es, and ca", () => {
    const en = parseTaskInput("Swim every week until June", THURSDAY, "en").ambiguities.find((a) => a.kind === "recurrence-end");
    const es = parseTaskInput("Nadar cada semana hasta junio", THURSDAY, "es").ambiguities.find((a) => a.kind === "recurrence-end");
    const ca = parseTaskInput("Nedar cada setmana fins al juny", THURSDAY, "ca").ambiguities.find((a) => a.kind === "recurrence-end");

    assert.ok(en && es && ca);
    assert.match(en.message, /has no day.*June 30, 2026/i);
    assert.match(es.message, /no indica un día.*junio/i);
    assert.match(ca.message, /no indica un dia.*juny/i);
  });
});
