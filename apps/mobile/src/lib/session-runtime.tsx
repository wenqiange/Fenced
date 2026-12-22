import { useEffect, useRef } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { FencedBlocking } from "@fenced/blocking";
import { getAppState, isAppStateHydrated, setActiveSession } from "./local-store";
import { advance, isShieldPaused } from "./session-engine";
import { finishSession, resumeShield, setBreakShield, shieldSelectionFor } from "./session-actions";
import { shouldCompleteFirstSession } from "./onboarding-flow";
import { getOnboardingState, isOnboardingHydrated, markFirstSessionCompleted, setPracticeMode } from "./onboarding-state";
import { isTutorialMiniSession } from "./tutorial-state";
import { hapticPanelComplete } from "./haptics";
import { playSfx } from "./sound-engine";
import { standingShield } from "./standing-shield";

/**
 * Permissions are switched on and off in system Settings, outside the app, so
 * whether sessions really block is re-read each time the app comes back.
 */
async function refreshPracticeMode() {
  if (FencedBlocking.isSandbox()) return;
  const status = await FencedBlocking.getAuthorizationStatus();
  // iOS reports notDetermined for a moment after launch.
  if (Platform.OS === "ios" && status === "notDetermined") return;
  const practice = status !== "approved";
  if (isOnboardingHydrated() && getOnboardingState().practiceMode !== practice) setPracticeMode(practice);
}

/**
 * Headless root runtime managing session lifecycle and wall-clock state.
 *
 * Runs continuously at app root regardless of current screen, guaranteeing that
 * session progression, phase transitions, and emergency pass expirations never
 * stall when navigating away from the session view.
 */
export function SessionRuntime() {
  const lastState = useRef<AppStateStatus>(AppState.currentState);
  /** What the platform was last told to follow while no session runs; null = unknown. */
  const standing = useRef<string | null>(null);

  useEffect(() => {
    /** Hands scheduled blocks and Class Mode to the platform, which follows them with the app closed. */
    function standingTick() {
      const next = standingShield(getAppState(), new Date());
      const selection = shieldSelectionFor(next?.fenceId ?? null);
      const key = next ? JSON.stringify([selection, next.windows]) : "";
      if (key === standing.current) return;
      standing.current = key;
      void (next ? FencedBlocking.applyShield(selection, next.windows) : FencedBlocking.clearShield());
    }

    function tick() {
      // Before the store loads, "no session" would lower a running shield.
      if (!isAppStateHydrated()) return;
      const cur = getAppState().activeSession;
      // A manually started session always takes priority over the schedule.
      if (!cur) {
        standingTick();
        return;
      }
      standing.current = null;
      const now = new Date();

      // Check if emergency pass expired while shield was paused
      if (cur.shieldPausedUntil && !isShieldPaused(cur, now)) {
        setActiveSession({ ...cur, shieldPausedUntil: null });
        if (cur.phase === "focus") {
          resumeShield(cur);
        }
      }

      const r = advance(cur, now);
      if (r.done) {
        void hapticPanelComplete();
        finishSession(r.session, "completed", new Date(r.session.endsAt));
        if (!isTutorialMiniSession(r.session) && shouldCompleteFirstSession(getOnboardingState())) {
          markFirstSessionCompleted();
        }
        return;
      }
      if (r.changed) {
        setActiveSession(r.session);
        setBreakShield(r.session.phase === "break", r.session);
        void playSfx(r.session.phase === "break" ? "panel" : "latch");
      }
    }

    const interval = setInterval(tick, 1000);

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (lastState.current.match(/inactive|background/) && nextState === "active") {
        // App returned to foreground: immediately reconcile wall-clock state.
        // Permissions may have been granted meanwhile, so arm the schedule again.
        standing.current = null;
        tick();
        void refreshPracticeMode();
        void FencedBlocking.drainShieldHits();
      }
      lastState.current = nextState;
    });

    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return null;
}
