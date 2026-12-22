import { useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { Priority } from "@fenced/core";
import { calculateLoadScore, daytimeGaps, planDeadlineGravity } from "@fenced/core";
import { describeRrule, endOfDueDay } from "@fenced/nlp";
import { HIT_TARGET, radii } from "@fenced/ui";
import { AnimatedPressable, Button, Chip, ConfirmDialog, IconButton, InfoTip, ProgressBar, SectionHeader, Txt, useToast } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { hapticTaskCheck } from "../../src/lib/haptics";
import { activeLanguage, useTranslation } from "../../src/lib/i18n";
import { formatDateTime, formatDue, formatTime } from "../../src/lib/i18n/format";
import { localId } from "../../src/lib/ids";
import { addProject, deleteTask, toggleTask, updateTask, addCalendarEvents, deleteCalendarEvent, restoreTask, type LocalTask } from "../../src/lib/local-store";
import { isFloatingRecurring, rescheduleWithNudge } from "../../src/lib/tasks";
import { dateKey } from "../../src/lib/stats";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

const PRIORITIES: Priority[] = ["none", "low", "medium", "high", "urgent"];
const ESTIMATES = [15, 30, 45, 60, 90, 120];
const TIMES: [number, number][] = [
  [9, 0],
  [13, 0],
  [17, 0],
  [20, 0],
];

function dayFrom(base: Date | null, offset: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(base?.getHours() ?? 23, base?.getMinutes() ?? 59, 0, 0);
  return d;
}

function nextMonday(base: Date | null): Date {
  const d = dayFrom(base, 0);
  d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7));
  return d;
}

/** Every task that (transitively) waits on `id` — picking one as a blocker would make a cycle. */
export function dependentsOf(id: string, tasks: readonly LocalTask[]): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const x of tasks) {
      if (x.blockedByTaskIds.includes(cur) && !out.has(x.id)) {
        out.add(x.id);
        stack.push(x.id);
      }
    }
  }
  return out;
}

