export interface ExamStudyBlock {
  id: string;
  title: string;
  topic: string;
  kind: "study" | "review";
  dateKey: string;
  startAt: string;
  endAt: string;
  minutes: number;
}

export interface ExamPlanInput {
  subject: string;
  /** Local YYYY-MM-DD exam date. */
  examDate: string;
  topics: readonly string[];
  minutesPerTopic?: number;
  startHour?: number;
  /** Time already taken; study blocks are placed around it. */
  busy?: readonly { startAt: string; endAt: string }[];
  /** Title suffix for review blocks, in the app's language. */
  reviewLabel?: string;
}

export interface ExamStudyPlan {
  subject: string;
  examDate: string;
  daysUntilExam: number;
  blocks: ExamStudyBlock[];
  totalMinutes: number;
}

const QUARTER_MS = 15 * 60_000;
const BREAK_MS = 15 * 60_000;
const LAST_HOUR = 21;

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** A real calendar date (no 31 February) later than today. */
export function isFutureDateKey(key: string, now = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return toDateKey(parseDateKey(key)) === key && key > toDateKey(now);
}

/** Parses comma- or newline-separated topic strings into a clean deduplicated list. */
export function parseExamTopics(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),
  ].slice(0, 20);
}

/**
 * Generates a backward-scheduled study plan with spaced repetition reviews:
 * - Blocks never start in the past, overlap `busy`, or run past 21:00; a full
 *   day pushes the block to the next one, and what does not fit is left out.
 * - Distributes initial study blocks evenly across available days before the exam.
 * - Schedules a shorter review block 1 day before the exam (or 2 days after initial study
 *   when time allows) so every topic is revisited before exam day.
 */
export function buildExamStudyPlan(
  input: ExamPlanInput,
  now = new Date(),
): ExamStudyPlan {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const examDay = parseDateKey(input.examDate);
  const diffDays = Math.round((examDay.getTime() - today.getTime()) / 86_400_000);
  const daysUntilExam = Math.max(0, diffDays);

  const topics = input.topics.map((t) => t.trim()).filter(Boolean);
  if (topics.length === 0 || diffDays <= 0) {
    return {
      subject: input.subject.trim(),
      examDate: input.examDate,
      daysUntilExam,
      blocks: [],
      totalMinutes: 0,
    };
  }

  const studyMinutes = Math.max(15, Math.min(90, input.minutesPerTopic ?? 45));
  const reviewMinutes = Math.max(15, Math.round(studyMinutes * 0.5));
  const baseHour = input.startHour ?? 16;

  // Available study days: today .. examDay - 1 (at least 1 day)
  const studySpanDays = Math.max(1, diffDays);
  const blocks: ExamStudyBlock[] = [];
  const taken = (input.busy ?? []).map((b) => ({
    start: new Date(b.startAt).getTime(),
    end: new Date(b.endAt).getTime(),
  }));

  const findSlot = (dayOffset: number, minutes: number) => {
    const ms = minutes * 60_000;
    for (let day = Math.max(0, dayOffset); day < studySpanDays; day++) {
      const at = (h: number) =>
        new Date(today.getFullYear(), today.getMonth(), today.getDate() + day, h).getTime();
      let start = Math.max(at(baseHour), Math.ceil(now.getTime() / QUARTER_MS) * QUARTER_MS);
      const dayEnd = at(LAST_HOUR);
      while (start + ms <= dayEnd) {
        const clash = taken.find((b) => b.start < start + ms && b.end > start);
        if (!clash) return { start: new Date(start), end: new Date(start + ms), day };
        start = clash.end;
      }
    }
    return null;
  };

  /** Places a block on the first day from `dayOffset` with room; returns that day, or null. */
  const allocateBlock = (
    dayOffset: number,
    topic: string,
    kind: "study" | "review",
    minutes: number,
  ): number | null => {
    const slot = findSlot(dayOffset, minutes);
    if (!slot) return null;
    const { start, end, day } = slot;
    const key = toDateKey(start);
    taken.push({ start: start.getTime(), end: end.getTime() + BREAK_MS });

    blocks.push({
      id: `exam-${start.getTime()}-${kind}`,
      title:
        kind === "study"
          ? `${input.subject.trim()}: ${topic}`
          : `${input.subject.trim()} (${input.reviewLabel ?? "Review"}): ${topic}`,
      topic,
      kind,
      dateKey: key,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      minutes,
    });
    return day;
  };

  // Initial study sessions spread evenly across the first ~75% of the window
  const initialWindow = Math.max(1, Math.floor(studySpanDays * 0.75));
  topics.forEach((topic, i) => {
    const offset =
      topics.length === 1
        ? 0
        : Math.floor((i * Math.max(1, initialWindow - 1)) / Math.max(1, topics.length - 1));
    const studied = allocateBlock(offset, topic, "study", studyMinutes);

    // Spaced repetition review: 2 days later or the day before the exam, and
    // always on a later day than the topic's own study block.
    if (studied !== null && studied < studySpanDays - 1) {
      allocateBlock(Math.min(studySpanDays - 1, studied + 2), topic, "review", reviewMinutes);
    }
  });

  blocks.sort((a, b) => a.startAt.localeCompare(b.startAt));
  const totalMinutes = blocks.reduce((sum, b) => sum + b.minutes, 0);

  return {
    subject: input.subject.trim(),
    examDate: input.examDate,
    daysUntilExam,
    blocks,
    totalMinutes,
  };
}
