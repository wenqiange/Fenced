import type { DateLocale } from "./datetime";

const DAY_LABELS: Record<string, string> = {
  MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat", SU: "Sun",
};

const UNIT_LABELS: Record<string, string> = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year",
};

const PLAIN_LABELS: Record<string, string> = {
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
};

interface Phrases {
  days: Record<string, string>;
  /** Singular and plural of each frequency's unit. */
  units: Record<string, [string, string]>;
  weekdays: string;
  weekends: string;
  monthDay: (day: number) => string;
  lastDay: string;
  until: string;
  times: string;
}

// Spanish and Catalan share one sentence shape ("cada N unidades: días"), so
// they are tables rather than two more copies of the English branches.
const PHRASES: Record<Exclude<DateLocale, "en">, Phrases> = {
  es: {
    days: { MO: "lunes", TU: "martes", WE: "miércoles", TH: "jueves", FR: "viernes", SA: "sábado", SU: "domingo" },
    units: { DAILY: ["día", "días"], WEEKLY: ["semana", "semanas"], MONTHLY: ["mes", "meses"], YEARLY: ["año", "años"] },
    weekdays: "de lunes a viernes",
    weekends: "los fines de semana",
    monthDay: (day) => `el día ${day}`,
    lastDay: "el último día",
    until: "hasta el",
    times: "veces",
  },
  ca: {
    days: { MO: "dilluns", TU: "dimarts", WE: "dimecres", TH: "dijous", FR: "divendres", SA: "dissabte", SU: "diumenge" },
    units: { DAILY: ["dia", "dies"], WEEKLY: ["setmana", "setmanes"], MONTHLY: ["mes", "mesos"], YEARLY: ["any", "anys"] },
    weekdays: "de dilluns a divendres",
    weekends: "els caps de setmana",
    monthDay: (day) => `el dia ${day}`,
    lastDay: "l'últim dia",
    until: "fins al",
    times: "vegades",
  },
};

function describeInRomance(p: Phrases, freq: string, interval: number, byDay: string[], byMonthDay: string[]): string {
  const [one, many] = p.units[freq]!;
  const every = interval > 1 ? `cada ${interval} ${many}` : `cada ${one}`;
  let text = every;
  if (freq === "WEEKLY" && byDay.length > 0) {
    const group = dayGroup(byDay);
    const days = group ? p[group] : dayCodes(byDay).map((d) => p.days[d] ?? d).join(", ");
    text = interval > 1 ? `${every}: ${days}` : group ? days : `cada ${days}`;
  } else if (freq === "MONTHLY" && byMonthDay.length > 0) {
    text = `${every}, ${byMonthDay.map((d) => (Number(d) === -1 ? p.lastDay : p.monthDay(Number(d)))).join(", ")}`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Turns an RRULE back into a short phrase for chips and task rows,
 * e.g. "Every 2 weeks on Mon, Thu until Jun 30". English unless told otherwise.
 */
export function describeRrule(rrule: string | null | undefined, locale?: DateLocale): string | null {
  if (!rrule) return null;

  const parts = new Map<string, string>();
  for (const chunk of rrule.replace(/^RRULE:/i, "").split(";")) {
    const [key, value] = chunk.split("=");
    if (key && value) parts.set(key.toUpperCase(), value);
  }

  const freq = parts.get("FREQ");
  if (!freq || !UNIT_LABELS[freq]) return null;

  const interval = Number(parts.get("INTERVAL") ?? 1);
  const byDay = parts.get("BYDAY")?.split(",").filter(Boolean) ?? [];
  const byMonthDay = parts.get("BYMONTHDAY")?.split(",").filter(Boolean) ?? [];

  const phrases = locale && locale !== "en" ? PHRASES[locale] : null;
  let text: string;
  if (phrases) {
    text = describeInRomance(phrases, freq, interval, byDay, byMonthDay);
  } else if (freq === "WEEKLY" && byDay.length > 0) {
    const days = describeDays(byDay);
    text = interval > 1 ? `Every ${interval} weeks on ${days}` : `Every ${days}`;
    if (interval === 1 && (days === "weekdays" || days === "weekends")) {
      text = days.charAt(0).toUpperCase() + days.slice(1);
    }
  } else if (freq === "MONTHLY" && byMonthDay.length > 0) {
    const days = byMonthDay.map(describeMonthDay).join(", ");
    text = interval > 1 ? `Every ${interval} months on the ${days}` : `Monthly on the ${days}`;
  } else if (interval > 1) {
    text = `Every ${interval} ${UNIT_LABELS[freq]}s`;
  } else {
    text = PLAIN_LABELS[freq]!;
  }

  const until = parts.get("UNTIL");
  if (until) {
    const date = parseUntil(until);
    if (date) text += ` ${phrases?.until ?? "until"} ${date.toLocaleDateString(locale, { month: "short", day: "numeric" })}`;
  }

  const count = parts.get("COUNT");
  if (count && !until) text += ` (${count} ${phrases?.times ?? "times"})`;

  return text;
}

function describeDays(byDay: string[]): string {
  return dayGroup(byDay) ?? dayCodes(byDay).map((d) => DAY_LABELS[d] ?? d).join(", ");
}

/** BYDAY entries without their ordinal prefix ("1MO" -> "MO"). */
function dayCodes(byDay: string[]): string[] {
  return byDay.map((d) => d.slice(-2).toUpperCase());
}

function dayGroup(byDay: string[]): "weekdays" | "weekends" | null {
  const set = new Set(dayCodes(byDay));
  if (set.size === 5 && ["MO", "TU", "WE", "TH", "FR"].every((d) => set.has(d))) return "weekdays";
  if (set.size === 2 && set.has("SA") && set.has("SU")) return "weekends";
  return null;
}

function describeMonthDay(raw: string): string {
  const day = Number(raw);
  if (day === -1) return "last day";
  if (day >= 11 && day <= 13) return `${day}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th";
  return `${day}${suffix}`;
}

function parseUntil(raw: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(raw);
  if (!m) return null;
  return new Date(
    Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4] ?? 0),
      Number(m[5] ?? 0),
      Number(m[6] ?? 0),
    ),
  );
}
