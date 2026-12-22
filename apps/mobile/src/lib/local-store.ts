import type { ClassModeSchedule, FamilyPact, Priority } from "@fenced/core";
import { nextOccurrence } from "@fenced/nlp";
import type { FenceStyleId, ThemePreference } from "@fenced/ui";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import type { LanguagePreference } from "./i18n/language";
import { localId } from "./ids";
import type { DistractionCategory, Intent } from "./onboarding-state";
import { INTENT_DEFAULTS } from "./onboarding-state";
import { refreshDemoRoom } from "./rooms";
import {
  clearPartitionedState,
  readPartitionedState,
  writePartitionedState,
} from "./partitioned-storage";
import type { ActiveSession } from "./session-engine";
import { dateKey } from "./stats";
import { clearOutbox, enqueue } from "./sync/outbox";
import { TUTORIAL_MINI_SESSION_LABEL } from "./tutorial-state";

export type { ActiveSession } from "./session-engine";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ChecklistItem {
  id: string;
  title: string;
  done: boolean;
}

export interface LocalTask {
  id: string;
  remoteId: string | null;
  title: string;
  notes: string;
  completed: boolean;
  completedAt: string | null;
  priority: Priority;
  tags: string[];
  dueAt: string | null;
  estimateMinutes: number | null;
  rrule: string | null;
  occurrenceIndex?: number;
  /** Local task ids that must be completed before this one can be auto-scheduled. */
  blockedByTaskIds: string[];
  /** Local project id. */
  projectId: string | null;
  checklist: ChecklistItem[];
  kanbanColumn?: "todo" | "doing" | "done";
  createdAt: string;
  updatedAt: string;
}

export interface LocalProject {
  id: string;
  remoteId: string | null;
  name: string;
  color: string | null;
  updatedAt: string;
}

/** A named set of apps/categories to block ("what the fence keeps out"). */
export interface LocalFence {
  id: string;
  remoteId: string | null;
  name: string;
  categoryTokens: string[];
  appTokens: string[];
  isDefault: boolean;
  updatedAt: string;
}

export interface SessionPreset {
  label: string;
  durationMinutes: number;
}

export interface FencedHourSchedule {
  id: string;
  remoteId: string | null;
  label: string;
  /** Local fence id; null = the default fence. */
  fenceId: string | null;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  strictDelayMinutes: number;
  enabled: boolean;
  /** Local YYYY-MM-DD dates skipped with "not today". */
  skippedDates: string[];
  updatedAt: string;
}

export interface SessionHistoryEntry {
  id: string;
  remoteId: string | null;
  startedAt: string;
  completedAt: string;
  /** Focus minutes actually done. */
  durationMinutes: number;
  /** Unrounded focus seconds; summaries show "<1m" instead of rounding to 0. */
  focusedSeconds?: number;
  plannedMinutes: number;
  strictDelayMinutes: number;
  shieldHits: number;
  presetLabel: string;
  practice: boolean;
  linkedTaskId: string | null;
  fenceId: string | null;
  status: "completed" | "abandoned";
  emergencyPassesUsed: number;
}

export type { FenceStyleId } from "@fenced/ui";
export type FocusSoundId = "white-noise" | "rain" | "hearth" | "waves" | "silence";

export interface UserSettings {
  theme: ThemePreference;
  /** "auto" follows the device. */
  language: LanguagePreference;
  focusSound: FocusSoundId;
  soundVolume: number;
  soundEffects: boolean;
  haptics: boolean;
  fenceStyle: FenceStyleId;
  emergencyPassesPerWeek: number;
  hasSeenTutorial?: boolean;
  /** Optional personal reminder/quote shown on the shield interception screen (max 140 chars). */
  customShieldMessage?: string;
  notifications: {
    sessionReminders: boolean;
    scheduledHoursAlerts: boolean;
  };
}

export interface LocalCalendarEvent {
  id: string;
  remoteId: string | null;
  title: string;
  notes: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  linkedTaskId: string | null;
  /** `google` rows came from a connected provider and are read-only here. */
  source: "local" | "time-block" | "google";
  createdAt: string;
  updatedAt: string;
}

/** Morning/evening ritual state for one local day. */
export interface DayPlan {
  date: string;
  keystoneTaskIds: string[];
  morningDoneAt: string | null;
  eveningDoneAt: string | null;
}

/** Local persisted wrapper around @fenced/core's ClassModeSchedule. */
export interface LocalClassSchedule extends ClassModeSchedule {
  id: string;
  updatedAt: string;
}

/** Local persisted wrapper around @fenced/core's FamilyPact. */
export interface LocalFamilyPact extends FamilyPact {
  updatedAt: string;
}

/**
 * Distraction Debt Ledger: every blocked reach converts into "intentional
 * free time" the user can spend later, without shame. Debits are entries
 * the user spent against their earned balance.
 */
export interface DistractionDebtEntry {
  id: string;
  minutes: number;
  at: string;
  note: string | null;
}

export interface LocalCircleMember {
  id: string;
  userId: string;
  displayName: string;
  avatarSeed: string;
  isFocusing: boolean;
  currentSubject?: string | null;
  activeSessionEndsAt?: string | null;
  isSelf?: boolean;
}

