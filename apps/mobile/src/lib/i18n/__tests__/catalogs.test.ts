import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateLoadScore } from "@fenced/core";
import { resources } from "../resources";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const en = flatten(resources.en);

/** Words that really are spelled the same; anything else identical to English was left untranslated. */
const SAME_AS_ENGLISH = new Set([
  "session.fence.apps_one",
  "session.fence.apps_other",
  "settings.privacy.neutral",
  "ca:common.notes",
  "ca:insights.radar.sessions",
  "ca:settings.ageBandNames.adult",
  "ca:tasks.priority.urgent",
]);

for (const lang of ["es", "ca"] as const) {
  const catalog = flatten(resources[lang]);

  test(`${lang} has exactly the English keys`, () => {
    assert.deepEqual([...catalog.keys()].sort(), [...en.keys()].sort());
  });

  test(`${lang} keeps every interpolation placeholder`, () => {
    for (const [key, value] of catalog) {
      assert.deepEqual(placeholders(value), placeholders(en.get(key) ?? ""), key);
    }
  });

  test(`${lang} has no string left in English`, () => {
    const untranslated = [...catalog]
      .filter(([key, value]) => value === en.get(key))
      .map(([key]) => key)
      .filter((key) => !SAME_AS_ENGLISH.has(key) && !SAME_AS_ENGLISH.has(`${lang}:${key}`));
    assert.deepEqual(untranslated, []);
  });
}

test("the load reasons in the catalog are the ones core gives", () => {
  // Core returns English prose next to the recommendation id; screens translate by id.
  const scores = [
    calculateLoadScore({ priority: "none", estimateMinutes: 5 }),
    calculateLoadScore({ priority: "high", estimateMinutes: 60 }),
    calculateLoadScore({ priority: "urgent", estimateMinutes: 300, checklistLength: 10 }),
  ];
  assert.deepEqual(scores.map((s) => s.recommendation), ["rail", "picket", "palisade"]);
  for (const s of scores) assert.equal(resources.en.metrics.reason[s.recommendation], s.reason);
});

test("no catalog has an empty string", () => {
  for (const [lang, catalog] of Object.entries(resources)) {
    for (const [key, value] of flatten(catalog)) assert.ok(value.trim(), `${lang}:${key}`);
  }
});
