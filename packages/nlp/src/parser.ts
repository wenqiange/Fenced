import { addDays } from "date-fns";
import type { Priority } from "@fenced/core";
import {
  applyTime,
  endOfDueDay,
  extractDate,
  extractRelativeTime,
  extractTime,
  extractTonight,
  type DateLocale,
} from "./datetime";
import { nextOccurrence } from "./next-occurrence";
import { extractRecurrence } from "./recurrence";
import type { Ambiguity, ParsedRecurrence, ParsedTask } from "./types";

export type { DateLocale } from "./datetime";

const TAG_RE = /#([\p{L}\p{N}_-]+)/gu;
const PRIORITY_ALIASES: Record<string, Priority> = {
  none: "none",
  ninguna: "none",
  cap: "none",
  low: "low",
  baja: "low",
  baixa: "low",
  medium: "medium",
  media: "medium",
  mitjana: "medium",
  high: "high",
  alta: "high",
  urgent: "urgent",
  urgente: "urgent",
};
const PRIORITY_RE = new RegExp(
  `!(${Object.keys(PRIORITY_ALIASES).join("|")})(?![\\p{L}\\p{N}_])`,
  "iu",
);
// Not `\b`, which is ASCII-only and would read "2 hábitos" as two hours.
const ESTIMATE_RE = /\b(?:(\d+)\s*h\s*(\d+)\s*m|(\d+)\s*h|(\d+)\s*m)(?![\p{L}\p{N}_])/iu;

const TRAILING_PREPOSITION_RE = /\b(by|on|at|in|until|till|from|before|after|every|each|next)\s*$/i;

const LOCALE_TAG: Record<DateLocale, string> = { en: "en-US", es: "es-ES", ca: "ca-ES" };

interface ClarificationCopy {
  recurrenceEnd: (text: string, day: string) => string;
  meridiem: (text: string) => string;
  emptyTitle: string;
  danglingTemporal: (text: string) => string;
}

const CLARIFICATIONS: Record<DateLocale, ClarificationCopy> = {
  en: {
    recurrenceEnd: (text, day) => `"${text}" has no day. Repeating through ${day} — is that right?`,
    meridiem: (text) => `"${text}" could be morning or evening.`,
    emptyTitle: "This looks like a date, not a task. What should the task be called?",
    danglingTemporal: (text) => `"${text}" looks like the start of a date, but nothing followed it.`,
  },
  es: {
    recurrenceEnd: (text, day) => `«${text}» no indica un día. Se repite hasta el ${day}, ¿es correcto?`,
    meridiem: (text) => `«${text}» puede ser por la mañana o por la tarde/noche.`,
    emptyTitle: "Esto parece una fecha, no una tarea. ¿Cómo debería llamarse la tarea?",
    danglingTemporal: (text) => `«${text}» parece el inicio de una fecha, pero falta el resto.`,
  },
  ca: {
    recurrenceEnd: (text, day) => `«${text}» no indica un dia. Es repeteix fins al ${day}, és correcte?`,
    meridiem: (text) => `«${text}» pot ser al matí o a la tarda/vespre.`,
    emptyTitle: "Això sembla una data, no una tasca. Com s'hauria de dir la tasca?",
    danglingTemporal: (text) => `«${text}» sembla l'inici d'una data, però hi falta la resta.`,
  },
};

function meridiemOptions(hour12: number, locale: DateLocale): string[] {
  if (locale === "en") return [`${hour12}:00 AM`, `${hour12}:00 PM`];
  const pad = (n: number) => String(n).padStart(2, "0");
  const morning = hour12 === 12 ? 0 : hour12;
  const evening = hour12 === 12 ? 12 : hour12 + 12;
  return [`${pad(morning)}:00`, `${pad(evening)}:00`];
}

/**
 * @param locale The app's language. Every supported language is always
 * understood; this one is tried first (see `LANGUAGE_CHAIN`), decides how
 * `3/11` reads (day-first in `"es"`/`"ca"`, month-first in `"en"`), and sets
 * the language of clarification messages.
 */
