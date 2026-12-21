import { MINUTES_PER_INTERCEPT } from "./stats";

/**
 * Real engine constants mirrored in the metric tooltips so explanations always
 * match the numbers computed by `@fenced/core` and `stats.ts`.
 */
export const METRIC_TIP_FACTS = {
  durabilityWindow: 10,
  durabilityEarlyCreditPct: 70,
  picketMinutes: 10,
  completionRateDays: 30,
  breachMinHits: 3,
  energyMinSessions: 5,
  reachPatternMinSessions: 3,
  minutesPerIntercept: MINUTES_PER_INTERCEPT,
  gravityMinBlockMinutes: 25,
  gravityMaxBlockMinutes: 60,
} as const;

export const METRIC_TIP_IDS = [
  "streak",
  "focusLoad",
  "durability",
  "completionRate",
  "breachRadar",
  "energyCurve",
  "reachMap",
  "distractionDebt",
  "deadlineGravity",
  "weeklyCoach",
] as const;

export type MetricTipId = (typeof METRIC_TIP_IDS)[number];

export interface MetricTipContent {
  id: MetricTipId;
  title: string;
  subtitle: string;
  summary: string;
  howItWorksLabel: string;
  howItWorks: string;
  buttonA11y: string;
}

export type MetricTipTranslator = (key: string, params?: Record<string, string | number>) => string;

/** Interpolation parameters each metric tip expects in the `metrics` catalog. */
export function metricTipParams(id: MetricTipId): Record<string, number> {
  switch (id) {
    case "durability":
      return {
        window: METRIC_TIP_FACTS.durabilityWindow,
        earlyCredit: METRIC_TIP_FACTS.durabilityEarlyCreditPct,
        picketMinutes: METRIC_TIP_FACTS.picketMinutes,
      };
    case "completionRate":
      return { days: METRIC_TIP_FACTS.completionRateDays };
    case "breachRadar":
      return { minHits: METRIC_TIP_FACTS.breachMinHits };
    case "energyCurve":
      return { minSessions: METRIC_TIP_FACTS.energyMinSessions };
    case "reachMap":
      return { minSessions: METRIC_TIP_FACTS.reachPatternMinSessions };
    case "distractionDebt":
      return { minutes: METRIC_TIP_FACTS.minutesPerIntercept };
    case "deadlineGravity":
      return {
        minBlock: METRIC_TIP_FACTS.gravityMinBlockMinutes,
        maxBlock: METRIC_TIP_FACTS.gravityMaxBlockMinutes,
      };
    case "streak":
    case "focusLoad":
    case "weeklyCoach":
      return {};
  }
}

/**
 * Resolves localized copy for a metric tooltip from a `metrics`-namespace
 * translator. Pure function so Node tests can verify every tip and locale.
 */
export function resolveMetricTip(id: MetricTipId, tr: MetricTipTranslator): MetricTipContent {
  const params = metricTipParams(id);
  const title = tr(`tips.${id}.title`, params);
  return {
    id,
    title,
    subtitle: tr(`tips.${id}.subtitle`, params),
    summary: tr(`tips.${id}.summary`, params),
    howItWorksLabel: tr("tips.howItWorksLabel"),
    howItWorks: tr(`tips.${id}.howItWorks`, params),
    buttonA11y: tr("tips.buttonA11y", { topic: title }),
  };
}
