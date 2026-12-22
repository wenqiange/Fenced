export interface FreeGap {
  startAt: Date;
  endAt: Date;
}

export interface GravityPlacement {
  startAt: Date;
  endAt: Date;
  durationMinutes: number;
  gravitationalPull: number;
}

export interface PlanGravityOptions {
  taskDueAt: Date;
  estimateMinutes: number;
  now?: Date;
  freeGaps: FreeGap[];
  maxBlockMinutes?: number;
  minBlockMinutes?: number;
}

const BREAK_MINUTES = 15;

/**
 * Feature 2 (Deadline Gravity):
 * Back-schedules focus blocks leading up to major deadlines. Instead of cramming
 * on the due date, this applies an inverse-time gravitational curve pulling
 * focus blocks earlier into available gaps, reserving preparation milestones.
 */
export function planDeadlineGravity(options: PlanGravityOptions): GravityPlacement[] {
  const {
    taskDueAt,
    estimateMinutes,
    now = new Date(),
    freeGaps,
    maxBlockMinutes = 60,
    minBlockMinutes = 25,
  } = options;

  const dueTime = taskDueAt.getTime();
  const nowTime = now.getTime();
  const totalHorizonMs = dueTime - nowTime;

  if (totalHorizonMs <= 0 || estimateMinutes <= 0) {
    return [];
  }

  // Filter to gaps strictly before due date and after now
  const validGaps = freeGaps
    .filter((g) => g.endAt.getTime() > nowTime && g.startAt.getTime() < dueTime)
    .map((g) => ({
      startAt: new Date(Math.max(g.startAt.getTime(), nowTime)),
      endAt: new Date(Math.min(g.endAt.getTime(), dueTime)),
    }))
    .filter((g) => (g.endAt.getTime() - g.startAt.getTime()) >= minBlockMinutes * 60_000);

  if (validGaps.length === 0) return [];

  // Sort gaps chronologically
  validGaps.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  let remainingMinutes = estimateMinutes;
  const placements: GravityPlacement[] = [];

  // Plan backward from the deadline, one block per gap and pass: every gap gets
  // a block before any gets a second one, so work spreads over the days instead
  // of piling up on the last. Blocks closer to the deadline pull harder.
  let gaps: FreeGap[] = validGaps;
  while (gaps.length > 0 && remainingMinutes > 0) {
    const leftover: FreeGap[] = [];
    for (let i = gaps.length - 1; i >= 0 && remainingMinutes > 0; i--) {
      const gap = gaps[i];
      const gapDurationMinutes = Math.floor((gap.endAt.getTime() - gap.startAt.getTime()) / 60_000);
      let allocMinutes = Math.min(remainingMinutes, gapDurationMinutes, maxBlockMinutes);
      // Never leave a crumb shorter than a useful block for later.
      const rest = remainingMinutes - allocMinutes;
      if (rest > 0 && rest < minBlockMinutes && remainingMinutes >= 2 * minBlockMinutes) {
        allocMinutes = Math.min(allocMinutes, remainingMinutes - minBlockMinutes);
      }

      // Place block towards the end of the gap to keep it anchored closer to its timeline
      const blockEnd = gap.endAt;
      const blockStart = new Date(blockEnd.getTime() - allocMinutes * 60_000);

      // Gravitational pull: 0 (at now) to 1.0 (at deadline)
      const distanceToDeadline = Math.max(0, dueTime - blockStart.getTime());
      const pull = Math.max(0.1, Math.min(1.0, 1.0 - distanceToDeadline / totalHorizonMs));

      placements.push({
        startAt: blockStart,
        endAt: blockEnd,
        durationMinutes: allocMinutes,
        gravitationalPull: Math.round(pull * 100) / 100,
      });
      remainingMinutes -= allocMinutes;

      const restEnd = new Date(blockStart.getTime() - BREAK_MINUTES * 60_000);
      if (restEnd.getTime() - gap.startAt.getTime() >= minBlockMinutes * 60_000) {
        leftover.unshift({ startAt: gap.startAt, endAt: restEnd });
      }
    }
    gaps = leftover;
  }

  // Return in chronological order
  return placements.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

/** Free time between `from` and `to`, only within waking hours of each local day. */
export function daytimeGaps(options: {
  from: Date;
  to: Date;
  busy: readonly FreeGap[];
  startHour?: number;
  endHour?: number;
}): FreeGap[] {
  const { from, to, busy, startHour = 9, endHour = 21 } = options;
  const sorted = [...busy].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  const gaps: FreeGap[] = [];
  for (
    let day = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    day < to;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    const at = (h: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h).getTime();
    let cursor = Math.max(at(startHour), from.getTime());
    const end = Math.min(at(endHour), to.getTime());
    for (const b of sorted) {
      if (b.endAt.getTime() <= cursor) continue;
      if (b.startAt.getTime() >= end) break;
      if (b.startAt.getTime() > cursor) gaps.push({ startAt: new Date(cursor), endAt: b.startAt });
      cursor = b.endAt.getTime();
    }
    if (cursor < end) gaps.push({ startAt: new Date(cursor), endAt: new Date(end) });
  }
  return gaps;
}
