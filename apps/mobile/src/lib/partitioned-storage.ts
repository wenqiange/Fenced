/**
 * Partitioned persistence for `LocalAppState`.
 *
 * Splits the high-growth collections (`tasks`, `calendarEvents`,
 * `sessionHistory`) out of the core state blob and persists all four keys in a
 * single `multiSet` transaction. This keeps every individual AsyncStorage row
 * well below Android's ~2 MB SQLite `CursorWindow` ceiling while remaining
 * 100% compatible with iOS, Android, Expo Go, and Web.
 */

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiSet(keyValuePairs: readonly (readonly [string, string])[]): Promise<void>;
  multiRemove(keys: readonly string[]): Promise<void>;
}

export const PARTITION_KEYS = {
  core: "fenced.app.v4.core",
  tasks: "fenced.app.v4.tasks",
  calendar: "fenced.app.v4.calendar",
  history: "fenced.app.v4.history",
} as const;

const ALL_PARTITION_KEYS = [
  PARTITION_KEYS.core,
  PARTITION_KEYS.tasks,
  PARTITION_KEYS.calendar,
  PARTITION_KEYS.history,
] as const;

export interface PartitionableState {
  tasks: unknown[];
  calendarEvents: unknown[];
  sessionHistory: unknown[];
  [key: string]: unknown;
}

export async function writePartitionedState(
  store: KeyValueStore,
  state: PartitionableState,
): Promise<void> {
  const { tasks, calendarEvents, sessionHistory, ...core } = state;
  await store.multiSet([
    [PARTITION_KEYS.core, JSON.stringify(core)],
    [PARTITION_KEYS.tasks, JSON.stringify(tasks)],
    [PARTITION_KEYS.calendar, JSON.stringify(calendarEvents)],
    [PARTITION_KEYS.history, JSON.stringify(sessionHistory)],
  ]);
}

export async function readPartitionedState(
  store: KeyValueStore,
  legacyKeys: readonly string[],
): Promise<{ raw: Record<string, unknown> | null; source: "v4" | "legacy" | "empty" }> {
  const pairs = await store.multiGet(ALL_PARTITION_KEYS);
  const byKey = new Map<string, string | null>(pairs);
  const coreRaw = byKey.get(PARTITION_KEYS.core);

  if (coreRaw) {
    try {
      const core = JSON.parse(coreRaw) as Record<string, unknown>;
      const tasksRaw = byKey.get(PARTITION_KEYS.tasks);
      const calendarRaw = byKey.get(PARTITION_KEYS.calendar);
      const historyRaw = byKey.get(PARTITION_KEYS.history);
      return {
        raw: {
          ...core,
          tasks: tasksRaw ? JSON.parse(tasksRaw) : [],
          calendarEvents: calendarRaw ? JSON.parse(calendarRaw) : [],
          sessionHistory: historyRaw ? JSON.parse(historyRaw) : [],
        },
        source: "v4",
      };
    } catch (err) {
      const corruptKey = `fenced.app.corrupt.${Date.now()}`;
      void store.setItem(corruptKey, coreRaw).catch(() => {});
      console.error(`[storage] Partitioned app state JSON corrupt. Quarantined to ${corruptKey}`, err);
      return { raw: null, source: "empty" };
    }
  }

  for (const key of legacyKeys) {
    const legacyRaw = await store.getItem(key);
    if (!legacyRaw) continue;
    try {
      const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
      return { raw: parsed, source: "legacy" };
    } catch (err) {
      const corruptKey = `fenced.app.corrupt.${Date.now()}`;
      void store.setItem(corruptKey, legacyRaw).catch(() => {});
      console.error(`[storage] Legacy app state JSON corrupt. Quarantined to ${corruptKey}`, err);
      return { raw: null, source: "empty" };
    }
  }

  return { raw: null, source: "empty" };
}

export async function clearPartitionedState(
  store: KeyValueStore,
  legacyKeys: readonly string[],
): Promise<void> {
  await store.multiRemove([...ALL_PARTITION_KEYS, ...legacyKeys]);
}