export function parseTaskInput(input: string, referenceDate?: Date, locale: DateLocale = "en"): ParsedTask {
  const ref = referenceDate ?? new Date();
  const copy = CLARIFICATIONS[locale] ?? CLARIFICATIONS.en;
  let remaining = input;

  const tags: string[] = [];
  let tagMatch: RegExpExecArray | null;
  const tagRe = new RegExp(TAG_RE.source, TAG_RE.flags);
  while ((tagMatch = tagRe.exec(remaining)) !== null) {
    tags.push(tagMatch[1]);
  }
  remaining = remaining.replace(TAG_RE, "");

  let priority: Priority = "none";
  const prioMatch = PRIORITY_RE.exec(remaining);
  if (prioMatch) {
    priority = PRIORITY_ALIASES[prioMatch[1].toLowerCase()] ?? "none";
    remaining = remaining.replace(prioMatch[0], "");
  }

  // Time extraction runs before estimate so "a les 17h" / "at 5pm" is not eaten as an estimate
  let dueAt: Date | null = null;
  const relative = extractRelativeTime(remaining, ref);
  if (relative) {
    dueAt = relative.date;
    remaining = remaining.replace(relative.match, " ");
  }
  const timeResult = relative ? null : extractTime(remaining);
  if (timeResult) {
    remaining = remaining.replace(timeResult.match, " ");
  }
  const tonight = relative ? null : extractTonight(remaining);
  if (tonight) {
    remaining = remaining.replace(tonight, " ");
    dueAt = applyTime(ref, 21, 0);
    if (timeResult?.meridiemAssumed) {
      if (timeResult.hours < 12) timeResult.hours += 12;
      timeResult.meridiemAssumed = false;
    }
  }

  let estimateMinutes: number | null = null;
  const estMatch = ESTIMATE_RE.exec(remaining);
  if (estMatch) {
    if (estMatch[1] !== undefined && estMatch[2] !== undefined) {
      estimateMinutes = parseInt(estMatch[1], 10) * 60 + parseInt(estMatch[2], 10);
    } else if (estMatch[3] !== undefined) {
      estimateMinutes = parseInt(estMatch[3], 10) * 60;
    } else if (estMatch[4] !== undefined) {
      estimateMinutes = parseInt(estMatch[4], 10);
    }
    remaining = remaining.replace(estMatch[0], " ");
  }

  const ambiguities: Ambiguity[] = [];

  // Recurrence runs before the date pass so "every monday" is not eaten as a due date.
  let recurrence: ParsedRecurrence | null = null;
  const recurrenceResult = extractRecurrence(remaining, ref, locale);
  if (recurrenceResult) {
    recurrence = recurrenceResult.recurrence;
    for (const match of recurrenceResult.matches) {
      remaining = remaining.replace(match, " ");
    }
    if (recurrenceResult.monthOnlyUntil) {
      const until = recurrence.until!;
      const rawText = recurrenceResult.monthOnlyUntil.trim();
      ambiguities.push({
        kind: "recurrence-end",
        text: rawText,
        message: copy.recurrenceEnd(rawText, formatDay(until, locale)),
      });
    }
  }

  const dateResult = dueAt ? null : extractDate(remaining, ref, locale);
  if (dateResult) {
    dueAt = endOfDueDay(dateResult.date);
    remaining = remaining.replace(dateResult.match, "");
  }

  if (timeResult) {
    const start = applyTime(dueAt ?? ref, timeResult.hours, timeResult.minutes);
    dueAt = !dueAt && recurrence ? firstOccurrence(recurrence, start, ref) : start;
    if (timeResult.meridiemAssumed) {
      const hour12 = timeResult.hours > 12 ? timeResult.hours - 12 : timeResult.hours;
      const rawText = timeResult.match.trim();
      ambiguities.push({
        kind: "meridiem",
        text: rawText,
        message: copy.meridiem(rawText),
        options: meridiemOptions(hour12, locale),
      });
    }
  }

  const title = remaining.replace(/\s+/g, " ").trim();

  if (title.length === 0) {
    ambiguities.push({
      kind: "empty-title",
      text: input.trim(),
      message: copy.emptyTitle,
    });
  }

  const dangling = findDanglingTemporal(title, { hasDate: dueAt !== null, hasRecurrence: recurrence !== null });
  if (dangling) {
    ambiguities.push({
      kind: "dangling-temporal",
      text: dangling,
      message: copy.danglingTemporal(dangling),
    });
  }

  return {
    title: title || input.trim(),
    dueAt,
    estimateMinutes,
    priority,
    tags,
    rrule: recurrence?.rrule ?? null,
    recurrence,
    ambiguities,
    isAmbiguous: ambiguities.length > 0,
  };
}

/** "every monday 10:00" typed on a Thursday starts next Monday, not today. */
function firstOccurrence(recurrence: ParsedRecurrence, today: Date, ref: Date): Date {
  if (recurrence.byDay.length === 0 && recurrence.byMonthDay.length === 0) {
    return today > ref ? today : addDays(today, 1);
  }
  // The interval counts from the first occurrence, so it plays no part in finding it.
  const rule = recurrence.rrule.replace(/;INTERVAL=\d+/, "");
  const from = addDays(today, today > ref ? -1 : 0);
  return nextOccurrence(rule, from, from) ?? today;
}

/**
 * Flags leftovers that read like an unfinished date, without punishing ordinary
 * words — "check in with Ana" is a fine title, "call Ana on" is not.
 */
function findDanglingTemporal(
  title: string,
  parsed: { hasDate: boolean; hasRecurrence: boolean },
): string | null {
  const trailing = TRAILING_PREPOSITION_RE.exec(title);
  if (trailing) return trailing[1];

  if (!parsed.hasRecurrence) {
    const repeat = /\b(every|each)\b/i.exec(title);
    if (repeat) return repeat[1];
  }

  if (!parsed.hasDate) {
    const relative = /\b(next|last)\s+(\w+)/i.exec(title);
    if (relative) return relative[0];
  }

  return null;
}

function formatDay(date: Date, locale: DateLocale): string {
  return date.toLocaleDateString(LOCALE_TAG[locale] ?? LOCALE_TAG.en, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
