import {
  addDays,
  lastDayOfMonth,
  nextDay,
  nextMonday,
  setHours,
  setMinutes,
  startOfDay,
  parse,
  type Day,
} from "date-fns";

/** A language the parser reads. Also decides whether `3/11` is d/m (es, ca) or m/d (en). */
export type DateLocale = "en" | "es" | "ca";

/**
 * Resolution order for date words. The caller passes the app's language setting
 * ("Auto" already resolved to the device language); its words are tried first,
 * then the other languages', so "el lunes" still parses in an English UI while
 * "ver Today Show mañana" means mañana in a Spanish one. Spanish and Catalan
 * fall back to each other before English because their speakers mix the two.
 *
 * Only date words need an order. Times, "in N days" and recurrence share one
 * vocabulary: their trigger words do not collide between languages, and a
 * single set also reads mixed phrases such as "cada monday".
 */
const LANGUAGE_CHAIN: Record<DateLocale, readonly DateLocale[]> = {
  en: ["en", "es", "ca"],
  es: ["es", "ca", "en"],
  ca: ["ca", "es", "en"],
};

const TIME_12H_RE = /\b(?:(?:at|a\s+las?|a\s+les?|@)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i;
// The spoken am/pm: "a las 9 de la mañana", "a les 9:30 del vespre".
const TIME_DAYPART_RE =
  /\ba\s+l[ae]s?\s+(\d{1,2})(?::([0-5]\d))?\s*h?\s+(?:de\s+la|del)\s+(mañana|madrugada|tarde|noche|matí|matinada|tarda|vespre|nit)(?![\p{L}\p{N}])/iu;
const TIME_24H_RE = /\b(?:at|en|a\s+las?|a\s+les?|@)\s+([01]?\d|2[0-3]):([0-5]\d)\b/i;
// "15:00-16:30" (hyphen, en dash or em dash, preposition optional) is one time
// range: the start is the due time and the whole span leaves the title.
const TIME_RANGE_24H_RE =
  /\b(?:(?:at|en|a\s+las?|a\s+les?|@)\s+)?([01]?\d|2[0-3]):([0-5]\d)\s*[-–—]\s*([01]?\d|2[0-3]):([0-5]\d)(?![\p{L}\p{N}])/iu;
const TIME_BARE_24H_RE = /(?<![\p{L}\p{N}:])([01]?\d|2[0-3]):([0-5]\d)(?![\p{L}\p{N}:])/gu;
// Bare HH:MM is a clock time unless framed by book/ratio/duration nouns
// (e.g. "read chapter 12:30 pages", "aspect ratio 16:09", "read Juan 3:16").
const NON_TIME_PREFIX_RE =
  /\b(?:chapters?|ch\.?|cap[íi]tulos?|cap[íi]tols?|sections?|seccions?|secciones?|verses?|vers[íi]culos?|versicles?|pages?|p[áa]ginas?|p[àa]gines?|ratios?|scales?|escalas?|parts?|partes?|episodes?|episodios?|episodis?|ep\.?|vol\.?|v\.|pp?\.?|juan|joan|mateo|mateu|marcos|marc|lucas|lluc|salmo|salmos|salmes|g[ée]nesis|g[èe]nesi|[ée]xodo|exodo|[èé]xode)\s+$/iu;
const NON_TIME_SUFFIX_RE =
  /^\s+(?:pages?|p[áa]ginas?|p[àa]gines?|lines?|l[íi]neas?|l[íi]nies?|verses?|min(?:ute)?s?|minutos?|minuts?|sec(?:ond)?s?|segundos?|segons?|pts?|points?|puntos?|punts?)(?![\p{L}\p{N}])/iu;
const TIME_HOUR_H_RE = /\b(?:at|a\s+las?|a\s+les?|@)\s*(\d{1,2})(?::([0-5]\d))?\s*h\b/i;
// "reunión 15:00h": a bare hour with minutes and the trailing h is a clock time.
// Without minutes ("estudiar 3h") it reads as a duration, so it stays out.
const TIME_BARE_HOUR_H_RE = /\b(\d{1,2}):([0-5]\d)\s*h\b(?![\p{L}])/iu;
const TIME_BARE_HOUR_RE = /\b(?:at|a\s+las?|a\s+les?|@)\s+(\d{1,2})\b(?!\s*[:.]\d)/i;

interface DateWords {
  yesterday: RegExp;
  today: RegExp;
  tomorrow: RegExp;
  dayAfterTomorrow: RegExp;
  nextWeek: RegExp;
  /** Monday first. */
  days: RegExp[];
  monthDay: RegExp;
  dayMonth: RegExp;
  month: RegExp;
}

// `\b` is ASCII-only: it would see a word end inside "març" and none after "demà".
const WORD_START = "(?<![\\p{L}\\p{N}])";
const WORD_END = "(?![\\p{L}\\p{N}])";

function word(pattern: string): RegExp {
  return new RegExp(`${WORD_START}(?:${pattern})${WORD_END}`, "iu");
}

function dateWords(w: {
  yesterday: string;
  today: string;
  tomorrow: string;
  dayAfterTomorrow: string;
  nextWeek: string;
  days: string[];
  months: string;
}): DateWords {
  return {
    yesterday: word(w.yesterday),
    today: word(w.today),
    tomorrow: word(w.tomorrow),
    dayAfterTomorrow: word(w.dayAfterTomorrow),
    nextWeek: word(w.nextWeek),
    days: w.days.map(word),
    // "jul 30", "july 30"
    monthDay: word(`(${w.months})\\s+(\\d{1,2})`),
    // "30 july", "30 de julio", "30 d'abril"
    dayMonth: word(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+|de\\s+|d['’])?(${w.months})`),
    month: word(`(${w.months})`),
  };
}

const DATE_WORDS: Record<DateLocale, DateWords> = {
  en: dateWords({
    yesterday: "yesterday",
    today: "today",
    tomorrow: "tomorrow",
    dayAfterTomorrow: "(?:the\\s+)?day\\s+after\\s+tomorrow",
    nextWeek: "next\\s+week",
    days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
    months:
      "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?",
  }),
  es: dateWords({
    yesterday: "ayer",
    today: "hoy",
    // "la mañana", "cada mañana" and "esta mañana" are the morning, not tomorrow.
    tomorrow: "(?<!\\b(?:la|cada|esta)\\s+)ma[ñn]ana",
    dayAfterTomorrow: "pasado\\s+ma[ñn]ana",
    nextWeek: "la\\s+pr[óo]xima\\s+semana|la\\s+semana\\s+que\\s+viene",
    days: ["lunes", "martes", "mi[ée]rcoles", "jueves", "viernes", "s[áa]bado", "domingo"],
    // Full names only, here and in Catalan: "set", "des" and "gen" are too easily other words.
    months: "enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre",
  }),
  ca: dateWords({
    yesterday: "ahir",
    today: "avui",
    tomorrow: "dem[àa]",
    dayAfterTomorrow: "passat\\s+dem[àa]|dem[àa]\\s+passat",
    nextWeek: "la\\s+propera\\s+setmana|la\\s+setmana\\s+que\\s+ve",
    days: ["dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte", "diumenge"],
    months: "gener|febrer|març|abril|maig|juny|juliol|agost|setembre|octubre|novembre|desembre",
  }),
};

const MONTH_INDEX: Record<string, number> = {
  // English
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
  // Spanish & Catalan
  enero: 0, gener: 0,
  febrero: 1, febrer: 1,
  marzo: 2, març: 2,
  abril: 3,
  mayo: 4, maig: 4,
  junio: 5, juny: 5,
  julio: 6, juliol: 6,
  agosto: 7, agost: 7,
  septiembre: 8, setiembre: 8, setembre: 8,
  octubre: 9,
  noviembre: 10, novembre: 10,
  diciembre: 11, desembre: 11,
};

const COUNT_WORDS: Record<string, number> = {
  one: 1, un: 1, uno: 1, una: 1,
  two: 2, dos: 2,
  three: 3, tres: 3,
  four: 4, cuatro: 4, quatre: 4,
  five: 5, cinco: 5, cinc: 5,
  six: 6, seis: 6, sis: 6,
  seven: 7, siete: 7, set: 7,
  eight: 8, ocho: 8, vuit: 8,
  nine: 9, nueve: 9, nou: 9,
  ten: 10, diez: 10, deu: 10,
};

// Singular units only after a digit: "read it in one day" is a duration, not a date.
const IN_DAYS_RE = word(
  `(?:in|en|dentro\\s+de|de\\s+aquí|d['’]aquí(?:\\s+a)?)\\s+(?:(\\d{1,4}|${Object.keys(COUNT_WORDS).join("|")})\\s+(?:days|d[íi]as|dies)|(1)\\s+(?:day|d[íi]a))`,
);

// "in 2 hours", "en 30 minutos", "d'aquí a dues hores". Like IN_DAYS_RE, digits or plural words only.
const IN_TIME_RE = word(
  `(?:in|en|dentro\\s+de|de\\s+aquí\\s+a|d['’]aquí(?:\\s+a)?)\\s+(\\d{1,3}|dues|${Object.keys(COUNT_WORDS).join("|")})\\s*(?:(hours|horas|hores|h)|(minutes|minutos|minuts|mins?))`,
);
const ONE_HOUR_RE = word("(?:in|en|dentro\\s+de)\\s+1\\s+(?:hour|hora)");
const TONIGHT_RE = word("tonight|esta\\s+noche|aquesta\\s+nit|this\\s+evening|aquest\\s+vespre");

/** An instant relative to now: "in 2 hours". */
export function extractRelativeTime(input: string, ref: Date): { date: Date; match: string } | null {
  const one = ONE_HOUR_RE.exec(input);
  if (one) return { date: new Date(ref.getTime() + 3_600_000), match: one[0] };
  const m = IN_TIME_RE.exec(input);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const count = raw === "dues" ? 2 : (COUNT_WORDS[raw] ?? parseInt(raw, 10));
  return { date: new Date(ref.getTime() + count * (m[2] ? 3_600_000 : 60_000)), match: m[0] };
}

export function extractTonight(input: string): string | null {
  return TONIGHT_RE.exec(input)?.[0] ?? null;
}

/**
 * A due date typed without an hour is stored as the last minute of its day, so
 * "due today" is not overdue at once. `isDateOnly` lets the UI leave the hour out.
 * shortcut: a real 23:59 deadline also shows no hour, add a date-only column if that matters.
 */
export function endOfDueDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 0, 0);
  return d;
}

export function isDateOnly(date: Date | string): boolean {
  const d = new Date(date);
  return d.getHours() === 23 && d.getMinutes() === 59;
}

export interface ExtractedTime {
  hours: number;
  minutes: number;
  match: string;
  /** True when the input gave a bare hour and we picked a half of the day for it. */
  meridiemAssumed: boolean;
}

export interface ExtractedDate {
  date: Date;
  match: string;
  /** True when the input named a month with no day, so the date covers a whole month. */
  monthOnly: boolean;
}

export function applyTime(date: Date, hours: number, minutes: number): Date {
  return setMinutes(setHours(date, hours), minutes);
}

export function extractTime(input: string): ExtractedTime | null {
  const m12 = TIME_12H_RE.exec(input);
  if (m12) {
    let hours = parseInt(m12[1], 10);
    const minutes = m12[2] ? parseInt(m12[2], 10) : 0;
    const period = m12[3].toLowerCase();
    if (period === "pm" && hours !== 12) hours += 12;
    if (period === "am" && hours === 12) hours = 0;
    return { hours, minutes, match: m12[0], meridiemAssumed: false };
  }

  const spoken = TIME_DAYPART_RE.exec(input);
  if (spoken && parseInt(spoken[1], 10) <= 23) {
    let hours = parseInt(spoken[1], 10);
    const part = spoken[3].toLowerCase();
    const night = part === "noche" || part === "nit";
    // Night runs past midnight: "las 9 de la noche" is 21:00 but "la 1 de la noche" is 01:00.
    if (hours < 12 && (/^(?:tard|vespre)/.test(part) || (night && hours >= 6))) hours += 12;
    else if (hours === 12 && (night || part === "madrugada" || part === "matinada")) hours = 0;
    return { hours, minutes: spoken[2] ? parseInt(spoken[2], 10) : 0, match: spoken[0], meridiemAssumed: false };
  }

  const range = TIME_RANGE_24H_RE.exec(input);
  if (range) {
    return {
      hours: parseInt(range[1], 10),
      minutes: parseInt(range[2], 10),
      match: range[0],
      meridiemAssumed: false,
    };
  }

  const m24 = TIME_24H_RE.exec(input);
  if (m24) {
    return {
      hours: parseInt(m24[1], 10),
      minutes: parseInt(m24[2], 10),
      match: m24[0],
      meridiemAssumed: false,
    };
  }

  const mh = TIME_HOUR_H_RE.exec(input);
  if (mh) {
    const raw = parseInt(mh[1], 10);
    if (raw <= 23) {
      return {
        hours: raw,
        minutes: mh[2] ? parseInt(mh[2], 10) : 0,
        match: mh[0],
        meridiemAssumed: false,
      };
    }
  }

  const bh = TIME_BARE_HOUR_H_RE.exec(input);
  if (bh) {
    const raw = parseInt(bh[1], 10);
    if (raw <= 23) {
      return {
        hours: raw,
        minutes: parseInt(bh[2], 10),
        match: bh[0],
        meridiemAssumed: false,
      };
    }
  }

  const bare24Re = new RegExp(TIME_BARE_24H_RE.source, TIME_BARE_24H_RE.flags);
  let mBare24: RegExpExecArray | null;
  while ((mBare24 = bare24Re.exec(input)) !== null) {
    const before = input.slice(0, mBare24.index);
    const after = input.slice(mBare24.index + mBare24[0].length);
    if (NON_TIME_PREFIX_RE.test(before) || NON_TIME_SUFFIX_RE.test(after)) continue;
    return {
      hours: parseInt(mBare24[1], 10),
      minutes: parseInt(mBare24[2], 10),
      match: mBare24[0],
      meridiemAssumed: false,
    };
  }

  const bare = TIME_BARE_HOUR_RE.exec(input);
  if (bare) {
    const raw = parseInt(bare[1], 10);
    if (raw > 23) return null;
    // 1-6 reads as the afternoon far more often than the small hours.
    const hours = raw >= 1 && raw <= 6 ? raw + 12 : raw;
    return { hours, minutes: 0, match: bare[0], meridiemAssumed: raw <= 12 };
  }

  return null;
}

const DATE_PREPOSITION_RE = /\b(?:on|by|due(?:\s+on)?|before|el|para(?:\s+el)?|hasta(?:\s+el)?|antes\s+del?|per(?:\s+al?)?|pel|fins(?:\s+al?)?|abans\s+del?)\s+$/i;

export function extractDate(input: string, ref: Date, locale: DateLocale = "en"): ExtractedDate | null {
  const hit = findDate(input, ref, locale);
  if (!hit) return null;

  // Absorb a preposition that introduced the date, so "pay rent on 3 September"
  // does not leave a stray "on" in the title.
  const prefix = DATE_PREPOSITION_RE.exec(input.slice(0, hit.index));
  return {
    date: hit.date,
    match: prefix ? `${prefix[0]}${hit.match}` : hit.match,
    monthOnly: hit.monthOnly,
  };
}

type FoundDate = ExtractedDate & { index: number };

function found(m: RegExpExecArray, date: Date, monthOnly = false): FoundDate {
  return { date, match: m[0], monthOnly, index: m.index };
}

function findDate(input: string, ref: Date, locale: DateLocale): FoundDate | null {
  const languages = LANGUAGE_CHAIN[locale].map((language) => DATE_WORDS[language]);
  let m: RegExpExecArray | null;

  for (const words of languages) {
    if ((m = words.yesterday.exec(input))) return found(m, addDays(ref, -1));
    if ((m = words.today.exec(input))) return found(m, ref);
    // Before "tomorrow", which every "day after tomorrow" contains.
    if ((m = words.dayAfterTomorrow.exec(input))) return found(m, addDays(ref, 2));
    if ((m = words.tomorrow.exec(input))) return found(m, addDays(ref, 1));
    if ((m = IN_DAYS_RE.exec(input))) {
      const raw = (m[1] ?? m[2]).toLowerCase();
      return found(m, addDays(ref, COUNT_WORDS[raw] ?? parseInt(raw, 10)));
    }
    if ((m = words.nextWeek.exec(input))) return found(m, nextMonday(ref));
    // A weekday is always the next one strictly after today: on a Monday, "el lunes"
    // is a week away, as "monday" always was. Like "mañana", it never means today,
    // which has its own word ("hoy").
    for (const [i, day] of words.days.entries()) {
      if (!(m = day.exec(input))) continue;
      // "lunes 28/12", "monday, 28 december": the explicit date wins and both leave the title.
      const end = m.index + m[0].length;
      const explicit = findExplicitDate(input.slice(end), ref, locale);
      if (explicit && /^[\s,]*(?:el\s+|on\s+|the\s+)?$/i.test(input.slice(end, end + explicit.index))) {
        return { ...explicit, match: input.slice(m.index, end + explicit.index + explicit.match.length), index: m.index };
      }
      return found(m, nextDay(ref, ((i + 1) % 7) as Day));
    }
  }

  const explicit = findExplicitDate(input, ref, locale);
  if (explicit) return explicit;

  // A bare month name, e.g. "until June" — resolves to the end of that month.
  for (const words of languages) {
    if ((m = words.month.exec(input))) {
      const month = MONTH_INDEX[m[1].toLowerCase()]!;
      let d = new Date(ref.getFullYear(), month, 1);
      if (d < ref) d = new Date(ref.getFullYear() + 1, month, 1);
      return found(m, lastDayOfMonth(d), true);
    }
  }

  return null;
}

/** A date written with its day number: "3 march", "march 3", "3/11", "2026-07-30". */
function findExplicitDate(input: string, ref: Date, locale: DateLocale): FoundDate | null {
  let m: RegExpExecArray | null;
  for (const language of LANGUAGE_CHAIN[locale]) {
    const words = DATE_WORDS[language];
    if ((m = words.monthDay.exec(input))) return found(m, monthDayDate(m[1], parseInt(m[2], 10), ref));
    if ((m = words.dayMonth.exec(input))) return found(m, monthDayDate(m[2], parseInt(m[1], 10), ref));
  }

  // "7/30" (US: month/day) or "30/7" (ES/CA: day/month) depending on locale.
  const slashRe = /\b(\d{1,2})\/(\d{1,2})\b/;
  const slashMatch = slashRe.exec(input);
  if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    // ES/CA read d/m; default (en and anything else) stays m/d for backward compatibility.
    let [month, day] = locale === "es" || locale === "ca" ? [second, first] : [first, second];
    // "28/12" can only be read one way round, whatever the language.
    if (month > 12) [month, day] = [day, month];
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { date: upcoming(month - 1, day, ref), match: slashMatch[0], monthOnly: false, index: slashMatch.index };
    }
  }

  // "2026-07-30"
  const isoRe = /\b(\d{4})-(\d{2})-(\d{2})\b/;
  const isoMatch = isoRe.exec(input);
  if (isoMatch) {
    return {
      date: parse(isoMatch[0], "yyyy-MM-dd", ref),
      match: isoMatch[0],
      monthOnly: false,
      index: isoMatch.index,
    };
  }

  return null;
}

/** This year's date, or next year's once the day is over (today itself is still upcoming). */
function upcoming(month: number, day: number, ref: Date): Date {
  const d = new Date(ref.getFullYear(), month, day);
  if (d < startOfDay(ref)) d.setFullYear(d.getFullYear() + 1);
  return d;
}

function monthDayDate(monthWord: string, day: number, ref: Date): Date {
  return upcoming(MONTH_INDEX[monthWord.toLowerCase()]!, day, ref);
}