export interface LocalCircle {
  id: string;
  name: string;
  description?: string | null;
  inviteCode: string;
  circleFocusMinutes: number;
  activeCount: number;
  totalMembers: number;
  focusingSubjects: string[];
  members?: LocalCircleMember[];
  /** Seeded sample room: its people and figures are demo data and must be labelled as such. */
  demo?: boolean;
}

export interface LocalExam {
  id: string;
  subject: string;
  examDate: string;
  topics: string[];
  /** Tasks created with the plan; deleting the exam removes the open ones. */
  taskIds?: string[];
  createdAt: string;
}

export interface LocalAppState {
  tasks: LocalTask[];
  projects: LocalProject[];
  fences: LocalFence[];
  calendarEvents: LocalCalendarEvent[];
  fencedHours: FencedHourSchedule[];
  sessionHistory: SessionHistoryEntry[];
  activeSession: ActiveSession | null;
  emergencyPassUses: string[];
  /** Local YYYY-MM-DD dates bridged as rest days (streak freeze). */
  streakFrozenDates: string[];
  exams: LocalExam[];
  dayPlan: DayPlan | null;
  lastPreset: SessionPreset | null;
  unacknowledgedCompletedSession?: SessionHistoryEntry | null;
  settings: UserSettings;
  classSchedule: LocalClassSchedule | null;
  familyPact: LocalFamilyPact | null;
  distractionDebtSpends: DistractionDebtEntry[];
  circles: LocalCircle[];
  activeCircleId: string | null;
}

// ─── State & persistence ────────────────────────────────────────────────────

const LEGACY_KEYS = ["fenced.app.v3", "fenced.app.v2", "fenced.app.v1"];
const HISTORY_CAP = 1000;
const PERSIST_DEBOUNCE_MS = 250;

const defaultSettings: UserSettings = {
  theme: "system",
  language: "auto",
  focusSound: "rain",
  soundVolume: 0.6,
  soundEffects: true,
  haptics: true,
  fenceStyle: "timber-pine",
  emergencyPassesPerWeek: 2,
  hasSeenTutorial: false,
  customShieldMessage: "",
  notifications: {
    sessionReminders: true,
    scheduledHoursAlerts: true,
  },
};

export const DEFAULT_GLOBAL_CIRCLES: LocalCircle[] = [
  {
    id: "fenced-global-library",
    name: "Biblioteca Global Silenciosa",
    description: "Espacio abierto 24/7 de body doubling silencioso para estudiantes y autodidactas.",
    inviteCode: "GLOBAL-24",
    // Demo rooms never accumulate focus minutes — nothing in the app credits
    // them — so the figure stays zero. Counts and subjects derive from members.
    circleFocusMinutes: 0,
    activeCount: 4,
    totalMembers: 5,
    demo: true,
    focusingSubjects: ["Biología Celular", "Física Cuántica", "Historia de España", "Álgebra Lineal"],
    members: [
      { id: "gm-1", userId: "u-1", displayName: "Lucía", avatarSeed: "lucia", isFocusing: true, currentSubject: "Biología Celular" },
      { id: "gm-2", userId: "u-2", displayName: "Marc", avatarSeed: "marc", isFocusing: true, currentSubject: "Física Cuántica" },
      { id: "gm-3", userId: "u-3", displayName: "Ainhoa", avatarSeed: "ainhoa", isFocusing: true, currentSubject: "Historia de España" },
      { id: "gm-4", userId: "u-4", displayName: "Javier", avatarSeed: "javier", isFocusing: true, currentSubject: "Álgebra Lineal" },
      { id: "gm-5", userId: "u-5", displayName: "Claudia", avatarSeed: "claudia", isFocusing: false },
    ],
  },
];

const defaults: LocalAppState = {
  tasks: [],
  projects: [],
  fences: [],
  calendarEvents: [],
  fencedHours: [],
  sessionHistory: [],
  activeSession: null,
  emergencyPassUses: [],
  streakFrozenDates: [],
  exams: [],
  dayPlan: null,
  lastPreset: null,
  unacknowledgedCompletedSession: null,
  settings: defaultSettings,
  classSchedule: null,
  familyPact: null,
  distractionDebtSpends: [],
  circles: DEFAULT_GLOBAL_CIRCLES,
  activeCircleId: null,
};

let state: LocalAppState = { ...defaults };
let hydrated = false;
let hydrating: Promise<LocalAppState> | null = null;
const listeners = new Set<() => void>();

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function writeNow() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const snapshot = state;
  // Serialized: a slow older write can never land after a newer one.
  // Partitioned across 4 AsyncStorage keys in a single multiSet transaction so
  // no single row approaches Android's 2 MB SQLite CursorWindow ceiling.
  writeChain = writeChain
    .then(() =>
      writePartitionedState(
        AsyncStorage,
        snapshot as unknown as {
          tasks: unknown[];
          calendarEvents: unknown[];
          sessionHistory: unknown[];
          [key: string]: unknown;
        },
      ),
    )
    .catch(() => {
      /* the next mutation writes the full state again */
    });
  return writeChain;
}

/** Writes are coalesced; a burst of edits costs one serialization. */
function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(writeNow, PERSIST_DEBOUNCE_MS);
}

/** Flush pending writes now — called when the app leaves the foreground. */
export function flushAppState(): Promise<void> {
  return persistTimer ? writeNow() : writeChain;
}

AppState.addEventListener("change", (s) => {
  if (s !== "active") void flushAppState();
});

