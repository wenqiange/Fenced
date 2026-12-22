import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { isDateOnly } from "@fenced/nlp";
import { calculateLoadScore, computeYardProgression } from "@fenced/core";
import { radii } from "@fenced/ui";
import Animated, { FadeInDown, LinearTransition } from "react-native-reanimated";
import { FenceLineStreakBanner } from "../../src/components/fence";
import { AppTutorialModal } from "../../src/components/tutorial";
import {
  EveningRitualSheet,
  MorningRitualSheet,
  RitualCard,
  useRitualPrompt,
} from "../../src/components/today/DailyRitual";
import { AnimatedCheck, AnimatedPressable, EmptyState, FenceCard, InfoTip, SectionHeader, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useProgress } from "../../src/hooks/use-progress";
import { getTodayEmptyState } from "../../src/lib/empty-states";
import { hapticTaskCheck } from "../../src/lib/haptics";
import { useTranslation } from "../../src/lib/i18n";
import { formatDate, formatTime } from "../../src/lib/i18n/format";
import {
  formatFocusHours,
  getFencedHoursForToday,
  pickNextUpTask,
  toggleTask,
  updateTask,
  type LocalTask,
} from "../../src/lib/local-store";
import { needsDeferredSetup, shouldAutoShowTutorial } from "../../src/lib/onboarding-flow";
import { getDefaultSessionMinutes, INTENT_DEFAULTS } from "../../src/lib/onboarding-state";
import { useAuth } from "../../src/lib/auth";
import { fencedHourDisplayLabel, sessionLabel } from "../../src/lib/session-label";
import { dateKey } from "../../src/lib/stats";
import { isFloatingRecurring, isOverdue, overdueTasks, rescheduleWithNudge, todayMoveIsOfferable } from "../../src/lib/tasks";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

function greeting(h: number) {
  if (h < 5) return "lateNight";
  if (h < 12) return "morning";
  if (h < 18) return "afternoon";
  return "evening";
}

const timeOf = (iso: string) => formatTime(new Date(iso));

type AgendaItem =
  | { kind: "task"; at: string | null; task: LocalTask }
  | { kind: "event"; at: string; id: string; title: string; endAt: string; block: boolean };