export default function TaskDetailScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["tasks", "common", "metrics", "calendar"]);
  const s = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const tasks = useAppSelector((st) => st.tasks);
  const toast = useToast();
  const projects = useAppSelector((st) => st.projects);
  const events = useAppSelector((st) => st.calendarEvents);
  const task = tasks.find((x) => x.id === id);

  const loadInfo = useMemo(() => {
    if (!task) return null;
    return calculateLoadScore({
      priority: task.priority,
      estimateMinutes: task.estimateMinutes,
      checklistLength: task.checklist?.length || 0,
      tags: task.tags || [],
      blockedByCount: task.blockedByTaskIds?.length || 0,
    });
  }, [task?.priority, task?.estimateMinutes, task?.checklist?.length, task?.tags, task?.blockedByTaskIds?.length]);

  // Alert.alert does not render on web, so planning feedback lives in the
  // screen itself: pending state, a result card with Undo, and inline errors.
  const [planning, setPlanning] = useState(false);
  const [planResult, setPlanResult] = useState<{ ids: string[]; firstDay: string; line: string } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function handlePlanDeadlineGravity() {
    setPlanError(null);
    setPlanResult(null);
    if (!task || !task.dueAt || !task.estimateMinutes) {
      setPlanError(tr("gravity.needs"));
      return;
    }

    const dueAtDate = new Date(task.dueAt);
    const now = new Date();
    if (dueAtDate.getTime() <= now.getTime()) {
      setPlanError(tr("gravity.past"));
      return;
    }

    const linkedId = task.id;
    const linkedTitle = task.title;
    const estimateMinutes = task.estimateMinutes;
    setPlanning(true);
    // One frame of pending state, then the (synchronous) planning work.
    setTimeout(() => {
      try {
        const freeGaps = daytimeGaps({
          from: new Date(now.getTime() + 5 * 60_000),
          // An hour of margin: the last block should not end on the deadline itself.
          to: new Date(dueAtDate.getTime() - 60 * 60_000),
          busy: events
            .filter((e) => !e.allDay)
            .map((e) => ({ startAt: new Date(e.startAt), endAt: new Date(e.endAt) })),
        });

        const placements = planDeadlineGravity({
          taskDueAt: dueAtDate,
          estimateMinutes,
          now,
          freeGaps,
          maxBlockMinutes: 60,
          minBlockMinutes: 25,
        });

        if (placements.length === 0) {
          setPlanError(tr("gravity.noGaps"));
          return;
        }

        const created = addCalendarEvents(
          placements.map((p, idx) => ({
            title: tr("calendar:gravityTitle", { title: linkedTitle, index: idx + 1, total: placements.length }),
            notes: tr("calendar:gravityNotes", { pull: (p.gravitationalPull * 100).toFixed(0) }),
            startAt: p.startAt.toISOString(),
            endAt: p.endAt.toISOString(),
            allDay: false,
            linkedTaskId: linkedId,
            source: "time-block" as const,
          }))
        );

        const scheduledMinutes = placements.reduce((sum, p) => sum + p.durationMinutes, 0);
        const fmt = (iso: string) =>
          formatDateTime(new Date(iso), { weekday: "short" });
        setPlanResult({
          ids: created.map((e) => e.id),
          firstDay: dateKey(new Date(created[0].startAt)),
          // A long estimate can land partially scheduled when free time runs
          // out — say so instead of implying the whole task fits.
          line:
            tr("gravity.created", {
              count: created.length,
              from: fmt(created[0].startAt),
              to: fmt(created[created.length - 1].endAt),
            }) +
            (scheduledMinutes < estimateMinutes
              ? ` · ${tr("gravity.partial", { scheduled: scheduledMinutes, estimate: estimateMinutes })}`
              : ""),
        });
      } catch {
        setPlanError(tr("gravity.failed"));
      } finally {
        setPlanning(false);
      }
    }, 0);
  }

  function undoPlan() {
    planResult?.ids.forEach(deleteCalendarEvent);
    setPlanResult(null);
  }

  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [tagDraft, setTagDraft] = useState("");
  const [itemDraft, setItemDraft] = useState("");
  const [projectDraft, setProjectDraft] = useState("");
  const [customEstimate, setCustomEstimate] = useState("");

  const blockerCandidates = useMemo(() => {
    if (!task) return [];
    const cyclic = dependentsOf(task.id, tasks);
    return tasks.filter((x) => x.id !== task.id && !x.completed && !cyclic.has(x.id));
  }, [tasks, task]);

  const close = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/tasks"));

  if (!task) {
    return (
      <SafeAreaView style={[s.container, { alignItems: "center", justifyContent: "center", gap: 12 }]}>
        <Txt variant="headline">{tr("gone")}</Txt>
        <Button label={tr("goBack")} kind="secondary" onPress={close} />
      </SafeAreaView>
    );
  }

  const due = task.dueAt ? new Date(task.dueAt) : null;
  const repeatRule = describeRrule(task.rrule, activeLanguage());
  // Not todayMoveIsOfferable: that also hides floating series, whose date may
  // be edited here (with the warning below). Only a move into the past is hidden.
  const showToday = new Date(rescheduleWithNudge(task, 0)) > new Date();
  const patch = (p: Parameters<typeof updateTask>[1]) => updateTask(task.id, p);
  const saveText = () => {
    const nextTitle = title.trim() || task.title;
    if (nextTitle !== task.title || notes !== task.notes) patch({ title: nextTitle, notes });
  };

  const addTag = () => {
    const tag = tagDraft.trim().replace(/^#/, "").replace(/\s+/g, "-").toLowerCase();
    if (tag && !task.tags.includes(tag)) patch({ tags: [...task.tags, tag] });
    setTagDraft("");
  };

  const addItem = () => {
    const text = itemDraft.trim();
    if (!text) return;
    patch({ checklist: [...task.checklist, { id: localId("chk"), title: text, done: false }] });
    setItemDraft("");
  };

  const doneCount = task.checklist.filter((c) => c.done).length;

  return (
    <SafeAreaView style={s.container} role="dialog" aria-label={task.title} accessibilityViewIsModal>
      <View style={s.header}>
        <IconButton icon="chevron-down" label={tr("common:close")} onPress={() => { saveText(); close(); }} color={t.textMuted} />
        <Txt variant="headline">{tr("header")}</Txt>
        <IconButton
          icon="trash-outline"
          label={tr("delete")}
          color={t.error}
          onPress={() => setConfirmingDelete(true)}
        />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
            <AnimatedPressable
              onPress={() => { hapticTaskCheck(); toggleTask(task.id); }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: task.completed }}
              accessibilityLabel={tr(task.completed ? "reopen" : "complete")}
              style={s.hit}
              pressScale={0.85}
            >
              <Ionicons name={task.completed ? "checkmark-circle" : "ellipse-outline"} size={28} color={task.completed ? t.success : t.borderStrong} />
            </AnimatedPressable>
            <TextInput
              style={s.titleInput}
              value={title}
              onChangeText={setTitle}
              onBlur={saveText}
              placeholder={tr("title")}
              placeholderTextColor={t.textMuted}
              multiline
              accessibilityLabel={tr("titleA11y")}
            />
          </View>
          <TextInput
            style={s.notesInput}
            value={notes}
            onChangeText={setNotes}
            onBlur={saveText}
            placeholder={tr("common:notes")}
            placeholderTextColor={t.textMuted}
            multiline
            accessibilityLabel={tr("common:notes")}
          />

          {loadInfo && (
            <View style={{ marginVertical: 8, padding: 12, borderRadius: 12, backgroundColor: t.accentSoft, borderWidth: 1, borderColor: t.borderSubtle }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }}>
                  <Txt variant="headline">{tr("plan.title")}</Txt>
                  <InfoTip id="focusLoad" />
                </View>
                <Txt variant="callout" numeric tone="accent" style={{ fontWeight: "700" }}>
                  {tr("plan.score", { score: loadInfo.score })}
                </Txt>
              </View>
              <Txt variant="caption" tone="accent" style={{ fontWeight: "700", marginTop: 2 }}>
                {loadInfo.suggestedStrictDelayMinutes > 0
                  ? tr("plan.summary", {
                      fence: tr(`metrics:fence.${loadInfo.recommendation}`),
                      focus: loadInfo.suggestedFocusMinutes,
                      shield: loadInfo.suggestedStrictDelayMinutes,
                    })
                  : tr("plan.summaryFlexible", {
                      fence: tr(`metrics:fence.${loadInfo.recommendation}`),
                      focus: loadInfo.suggestedFocusMinutes,
                    })}
              </Txt>
              <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                {tr(`metrics:reason.${loadInfo.recommendation}`)}
              </Txt>
              <Txt variant="micro" tone="muted" style={{ marginTop: 4 }}>
                {tr("plan.note")}
              </Txt>
            </View>
          )}

          <SectionHeader title={tr("priority.title")} />
          <View style={s.chips}>
            {PRIORITIES.map((p) => (
              <Chip
                key={p}
                label={tr(`priority.${p}`)}
                selected={task.priority === p}
                tone={p === "urgent" || p === "high" ? "breach" : "accent"}
                onPress={() => patch({ priority: p })}
              />
            ))}
          </View>

          <SectionHeader title={tr("due.title")} />
          <Txt variant="headline" numeric style={{ marginBottom: 8 }}>
            {due ? formatDue(due, { weekday: "long", month: "short", day: "numeric" }) : tr("due.none")}
          </Txt>
          <View style={s.chips}>
            {showToday && <Chip label={tr("common:today")} onPress={() => patch({ dueAt: rescheduleWithNudge(task, 0) })} />}
            <Chip label={tr("common:tomorrow")} onPress={() => patch({ dueAt: dayFrom(due, 1).toISOString() })} />
            <Chip label={tr("due.nextMonday")} onPress={() => patch({ dueAt: nextMonday(due).toISOString() })} />
            {/* Without a date, a series re-anchors at whatever time it gets
                completed; "Stop repeating" is the way out for those. */}
            {due && !task.rrule && <Chip label={tr("due.clear")} icon="close" onPress={() => patch({ dueAt: null })} />}
          </View>
          {due && (
            <View style={[s.chips, { alignItems: "center" }]}>
              <IconButton icon="remove-circle-outline" label={tr("due.dayEarlier")} onPress={() => { const d = new Date(due); d.setDate(d.getDate() - 1); patch({ dueAt: d.toISOString() }); }} color={t.accent} />
              <IconButton icon="add-circle-outline" label={tr("due.dayLater")} onPress={() => { const d = new Date(due); d.setDate(d.getDate() + 1); patch({ dueAt: d.toISOString() }); }} color={t.accent} />
              {TIMES.map(([h, m]) => {
                const d = new Date(due);
                d.setHours(h, m, 0, 0);
                const selected = due.getHours() === h && due.getMinutes() === m;
                return (
                  <Chip
                    key={h}
                    label={formatTime(d)}
                    selected={selected}
                    onPress={() => patch({ dueAt: (selected ? endOfDueDay(due) : d).toISOString() })}
                  />
                );
              })}
            </View>
          )}
          {due && isFloatingRecurring(task) && (
            <Txt variant="caption" tone="muted" style={{ marginTop: 8 }}>
              {tr("due.repeatWarning")}
            </Txt>
          )}
          {repeatRule && (
            <View style={[s.chips, { alignItems: "center" }]}>
              <Ionicons name="repeat" size={16} color={t.accent} />
              <Txt variant="callout" tone="accent">
                {tr("due.repeats", { rule: repeatRule.toLowerCase() })}
              </Txt>
              <Chip label={tr("due.stopRepeating")} onPress={() => patch({ rrule: null })} />
            </View>
          )}

          {due && task.estimateMinutes && (
            <View style={{ marginTop: 8, gap: 8 }}>
              {planning ? (
                <View style={s.planPending}>
                  <ActivityIndicator color={t.accent} size="small" />
                  <Txt variant="callout" tone="muted">
                    {tr("gravity.planning")}
                  </Txt>
                </View>
              ) : planResult ? (
                <View style={s.planDone}>
                  <Txt variant="callout" tone="accent">
                    {planResult.line}
                  </Txt>
                  <View style={s.planActions}>
                    <Button label={tr("gravity.view")} kind="secondary" icon="calendar-outline" onPress={() => router.navigate({ pathname: "/(tabs)/calendar", params: { date: planResult.firstDay } })} />
                    <Button label={tr("common:undo")} kind="ghost" onPress={undoPlan} />
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Button
                    label={tr("gravity.plan")}
                    kind="secondary"
                    icon="calendar-outline"
                    onPress={handlePlanDeadlineGravity}
                    style={{ flex: 1 }}
                  />
                  <InfoTip id="deadlineGravity" size={20} />
                </View>
              )}
              {planError && (
                <Txt variant="caption" tone="error">
                  {planError}
                </Txt>
              )}
            </View>
          )}

          <SectionHeader title={tr("estimate.title")} />
          <View style={s.chips}>
            {ESTIMATES.map((m) => (
              <Chip key={m} label={m < 60 ? `${m}m` : `${m / 60}h`} selected={task.estimateMinutes === m} onPress={() => patch({ estimateMinutes: task.estimateMinutes === m ? null : m })} />
            ))}
            <TextInput
              value={customEstimate}
              onChangeText={(v) => setCustomEstimate(v.replace(/[^0-9]/g, ""))}
              onSubmitEditing={() => {
                const n = Number(customEstimate);
                if (n > 0 && n <= 24 * 60) patch({ estimateMinutes: n });
                setCustomEstimate("");
              }}
              keyboardType="number-pad"
              returnKeyType="done"
              placeholder={tr("estimate.custom")}
              placeholderTextColor={t.textMuted}
              accessibilityLabel={tr("estimate.customA11y")}
              style={s.smallInput}
            />
          </View>

          <SectionHeader title={`${tr("checklist.title")}${task.checklist.length ? ` · ${doneCount}/${task.checklist.length}` : ""}`} />
          {task.checklist.length > 0 && (
            <View style={{ marginBottom: 8 }}>
              <ProgressBar value={doneCount / task.checklist.length} />
            </View>
          )}
          {task.checklist.map((c) => (
            <View key={c.id} style={s.checkRow}>
              <AnimatedPressable
                onPress={() => {
                  hapticTaskCheck();
                  patch({ checklist: task.checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) });
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: c.done }}
                accessibilityLabel={c.title}
                style={s.hit}
                pressScale={0.85}
              >
                <Ionicons name={c.done ? "checkbox" : "square-outline"} size={22} color={c.done ? t.success : t.borderStrong} />
              </AnimatedPressable>
              <Txt variant="body" tone={c.done ? "muted" : "default"} style={[{ flex: 1 }, c.done && { textDecorationLine: "line-through" }]}>
                {c.title}
              </Txt>
              <IconButton icon="close" label={tr("checklist.remove", { title: c.title })} size={18} color={t.textMuted} onPress={() => patch({ checklist: task.checklist.filter((x) => x.id !== c.id) })} />
            </View>
          ))}
          <TextInput
            value={itemDraft}
            onChangeText={setItemDraft}
            onSubmitEditing={addItem}
            blurOnSubmit={false}
            returnKeyType="next"
            placeholder={tr("checklist.add")}
            placeholderTextColor={t.textMuted}
            accessibilityLabel={tr("checklist.addA11y")}
            style={s.lineInput}
          />

          <SectionHeader title={tr("tags.title")} />
          <View style={s.chips}>
            {task.tags.map((tag) => (
              <Chip key={tag} label={`#${tag}`} icon="close" tone="timber" selected onPress={() => patch({ tags: task.tags.filter((x) => x !== tag) })} accessibilityHint={tr("tags.removeHint")} />
            ))}
            <TextInput
              value={tagDraft}
              onChangeText={setTagDraft}
              onSubmitEditing={addTag}
              returnKeyType="done"
              placeholder={tr("tags.add")}
              placeholderTextColor={t.textMuted}
              autoCapitalize="none"
              accessibilityLabel={tr("tags.addA11y")}
              style={s.smallInput}
            />
          </View>

          <SectionHeader title={tr("project.title")} />
          <View style={s.chips}>
            <Chip label={tr("project.none")} selected={!task.projectId} onPress={() => patch({ projectId: null })} />
            {projects.map((p) => (
              <Chip key={p.id} label={p.name} icon="folder-outline" selected={task.projectId === p.id} onPress={() => patch({ projectId: p.id })} />
            ))}
            <TextInput
              value={projectDraft}
              onChangeText={setProjectDraft}
              onSubmitEditing={() => {
                const name = projectDraft.trim();
                if (name) patch({ projectId: addProject(name).id });
                setProjectDraft("");
              }}
              returnKeyType="done"
              placeholder={tr("project.new")}
              placeholderTextColor={t.textMuted}
              accessibilityLabel={tr("project.newA11y")}
              style={[s.smallInput, { minWidth: 120 }]}
            />
          </View>

          {blockerCandidates.length > 0 && (
            <>
              <SectionHeader title={tr("waits.title")} />
              <Txt variant="caption" tone="muted" style={{ marginBottom: 8 }}>
                {tr("waits.note")}
              </Txt>
              <View style={s.chips}>
                {blockerCandidates.slice(0, 30).map((c) => {
                  const on = task.blockedByTaskIds.includes(c.id);
                  return (
                    <Chip
                      key={c.id}
                      label={c.title.length > 28 ? `${c.title.slice(0, 27)}…` : c.title}
                      icon={on ? "git-merge" : undefined}
                      selected={on}
                      onPress={() =>
                        patch({
                          blockedByTaskIds: on ? task.blockedByTaskIds.filter((b) => b !== c.id) : [...task.blockedByTaskIds, c.id],
                        })
                      }
                    />
                  );
                })}
              </View>
            </>
          )}

          {!task.completed && (
            <Button
              label={tr("fenceTime")}
              icon="shield-outline"
              onPress={() => {
                saveText();
                router.push({ pathname: "/session-sheet", params: { linkedTaskId: task.id } });
              }}
              style={{ marginTop: 28 }}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <ConfirmDialog
        visible={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title={tr("deleteTitle")}
        message={tr("deleteBody")}
        confirmLabel={tr("common:delete")}
        onConfirm={() => {
          const removed = deleteTask(task.id);
          setConfirmingDelete(false);
          close();
          if (removed) {
            toast.show(tr("deletedToast"), "default", {
              label: tr("common:undo"),
              onPress: () => restoreTask(removed),
            });
          }
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 4 },
    scroll: { paddingHorizontal: 20, paddingBottom: 48 },
    hit: { width: HIT_TARGET, height: HIT_TARGET, alignItems: "center", justifyContent: "center" },
    titleInput: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: "600", color: t.text, paddingTop: 8 },
    notesInput: {
      marginTop: 8,
      minHeight: 72,
      padding: 12,
      borderRadius: radii.md,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.cardBorder,
      color: t.text,
      fontSize: 16,
      textAlignVertical: "top",
    },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    planPending: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 14,
      borderRadius: radii.md,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.borderSubtle,
    },
    planDone: {
      padding: 14,
      borderRadius: radii.md,
      backgroundColor: t.accentTint,
      borderWidth: 1,
      borderColor: t.borderSubtle,
      gap: 10,
    },
    planActions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
    smallInput: {
      minHeight: 36,
      minWidth: 80,
      paddingHorizontal: 12,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: t.borderStrong,
      color: t.text,
    },
    checkRow: { flexDirection: "row", alignItems: "center", minHeight: HIT_TARGET },
    lineInput: { minHeight: HIT_TARGET, color: t.text, fontSize: 16, paddingLeft: 12 },
  });