function commit(next: LocalAppState) {
  state = next;
  schedulePersist();
  for (const l of listeners) l();
}

export function subscribeAppState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isAppStateHydrated() {
  return hydrated;
}

export function getAppState(): LocalAppState {
  return state;
}

const nowIso = () => new Date().toISOString();

// ─── Hydration & migration ──────────────────────────────────────────────────

type Raw<T> = Partial<T>;

function normalizeTask(raw: Raw<LocalTask> & { id: string; title: string }): LocalTask {
  const completed = raw.completed ?? false;
  return {
    id: raw.id,
    remoteId: raw.remoteId ?? null,
    title: raw.title,
    notes: raw.notes ?? "",
    completed,
    completedAt: raw.completedAt ?? (completed ? (raw.createdAt ?? nowIso()) : null),
    priority: raw.priority ?? "none",
    tags: raw.tags ?? [],
    dueAt: raw.dueAt ?? null,
    estimateMinutes: raw.estimateMinutes ?? null,
    rrule: raw.rrule ?? null,
    occurrenceIndex: raw.occurrenceIndex ?? 1,
    blockedByTaskIds: raw.blockedByTaskIds ?? [],
    projectId: raw.projectId ?? null,
    checklist: raw.checklist ?? [],
    kanbanColumn: raw.kanbanColumn,
    createdAt: raw.createdAt ?? nowIso(),
    updatedAt: raw.updatedAt ?? raw.createdAt ?? nowIso(),
  };
}

function normalizeCalendarEvent(
  raw: Raw<LocalCalendarEvent> & { id: string; title: string; startAt: string; endAt: string },
): LocalCalendarEvent {
  return {
    id: raw.id,
    remoteId: raw.remoteId ?? null,
    title: raw.title,
    notes: raw.notes ?? "",
    startAt: raw.startAt,
    endAt: raw.endAt,
    allDay: raw.allDay ?? false,
    linkedTaskId: raw.linkedTaskId ?? null,
    source: raw.source ?? "local",
    createdAt: raw.createdAt ?? nowIso(),
    updatedAt: raw.updatedAt ?? raw.createdAt ?? nowIso(),
  };
}

function normalizeHistory(raw: Raw<SessionHistoryEntry> & { id: string; completedAt: string }): SessionHistoryEntry {
  const duration = raw.durationMinutes ?? 0;
  return {
    id: raw.id,
    remoteId: raw.remoteId ?? null,
    startedAt:
      raw.startedAt ?? new Date(new Date(raw.completedAt).getTime() - duration * 60_000).toISOString(),
    completedAt: raw.completedAt,
    durationMinutes: duration,
    focusedSeconds: raw.focusedSeconds,
    plannedMinutes: raw.plannedMinutes ?? duration,
    strictDelayMinutes: raw.strictDelayMinutes ?? 0,
    shieldHits: raw.shieldHits ?? 0,
    presetLabel: raw.presetLabel ?? "Focus",
    practice: raw.practice ?? false,
    linkedTaskId: raw.linkedTaskId ?? null,
    fenceId: raw.fenceId ?? null,
    status: raw.status ?? "completed",
    emergencyPassesUsed: raw.emergencyPassesUsed ?? 0,
  };
}

function normalizeFencedHour(raw: Raw<FencedHourSchedule> & { id: string }): FencedHourSchedule {
  return {
    id: raw.id,
    remoteId: raw.remoteId ?? null,
    label: raw.label ?? "Fenced hour",
    fenceId: raw.fenceId ?? null,
    daysOfWeek: raw.daysOfWeek ?? [1, 2, 3, 4, 5],
    startTime: raw.startTime ?? "14:00",
    endTime: raw.endTime ?? "15:00",
    strictDelayMinutes: raw.strictDelayMinutes ?? 0,
    enabled: raw.enabled ?? true,
    skippedDates: raw.skippedDates ?? [],
    updatedAt: raw.updatedAt ?? nowIso(),
  };
}

function migrate(parsed: Raw<LocalAppState>): LocalAppState {
  const settings = (parsed.settings ?? {}) as Partial<UserSettings>;
  return {
    ...defaults,
    tasks: (parsed.tasks ?? []).map((t) => normalizeTask(t as LocalTask)),
    projects: parsed.projects ?? [],
    fences: parsed.fences ?? [],
    calendarEvents: (parsed.calendarEvents ?? []).map((e) =>
      normalizeCalendarEvent(e as LocalCalendarEvent),
    ),
    fencedHours: (parsed.fencedHours ?? []).map((h) => normalizeFencedHour(h as FencedHourSchedule)),
    sessionHistory: (parsed.sessionHistory ?? []).map((s) =>
      normalizeHistory(s as SessionHistoryEntry),
    ),
    activeSession: parsed.activeSession ?? null,
    emergencyPassUses: parsed.emergencyPassUses ?? [],
    streakFrozenDates: Array.isArray(parsed.streakFrozenDates) ? parsed.streakFrozenDates : [],
    exams: Array.isArray(parsed.exams) ? parsed.exams : [],
    dayPlan: parsed.dayPlan ?? null,
    lastPreset: parsed.lastPreset ?? null,
    settings: {
      ...defaultSettings,
      ...settings,
      notifications: { ...defaultSettings.notifications, ...(settings.notifications ?? {}) },
    },
    classSchedule: parsed.classSchedule ?? null,
    familyPact: parsed.familyPact ?? null,
    distractionDebtSpends: parsed.distractionDebtSpends ?? [],
    // Stored installs predate demo labelling: refresh the seeded room on load
    // so old invented numbers never come back as real-looking data.
    circles: parsed.circles?.length ? parsed.circles.map(refreshDemoRoom) : DEFAULT_GLOBAL_CIRCLES,
    activeCircleId: parsed.activeCircleId ?? null,
  };
}

