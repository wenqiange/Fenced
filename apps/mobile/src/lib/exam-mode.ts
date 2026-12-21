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
}

export interface ExamStudyPlan {
  subject: string;
  examDate: string;
  daysUntilExam: number;
  blocks: ExamStudyBlock[];
  totalMinutes: number;
}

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
  const usedSlotsByDay = new Map<string, number>();

  const allocateBlock = (
    dayOffset: number,
    topic: string,
    kind: "study" | "review",
    minutes: number,
  ) => {
    const d = new Date(today);
    d.setDate(today.getDate() + Math.min(Math.max(0, dayOffset), studySpanDays - 1));
    const key = toDateKey(d);
    const slotIdx = usedSlotsByDay.get(key) ?? 0;
    usedSlotsByDay.set(key, slotIdx + 1);

    const start = new Date(d);
    start.setHours(baseHour, slotIdx * (studyMinutes + 15), 0, 0);
    const end = new Date(start.getTime() + minutes * 60_000);

    blocks.push({
      id: `exam-${key}-${slotIdx}-${kind}`,
      title:
        kind === "study"
          ? `${input.subject.trim()}: ${topic}`
          : `${input.subject.trim()} (Review): ${topic}`,
      topic,
      kind,
      dateKey: key,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      minutes,
    });
  };

  // Initial study sessions spread evenly across the first ~75% of the window
  const initialWindow = Math.max(1, Math.floor(studySpanDays * 0.75));
  topics.forEach((topic, i) => {
    const offset =
      topics.length === 1
        ? 0
        : Math.floor((i * Math.max(1, initialWindow - 1)) / Math.max(1, topics.length - 1));
    allocateBlock(offset, topic, "study", studyMinutes);

    // Spaced repetition review: 2 days later or the day before the exam
    if (studySpanDays >= 2) {
      const reviewOffset = Math.min(studySpanDays - 1, offset + 2);
      allocateBlock(reviewOffset, topic, "review", reviewMinutes);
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
