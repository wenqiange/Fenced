import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { FencedBlocking, sandboxAppsFor, type SandboxApp } from "@fenced/blocking";
import { radii } from "@fenced/ui";
import Animated, { FadeInRight, FadeOutLeft } from "react-native-reanimated";
import { AnimatedPressable, Button, FenceCard, Txt } from "../ui";
import { FenceAssemblyView } from "../fence/FenceAssemblyView";
import { useAppSelector } from "../../hooks/use-app-state";
import { useNow } from "../../hooks/use-now";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../lib/theme";
import {
  getAppState,
  markTutorialSeen,
  setActiveSession,
  setUnacknowledgedCompletedSession,
  type SessionHistoryEntry,
} from "../../lib/local-store";
import {
  hapticLatchClose,
  hapticPicketDrop,
  hapticRelease,
  hapticSelection,
  hapticTaskCheck,
} from "../../lib/haptics";
import { beginSession, finishSession } from "../../lib/session-actions";
import { formatClock, phaseProgress, remainingMs } from "../../lib/session-engine";
import { playSfx } from "../../lib/sound-engine";
import { focusedDurationLabel } from "../../lib/stats";
import {
  TUTORIAL_MINI_SESSION_LABEL,
  TUTORIAL_MINI_SESSION_PICKETS,
  TUTORIAL_TOTAL_STEPS,
  buildTutorialMiniSessionPlan,
  canLaunchTutorialMiniSession,
  isTutorialMiniSession,
  nextTutorialStep,
  prevTutorialStep,
  resolveTutorialSessionMode,
  shouldResetTutorialOnOpen,
} from "../../lib/tutorial-state";

interface AppTutorialModalProps {
  visible: boolean;
  onClose: () => void;
  /** When rendered inside the dedicated `/tutorial` route, skip the nested `<Modal>`. */
  embedded?: boolean;
}