export function hydrateAppState(): Promise<LocalAppState> {
  if (hydrating) return hydrating;
  hydrating = (async () => {
    try {
      const { raw, source } = await readPartitionedState(AsyncStorage, LEGACY_KEYS);
      if (raw) {
        state = migrate(raw as Raw<LocalAppState>);
        // Upgrade legacy single-blob installs into v4 partitions on first load.
        if (source === "legacy") {
          void writeNow();
        }
      }
    } catch {
      state = { ...defaults };
    }
    hydrated = true;
    for (const l of listeners) l();
    return state;
  })();
  return hydrating;
}

export async function resetAppState() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  state = { ...defaults };
  try {
    await writeChain;
    await clearPartitionedState(AsyncStorage, [...LEGACY_KEYS, "fenced.onboarding.v1"]);
  } catch {
    /* best effort */
  }
  await clearOutbox();
  for (const l of listeners) l();
}

// ─── Settings ───────────────────────────────────────────────────────────────

export function updateUserSettings(patch: Partial<UserSettings>) {
  commit({
    ...state,
    settings: {
      ...state.settings,
      ...patch,
      notifications: { ...state.settings.notifications, ...(patch.notifications ?? {}) },
    },
  });
}

export function markTutorialSeen(seen = true) {
  updateUserSettings({ hasSeenTutorial: seen });
}

// ─── Tasks ──────────────────────────────────────────────────────────────────

export function getTaskById(id: string): LocalTask | undefined {
  return state.tasks.find((t) => t.id === id);
}

export type NewTask = Pick<LocalTask, "title" | "priority" | "tags" | "dueAt" | "estimateMinutes" | "rrule"> &
  Partial<Pick<LocalTask, "notes" | "blockedByTaskIds" | "projectId" | "checklist" | "occurrenceIndex">>;

export function addTask(task: NewTask): LocalTask {
  const now = nowIso();
  const entry = normalizeTask({ ...task, id: localId("task"), createdAt: now, updatedAt: now });
  commit({ ...state, tasks: [entry, ...state.tasks] });
  enqueue("task", entry.id, "upsert", null);
  return entry;
}

export type TaskPatch = Partial<
  Pick<
    LocalTask,
    | "title"
    | "notes"
    | "priority"
    | "tags"
    | "dueAt"
    | "estimateMinutes"
    | "rrule"
    | "blockedByTaskIds"
    | "completed"
    | "completedAt"
    | "projectId"
    | "checklist"
  >
>;

export function updateTask(id: string, patch: TaskPatch) {
  const task = getTaskById(id);
  if (!task) return;
  commit({
    ...state,
    tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: nowIso() } : t)),
  });
  enqueue("task", id, "upsert", task.remoteId);
}

/** What a deletion removed, enough for `restoreTask` to undo it. */
export interface DeletedTask {
  task: LocalTask;
  events: LocalCalendarEvent[];
  dependentIds: string[];
  keystone: boolean;
}

/** Deletes a task together with the calendar blocks planned for it. */
export function deleteTask(id: string): DeletedTask | null {
  const task = getTaskById(id);
  if (!task) return null;
  const events = state.calendarEvents.filter((e) => e.linkedTaskId === id && e.source !== "google");
  const keystone = state.dayPlan?.keystoneTaskIds.includes(id) ?? false;
  const dependents = state.tasks.filter((t) => t.blockedByTaskIds.includes(id));
  commit({
    ...state,
    tasks: state.tasks
      .filter((t) => t.id !== id)
      .map((t) =>
        t.blockedByTaskIds.includes(id)
          ? { ...t, blockedByTaskIds: t.blockedByTaskIds.filter((b) => b !== id), updatedAt: nowIso() }
          : t,
      ),
    dayPlan: state.dayPlan && {
      ...state.dayPlan,
      keystoneTaskIds: state.dayPlan.keystoneTaskIds.filter((k) => k !== id),
    },
    calendarEvents: state.calendarEvents.filter((e) => !events.includes(e)),
  });
  enqueue("task", id, "delete", task.remoteId);
  for (const e of events) enqueue("calendarEvent", e.id, "delete", e.remoteId);
  for (const d of dependents) enqueue("task", d.id, "upsert", d.remoteId);
  return { task, events, dependentIds: dependents.map((d) => d.id), keystone };
}

