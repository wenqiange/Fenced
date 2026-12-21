import assert from "node:assert/strict";
import { test } from "node:test";
import { computeYardProgression } from "@fenced/core";
import { resources } from "../i18n/resources";
import {
  METRIC_TIP_FACTS,
  METRIC_TIP_IDS,
  metricTipParams,
  resolveMetricTip,
  type MetricTipTranslator,
} from "../metric-tips";
import { MINUTES_PER_INTERCEPT } from "../stats";

/** Minimal dot-path + `{{var}}` interpolator against a bundled catalog object. */
function makeTranslator(tree: Record<string, unknown>): MetricTipTranslator {
  return (key, params) => {
    let cur: unknown = tree;
    for (const segment of key.split(".")) {
      cur = (cur as Record<string, unknown> | undefined)?.[segment];
    }
    assert.equal(typeof cur, "string", `missing key: ${key}`);
    return (cur as string).replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      assert.ok(params && name in params, `missing param ${name} for ${key}`);
      return String(params[name]);
    });
  };
}

test("every metric tip resolves cleanly in en, es, and ca with no unresolved placeholders", () => {
  for (const lang of ["en", "es", "ca"] as const) {
    const tr = makeTranslator(resources[lang].metrics as unknown as Record<string, unknown>);
    for (const id of METRIC_TIP_IDS) {
      const tip = resolveMetricTip(id, tr);
      assert.ok(tip.title.trim().length > 0, `${lang}:${id}:title`);
      assert.ok(tip.subtitle.trim().length > 0, `${lang}:${id}:subtitle`);
      assert.ok(tip.summary.trim().length > 0, `${lang}:${id}:summary`);
      assert.ok(tip.howItWorks.trim().length > 0, `${lang}:${id}:howItWorks`);
      assert.ok(tip.buttonA11y.includes(tip.title), `${lang}:${id}:buttonA11y`);
      for (const field of [tip.title, tip.subtitle, tip.summary, tip.howItWorks, tip.buttonA11y]) {
        assert.ok(!field.includes("{{"), `unresolved placeholder in ${lang}:${id}: ${field}`);
      }
    }
  }
});

test("durability tooltip facts match core computeYardProgression behavior", () => {
  // 10 early exits must hold the 70% floor and the window is 10 sessions.
  const tenEarly = Array.from({ length: METRIC_TIP_FACTS.durabilityWindow }, () => ({
    status: "abandoned" as const,
    durationMinutes: 5,
  }));
  const yard = computeYardProgression(tenEarly);
  assert.equal(yard.durabilityScore, METRIC_TIP_FACTS.durabilityEarlyCreditPct);

  // Every 10 completed minutes plants 1 picket.
  const onePicket = computeYardProgression([
    { status: "completed", durationMinutes: METRIC_TIP_FACTS.picketMinutes },
  ]);
  assert.equal(onePicket.totalPicketsPlanted, 1);

  for (const lang of ["en", "es", "ca"] as const) {
    const tr = makeTranslator(resources[lang].metrics as unknown as Record<string, unknown>);
    const tip = resolveMetricTip("durability", tr);
    assert.ok(tip.howItWorks.includes("10"), `${lang} durability mentions 10-session window`);
    assert.ok(tip.howItWorks.includes("100%"), `${lang} durability mentions 100% completed credit`);
    assert.ok(tip.howItWorks.includes("70%"), `${lang} durability mentions 70% early-exit credit`);
  }
});

test("distractionDebt tooltip matches MINUTES_PER_INTERCEPT", () => {
  assert.equal(metricTipParams("distractionDebt").minutes, MINUTES_PER_INTERCEPT);
  for (const lang of ["en", "es", "ca"] as const) {
    const tr = makeTranslator(resources[lang].metrics as unknown as Record<string, unknown>);
    const tip = resolveMetricTip("distractionDebt", tr);
    assert.ok(tip.howItWorks.includes(String(MINUTES_PER_INTERCEPT)), `${lang} mentions ${MINUTES_PER_INTERCEPT} min`);
  }
});