export function AppTutorialModal({ visible, onClose, embedded = false }: AppTutorialModalProps) {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const [currentStep, setCurrentStep] = useState(0);

  const activeSession = useAppSelector((st) => st.activeSession);
  const unacknowledged = useAppSelector((st) => st.unacknowledgedCompletedSession);
  const fenceStyle = useAppSelector((st) => st.settings.fenceStyle);
  const fences = useAppSelector((st) => st.fences);

  const [miniResult, setMiniResult] = useState<SessionHistoryEntry | null>(null);

  // Interactive demo states for slide 2 (task checking) & slide 3 (emergency pass)
  const [demoTaskDone, setDemoTaskDone] = useState(false);
  const [passActive, setPassActive] = useState(false);

  const prevVisibleRef = useRef(false);
  useEffect(() => {
    if (shouldResetTutorialOnOpen(prevVisibleRef.current, visible)) {
      setCurrentStep(0);
      setDemoTaskDone(false);
      setPassActive(false);
      setMiniResult(null);
    }
    prevVisibleRef.current = visible;
  }, [visible]);

  const sessionMode = resolveTutorialSessionMode({
    activeSession,
    completedResult: miniResult,
  });
  const isMiniRunning = visible && sessionMode === "running";
  const now = useNow(1000, isMiniRunning);

  // Reconcile natural completion when SessionRuntime finishes the 1-minute session.
  useEffect(() => {
    if (!visible || !unacknowledged) return;
    if (unacknowledged.presetLabel !== TUTORIAL_MINI_SESSION_LABEL) return;
    setMiniResult(unacknowledged);
    setUnacknowledgedCompletedSession(null);
  }, [visible, unacknowledged]);

  // Real picket-drop feedback while watching Step 1's live session.
  const liveProgress =
    isMiniRunning && activeSession ? phaseProgress(activeSession, now) : 0;
  const filledPickets = isMiniRunning
    ? Math.floor(liveProgress * TUTORIAL_MINI_SESSION_PICKETS)
    : 0;
  const lastFilledRef = useRef(0);
  useEffect(() => {
    if (!isMiniRunning) {
      lastFilledRef.current = 0;
      return;
    }
    if (filledPickets > lastFilledRef.current && filledPickets < TUTORIAL_MINI_SESSION_PICKETS) {
      hapticPicketDrop();
      void playSfx("picket");
    }
    lastFilledRef.current = filledPickets;
  }, [filledPickets, isMiniRunning]);

  // Real shield-hit tracking while the tutorial mini-session is running.
  useEffect(() => {
    if (!isMiniRunning) return;
    return FencedBlocking.onShieldHit(() => {
      const cur = getAppState().activeSession;
      if (!cur || !isTutorialMiniSession(cur)) return;
      setActiveSession({ ...cur, shieldHits: cur.shieldHits + 1 });
    });
  }, [isMiniRunning]);

  const sandboxApps: SandboxApp[] = useMemo(() => {
    const f = fences.find((x) => x.id === activeSession?.fenceId) ?? fences[0];
    return f ? sandboxAppsFor(f) : [];
  }, [fences, activeSession?.fenceId]);

  const handleFinish = useCallback(() => {
    markTutorialSeen(true);
    setCurrentStep(0);
    onClose();
  }, [onClose]);

  const handleNext = () => {
    hapticSelection();
    if (currentStep < TUTORIAL_TOTAL_STEPS - 1) {
      setCurrentStep((prev) => nextTutorialStep(prev));
    } else {
      handleFinish();
    }
  };

  const handleBack = () => {
    hapticSelection();
    if (currentStep > 0) {
      setCurrentStep((prev) => prevTutorialStep(prev));
    }
  };

  const startMiniSession = () => {
    if (!canLaunchTutorialMiniSession(getAppState().activeSession)) return;
    void hapticLatchClose();
    setMiniResult(null);
    beginSession(buildTutorialMiniSessionPlan());
  };

  const endMiniSessionEarly = () => {
    const cur = getAppState().activeSession;
    if (!cur || !isTutorialMiniSession(cur)) return;
    hapticRelease();
    const entry = finishSession(cur, "abandoned");
    setUnacknowledgedCompletedSession(null);
    setMiniResult(entry);
  };

  const simulateBlockedApp = () => {
    const app = sandboxApps.length
      ? sandboxApps[Math.floor(Math.random() * sandboxApps.length)]
      : null;
    FencedBlocking.simulateDistraction(app);
  };

  const toggleDemoTask = () => {
    hapticTaskCheck();
    setDemoTaskDone((prev) => !prev);
  };

  const toggleEmergencyPass = () => {
    void hapticLatchClose();
    setPassActive((prev) => !prev);
  };

  if (!visible) return null;

  const sandbox = FencedBlocking.isSandbox();
  const liveRemaining =
    isMiniRunning && activeSession ? remainingMs(activeSession, now) : 0;
  const completedSeconds = miniResult
    ? (miniResult.focusedSeconds ?? miniResult.durationMinutes * 60)
    : 0;
  const completedProgress = miniResult
    ? Math.min(1, completedSeconds / Math.max(1, miniResult.plannedMinutes * 60))
    : 0;

  const content = (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Header: Progress indicators & Skip button */}
      <View style={styles.header}>
        <View style={styles.indicatorContainer}>
          {Array.from({ length: TUTORIAL_TOTAL_STEPS }).map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.indicatorDot,
                idx === currentStep ? styles.indicatorDotActive : null,
                idx < currentStep ? styles.indicatorDotPassed : null,
              ]}
            />
          ))}
        </View>
        <AnimatedPressable
          onPress={handleFinish}
          accessibilityRole="button"
          accessibilityLabel="Skip tutorial"
          style={styles.skipButton}
        >
          <Txt variant="caption" tone="muted" style={styles.skipText}>
            Skip
          </Txt>
          <Ionicons name="close" size={18} color={t.textMuted} />
        </AnimatedPressable>
      </View>

      {/* Slide Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {currentStep === 0 && (
          <Animated.View entering={FadeInRight.duration(240)} exiting={FadeOutLeft.duration(180)}>
            <View style={styles.badgeRow}>
              <View style={[styles.badgePill, { backgroundColor: t.accentTint }]}>
                <Ionicons name="shield-checkmark" size={14} color={t.accent} />
                <Txt variant="caption" tone="accent" style={styles.badgeText}>
                  STEP 1 OF 4 · REAL 1-MIN SESSION
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              Focus without guilt or shame
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              Try a real 1-minute mini-session right here. It uses the same timer, pickets, and shield lifecycle as a full study block.
            </Txt>

            {/* Real 1-Minute Interactive Mini-Session Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="timer-outline" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    1-minute mini-session
                  </Txt>
                </View>
                <Txt variant="caption" tone="accent" numeric style={{ fontWeight: "700" }}>
                  {sessionMode === "running"
                    ? formatClock(liveRemaining)
                    : sessionMode === "completed" && miniResult
                      ? focusedDurationLabel(miniResult.durationMinutes, miniResult.focusedSeconds)
                      : "01:00"}
                </Txt>
              </View>

              <View style={styles.fenceContainer}>
                <FenceAssemblyView
                  progress={
                    sessionMode === "running"
                      ? liveProgress
                      : sessionMode === "completed"
                        ? completedProgress
                        : 0
                  }
                  pickets={TUTORIAL_MINI_SESSION_PICKETS}
                  styleId={fenceStyle}
                  state={
                    sessionMode === "completed" && miniResult
                      ? miniResult.status === "completed"
                        ? "complete"
                        : "left-early"
                      : "building"
                  }
                  aspect={0.38}
                />
              </View>

              {sessionMode === "idle" && (
                <>
                  <Txt variant="caption" tone="muted" style={{ marginBottom: 10 }}>
                    Runs in practice mode for 60 seconds. Watch pickets drop in real time — or end early to see how partial credit works.
                  </Txt>
                  <AnimatedPressable
                    onPress={startMiniSession}
                    accessibilityRole="button"
                    accessibilityLabel="Start 1-minute mini-session"
                    style={styles.actionPill}
                    pressScale={0.96}
                  >
                    <Ionicons name="play-circle" size={18} color={t.onPrimary} />
                    <Txt variant="caption" style={{ color: t.onPrimary, fontWeight: "600" }}>
                      Start 1-minute mini-session
                    </Txt>
                  </AnimatedPressable>
                </>
              )}

              {sessionMode === "running" && activeSession && (
                <View style={{ gap: 8 }}>
                  <Txt variant="caption" tone="muted" align="center" numeric>
                    Live session running · {activeSession.shieldHits} shield hits
                  </Txt>
                  {sandbox && (
                    <AnimatedPressable
                      onPress={simulateBlockedApp}
                      accessibilityRole="button"
                      style={[styles.secondaryPill, { borderColor: t.borderStrong }]}
                      pressScale={0.96}
                    >
                      <Ionicons name="flask-outline" size={16} color={t.accent} />
                      <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                        Simulate opening a fenced app
                      </Txt>
                    </AnimatedPressable>
                  )}
                  <AnimatedPressable
                    onPress={endMiniSessionEarly}
                    accessibilityRole="button"
                    style={[styles.secondaryPill, { borderColor: t.borderStrong }]}
                    pressScale={0.96}
                  >
                    <Ionicons name="stop-circle-outline" size={16} color={t.textMuted} />
                    <Txt variant="caption" tone="muted" style={{ fontWeight: "600" }}>
                      End early (keeps 70% durability credit)
                    </Txt>
                  </AnimatedPressable>
                </View>
              )}

              {sessionMode === "completed" && miniResult && (
                <View style={{ gap: 10 }}>
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                    {miniResult.status === "completed"
                      ? "1-minute panel complete! Finished blocks count 100% toward your yard durability."
                      : "Ended early — no dead trees, no penalties. Your progress stays and keeps 70% durability credit."}
                  </Txt>
                  <AnimatedPressable
                    onPress={startMiniSession}
                    accessibilityRole="button"
                    style={[styles.secondaryPill, { borderColor: t.borderStrong }]}
                    pressScale={0.96}
                  >
                    <Ionicons name="refresh" size={16} color={t.accent} />
                    <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                      Run 1-minute session again
                    </Txt>
                  </AnimatedPressable>
                </View>
              )}

              {sessionMode === "other-active" && activeSession && (
                <Txt variant="caption" tone="muted">
                  You already have a live session running ({activeSession.presetLabel}), so we kept it untouched.
                </Txt>
              )}
            </FenceCard>

            {/* Core Philosophy Callouts — aligned with packages/core/src/yard.ts */}
            <View style={styles.pointsList}>
              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="leaf-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    No dead trees, no penalties — we celebrate progress
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Yard durability is a moving average of your last 10 sessions: finished blocks earn full credit and ending early still keeps 70% credit, so one interruption never resets you to zero. Every 10 focused minutes plants a picket in your yard.
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="lock-closed-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    On-device app shielding
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Shielding uses your operating system's own controls (Apple Screen Time or Android Usage Access). Fenced never reads your messages, browsing history, or what you do inside blocked apps.
                  </Txt>
                </View>
              </View>
            </View>
          </Animated.View>
        )}

        {currentStep === 1 && (
          <Animated.View entering={FadeInRight.duration(240)} exiting={FadeOutLeft.duration(180)}>
            <View style={styles.badgeRow}>
              <View style={[styles.badgePill, { backgroundColor: t.accentTint }]}>
                <Ionicons name="calendar-outline" size={14} color={t.accent} />
                <Txt variant="caption" tone="accent" style={styles.badgeText}>
                  STEP 2 OF 4 · TASKS & TIME-BLOCKS
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              From agenda to deep work
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              Type tasks naturally in English, Spanish, or Catalan with dates, times, or durations, and connect them straight to a focus block.
            </Txt>

            {/* Interactive Task Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <Txt variant="headline" style={styles.cardHeaderTitle}>
                  Try checking off a task
                </Txt>
                <Txt variant="caption" tone="accent">
                  Live Demo
                </Txt>
              </View>

              <View style={styles.demoTaskRow}>
                <AnimatedPressable
                  onPress={toggleDemoTask}
                  style={styles.taskCheckButton}
                  pressScale={0.88}
                >
                  <Ionicons
                    name={demoTaskDone ? "checkmark-circle" : "ellipse-outline"}
                    size={24}
                    color={demoTaskDone ? t.success : t.borderStrong}
                  />
                </AnimatedPressable>

                <View style={{ flex: 1 }}>
                  <Txt
                    variant="body"
                    style={[
                      styles.demoTaskTitle,
                      demoTaskDone && { textDecorationLine: "line-through", opacity: 0.6 },
                    ]}
                  >
                    Study Biology Chapter 4: Cell Division
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Estimated 45m · High priority
                  </Txt>
                </View>

                <View style={styles.playBadge}>
                  <Ionicons name="play" size={14} color={t.accent} />
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "700" }}>
                    Focus
                  </Txt>
                </View>
              </View>
            </FenceCard>

            {/* Feature Points */}
            <View style={styles.pointsList}>
              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="flash-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    The 3-Minute Wedge (Anti-Inertia)
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Struggling to start? Pick the 3m Wedge when starting a session. Once those 3 minutes finish, Fenced offers to roll your momentum into a 25-minute block.
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="sync-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    Google Calendar sync & .ics export
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Connect Google Calendar (two-way, import only, or export only) to see classes and events next to your focus blocks, or export an .ics file anytime.
                  </Txt>
                </View>
              </View>
            </View>
          </Animated.View>
        )}

        {currentStep === 2 && (
          <Animated.View entering={FadeInRight.duration(240)} exiting={FadeOutLeft.duration(180)}>
            <View style={styles.badgeRow}>
              <View style={[styles.badgePill, { backgroundColor: t.accentTint }]}>
                <Ionicons name="key-outline" size={14} color={t.accent} />
                <Txt variant="caption" tone="accent" style={styles.badgeText}>
                  STEP 3 OF 4 · TRUST & GUARDRAILS
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              Human-first guardrails
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              You stay in control. Fenced adds mindful friction against impulse unlocks without trapping you.
            </Txt>

            {/* Interactive Emergency Pass Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="ticket-outline" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    Emergency Pass System
                  </Txt>
                </View>
                <Txt
                  variant="caption"
                  style={{
                    color: passActive ? t.warning : t.accent,
                    fontWeight: "700",
                  }}
                >
                  {passActive ? "Pass Active (3:00)" : "2/2 passes this week"}
                </Txt>
              </View>

              <Txt variant="body" tone="muted" style={{ fontSize: 13, marginBottom: 12 }}>
                Need a 2FA code or urgent reply? Use one of your 2 weekly passes to lower the shield for 3 minutes without breaking your session — it re-arms automatically.
              </Txt>

              <AnimatedPressable
                onPress={toggleEmergencyPass}
                style={[
                  styles.actionPill,
                  passActive && { backgroundColor: t.warning },
                ]}
                pressScale={0.96}
              >
                <Ionicons
                  name={passActive ? "pause-circle" : "ticket"}
                  size={18}
                  color={passActive ? "#fff" : t.onPrimary}
                />
                <Txt
                  variant="caption"
                  style={{ color: passActive ? "#fff" : t.onPrimary, fontWeight: "600" }}
                >
                  {passActive ? "Pass Active · Shield down for 3m" : "Test an Emergency Pass"}
                </Txt>
              </AnimatedPressable>
            </FenceCard>

            {/* Feature Points */}
            <View style={styles.pointsList}>
              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="timer-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    Strict Mode Delay (5–60 min)
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Optional unresettable delay (5, 15, 30, or 60 minutes, capped lower for child accounts) paired with a breathing screen when you try to leave early.
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="gift-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    Distraction Debt Ledger
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Each blocked reach estimates ~6 minutes of refocus saved — a guilt-free leisure balance you can track and spend in Insights.
                  </Txt>
                </View>
              </View>
            </View>
          </Animated.View>
        )}

        {currentStep === 3 && (
          <Animated.View entering={FadeInRight.duration(240)} exiting={FadeOutLeft.duration(180)}>
            <View style={styles.badgeRow}>
              <View style={[styles.badgePill, { backgroundColor: t.accentTint }]}>
                <Ionicons name="school-outline" size={14} color={t.accent} />
                <Txt variant="caption" tone="accent" style={styles.badgeText}>
                  STEP 4 OF 4 · STUDENT SUPERPOWERS
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              Built for school & real life
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              Timetable automation and mutual commitments built for high school, university, and family harmony.
            </Txt>

            {/* Class Mode preview card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="school" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    Class Mode (School Timetable)
                  </Txt>
                </View>
                <View style={[styles.statusPill, { backgroundColor: t.surfaceAlt }]}>
                  <Txt variant="caption" style={{ color: t.success, fontWeight: "700" }}>
                    Auto-Arm
                  </Txt>
                </View>
              </View>

              <View style={styles.scheduleRow}>
                <View style={styles.schedulePeriod}>
                  <Txt variant="caption" style={{ fontWeight: "700" }}>
                    08:30 – 10:00
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Mathematics
                  </Txt>
                </View>
                <View style={[styles.shieldIndicator, { backgroundColor: t.accentTint }]}>
                  <Ionicons name="shield-checkmark" size={14} color={t.accent} />
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                    Shield Raised
                  </Txt>
                </View>
              </View>

              <View style={[styles.scheduleRow, { borderBottomWidth: 0 }]}>
                <View style={styles.schedulePeriod}>
                  <Txt variant="caption" style={{ fontWeight: "700" }}>
                    10:00 – 10:30
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Morning Break
                  </Txt>
                </View>
                <View style={[styles.shieldIndicator, { backgroundColor: t.surfaceAlt }]}>
                  <Ionicons name="cafe-outline" size={14} color={t.textMuted} />
                  <Txt variant="caption" tone="muted" style={{ fontWeight: "600" }}>
                    Shield Dropped
                  </Txt>
                </View>
              </View>
            </FenceCard>

            {/* Feature Points */}
            <View style={styles.pointsList}>
              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="people-circle-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    Family Pact (Symmetric Trust)
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    A mutual focus agreement signed by student and guardian. Guardians celebrate completed focus goals, without seeing app activity or private task titles.
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="ribbon-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    On-device Focus Certificate
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    Export a portable personal summary of your focus hours, fence line, and yard tier with a local verification code — generated on your device as a record of effort.
                  </Txt>
                </View>
              </View>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      {/* Bottom Navigation Buttons */}
      <View style={styles.footer}>
        {currentStep > 0 ? (
          <AnimatedPressable
            onPress={handleBack}
            style={styles.backButton}
            pressScale={0.96}
          >
            <Ionicons name="arrow-back" size={18} color={t.text} />
            <Txt variant="body" style={{ fontWeight: "600" }}>
              Back
            </Txt>
          </AnimatedPressable>
        ) : (
          <View style={{ width: 80 }} />
        )}

        <Button
          label={currentStep === TUTORIAL_TOTAL_STEPS - 1 ? "Start Focusing" : "Continue"}
          kind="primary"
          icon={currentStep === TUTORIAL_TOTAL_STEPS - 1 ? "rocket-outline" : "arrow-forward"}
          onPress={handleNext}
          style={styles.nextButton}
        />
      </View>
    </SafeAreaView>
  );

  if (embedded) return content;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleFinish}
      statusBarTranslucent
    >
      {content}
    </Modal>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: t.bg,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderColor: t.borderSubtle,
    },
    indicatorContainer: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    indicatorDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: t.borderStrong,
    },
    indicatorDotActive: {
      width: 24,
      backgroundColor: t.accent,
    },
    indicatorDotPassed: {
      backgroundColor: t.accentSoft,
    },
    skipButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    skipText: {
      fontWeight: "600",
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: 22,
      paddingTop: 16,
      paddingBottom: 40,
    },
    badgeRow: {
      flexDirection: "row",
      marginBottom: 10,
    },
    badgePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radii.pill,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.6,
    },
    stepTitle: {
      fontSize: 26,
      fontWeight: "800",
      letterSpacing: -0.5,
      marginBottom: 8,
      color: t.text,
    },
    stepSubtitle: {
      fontSize: 15,
      lineHeight: 22,
      marginBottom: 20,
    },
    interactiveCard: {
      padding: 16,
      borderRadius: radii.lg,
      marginBottom: 20,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.borderSubtle,
    },
    interactiveCardHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    rowAlign: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    cardHeaderTitle: {
      fontWeight: "700",
    },
    fenceContainer: {
      marginVertical: 10,
      paddingHorizontal: 8,
    },
    actionPill: {
      marginTop: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: t.primary,
      borderRadius: radii.md,
      paddingVertical: 12,
      paddingHorizontal: 16,
    },
    secondaryPill: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      borderRadius: radii.md,
      borderWidth: 1,
      paddingVertical: 10,
      paddingHorizontal: 14,
      backgroundColor: t.bg,
    },
    pointsList: {
      gap: 16,
    },
    pointItem: {
      flexDirection: "row",
      gap: 14,
      alignItems: "flex-start",
    },
    pointIconCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
    },
    pointTextContainer: {
      flex: 1,
    },
    pointTitle: {
      fontWeight: "700",
      marginBottom: 3,
      color: t.text,
    },
    demoTaskRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 8,
    },
    taskCheckButton: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
    },
    demoTaskTitle: {
      fontWeight: "600",
      fontSize: 15,
      marginBottom: 2,
    },
    playBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: t.accentTint,
    },
    statusPill: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radii.pill,
    },
    scheduleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderColor: t.borderSubtle,
    },
    schedulePeriod: {
      gap: 2,
    },
    shieldIndicator: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radii.pill,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderColor: t.borderSubtle,
      backgroundColor: t.surface,
    },
    backButton: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    nextButton: {
      minWidth: 150,
    },
  });