/** Undoes `deleteTask`. Rows get new ids: the old ones may already be tombstoned on the server. */
export function restoreTask({ task, events, dependentIds, keystone }: DeletedTask) {
  const now = nowIso();
  const restored: LocalTask = { ...task, id: localId("task"), remoteId: null, updatedAt: now };
  const blocks = events.map((e) => ({
    ...e,
    id: localId("evt"),
    remoteId: null,
    linkedTaskId: restored.id,
    updatedAt: now,
  }));
  commit({
    ...state,
    tasks: [
      restored,
      ...state.tasks.map((t) =>
        dependentIds.includes(t.id)
          ? { ...t, blockedByTaskIds: [...t.blockedByTaskIds, restored.id], updatedAt: now }
          : t,
      ),
    ],
    dayPlan:
      keystone && state.dayPlan
        ? { ...state.dayPlan, keystoneTaskIds: [...state.dayPlan.keystoneTaskIds, restored.id] }
        : state.dayPlan,
    calendarEvents: [...state.calendarEvents, ...blocks].sort(byStart),
    exams: state.exams.map((e) =>
      e.taskIds?.includes(task.id)
        ? { ...e, taskIds: e.taskIds.map((id) => (id === task.id ? restored.id : id)) }
        : e,
    ),
  });
  enqueue("task", restored.id, "upsert", null);
  for (const e of blocks) enqueue("calendarEvent", e.id, "upsert", null);
  for (const t of state.tasks) if (dependentIds.includes(t.id)) enqueue("task", t.id, "upsert", t.remoteId);
}

/**
 * Completing a recurring task closes this occurrence and creates the next
 * one, so history keeps a record of every occurrence done.
 */
export function toggleTask(id: string): LocalTask | null {
  const task = getTaskById(id);
  if (!task) return null;
  const completing = !task.completed;
  updateTask(id, { completed: completing, completedAt: completing ? nowIso() : null });
  if (!completing || !task.rrule) return null;

  const anchor = task.dueAt ? new Date(task.dueAt) : new Date();
  const currentOccurrence = task.occurrenceIndex ?? 1;
  const next = nextOccurrence(task.rrule, anchor, new Date(), currentOccurrence);
  if (!next) return null;
  return addTask({
    title: task.title,
    notes: task.notes,
    priority: task.priority,
    tags: task.tags,
    dueAt: next.toISOString(),
    estimateMinutes: task.estimateMinutes,
    rrule: task.rrule,
    occurrenceIndex: currentOccurrence + 1,
    projectId: task.projectId,
    checklist: task.checklist.map((c) => ({ ...c, done: false })),
  });
}

// ─── Projects ───────────────────────────────────────────────────────────────

export function addProject(name: string, color: string | null = null): LocalProject {
  const entry: LocalProject = { id: localId("proj"), remoteId: null, name, color, updatedAt: nowIso() };
  commit({ ...state, projects: [...state.projects, entry] });
  enqueue("project", entry.id, "upsert", null);
  return entry;
}

export function deleteProject(id: string) {
  const project = state.projects.find((p) => p.id === id);
  if (!project) return;
  const detached = state.tasks.filter((t) => t.projectId === id);
  commit({
    ...state,
    projects: state.projects.filter((p) => p.id !== id),
    tasks: state.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null, updatedAt: nowIso() } : t)),
  });
  enqueue("project", id, "delete", project.remoteId);
  for (const t of detached) enqueue("task", t.id, "upsert", t.remoteId);
}

// ─── Fences ─────────────────────────────────────────────────────────────────

export function getDefaultFence(): LocalFence | undefined {
  return state.fences.find((f) => f.isDefault) ?? state.fences[0];
}

export function addFence(input: Pick<LocalFence, "name" | "categoryTokens"> & Partial<LocalFence>): LocalFence {
  const entry: LocalFence = {
    id: localId("fence"),
    remoteId: null,
    appTokens: [],
    isDefault: state.fences.length === 0,
    ...input,
    updatedAt: nowIso(),
  };
  commit({ ...state, fences: [...state.fences, entry] });
  enqueue("fence", entry.id, "upsert", null);
  return entry;
}

export function updateFence(id: string, patch: Partial<Pick<LocalFence, "name" | "categoryTokens" | "appTokens">>) {
  const fence = state.fences.find((f) => f.id === id);
  if (!fence) return;
  commit({
    ...state,
    fences: state.fences.map((f) => (f.id === id ? { ...f, ...patch, updatedAt: nowIso() } : f)),
  });
  enqueue("fence", id, "upsert", fence.remoteId);
}

/** Ensures a default fence exists, seeded from the onboarding categories. */
export function ensureDefaultFence(categories: DistractionCategory[]): LocalFence {
  return getDefaultFence() ?? addFence({ name: "Everyday fence", categoryTokens: categories, isDefault: true });
}

// ─── Calendar ───────────────────────────────────────────────────────────────

const byStart = (a: LocalCalendarEvent, b: LocalCalendarEvent) => a.startAt.localeCompare(b.startAt);

export type NewCalendarEvent = Pick<LocalCalendarEvent, "title" | "startAt" | "endAt" | "linkedTaskId"> &
  Partial<Pick<LocalCalendarEvent, "notes" | "allDay" | "source">>;

export function addCalendarEvents(events: NewCalendarEvent[]): LocalCalendarEvent[] {
  const now = nowIso();
  const created = events.map((e) =>
    normalizeCalendarEvent({ ...e, id: localId("evt"), createdAt: now, updatedAt: now }),
  );
  commit({ ...state, calendarEvents: [...state.calendarEvents, ...created].sort(byStart) });
  for (const e of created) if (e.source !== "google") enqueue("calendarEvent", e.id, "upsert", null);
  return created;
}

