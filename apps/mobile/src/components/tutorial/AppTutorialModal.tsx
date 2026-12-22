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
import { useTranslation } from "../../lib/i18n";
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
import { sessionLabel } from "../../lib/session-label";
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
  const { t: tr } = useTranslation(["onboarding", "common"]);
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
          accessibilityLabel={tr("tutorial.skipA11y")}
          style={styles.skipButton}
        >
          <Txt variant="caption" tone="muted" style={styles.skipText}>
            {tr("tutorial.skip")}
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
                  {tr("tutorial.step1.badge")}
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              {tr("tutorial.step1.title")}
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              {tr("tutorial.step1.subtitle")}
            </Txt>

            {/* Real 1-Minute Interactive Mini-Session Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="timer-outline" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    {tr("tutorial.step1.cardTitle")}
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
                    {tr("tutorial.step1.idleBody")}
                  </Txt>
                  <AnimatedPressable
                    onPress={startMiniSession}
                    accessibilityRole="button"
                    accessibilityLabel={tr("tutorial.step1.startCta")}
                    style={styles.actionPill}
                    pressScale={0.96}
                  >
                    <Ionicons name="play-circle" size={18} color={t.onPrimary} />
                    <Txt variant="caption" style={{ color: t.onPrimary, fontWeight: "600" }}>
                      {tr("tutorial.step1.startCta")}
                    </Txt>
                  </AnimatedPressable>
                </>
              )}

              {sessionMode === "running" && activeSession && (
                <View style={{ gap: 8 }}>
                  <Txt variant="caption" tone="muted" align="center" numeric>
                    {tr("tutorial.step1.runningStatus", { count: activeSession.shieldHits })}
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
                        {tr("tutorial.step1.simulateCta")}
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
                      {tr("tutorial.step1.endEarlyCta")}
                    </Txt>
                  </AnimatedPressable>
                </View>
              )}

              {sessionMode === "completed" && miniResult && (
                <View style={{ gap: 10 }}>
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                    {tr(
                      miniResult.status === "completed"
                        ? "tutorial.step1.completedFull"
                        : "tutorial.step1.completedEarly",
                    )}
                  </Txt>
                  <AnimatedPressable
                    onPress={startMiniSession}
                    accessibilityRole="button"
                    style={[styles.secondaryPill, { borderColor: t.borderStrong }]}
                    pressScale={0.96}
                  >
                    <Ionicons name="refresh" size={16} color={t.accent} />
                    <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                      {tr("tutorial.step1.runAgainCta")}
                    </Txt>
                  </AnimatedPressable>
                </View>
              )}

              {sessionMode === "other-active" && activeSession && (
                <Txt variant="caption" tone="muted">
                  {tr("tutorial.step1.otherActive", {
                    label: sessionLabel(activeSession.presetLabel),
                  })}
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
                    {tr("tutorial.step1.durabilityTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step1.durabilityBody")}
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="lock-closed-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    {tr("tutorial.step1.privacyTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step1.privacyBody")}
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
                  {tr("tutorial.step2.badge")}
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              {tr("tutorial.step2.title")}
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              {tr("tutorial.step2.subtitle")}
            </Txt>

            {/* Interactive Task Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <Txt variant="headline" style={styles.cardHeaderTitle}>
                  {tr("tutorial.step2.cardTitle")}
                </Txt>
                <Txt variant="caption" tone="accent">
                  {tr("tutorial.step2.cardTag")}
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
                    {tr("tutorial.step2.demoTaskTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step2.demoTaskMeta")}
                  </Txt>
                </View>

                <View style={styles.playBadge}>
                  <Ionicons name="play" size={14} color={t.accent} />
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "700" }}>
                    {tr("tutorial.step2.demoFocusPill")}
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
                    {tr("tutorial.step2.wedgeTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step2.wedgeBody")}
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="sync-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    {tr("tutorial.step2.calendarTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step2.calendarBody")}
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
                  {tr("tutorial.step3.badge")}
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              {tr("tutorial.step3.title")}
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              {tr("tutorial.step3.subtitle")}
            </Txt>

            {/* Interactive Emergency Pass Card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="ticket-outline" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    {tr("tutorial.step3.cardTitle")}
                  </Txt>
                </View>
                <Txt
                  variant="caption"
                  style={{
                    color: passActive ? t.warning : t.accent,
                    fontWeight: "700",
                  }}
                >
                  {tr(passActive ? "tutorial.step3.passStatusActive" : "tutorial.step3.passStatusReady")}
                </Txt>
              </View>

              <Txt variant="body" tone="muted" style={{ fontSize: 13, marginBottom: 12 }}>
                {tr("tutorial.step3.cardBody")}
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
                  {tr(passActive ? "tutorial.step3.passCtaActive" : "tutorial.step3.passCtaIdle")}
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
                    {tr("tutorial.step3.strictTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step3.strictBody")}
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="gift-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    {tr("tutorial.step3.debtTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step3.debtBody")}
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
                  {tr("tutorial.step4.badge")}
                </Txt>
              </View>
            </View>

            <Txt variant="title1" style={styles.stepTitle}>
              {tr("tutorial.step4.title")}
            </Txt>
            <Txt variant="body" tone="muted" style={styles.stepSubtitle}>
              {tr("tutorial.step4.subtitle")}
            </Txt>

            {/* Class Mode preview card */}
            <FenceCard style={styles.interactiveCard}>
              <View style={styles.interactiveCardHeader}>
                <View style={styles.rowAlign}>
                  <Ionicons name="school" size={18} color={t.accent} />
                  <Txt variant="headline" style={styles.cardHeaderTitle}>
                    {tr("tutorial.step4.cardTitle")}
                  </Txt>
                </View>
                <View style={[styles.statusPill, { backgroundColor: t.surfaceAlt }]}>
                  <Txt variant="caption" style={{ color: t.success, fontWeight: "700" }}>
                    {tr("tutorial.step4.autoArm")}
                  </Txt>
                </View>
              </View>

              <View style={styles.scheduleRow}>
                <View style={styles.schedulePeriod}>
                  <Txt variant="caption" style={{ fontWeight: "700" }}>
                    08:30 – 10:00
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step4.period1Name")}
                  </Txt>
                </View>
                <View style={[styles.shieldIndicator, { backgroundColor: t.accentTint }]}>
                  <Ionicons name="shield-checkmark" size={14} color={t.accent} />
                  <Txt variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                    {tr("tutorial.step4.shieldRaised")}
                  </Txt>
                </View>
              </View>

              <View style={[styles.scheduleRow, { borderBottomWidth: 0 }]}>
                <View style={styles.schedulePeriod}>
                  <Txt variant="caption" style={{ fontWeight: "700" }}>
                    10:00 – 10:30
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step4.period2Name")}
                  </Txt>
                </View>
                <View style={[styles.shieldIndicator, { backgroundColor: t.surfaceAlt }]}>
                  <Ionicons name="cafe-outline" size={14} color={t.textMuted} />
                  <Txt variant="caption" tone="muted" style={{ fontWeight: "600" }}>
                    {tr("tutorial.step4.shieldDropped")}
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
                    {tr("tutorial.step4.pactTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step4.pactBody")}
                  </Txt>
                </View>
              </View>

              <View style={styles.pointItem}>
                <View style={[styles.pointIconCircle, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="ribbon-outline" size={20} color={t.accent} />
                </View>
                <View style={styles.pointTextContainer}>
                  <Txt variant="body" style={styles.pointTitle}>
                    {tr("tutorial.step4.certTitle")}
                  </Txt>
                  <Txt variant="caption" tone="muted">
                    {tr("tutorial.step4.certBody")}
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
              {tr("common:back")}
            </Txt>
          </AnimatedPressable>
        ) : (
          <View style={{ width: 80 }} />
        )}

        <Button
          label={currentStep === TUTORIAL_TOTAL_STEPS - 1 ? tr("tutorial.finish") : tr("common:continue")}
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
      flexWrap: "wrap",
      gap: 6,
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    rowAlign: {
      flexDirection: "row",
      flexShrink: 1,
      alignItems: "center",
      gap: 6,
    },
    cardHeaderTitle: {
      flexShrink: 1,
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
      flexWrap: "wrap",
      gap: 6,
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderColor: t.borderSubtle,
    },
    schedulePeriod: {
      flexShrink: 1,
      gap: 2,
    },
    shieldIndicator: {
      flexDirection: "row",
      flexShrink: 1,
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
