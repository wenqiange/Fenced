import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clearPartitionedState,
  PARTITION_KEYS,
  readPartitionedState,
  writePartitionedState,
  type KeyValueStore,
} from "../partitioned-storage";

function createMemoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async multiGet(keys) {
      return keys.map((k) => [k, data.get(k) ?? null] as const);
    },
    async multiSet(pairs) {
      for (const [k, v] of pairs) data.set(k, v);
    },
    async multiRemove(keys) {
      for (const k of keys) data.delete(k);
    },
  };
}

test("writePartitionedState splits collections across 4 keys and round-trips", async () => {
  const store = createMemoryStore();
  await writePartitionedState(store, {
    tasks: [{ id: "t1", title: "Essay" }],
    calendarEvents: [{ id: "e1", title: "Study" }],
    sessionHistory: [{ id: "s1", durationMinutes: 25 }],
    settings: { theme: "slate" },
    streakFrozenDates: ["2026-03-10"],
  });

  assert.ok(store.data.has(PARTITION_KEYS.core));
  assert.ok(store.data.has(PARTITION_KEYS.tasks));
  assert.ok(store.data.has(PARTITION_KEYS.calendar));
  assert.ok(store.data.has(PARTITION_KEYS.history));
  // Core partition must not duplicate the heavy arrays.
  const coreParsed = JSON.parse(store.data.get(PARTITION_KEYS.core)!);
  assert.equal(coreParsed.tasks, undefined);
  assert.equal(coreParsed.sessionHistory, undefined);

  const loaded = await readPartitionedState(store, ["fenced.app.v3"]);
  assert.equal(loaded.source, "v4");
  assert.deepEqual(loaded.raw?.tasks, [{ id: "t1", title: "Essay" }]);
  assert.deepEqual(loaded.raw?.calendarEvents, [{ id: "e1", title: "Study" }]);
  assert.deepEqual(loaded.raw?.sessionHistory, [{ id: "s1", durationMinutes: 25 }]);
  assert.deepEqual(loaded.raw?.streakFrozenDates, ["2026-03-10"]);
});

test("readPartitionedState falls back transparently to legacy v3 blob", async () => {
  const store = createMemoryStore({
    "fenced.app.v3": JSON.stringify({
      tasks: [{ id: "legacy-1" }],
      calendarEvents: [],
      sessionHistory: [],
      settings: { theme: "paper" },
    }),
  });

  const loaded = await readPartitionedState(store, ["fenced.app.v3", "fenced.app.v2"]);
  assert.equal(loaded.source, "legacy");
  assert.deepEqual(loaded.raw?.tasks, [{ id: "legacy-1" }]);
});

test("readPartitionedState quarantines corrupt JSON and returns empty", async () => {
  const store = createMemoryStore({
    "fenced.app.v3": "{not-valid-json",
  });
  const loaded = await readPartitionedState(store, ["fenced.app.v3"]);
  assert.equal(loaded.source, "empty");
  assert.equal(loaded.raw, null);
  const corruptKeys = [...store.data.keys()].filter((k) => k.startsWith("fenced.app.corrupt."));
  assert.equal(corruptKeys.length, 1);
  assert.equal(store.data.get(corruptKeys[0]), "{not-valid-json");
});

test("clearPartitionedState removes all v4 and legacy keys", async () => {
  const store = createMemoryStore({
    "fenced.app.v3": "{}",
  });
  await writePartitionedState(store, { tasks: [], calendarEvents: [], sessionHistory: [] });
  await clearPartitionedState(store, ["fenced.app.v3"]);
  assert.equal(store.data.size, 0);
});
