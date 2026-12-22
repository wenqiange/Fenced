import { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { parseTaskInput } from "@fenced/nlp";
import { FencedBlocking, sandboxAppsFor, type SandboxApp } from "@fenced/blocking";
import { radii } from "@fenced/ui";
import { FenceAssemblyView, type FenceState } from "../src/components/fence";
import { GateBreather } from "../src/components/session/GateBreather";
import { ShieldOverlay } from "../src/components/session/ShieldOverlay";
import { AnimatedPressable, BottomSheetModal, Button, IconButton, Txt } from "../src/components/ui";
import { useAppSelector } from "../src/hooks/use-app-state";
import { useNow } from "../src/hooks/use-now";
import { useAuth } from "../src/lib/auth";
import { useApi } from "../src/lib/api";
import { hapticPanelComplete, hapticPicketDrop, hapticRelease } from "../src/lib/haptics";
import { activeLanguage, useTranslation } from "../src/lib/i18n";
import { formatTimeWithArticle } from "../src/lib/i18n/format";
import {
  addTask,
  getAppState,
  getTaskById,
  setActiveSession,
  setUnacknowledgedCompletedSession,
  type SessionHistoryEntry,
} from "../src/lib/local-store";
import { resolvePostSessionRoute, shouldCompleteFirstSession } from "../src/lib/onboarding-flow";
import { getOnboardingState, markFirstSessionCompleted } from "../src/lib/onboarding-state";
import { isTutorialDemo } from "../src/lib/tutorial-state";
import {
  beginSession,
  finishSession,
  markTaskDone,
  passesLeft,
  resumeShield,
  setBreakShield,
  spendEmergencyPass,
} from "../src/lib/session-actions";
import {
  advance,
  cancelStrictUnlock,
  formatClock,
  isShieldPaused,
  phaseProgress,
  remainingMs,
  requestStrictUnlock,
  strictUnlockRemainingMs,
} from "../src/lib/session-engine";
import { AMBIENT_SOUNDS, currentAmbient, playAmbient, playSfx, stopAmbient } from "../src/lib/sound-engine";
import { sessionLabel } from "../src/lib/session-label";
import { MINUTES_PER_INTERCEPT, focusedDurationLabel } from "../src/lib/stats";
import { pushOnboardingProfile } from "../src/lib/sync/profile";
import { FocusThemeProvider, useThemeColors, useThemedStyles, type ThemeColors } from "../src/lib/theme";
import { updateUserSettings } from "../src/lib/local-store";

const PICKETS = 10;

export default function SessionScreen() {
  return (
    <FocusThemeProvider>
      <SessionBody />
    </FocusThemeProvider>
  );
}

function SessionBody() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["session", "common"]);
  const s = useThemedStyles(styles);
  const auth = useAuth();
  const api = useApi();
  const params = useLocalSearchParams<{ onboarding?: string }>();
  const session = useAppSelector((st) => st.activeSession);
  const fenceStyle = useAppSelector((st) => st.settings.fenceStyle);
  const focusSound = useAppSelector((st) => st.settings.focusSound);
  const fences = useAppSelector((st) => st.fences);
  const linkedTask = useAppSelector((st) => st.tasks.find((x) => x.id === st.activeSession?.taskId) ?? null);

  const [summary, setSummary] = useState<SessionHistoryEntry | null>(null);
  const [completedFirstSession, setCompletedFirstSession] = useState(false);
  const startedBeforeFirstSession = useRef(shouldCompleteFirstSession(getOnboardingState()));
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [shield, setShield] = useState<{ appName: string | null } | null>(null);
  const [muted, setMuted] = useState(focusSound === "silence");
  const [parkModal, setParkModal] = useState(false);
  const [parkedThought, setParkedThought] = useState("");
  const [parkedList, setParkedList] = useState<string[]>([]);
  const now = useNow(1000, !!session && !summary);

  function continueWedge() {
    if (!summary) return;
    const task = summary.linkedTaskId ? getTaskById(summary.linkedTaskId) : null;
    beginSession({
      presetLabel: task?.title ?? "Focus",
      presetId: "wedge-deep-block",
      taskId: summary.linkedTaskId,
      fenceId: summary.fenceId,
      durationMinutes: 25,
      cycles: 1,
      breakMinutes: 0,
      strictDelayMinutes: 0,
      practice: false,
    });
    setSummary(null);
  }

  // Cold start mid-session: put the platform shield back up exactly once.
  const resumed = useRef(false);
  useEffect(() => {
    if (session && !resumed.current) {
      resumed.current = true;
      resumeShield(session);
      if (!muted && !currentAmbient() && focusSound !== "silence" && session.phase === "focus") void playAmbient(focusSound);
    }
    const unacknowledged = getAppState().unacknowledgedCompletedSession;
    if (unacknowledged && !summary) {
      setSummary(unacknowledged);
      setUnacknowledgedCompletedSession(null);
      completeFirstSessionIfNeeded(unacknowledged);
      return;
    }

    if (!session && !summary) {
      router.replace("/(tabs)");
    }
  }, [session, summary, muted, focusSound]);

  // SessionRuntime manages headless wall-clock ticks and phase changes at the root.
  // Reconcile unacknowledged completed sessions here if SessionRuntime finished one while active.
  useEffect(() => {
    const unack = getAppState().unacknowledgedCompletedSession;
    if (unack && !summary) {
      setSummary(unack);
      setUnacknowledgedCompletedSession(null);
      completeFirstSessionIfNeeded(unack);
    }
  }, [session, summary]);

  // Picket drop feedback while watching (never while backgrounded).
  const filled = session && session.phase === "focus" ? Math.floor(phaseProgress(session, now) * PICKETS) : 0;
  const lastFilled = useRef(filled);
  useEffect(() => {
    if (filled > lastFilled.current && filled < PICKETS) {
      hapticPicketDrop();
      void playSfx("picket");
    }
    lastFilled.current = filled;
  }, [filled]);

  // Shield hits from the platform (or the sandbox simulator).
  useEffect(
    () =>
      FencedBlocking.onShieldHit((e) => {
        const cur = getAppState().activeSession;
        if (!cur) return;
        // A simulated attempt is a demo: it must not reach the statistics.
        if (!e.simulated) setActiveSession({ ...cur, shieldHits: cur.shieldHits + 1 });
        setShield({ appName: e.appName });
      }),
    [],
  );

  // Android back = "leave early" flow, never an instant exit.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (summary) return false;
      openLeave();
      return true;
    });
    return () => sub.remove();
  });

  function completeFirstSessionIfNeeded(entry?: { presetId?: string | null; presetLabel?: string } | null) {
    // The 1-minute tutorial demo never counts as the first session: acknowledging
    // or leaving it from the banner must not finish onboarding or offer setup early.
    if (isTutorialDemo(entry)) return;
    const pending = shouldCompleteFirstSession(getOnboardingState());
    if (!pending && !startedBeforeFirstSession.current) return;
    startedBeforeFirstSession.current = false;
    setCompletedFirstSession(true);
    if (pending) markFirstSessionCompleted();
    if (auth.isSignedIn) void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
  }

  function openLeave() {
    const cur = getAppState().activeSession;
    if (!cur) return;
    if (cur.strictDelayMinutes > 0) setActiveSession(requestStrictUnlock(cur, new Date()));
    else setConfirmLeave(true);
  }

  function leaveEarly() {
    const cur = getAppState().activeSession;
    if (!cur) return;
    hapticRelease();
    setConfirmLeave(false);
    setSummary(finishSession(cur, "abandoned"));
    setUnacknowledgedCompletedSession(null);
    // A first session cut short still finishes onboarding — never trap the user.
    // The tutorial demo is excluded inside completeFirstSessionIfNeeded.
    completeFirstSessionIfNeeded(cur);
  }

  function toggleMute() {
    if (muted) {
      const next = focusSound === "silence" ? "rain" : focusSound;
      if (focusSound === "silence") updateUserSettings({ focusSound: next });
      void playAmbient(next);
    } else void stopAmbient();
    setMuted(!muted);
  }

  function cycleSound() {
    const ids = AMBIENT_SOUNDS.map((a) => a.id);
    const next = ids[(ids.indexOf(focusSound as (typeof ids)[number]) + 1) % ids.length];
    updateUserSettings({ focusSound: next });
    setMuted(false);
    void playAmbient(next);
  }

  const sandboxApps: SandboxApp[] = useMemo(() => {
    const f = fences.find((x) => x.id === session?.fenceId) ?? fences[0];
    return f ? sandboxAppsFor(f) : [];
  }, [fences, session?.fenceId]);

  function simulate() {
    const app = sandboxApps.length ? sandboxApps[Math.floor(Math.random() * sandboxApps.length)] : null;
    if (!FencedBlocking.simulateDistraction(app)) setShield(null);
  }

  // ─── Summary / celebration ────────────────────────────────────────────────
  if (summary) {
    const postRoute = resolvePostSessionRoute({
      isOnboardingSession: params.onboarding === "1",
      completedFirstSession,
      onboarding: getOnboardingState(),
    });
    return (
      <SessionSummary
        entry={summary}
        styleId={fenceStyle}
        taskTitle={linkedTask?.title ?? null}
        parkedThoughts={parkedList}
        onMarkDone={linkedTask && !linkedTask.completed ? () => markTaskDone(linkedTask.id) : null}
        onKeepGoing={continueWedge}
        continueToSetup={postRoute === "/(onboarding)/age"}
        onDone={() => router.replace(postRoute)}
      />
    );
  }

  if (!session) return <View style={s.container} />;

  // ─── Strict gate ──────────────────────────────────────────────────────────
  const unlockLeft = strictUnlockRemainingMs(session, now);
  if (session.strictDelayMinutes > 0 && unlockLeft !== null) {
    return (
      <SafeAreaView style={s.container}>
        <GateBreather
          remainingMs={unlockLeft}
          delayMinutes={session.strictDelayMinutes}
          onBackToFocus={() => setActiveSession(cancelStrictUnlock(session))}
          onLeave={leaveEarly}
        />
      </SafeAreaView>
    );
  }

  const left = remainingMs(session, now);
  const onBreak = session.phase === "break";
  const paused = isShieldPaused(session, now);
  const until = formatTimeWithArticle(new Date(session.endsAt));
  const fenceState: FenceState = onBreak ? "complete" : "building";
  const sandbox = FencedBlocking.isSandbox();
  const blocking = !sandbox && !session.practice;
  const passes = passesLeft(now);

  return (
    <SafeAreaView style={s.container}>
      <View style={s.top}>
        <View style={{ flex: 1 }}>
          <Txt variant="label" tone="muted">
            {session.totalCycles > 1
              ? tr("live.cycle", {
                  phase: tr(onBreak ? "live.break" : "live.focusing"),
                  current: session.cycleIndex + 1,
                  total: session.totalCycles,
                })
              : session.practice
                ? tr("live.practice")
                : tr("live.focusing")}
          </Txt>
          <Txt variant="headline" numberOfLines={1}>
            {session.taskId ? session.presetLabel : sessionLabel(session.presetLabel)}
          </Txt>
          {session.circleId && (
            <Txt variant="caption" tone="accent" style={{ fontWeight: "700", marginTop: 2 }}>
              👥 {tr("live.inRoom")}
            </Txt>
          )}
        </View>
        <IconButton icon="musical-notes-outline" label={tr("live.changeSound")} onPress={cycleSound} color={t.textMuted} />
        <IconButton
          icon={muted ? "volume-mute-outline" : "volume-medium-outline"}
          label={tr(muted ? "live.unmuteSound" : "live.muteSound")}
          onPress={toggleMute}
          color={t.textMuted}
        />
      </View>

      {/* Scrollable center: on short desktop viewports the tall timer block
          used to get clipped instead of scrolling. */}
      <ScrollView style={s.center} contentContainerStyle={s.centerContent} showsVerticalScrollIndicator={false}>
        <Txt
          variant="display"
          numeric
          align="center"
          style={s.timer}
          accessibilityRole="timer"
          accessibilityLabel={tr("live.minutesLeft", { minutes: Math.ceil(left / 60000) })}
        >
          {formatClock(left)}
        </Txt>
        <Txt variant="callout" tone="muted" align="center" numeric>
          {onBreak ? tr(blocking ? "live.breakUntil" : "live.breakUntilPractice", { time: until }) : tr(blocking ? "live.focusUntil" : "live.focusUntilPractice", { time: until })}
          {!muted && focusSound !== "silence" ? ` · ${tr(`sounds.${focusSound}.label`)}` : ""}
        </Txt>

        <View style={s.fence}>
          <FenceAssemblyView
            progress={onBreak ? 1 : phaseProgress(session, now)}
            pickets={PICKETS}
            styleId={fenceStyle}
            state={fenceState}
          />
        </View>

        {paused && session.shieldPausedUntil && (
          <Animated.View entering={FadeIn} style={s.passBanner} accessibilityLiveRegion="polite">
            <Ionicons name="time-outline" size={16} color={t.breach} />
            <Txt variant="caption" tone="breach" numeric>
              {tr("live.passBanner", { time: formatClock(new Date(session.shieldPausedUntil).getTime() - now.getTime()) })}
            </Txt>
          </Animated.View>
        )}
      </ScrollView>

      <View style={s.bottom}>
        {sandbox && !onBreak && (
          <AnimatedPressable onPress={simulate} style={s.sandboxBtn} accessibilityLabel={tr("live.sandboxTry")}>
            <Ionicons name="flask-outline" size={16} color={t.info} />
            <Txt variant="caption" style={{ color: t.info }}>
              {tr("live.sandboxTry")}
            </Txt>
          </AnimatedPressable>
        )}
        <View style={s.bottomRow}>
          {!onBreak && !paused && passes > 0 && (
            <AnimatedPressable
              onPress={() => spendEmergencyPass(session)}
              accessibilityLabel={tr("live.emergencyPassA11y", { count: passes })}
              style={s.quiet}
            >
              <Txt variant="callout" tone="muted">
                {tr("live.emergencyPass", { count: passes })}
              </Txt>
            </AnimatedPressable>
          )}
          {!onBreak && (
            <AnimatedPressable
              onPress={() => setParkModal(true)}
              accessibilityLabel={tr("live.parkTitle")}
              style={s.quiet}
            >
              <Txt variant="callout" tone="muted">
                {tr("live.parkThought")} 💡
              </Txt>
            </AnimatedPressable>
          )}
          <AnimatedPressable onPress={openLeave} accessibilityLabel={tr("live.leaveEarly")} style={s.quiet}>
            <Txt variant="callout" tone="muted">
              {session.strictDelayMinutes > 0
                ? tr("live.leaveEarlyDelay", { minutes: session.strictDelayMinutes })
                : tr("live.leaveEarly")}
            </Txt>
          </AnimatedPressable>
        </View>
      </View>

      <BottomSheetModal visible={parkModal} onClose={() => setParkModal(false)} title={tr("live.parkTitle")}>
        <View style={{ paddingHorizontal: 20, gap: 12, paddingTop: 4 }}>
          <Txt variant="body" tone="muted">
            {tr("live.parkBody")}
          </Txt>
          <TextInput
            value={parkedThought}
            onChangeText={setParkedThought}
            placeholder={tr("live.parkPlaceholder")}
            placeholderTextColor={t.textMuted}
            style={{
              minHeight: 48,
              borderRadius: radii.md,
              backgroundColor: t.surfaceAlt,
              paddingHorizontal: 12,
              color: t.text,
              fontSize: 16,
            }}
            autoFocus
          />
          <Button
            label={tr("live.parkCta")}
            onPress={() => {
              if (parkedThought.trim()) {
                const parsed = parseTaskInput(parkedThought.trim(), undefined, activeLanguage());
                addTask({
                  title: parsed.title || parkedThought.trim(),
                  priority: parsed.priority,
                  tags: [...new Set([...parsed.tags, tr("live.parkTag")])],
                  dueAt: parsed.dueAt ? parsed.dueAt.toISOString() : null,
                  estimateMinutes: parsed.estimateMinutes,
                  rrule: parsed.rrule,
                });
                hapticPicketDrop();
                setParkedList((prev) => [...prev, parkedThought.trim()]);
                setParkedThought("");
              }
              setParkModal(false);
            }}
          />
        </View>
      </BottomSheetModal>

      <BottomSheetModal visible={confirmLeave} onClose={() => setConfirmLeave(false)} title={tr("live.leaveTitle")}>
        <View style={{ paddingHorizontal: 20, gap: 10, paddingTop: 4 }}>
          <Txt variant="body" tone="muted">
            {tr("live.leaveBody")}
          </Txt>
          <Button label={tr("live.keepFocusing")} onPress={() => setConfirmLeave(false)} />
          <Button label={tr("live.leaveEarly")} kind="ghost" onPress={leaveEarly} />
        </View>
      </BottomSheetModal>

      <ShieldOverlay
        visible={!!shield}
        appName={shield?.appName ?? null}
        endsAt={new Date(session.endsAt)}
        sandbox={sandbox}
        styleId={fenceStyle}
        passesLeft={passes}
        onReturn={() => setShield(null)}
        onEmergencyPass={() => {
          spendEmergencyPass(session);
          setShield(null);
        }}
      />
    </SafeAreaView>
  );
}

