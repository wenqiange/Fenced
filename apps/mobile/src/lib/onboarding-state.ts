import type { AgeBand, AssuranceMethod } from "@fenced/core";
import {
  childrensCodeApplies,
  getConsentAge,
  resolveAgeBand,
  requiresParentalConsent,
} from "@fenced/policy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DISTRACTION_CATEGORIES,
  INTENT_DEFAULTS,
  inferLegacyOnboardingFlags,
  reconcileRemoteOnboardingPatch,
  resolveDefaultSessionMinutes,
  type DistractionCategory,
  type Intent,
} from "./onboarding-flow";

export { DISTRACTION_CATEGORIES, INTENT_DEFAULTS, type DistractionCategory, type Intent };

export interface OnboardingState {
  ageBand: AgeBand | null;
  jurisdiction: string;
  assuranceMethod: AssuranceMethod | null;
  childrensCodeApplies: boolean;
  needsGuardianConsent: boolean;
  guardianEmail: string | null;
  intent: Intent | null;
  categories: DistractionCategory[];
  practiceMode: boolean;
  completed: boolean;
  /** True once the quick-start first session has finished (or been ended early). */
  firstSessionCompleted: boolean;
  /** True once the post-first-session setup (age, privacy, permissions, calendar) finishes. */
  deferredSetupCompleted: boolean;
  /** Task created during the quick-start "¿Qué tienes que estudiar hoy?" step. */
  firstTaskId: string | null;
  /** Duration chosen during the quick-start "¿Cuánto tiempo?" step. */
  firstSessionMinutes: number | null;
  signedIn: boolean;
  displayName: string | null;
}

const STORAGE_KEY = "fenced.onboarding.v1";

const defaults: OnboardingState = {
  ageBand: null,
  jurisdiction: "US",
  assuranceMethod: null,
  childrensCodeApplies: false,
  needsGuardianConsent: false,
  guardianEmail: null,
  intent: null,
  categories: [],
  practiceMode: false,
  completed: false,
  firstSessionCompleted: false,
  deferredSetupCompleted: false,
  firstTaskId: null,
  firstSessionMinutes: null,
  signedIn: false,
  displayName: null,
};

let state: OnboardingState = { ...defaults };
let hydrated = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

async function persist() {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Local persistence is best-effort in MVP scaffold.
  }
}

export function subscribeOnboarding(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOnboardingState(): OnboardingState {
  return state;
}

export function isOnboardingHydrated() {
  return hydrated;
}

export async function hydrateOnboarding(): Promise<OnboardingState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      // Drop birth data persisted by older builds: only the band is kept.
      const { birthMonth: _m, birthYear: _y, ...rest } = JSON.parse(raw);
      const flags = inferLegacyOnboardingFlags(rest);
      state = { ...defaults, ...rest, ...flags };
      if (_m != null || _y != null) void persist();
    }
  } catch {
    state = { ...defaults };
  }
  hydrated = true;
  notify();
  return state;
}

export function ageFromMonthYear(month: number, year: number, now = new Date()): number {
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month) age -= 1;
  return age;
}

/**
 * Derives the age band on-device. Month and year are used once and dropped —
 * they are never stored, locally or remotely (docs/06-youth-compliance.md).
 */
export function applyAgeAssurance(month: number, year: number, jurisdiction: string) {
  const age = ageFromMonthYear(month, year);
  const ageBand = resolveAgeBand(age, jurisdiction);
  state = {
    ...state,
    jurisdiction,
    ageBand,
    assuranceMethod: "neutral-screen",
    childrensCodeApplies: childrensCodeApplies(age, jurisdiction),
    needsGuardianConsent: requiresParentalConsent(ageBand, jurisdiction),
  };
  void persist();
  notify();
  return { age, ageBand, consentAge: getConsentAge(jurisdiction) };
}

export function setGuardianEmail(email: string) {
  state = { ...state, guardianEmail: email };
  void persist();
  notify();
}

export function setIntent(intent: Intent) {
  state = { ...state, intent };
  void persist();
  notify();
}

export function setCategories(categories: DistractionCategory[]) {
  state = { ...state, categories };
  void persist();
  notify();
}

export function setPracticeMode(value: boolean) {
  state = { ...state, practiceMode: value };
  void persist();
  notify();
}

export function setFirstTaskId(taskId: string | null) {
  state = { ...state, firstTaskId: taskId };
  void persist();
  notify();
}

export function setFirstSessionMinutes(minutes: number | null) {
  state = { ...state, firstSessionMinutes: minutes };
  void persist();
  notify();
}

/**
 * Called when the quick-start first session completes or is ended early.
 * Marks `completed` so sign-in/boot never traps the user back in welcome,
 * while leaving `deferredSetupCompleted` open until the follow-up questions finish.
 */
export function markFirstSessionCompleted() {
  state = {
    ...state,
    firstSessionCompleted: true,
    completed: true,
  };
  void persist();
  notify();
}

export function completeDeferredSetup() {
  state = {
    ...state,
    completed: true,
    deferredSetupCompleted: true,
  };
  void persist();
  notify();
}

export function markSignedIn(displayName?: string) {
  state = {
    ...state,
    signedIn: true,
    displayName: displayName ?? state.displayName ?? "You",
  };
  void persist();
  notify();
}

export function markSignedOut() {
  state = { ...state, signedIn: false };
  void persist();
  notify();
}

export function completeOnboarding() {
  state = { ...state, completed: true };
  void persist();
  notify();
}

export function getDefaultSessionMinutes(): number {
  return resolveDefaultSessionMinutes(state);
}

export function updateOnboardingState(patch: Partial<OnboardingState>) {
  const reconciled = reconcileRemoteOnboardingPatch(state, patch);
  state = { ...state, ...reconciled };
  void persist();
  notify();
}

export async function resetOnboarding() {
  state = { ...defaults };
  await AsyncStorage.removeItem(STORAGE_KEY);
  notify();
}