export function addCalendarEvent(event: NewCalendarEvent): LocalCalendarEvent {
  return addCalendarEvents([event])[0];
}

export function updateCalendarEvent(
  id: string,
  patch: Partial<Pick<LocalCalendarEvent, "title" | "notes" | "startAt" | "endAt" | "allDay" | "linkedTaskId">>,
) {
  const event = state.calendarEvents.find((e) => e.id === id);
  if (!event || event.source === "google") return;
  commit({
    ...state,
    calendarEvents: state.calendarEvents
      .map((e) => (e.id === id ? { ...e, ...patch, updatedAt: nowIso() } : e))
      .sort(byStart),
  });
  enqueue("calendarEvent", id, "upsert", event.remoteId);
}

export function deleteCalendarEvent(id: string) {
  const event = state.calendarEvents.find((e) => e.id === id);
  if (!event) return;
  commit({ ...state, calendarEvents: state.calendarEvents.filter((e) => e.id !== id) });
  // Provider mirrors are deleted through the API too: that is what records
  // the tombstone so the deletion propagates back to Google.
  enqueue("calendarEvent", id, "delete", event.remoteId);
}

export function getCalendarEventsForDay(day: Date): LocalCalendarEvent[] {
  const key = dateKey(day);
  return state.calendarEvents.filter((e) => dateKey(new Date(e.startAt)) === key);
}

// ─── Fenced hours ───────────────────────────────────────────────────────────

export function addFencedHour(
  schedule: Pick<FencedHourSchedule, "label" | "daysOfWeek" | "startTime" | "endTime"> &
    Partial<Pick<FencedHourSchedule, "enabled" | "fenceId" | "strictDelayMinutes">>,
): FencedHourSchedule {
  const entry = normalizeFencedHour({ ...schedule, id: localId("fh") });
  commit({ ...state, fencedHours: [...state.fencedHours, entry] });
  enqueue("fencedHour", entry.id, "upsert", null);
  return entry;
}

export function updateFencedHour(
  id: string,
  patch: Partial<Omit<FencedHourSchedule, "id" | "remoteId" | "updatedAt">>,
) {
  const hour = state.fencedHours.find((h) => h.id === id);
  if (!hour) return;
  commit({
    ...state,
    fencedHours: state.fencedHours.map((h) => (h.id === id ? { ...h, ...patch, updatedAt: nowIso() } : h)),
  });
  enqueue("fencedHour", id, "upsert", hour.remoteId);
}

export function toggleFencedHour(id: string) {
  const hour = state.fencedHours.find((h) => h.id === id);
  if (hour) updateFencedHour(id, { enabled: !hour.enabled });
}

export function deleteFencedHour(id: string) {
  const hour = state.fencedHours.find((h) => h.id === id);
  if (!hour) return;
  commit({ ...state, fencedHours: state.fencedHours.filter((h) => h.id !== id) });
  enqueue("fencedHour", id, "delete", hour.remoteId);
}

export function skipFencedHourToday(id: string, key = dateKey(new Date())) {
  const hour = state.fencedHours.find((h) => h.id === id);
  if (!hour || hour.skippedDates.includes(key)) return;
  // Only recent skips matter; keep the list (and the payload) small.
  updateFencedHour(id, { skippedDates: [...hour.skippedDates, key].slice(-30) });
}

export function seedDefaultFencedHour(intent: Intent | null, categories: DistractionCategory[] = []) {
  if (!intent) return;
  ensureDefaultFence(categories);
  if (state.fencedHours.length > 0) return;
  const minutes = INTENT_DEFAULTS[intent].sessionMinutes;
  addFencedHour({
    label: `${INTENT_DEFAULTS[intent].label} block`,
    daysOfWeek: [1, 2, 3, 4, 5],
    startTime: "14:00",
    endTime: minutesToEnd("14:00", minutes),
  });
}