function SessionSummary({
  entry,
  styleId,
  taskTitle,
  parkedThoughts = [],
  onMarkDone,
  onKeepGoing,
  continueToSetup,
  onDone,
}: {
  entry: SessionHistoryEntry;
  styleId: string;
  taskTitle: string | null;
  parkedThoughts?: string[];
  onMarkDone: (() => void) | null;
  onKeepGoing?: (() => void) | null;
  continueToSetup?: boolean;
  onDone: () => void;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["session", "common", "onboarding"]);
  const s = useThemedStyles(styles);
  const [marked, setMarked] = useState(false);
  const complete = entry.status === "completed";
  const hits = entry.shieldHits;
  // Never round 20 real seconds to "0m": legacy entries fall back to minutes.
  const focusedLabel = focusedDurationLabel(entry.durationMinutes, entry.focusedSeconds);
  const seconds = entry.focusedSeconds ?? entry.durationMinutes * 60;

  return (
    <SafeAreaView style={s.container}>
      <ScrollView contentContainerStyle={s.summaryScroll} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeIn.duration(300)}>
          {/* The fence shows the real progress, partial pickets included. */}
          <FenceAssemblyView
            progress={Math.min(1, seconds / Math.max(1, entry.plannedMinutes * 60))}
            pickets={PICKETS}
            styleId={styleId}
            state={complete ? "complete" : "left-early"}
          />
        </Animated.View>
        <Animated.View entering={FadeInUp.delay(450).duration(350)} style={{ width: "100%" }}>
          {parkedThoughts.length > 0 && (
            <View
              style={{
                marginBottom: 14,
                padding: 12,
                borderRadius: radii.md,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: t.border,
                gap: 4,
              }}
            >
              <Txt variant="label" tone="accent">
                {tr("summary.parked", { count: parkedThoughts.length })}
              </Txt>
              {parkedThoughts.map((thought, idx) => (
                <Txt key={`${idx}-${thought}`} variant="callout" numberOfLines={2}>
                  • {thought}
                </Txt>
              ))}
            </View>
          )}
          <Txt variant="title1" align="center" style={{ marginTop: 24 }} accessibilityRole="header">
            {tr(complete ? "summary.complete" : "summary.leftEarly")}
          </Txt>
          <Txt variant="body" tone="muted" align="center" numeric style={{ marginTop: 6 }}>
            {complete
              ? tr("summary.completeBody", { minutes: entry.durationMinutes })
              : tr("summary.leftBody", { focused: focusedLabel, planned: entry.plannedMinutes })}
          </Txt>

          <View style={s.stats}>
            <Stat value={focusedLabel} label={tr("summary.focused")} />
            {!entry.practice && !FencedBlocking.isSandbox() && (
              <Stat value={String(hits)} label={tr("summary.hits", { count: hits })} />
            )}
            {hits > 0 && <Stat value={`~${hits * MINUTES_PER_INTERCEPT}m`} label={tr("summary.reclaimed")} />}
          </View>
          {hits > 0 && (
            <Txt variant="caption" tone="muted" align="center">
              {tr("summary.reached", { count: hits })}
            </Txt>
          )}
          {hits > 0 && (
            <Txt variant="micro" tone="muted" align="center" style={{ marginTop: 4 }}>
              {tr("summary.estimate", { minutes: MINUTES_PER_INTERCEPT })}
            </Txt>
          )}

          {entry.plannedMinutes <= 3 && complete && onKeepGoing && (
            <View style={{ marginTop: 16, padding: 14, borderRadius: radii.md, backgroundColor: t.surfaceAlt, gap: 6 }}>
              <Txt variant="headline" align="center" tone="accent">
                {tr("summary.inertiaTitle")}
              </Txt>
              <Txt variant="caption" tone="muted" align="center">
                {tr("summary.inertiaBody")}
              </Txt>
              <Button
                label={tr("summary.keepMomentum")}
                kind="primary"
                onPress={onKeepGoing}
                style={{ marginTop: 6 }}
              />
            </View>
          )}

          {onMarkDone && taskTitle && !marked && (
            <Button
              label={tr("summary.markDone", { title: taskTitle })}
              kind="secondary"
              icon="checkmark-circle-outline"
              style={{ marginTop: 24 }}
              onPress={() => {
                onMarkDone();
                setMarked(true);
              }}
            />
          )}
        </Animated.View>
      </ScrollView>
      {/* Sticky CTA: "Done" stays visible even on short desktop viewports. */}
      <View style={s.summaryFooter}>
        <Button label={continueToSetup ? tr("onboarding:first.continueSetup") : tr("common:done")} onPress={onDone} />
      </View>
    </SafeAreaView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Txt variant="title2" numeric>
        {value}
      </Txt>
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
    </View>
  );
}

const styles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 8, gap: 4 },
    center: { flex: 1 },
    centerContent: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24 },
    timer: { fontSize: 72, lineHeight: 80, letterSpacing: 1, fontWeight: "300", color: t.text },
    fence: { marginTop: 36, paddingHorizontal: 8 },
    passBanner: {
      flexDirection: "row",
      gap: 6,
      alignItems: "center",
      alignSelf: "center",
      marginTop: 20,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.pill,
      backgroundColor: t.breachSoft,
    },
    bottom: { paddingHorizontal: 20, paddingBottom: 12, gap: 8 },
    bottomRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12 },
    quiet: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
    summaryScroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 16 },
    summaryFooter: { paddingHorizontal: 24, paddingVertical: 12, borderTopWidth: 1, borderColor: t.borderSubtle },
    sandboxBtn: {
      flexDirection: "row",
      gap: 6,
      alignItems: "center",
      alignSelf: "center",
      minHeight: 40,
      paddingHorizontal: 14,
      borderRadius: radii.pill,
      backgroundColor: t.infoSoft,
    },
    stats: { flexDirection: "row", marginTop: 28, marginBottom: 12 },
  });