export default function TodayScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["today", "metrics"]);
  const s = useThemedStyles(createStyles);
  const { onboarding } = useOnboarding();
  const { isSignedIn } = useAuth();
  const tasks = useAppSelector((st) => st.tasks);
  const events = useAppSelector((st) => st.calendarEvents);
  const lastPreset = useAppSelector((st) => st.lastPreset);
  const plan = useAppSelector((st) => st.dayPlan);
  const fencedHours = useAppSelector((st) => st.fencedHours);
  const history = useAppSelector((st) => st.sessionHistory);
  const progress = useProgress();

  const now = new Date();
  const today = dateKey(now);

  const yard = useMemo(() => computeYardProgression(history || []), [history]);

  const todayLoad = useMemo(() => {
    // Overdue tasks still weigh on today's load — hiding them here is what
    // made Today's score contradict the task detail screen.
    const todayTasks = tasks.filter((x) => !x.completed && (x.dueAt ? dateKey(new Date(x.dueAt)) <= today : true));
    if (todayTasks.length === 0) return null;
    const prioOrder = { urgent: 5, high: 4, medium: 3, low: 2, none: 1 };
    let highestPrio: LocalTask["priority"] = "none";
    let totalMins = 0;
    let totalChecks = 0;
    let totalBlocked = 0;
    const allTags: string[] = [];

    for (const taskItem of todayTasks) {
      if ((prioOrder[taskItem.priority] || 1) > (prioOrder[highestPrio] || 1)) {
        highestPrio = taskItem.priority;
      }
      totalMins += taskItem.estimateMinutes || 30;
      totalChecks += taskItem.checklist?.length || 0;
      totalBlocked += taskItem.blockedByTaskIds?.length || 0;
      allTags.push(...(taskItem.tags || []));
    }

    return calculateLoadScore({
      priority: highestPrio,
      estimateMinutes: totalMins,
      checklistLength: totalChecks,
      blockedByCount: totalBlocked,
      tags: allTags,
    });
  }, [tasks, today]);
  const ritual = useRitualPrompt();
  const hasSeenTutorial = useAppSelector((st) => st.settings.hasSeenTutorial);
  const [sheet, setSheet] = useState<"morning" | "evening" | null>(null);
  const [tutorialVisible, setTutorialVisible] = useState(false);

  useEffect(() => {
    if (shouldAutoShowTutorial({ hasSeenTutorial, onboarding })) {
      setTutorialVisible(true);
    }
  }, [hasSeenTutorial, onboarding.deferredSetupCompleted]);

  const keystoneIds = plan?.date === today ? plan.keystoneTaskIds : [];
  const keystones = keystoneIds.map((id) => tasks.find((x) => x.id === id)).filter((x): x is LocalTask => !!x);
  // Overdue tasks already get their own block below — "Next up" must not
  // duplicate them.
  const nextUp = pickNextUpTask(tasks.filter((x) => !keystoneIds.includes(x.id) && !isOverdue(x)));
  const overdue = useMemo(() => overdueTasks(tasks), [tasks, today]);

  const moveOverdue = (id: string, offset: number) => {
    const taskItem = tasks.find((x) => x.id === id);
    if (!taskItem) return;
    updateTask(id, { dueAt: rescheduleWithNudge(taskItem, offset) });
  };
  const fencedToday = useMemo(() => getFencedHoursForToday(), [fencedHours]); // eslint-disable-line react-hooks/exhaustive-deps

  const duration = lastPreset?.durationMinutes ?? getDefaultSessionMinutes();
  // The last session may have been on a task: reopen it with that task, unless it is done.
  const presetTask = lastPreset ? tasks.find((x) => x.title === lastPreset.label) : undefined;
  const presetName = sessionLabel((presetTask?.completed ? null : lastPreset?.label) ?? (onboarding.intent ? INTENT_DEFAULTS[onboarding.intent].label : "Focus"));

  const agenda = useMemo<AgendaItem[]>(() => {
    const items: AgendaItem[] = [];
    for (const task of tasks) {
      if (task.completed && !(task.completedAt && dateKey(new Date(task.completedAt)) === today)) continue;
      if (task.dueAt && dateKey(new Date(task.dueAt)) === today) items.push({ kind: "task", at: task.dueAt, task });
    }
    for (const e of events) {
      if (dateKey(new Date(e.startAt)) !== today) continue;
      items.push({ kind: "event", at: e.startAt, id: e.id, title: e.title, endAt: e.endAt, block: e.source === "time-block" });
    }
    return items.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  }, [tasks, events, today]);

  const todayEmpty = useMemo(
    () => getTodayEmptyState({ tasks, agendaCount: agenda.length }),
    [tasks, agenda.length],
  );

  const check = (id: string) => {
    hapticTaskCheck();
    toggleTask(id);
  };

  return (
    <SafeAreaView style={s.container} edges={["top"]}>
      <ScrollView contentContainerStyle={s.scroll}>
        <Txt variant="caption" tone="muted">
          {formatDate(now, { weekday: "long", month: "long", day: "numeric" })}
        </Txt>
        <Txt variant="title1" accessibilityRole="header" style={{ marginBottom: 16 }}>
          {tr(`greeting.${greeting(now.getHours())}`)}
          {onboarding.displayName && onboarding.displayName !== "You" ? `, ${onboarding.displayName.split(" ")[0]}` : ""}
        </Txt>

        <FenceCard style={{ marginBottom: 12 }}>
          <FenceLineStreakBanner days={21} infoTip={<InfoTip id="streak" />} />
        </FenceCard>

        {todayLoad && (
          <FenceCard style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }}>
                <Txt variant="headline">{tr("load.title")}</Txt>
                <InfoTip id="focusLoad" />
              </View>
              <Txt variant="callout" numeric tone="accent" style={{ fontWeight: "700" }}>
                {todayLoad.score}/100
              </Txt>
            </View>
            <Txt variant="caption" tone="muted">
              {tr("load.recommended")}{" "}
              <Txt variant="caption" tone="accent" style={{ fontWeight: "700" }}>
                {tr(`metrics:fence.${todayLoad.recommendation}`)}
              </Txt>{" "}
              ·{" "}
              {todayLoad.suggestedStrictDelayMinutes > 0
                ? tr("load.blocks", { focus: todayLoad.suggestedFocusMinutes, shield: todayLoad.suggestedStrictDelayMinutes })
                : tr("load.blocksFlexible", { focus: todayLoad.suggestedFocusMinutes })}
            </Txt>
            <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
              {tr(`metrics:reason.${todayLoad.recommendation}`)}
            </Txt>
            <Txt variant="micro" tone="muted" style={{ marginTop: 4 }}>
              {tr("load.note")}
            </Txt>
            {todayLoad.score >= 80 && (
              <View style={{ marginTop: 8, padding: 8, borderRadius: radii.sm, backgroundColor: t.surfaceAlt, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="shield-half-outline" size={16} color={t.accent} />
                <Txt variant="caption" tone="accent" style={{ flex: 1, fontWeight: "600" }}>
                  {tr("load.burnout")}
                </Txt>
              </View>
            )}
          </FenceCard>
        )}

        {overdue.length > 0 && (
          <>
            <SectionHeader title={tr("overdue.title", { n: overdue.length })} />
            <FenceCard style={{ paddingVertical: 4 }}>
              {overdue.map((taskItem, i) => (
                <OverdueLine
                  key={taskItem.id}
                  task={taskItem}
                  last={i === overdue.length - 1}
                  onToday={() => moveOverdue(taskItem.id, 0)}
                  onTomorrow={() => moveOverdue(taskItem.id, 1)}
                  onDone={() => {
                    hapticTaskCheck();
                    toggleTask(taskItem.id);
                  }}
                />
              ))}
            </FenceCard>
          </>
        )}

        {!onboarding.firstSessionCompleted && !onboarding.deferredSetupCompleted && (
          <FenceCard tone="tint" onPress={() => router.push("/(onboarding)/first-task")} style={{ marginBottom: 12 }}>
            <Txt variant="headline">{tr("setup.title")}</Txt>
            <Txt variant="callout" tone="muted">
              {tr("setup.body")}
            </Txt>
          </FenceCard>
        )}

        {/* Without an age band nothing syncs, so an account always gets the prompt. */}
        {(needsDeferredSetup(onboarding) || (isSignedIn && !onboarding.ageBand)) && (
          <FenceCard tone="tint" onPress={() => router.push("/(onboarding)/age")} style={{ marginBottom: 12 }}>
            <Txt variant="headline">{tr("setup.finishTitle")}</Txt>
            <Txt variant="callout" tone="muted">
              {tr("setup.finishBody")}
            </Txt>
          </FenceCard>
        )}

        {onboarding.completed && ritual && (
          <Animated.View entering={FadeInDown.duration(250)} style={{ marginBottom: 12 }}>
            <RitualCard kind={ritual} onOpen={() => setSheet(ritual)} />
          </Animated.View>
        )}

        {/* Primary action: start a session. */}
        <AnimatedPressable
          onPress={() =>
            router.push({
              pathname: "/session-sheet",
              params: {
                minutes: String(duration),
                ...(presetTask && !presetTask.completed ? { linkedTaskId: presetTask.id } : {}),
              },
            })
          }
          accessibilityLabel={tr("start.a11y", { preset: presetName, minutes: duration })}
          haptic="selection"
          style={s.startCard}
          pressScale={0.98}
        >
          <View style={s.startIcon}>
            <Ionicons name="shield" size={22} color={t.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="title2" tone="onPrimary">
              {tr("start.title")}
            </Txt>
            <Txt variant="callout" numeric style={{ color: t.onPrimaryMuted }}>
              {presetName} · {duration} min
            </Txt>
          </View>
          <Ionicons name="arrow-forward" size={22} color={t.onPrimary} />
        </AnimatedPressable>

        {keystones.length > 0 && (
          <>
            <SectionHeader title={tr("keystones")} />
            <FenceCard style={{ paddingVertical: 4 }}>
              {keystones.map((k, i) => (
                <TaskLine key={k.id} task={k} onCheck={() => check(k.id)} keystone last={i === keystones.length - 1} />
              ))}
            </FenceCard>
          </>
        )}

        {nextUp && keystones.length === 0 && (
          <>
            <SectionHeader title={tr("nextUp")} />
            <FenceCard style={{ paddingVertical: 4 }}>
              <TaskLine task={nextUp} onCheck={() => check(nextUp.id)} overdue={isOverdue(nextUp)} last />
            </FenceCard>
          </>
        )}

        {fencedToday.length > 0 && (
          <>
            <SectionHeader title={tr("fencedHours.title")} action={tr("fencedHours.manage")} onAction={() => router.push("/fence-hub")} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {fencedToday.map((h) => (
                <View key={h.id} style={s.hourPill}>
                  <Ionicons name="time-outline" size={14} color={t.accent} />
                  <Txt variant="caption" numeric>
                    {fencedHourDisplayLabel(h.label)} · {h.startTime}–{h.endTime}
                  </Txt>
                </View>
              ))}
            </View>
          </>
        )}

        <SectionHeader title={tr("agenda.title")} action={tr("agenda.calendar")} onAction={() => router.push("/(tabs)/calendar")} />
        <FenceCard style={{ paddingVertical: 4 }}>
          {todayEmpty !== "none" ? (
            <EmptyState
              variant="open-gate"
              compact
              testID="today-empty-state"
              title={todayEmpty === "no-tasks" ? tr("agenda.emptyNoTasksTitle") : tr("agenda.emptyClearTitle")}
              body={todayEmpty === "no-tasks" ? tr("agenda.emptyNoTasksBody") : tr("agenda.empty")}
              ctaLabel={todayEmpty === "no-tasks" ? tr("agenda.emptyNoTasksCta") : tr("agenda.emptyClearCta")}
              ctaIcon="add-circle-outline"
              onCtaPress={() =>
                router.push({
                  pathname: "/(tabs)/tasks",
                  params: { focusQuickAdd: String(Date.now()) },
                })
              }
            />
          ) : (
            agenda.map((item, i) =>
              item.kind === "task" ? (
                <TaskLine key={item.task.id} task={item.task} onCheck={() => check(item.task.id)} showTime last={i === agenda.length - 1} />
              ) : (
                <Animated.View key={item.id} layout={LinearTransition} style={[s.line, i === agenda.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={[s.eventBar, { backgroundColor: item.block ? t.accentAlt : t.info }]} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="body" numberOfLines={1}>
                      {item.title}
                    </Txt>
                    <Txt variant="caption" tone="muted" numeric>
                      {timeOf(item.at)}–{timeOf(item.endAt)}
                      {item.block ? ` · ${tr("agenda.focusBlock")}` : ""}
                    </Txt>
                  </View>
                </Animated.View>
              ),
            )
          )}
        </FenceCard>

        <SectionHeader title={tr("metrics:yard.title")} accessory={<InfoTip id="durability" />} />
        <FenceCard style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="leaf-outline" size={24} color={t.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="headline">{tr(`metrics:yard.tier.${yard.tier}`)}</Txt>
              <Txt variant="caption" tone="muted" numeric>
                {tr("metrics:yard.pickets", { count: yard.totalPicketsPlanted })} · {tr("metrics:yard.fences", { count: yard.fencesCompleted })}
              </Txt>
            </View>
            <Txt variant="caption" tone="accent" numeric style={{ fontWeight: "700" }}>
              {tr("metrics:yard.durability", { score: yard.durabilityScore })}
            </Txt>
          </View>
        </FenceCard>

        <SectionHeader title={tr("week.title")} />
        <FenceCard onPress={() => router.push("/profile/insights")} accessibilityLabel={tr("week.open")}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Txt variant="title2" numeric>
                {formatFocusHours(progress.weekFocusMinutes)}
              </Txt>
              <Txt variant="caption" tone="muted" numeric>
                {tr("week.across", { count: progress.weekSessions })}
              </Txt>
            </View>
            <Txt variant="caption" tone="accent">
              {tr("week.insights")}
            </Txt>
            <Ionicons name="chevron-forward" size={16} color={t.accent} />
          </View>
        </FenceCard>
      </ScrollView>

      <MorningRitualSheet visible={sheet === "morning"} onClose={() => setSheet(null)} />
      <EveningRitualSheet visible={sheet === "evening"} onClose={() => setSheet(null)} />
      <AppTutorialModal visible={tutorialVisible} onClose={() => setTutorialVisible(false)} />
    </SafeAreaView>
  );
}

function TaskLine({
  task,
  onCheck,
  keystone,
  showTime,
  overdue,
  last,
}: {
  task: LocalTask;
  onCheck: () => void;
  keystone?: boolean;
  showTime?: boolean;
  overdue?: boolean;
  last?: boolean;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation("today");
  const s = useThemedStyles(createStyles);
  return (
    <Animated.View layout={LinearTransition} style={[s.line, last && { borderBottomWidth: 0 }]}>
      <AnimatedPressable
        onPress={onCheck}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: task.completed }}
        accessibilityLabel={tr("task.complete", { title: task.title })}
        style={s.check}
        pressScale={0.85}
      >
        {/* Fixed-size box: the circle and the check overlay each other, so
            the checkmark animates in on completion without stacking in the
            flow and shifting the circle off-center. Centering covers icon
            line boxes taller than the glyph (Android). */}
        <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
          {!task.completed && (
            <Ionicons
              name={keystone ? "diamond-outline" : "ellipse-outline"}
              size={22}
              color={overdue ? t.breach : keystone ? t.accentAlt : t.borderStrong}
            />
          )}
          <View style={StyleSheet.absoluteFill}>
            <AnimatedCheck size={22} checked={task.completed} color={t.success} />
          </View>
        </View>
      </AnimatedPressable>
      <AnimatedPressable onPress={() => router.push(`/task/${task.id}`)} style={{ flex: 1, minHeight: 44, justifyContent: "center" }} pressScale={1}>
        <Txt variant="body" numberOfLines={1} tone={task.completed ? "muted" : "default"} style={task.completed && { textDecorationLine: "line-through" }}>
          {task.title}
        </Txt>
        {showTime && task.dueAt && !isDateOnly(task.dueAt) && (
          <Txt variant="caption" tone="muted" numeric>
            {timeOf(task.dueAt)}
          </Txt>
        )}
        {overdue && !task.completed && (
          <Txt variant="micro" tone="breach" numeric>
            {tr("overdue.badge")}
          </Txt>
        )}
      </AnimatedPressable>
      {!task.completed && (
        <AnimatedPressable
          onPress={() => router.push({ pathname: "/session-sheet", params: { linkedTaskId: task.id } })}
          accessibilityLabel={tr("task.startFocus", { title: task.title })}
          haptic="selection"
          style={s.check}
        >
          <Ionicons name="play-circle-outline" size={24} color={t.accent} />
        </AnimatedPressable>
      )}
    </Animated.View>
  );
}

function OverdueLine({
  task,
  last,
  onToday,
  onTomorrow,
  onDone,
}: {
  task: LocalTask;
  last?: boolean;
  onToday: () => void;
  onTomorrow: () => void;
  onDone: () => void;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["today", "common"]);
  const s = useThemedStyles(createStyles);
  // Floating recurring tasks re-anchor their series at dueAt, so moving the
  // date would shift every future occurrence. Only "Done" is offered.
  const movable = !isFloatingRecurring(task);
  const showToday = todayMoveIsOfferable(task);
  return (
    <Animated.View layout={LinearTransition} style={[s.line, { flexDirection: "column", alignItems: "stretch", paddingVertical: 8 }, last && { borderBottomWidth: 0 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Ionicons name="alert-circle-outline" size={20} color={t.breach} />
        <Txt variant="body" numberOfLines={1} style={{ flex: 1 }}>
          {task.title}
        </Txt>
        <Txt variant="micro" tone="breach" numeric>
          {tr("overdue.due", { date: formatDate(new Date(task.dueAt!), { month: "short", day: "numeric" }) })}
        </Txt>
      </View>
      <View style={{ flexDirection: "row", gap: 8, paddingLeft: 26, marginTop: 6 }}>
        {movable ? (
          <>
            {showToday && (
              <AnimatedPressable onPress={onToday} accessibilityLabel={tr("overdue.moveToday", { title: task.title })} pressScale={0.97} style={s.overdueBtn}>
                <Txt variant="caption" tone="accent">
                  {tr("overdue.doToday")}
                </Txt>
              </AnimatedPressable>
            )}
            <AnimatedPressable onPress={onTomorrow} accessibilityLabel={tr("overdue.moveTomorrow", { title: task.title })} pressScale={0.97} style={s.overdueBtn}>
              <Txt variant="caption" tone="accent">
                {tr("common:tomorrow")}
              </Txt>
            </AnimatedPressable>
          </>
        ) : (
          <Txt variant="micro" tone="muted" style={{ flex: 1 }}>
            {tr("overdue.repeats")}
          </Txt>
        )}
        <AnimatedPressable onPress={onDone} accessibilityRole="checkbox" accessibilityLabel={tr("overdue.markDone", { title: task.title })} pressScale={0.85} style={s.check}>
          <Ionicons name="checkmark-circle-outline" size={22} color={t.borderStrong} />
        </AnimatedPressable>
      </View>
    </Animated.View>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 20, paddingBottom: 140 },
    overdueBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.pill,
      backgroundColor: t.accentTint,
    },
    startCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      padding: 18,
      borderRadius: 16,
      backgroundColor: t.primary,
      marginBottom: 4,
    },
    startIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: t.onPrimary, alignItems: "center", justifyContent: "center" },
    line: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 52, borderBottomWidth: 1, borderColor: t.borderSubtle },
    check: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    eventBar: { width: 4, alignSelf: "stretch", borderRadius: 2, marginVertical: 10, marginHorizontal: 20 },
    hourPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      minHeight: 34,
      borderRadius: 999,
      backgroundColor: t.accentTint,
    },
  });