function minutesToEnd(start: string, durationMin: number): string {
  const total = parseHour(start) + durationMin;
  const eh = Math.floor(total / 60) % 24;
  return `${String(eh).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function getFencedHoursForToday(now = new Date()): FencedHourSchedule[] {
  const key = dateKey(now);
  return state.fencedHours.filter(
    (h) => h.enabled && h.daysOfWeek.includes(now.getDay()) && !h.skippedDates.includes(key),
  );
}

// ─── Sessions ───────────────────────────────────────────────────────────────

export function setLastPreset(preset: SessionPreset) {
  commit({ ...state, lastPreset: preset });
}

export function setActiveSession(session: ActiveSession | null) {
  commit({ ...state, activeSession: session });
  // A running session is the one thing that must survive an immediate kill.
  void flushAppState();
}

export function recordEmergencyPassUse(at = nowIso()) {
  commit({ ...state, emergencyPassUses: [...state.emergencyPassUses, at].slice(-20) });
}

export function recordSession(entry: Omit<SessionHistoryEntry, "id" | "remoteId">): SessionHistoryEntry {
  const full: SessionHistoryEntry = { ...entry, id: localId("sess"), remoteId: null };
  commit({
    ...state,
    activeSession: null,
    sessionHistory: [full, ...state.sessionHistory].slice(0, HISTORY_CAP),
    // Don't let the 1-minute tutorial demo overwrite the user's real focus preset.
    lastPreset:
      entry.presetLabel === TUTORIAL_MINI_SESSION_LABEL
        ? state.lastPreset
        : { label: entry.presetLabel, durationMinutes: entry.plannedMinutes },
    unacknowledgedCompletedSession: full,
  });
  void flushAppState();
  // Practice sessions are a rehearsal and stay on the device.
  if (!entry.practice) enqueue("session", full.id, "upsert", null);
  return full;
}

export function setUnacknowledgedCompletedSession(entry: SessionHistoryEntry | null) {
  commit({ ...state, unacknowledgedCompletedSession: entry });
}

// ─── Daily ritual ───────────────────────────────────────────────────────────

export function getDayPlan(now = new Date()): DayPlan {
  const key = dateKey(now);
  return state.dayPlan?.date === key
    ? state.dayPlan
    : { date: key, keystoneTaskIds: [], morningDoneAt: null, eveningDoneAt: null };
}

export function updateDayPlan(patch: Partial<Omit<DayPlan, "date">>, now = new Date()) {
  commit({ ...state, dayPlan: { ...getDayPlan(now), ...patch } });
}

// ─── Sync application (used by pull modules) ────────────────────────────────

export function applySyncedState(patch: Partial<Pick<LocalAppState, "tasks" | "projects" | "fences" | "calendarEvents" | "fencedHours" | "sessionHistory">>) {
  commit({
    ...state,
    ...patch,
    ...(patch.calendarEvents ? { calendarEvents: [...patch.calendarEvents].sort(byStart) } : {}),
  });
}

/**
 * Records the server id after a create; never enqueues (that would loop).
 *
 * Flushes immediately rather than relying on the normal 250ms debounce: an
 * app kill within that window would otherwise strand this row without its
 * remote id, causing a duplicate create on the next sync (O2).
 */
export function setRemoteId(
  collection: "tasks" | "projects" | "fences" | "calendarEvents" | "fencedHours" | "sessionHistory",
  id: string,
  remoteId: string,
) {
  const list = state[collection] as { id: string; remoteId: string | null }[];
  if (!list.some((r) => r.id === id && r.remoteId !== remoteId)) return;
  commit({ ...state, [collection]: list.map((r) => (r.id === id ? { ...r, remoteId } : r)) });
  void flushAppState();
}

// ─── Derived helpers ────────────────────────────────────────────────────────

export type TaskSectionId = "overdue" | "today" | "tomorrow" | "this-week" | "later" | "no-date";

export interface TaskSection {
  id: TaskSectionId;
  title: string;
  tasks: LocalTask[];
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfWeek(d: Date) {
  const x = startOfDay(d);
  x.setDate(x.getDate() + (7 - x.getDay()));
  x.setHours(23, 59, 59, 999);
  return x;
}

export function groupTasks(tasks: LocalTask[], now = new Date()): TaskSection[] {
  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const weekEnd = endOfWeek(now);

  const buckets: Record<TaskSectionId, LocalTask[]> = {
    overdue: [],
    today: [],
    tomorrow: [],
    "this-week": [],
    later: [],
    "no-date": [],
  };

  for (const task of tasks) {
    if (task.completed) continue;
    if (!task.dueAt) {
      buckets["no-date"].push(task);
      continue;
    }
    const due = new Date(task.dueAt);
    const dueDay = startOfDay(due).getTime();
    if (dueDay < today.getTime()) buckets.overdue.push(task);
    else if (dueDay === today.getTime()) buckets.today.push(task);
    else if (dueDay === tomorrow.getTime()) buckets.tomorrow.push(task);
    else if (due <= weekEnd) buckets["this-week"].push(task);
    else buckets.later.push(task);
  }

  const order: { id: TaskSectionId; title: string }[] = [
    { id: "overdue", title: "Overdue" },
    { id: "today", title: "Today" },
    { id: "tomorrow", title: "Tomorrow" },
    { id: "this-week", title: "This week" },
    { id: "later", title: "Later" },
    { id: "no-date", title: "No date" },
  ];

  return order
    .map(({ id, title }) => ({ id, title, tasks: buckets[id] }))
    .filter((s) => s.tasks.length > 0);
}

export function pickNextUpTask(tasks: LocalTask[], now = new Date()): LocalTask | null {
  for (const section of groupTasks(tasks, now)) {
    if (section.tasks.length > 0) return section.tasks[0];
  }
  return null;
}

export function formatFocusHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function parseHour(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// ─── Class Mode (school-bell blocking schedule) ────────────────────────────

/** Replaces the whole timetable; there is only ever one active class schedule. */
export function setClassSchedule(schedule: ClassModeSchedule) {
  commit({
    ...state,
    classSchedule: { ...schedule, id: state.classSchedule?.id ?? localId("class"), updatedAt: nowIso() },
  });
}

export function clearClassSchedule() {
  commit({ ...state, classSchedule: null });
}

// ─── Family Pact (symmetric guardian/teen commitment) ──────────────────────

export function setFamilyPact(pact: FamilyPact) {
  commit({ ...state, familyPact: { ...pact, updatedAt: nowIso() } });
}

export function clearFamilyPact() {
  commit({ ...state, familyPact: null });
}

export function signFamilyPactAsStudent() {
  if (!state.familyPact) return;
  commit({ ...state, familyPact: { ...state.familyPact, studentSignedAt: nowIso(), updatedAt: nowIso() } });
}

export function signFamilyPactAsGuardian() {
  if (!state.familyPact) return;
  commit({ ...state, familyPact: { ...state.familyPact, guardianSignedAt: nowIso(), updatedAt: nowIso() } });
}

// ─── Distraction Debt Ledger ────────────────────────────────────────────────
//
// Every shield hit earns MINUTES_PER_INTERCEPT minutes of "intentional free
// time" (see stats.ts timeReclaimedMinutes). Balance = earned - spent. The
// ledger only stores spends; earned minutes are derived from session history
// so there is nothing to keep in sync.

export function spendDistractionDebt(minutes: number, note: string | null = null): DistractionDebtEntry {
  const entry: DistractionDebtEntry = { id: localId("debt"), minutes, at: nowIso(), note };
  commit({ ...state, distractionDebtSpends: [entry, ...state.distractionDebtSpends].slice(0, 200) });
  return entry;
}

export function totalDistractionDebtSpent(): number {
  return state.distractionDebtSpends.reduce((sum, e) => sum + e.minutes, 0);
}

// ─── Co-Focus Circles (Silent Timber Study Rooms) ──────────────────────────

export function setLocalCircles(circles: LocalCircle[]) {
  commit({ ...state, circles });
}

export function addLocalCircle(circle: LocalCircle) {
  if (state.circles.some((c) => c.id === circle.id || c.inviteCode === circle.inviteCode)) return;
  commit({ ...state, circles: [circle, ...state.circles] });
}

export function leaveLocalCircle(circleId: string) {
  commit({
    ...state,
    circles: state.circles.filter((c) => c.id !== circleId),
    activeCircleId: state.activeCircleId === circleId ? null : state.activeCircleId,
  });
}

export function setActiveCircle(circleId: string | null) {
  commit({ ...state, activeCircleId: circleId });
}

export function updateLocalCirclePresence(
  circleId: string,
  member: Partial<LocalCircleMember> & { userId: string }
) {
  const circle = state.circles.find((c) => c.id === circleId);
  if (!circle) return;

  const existingMembers = circle.members ?? [];
  const idx = existingMembers.findIndex((m) => m.userId === member.userId);
  let updatedMembers: LocalCircleMember[];

  if (idx >= 0) {
    updatedMembers = existingMembers.map((m, i) =>
      i === idx ? { ...m, ...member } : m
    );
  } else {
    updatedMembers = [
      ...existingMembers,
      {
        id: member.id ?? localId("cm"),
        userId: member.userId,
        displayName: member.displayName ?? "Scholar",
        avatarSeed: member.avatarSeed ?? "seed",
        isFocusing: member.isFocusing ?? false,
        currentSubject: member.currentSubject ?? null,
        activeSessionEndsAt: member.activeSessionEndsAt ?? null,
        isSelf: member.isSelf ?? false,
      },
    ];
  }

  const activeCount = updatedMembers.filter((m) => m.isFocusing).length;
  const subjects = [
    ...new Set(
      updatedMembers
        .map((m) => m.currentSubject)
        .filter((s): s is string => typeof s === "string" && s.length > 0)
    ),
  ];

  commit({
    ...state,
    circles: state.circles.map((c) =>
      c.id === circleId
        ? {
            ...c,
            members: updatedMembers,
            activeCount,
            totalMembers: updatedMembers.length,
            focusingSubjects: subjects,
          }
        : c
    ),
  });
}

/**
 * Moves a task to a Kanban column; moving into or out of `done` syncs
 * completion via `toggleTask`.
 */
export function moveTaskKanbanColumn(id: string, target: "todo" | "doing" | "done") {
  const existing = state.tasks.find((t) => t.id === id);
  if (!existing) return;
  if (target === "done") {
    if (!existing.completed) toggleTask(id);
    return;
  }
  if (existing.completed) toggleTask(id);
  commit({
    ...state,
    tasks: state.tasks.map((t) =>
      t.id === id ? { ...t, kanbanColumn: target, updatedAt: nowIso() } : t,
    ),
  });
}

// ─── Streak Freeze / Rest Day ────────────────────────────────────────────────

/**
 * Records a local YYYY-MM-DD rest day so the fence line bridges across it
 * without loss framing. Idempotent if the day is already frozen.
 */
export function freezeStreakDay(dayKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  if (state.streakFrozenDates.includes(dayKey)) return false;
  commit({
    ...state,
    streakFrozenDates: [...state.streakFrozenDates, dayKey].slice(-60),
  });
  return true;
}

// ─── Exam Mode ───────────────────────────────────────────────────────────────

export function addExam(input: Pick<LocalExam, "subject" | "examDate" | "topics" | "taskIds">): LocalExam {
  const exam: LocalExam = {
    id: localId("exam"),
    subject: input.subject.trim(),
    examDate: input.examDate,
    topics: input.topics,
    taskIds: input.taskIds,
    createdAt: nowIso(),
  };
  commit({ ...state, exams: [exam, ...state.exams] });
  return exam;
}

/** Removes the exam with its unfinished tasks and their study blocks; finished work stays. */
export function deleteExam(id: string) {
  const exam = state.exams.find((e) => e.id === id);
  for (const taskId of exam?.taskIds ?? []) {
    if (getTaskById(taskId)?.completed === false) deleteTask(taskId);
  }
  commit({ ...state, exams: state.exams.filter((e) => e.id !== id) });
}
