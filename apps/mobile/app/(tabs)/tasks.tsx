import { memo, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, SectionList, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { describeRrule, parseTaskInput, type ParsedTask } from "@fenced/nlp";
import type { AiParsedTask } from "@fenced/ai/client";
import { HIT_TARGET, radii } from "@fenced/ui";
import { AnimatedCheck, AnimatedPressable, Badge, Chip, EmptyState, Txt, useToast } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useAiUi } from "../../src/hooks/use-ai";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { getTasksEmptyState } from "../../src/lib/empty-states";
import { hapticTaskCheck } from "../../src/lib/haptics";
import { useLanguage, useTranslation } from "../../src/lib/i18n";
import { formatDue } from "../../src/lib/i18n/format";
import { addTask, deleteTask, groupTasks, moveTaskKanbanColumn, restoreTask, toggleTask, type LocalTask } from "../../src/lib/local-store";
import { adjacentKanbanColumn, groupTasksForKanban, KANBAN_COLUMNS } from "../../src/lib/kanban";
import { dateKey } from "../../src/lib/stats";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

/** Rewrites the raw input so the chosen reading is the only one left, e.g. "at 9" -> "at 9pm" or "a las 21:00". */
function applyClarification(input: string, ambiguous: string, option: string, language: string): string {
  const time12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(option);
  if (time12) return input.replace(ambiguous, `at ${time12[1]}${time12[3].toLowerCase()}`);
  const time24 = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(option);
  if (time24) {
    const prefix = language === "ca" ? "a les" : language === "es" ? "a las" : "at";
    return input.replace(ambiguous, `${prefix} ${time24[1]}:${time24[2]}`);
  }
  return input;
}

function aiToParsedTask(ai: AiParsedTask): ParsedTask {
  return {
    title: ai.title,
    dueAt: ai.dueAt ? new Date(ai.dueAt) : null,
    estimateMinutes: ai.estimateMinutes,
    priority: ai.priority,
    tags: ai.tags,
    rrule: ai.rrule,
    recurrence: ai.recurrence ? { ...ai.recurrence, until: ai.recurrence.until ? new Date(ai.recurrence.until) : null } : null,
    ambiguities: ai.ambiguities,
    isAmbiguous: ai.isAmbiguous,
  };
}

type Filter = "all" | "today" | "high" | "estimate" | "done";

const FILTERS: { id: Filter; icon?: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  { id: "all" },
  { id: "today", icon: "today-outline" },
  { id: "high", icon: "flag-outline" },
  { id: "estimate", icon: "timer-outline" },
  { id: "done", icon: "checkmark-done-outline" },
];

const fmtDue = (iso: string) => formatDue(new Date(iso), { month: "short", day: "numeric" });

export default function TasksScreen() {
  const language = useLanguage(); // this tab stays mounted while the language changes
  const { t: tr } = useTranslation(["tasks", "common"]);
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { focusQuickAdd } = useLocalSearchParams<{ focusQuickAdd?: string }>();
  const quickAddRef = useRef<TextInput>(null);
  const tasks = useAppSelector((st) => st.tasks);
  const projects = useAppSelector((st) => st.projects);
  const auth = useAuth();
  const api = useApi();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [tag, setTag] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<ParsedTask | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const llmOk = useAiUi("llm-parsing");

  useEffect(() => {
    setAiPreview(null);
    setAiError(null);
  }, [input]);

  // Focus the NLP quick-add box when navigated here from an empty-state CTA.
  useEffect(() => {
    if (!focusQuickAdd) return;
    const timer = setTimeout(() => quickAddRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [focusQuickAdd]);

  const localPreview = useMemo(
    () => (input.trim() ? parseTaskInput(input.trim(), undefined, language) : null),
    [input, language],
  );
  const preview = aiPreview ?? localPreview;
  const fromAi = aiPreview != null;

  const allTags = useMemo(() => [...new Set(tasks.flatMap((x) => x.tags))].sort().slice(0, 12), [tasks]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const today = dateKey(new Date());
    return tasks.filter((x) => {
      if (q && !x.title.toLowerCase().includes(q) && !x.tags.some((tg) => tg.toLowerCase().includes(q))) return false;
      if (tag && !x.tags.includes(tag)) return false;
      if (projectId && x.projectId !== projectId) return false;
      switch (filter) {
        case "today":
          return !!x.dueAt && dateKey(new Date(x.dueAt)) <= today;
        case "high":
          return x.priority === "high" || x.priority === "urgent";
        case "estimate":
          return x.estimateMinutes != null;
        default:
          return true;
      }
    });
  }, [tasks, search, filter, tag, projectId]);

  const sections = useMemo<Array<{ id: string; title: string; data: LocalTask[] }>>(() => {
    if (filter === "done") {
      const done = filtered
        .filter((x) => x.completed)
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
        .slice(0, 100);
      return done.length ? [{ id: "done", title: tr("sections.done"), data: done }] : [];
    }
    return groupTasks(filtered).map((sec) => ({ id: sec.id, title: tr(`sections.${sec.id}`), data: sec.tasks }));
  }, [filtered, filter, tr]);

  const openTasks = useMemo(() => tasks.filter((x) => !x.completed).length, [tasks]);
  const hasActiveFilters = Boolean(search.trim() || filter !== "all" || tag !== null || projectId !== null);
  const tasksEmpty = useMemo(
    () =>
      getTasksEmptyState({
        totalTasks: tasks.length,
        openTasks,
        hasActiveFilters,
        doneOnly: filter === "done" && !search.trim() && tag === null && projectId === null,
        visibleSectionsCount: sections.length,
      }),
    [tasks.length, openTasks, hasActiveFilters, filter, search, tag, projectId, sections.length],
  );

  function clearAllFilters() {
    setSearch("");
    setFilter("all");
    setTag(null);
    setProjectId(null);
  }

  function submitTask() {
    const text = input.trim();
    if (!text) return;
    const parsed = preview ?? parseTaskInput(text, undefined, language);
    hapticTaskCheck();
    addTask({
      title: parsed.title || text,
      priority: parsed.priority,
      tags: parsed.tags,
      dueAt: parsed.dueAt ? parsed.dueAt.toISOString() : null,
      estimateMinutes: parsed.estimateMinutes,
      rrule: parsed.rrule,
      projectId,
    });
    setInput("");
    setAiPreview(null);
    // Several tasks in a row: the add button would otherwise steal the focus.
    quickAddRef.current?.focus();
  }

  async function askAi() {
    if (!input.trim() || !llmOk || !auth.isSignedIn) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const local = parseTaskInput(input.trim(), undefined, language);
      const result = await api.ai.parseTask.mutate({
        rawText: input.trim(),
        referenceDate: new Date().toISOString(),
        ambiguities: local.ambiguities.map((a) => ({ kind: a.kind, text: a.text })),
      });
      setAiPreview(aiToParsedTask(result));
    } catch {
      setAiError(tr("list.aiError"));
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <SafeAreaView style={s.container} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}>
        <View style={s.header}>
          <View style={s.headerTop}>
            <Txt variant="title1" accessibilityRole="header">
              {tr("list.title")}
            </Txt>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <AnimatedPressable
                onPress={() => setViewMode(viewMode === "list" ? "board" : "list")}
                style={s.planChip}
                accessibilityLabel={viewMode === "list" ? tr("list.viewBoard") : tr("list.viewList")}
                haptic="selection"
              >
                <Ionicons name={viewMode === "list" ? "grid-outline" : "list-outline"} size={16} color={t.accent} />
                <Txt variant="caption" tone="accent">
                  {viewMode === "list" ? tr("list.viewBoard") : tr("list.viewList")}
                </Txt>
              </AnimatedPressable>
              <AnimatedPressable onPress={() => router.push("/time-block")} style={s.planChip} accessibilityLabel={tr("list.scheduleA11y")} haptic="selection">
                <Ionicons name="calendar-outline" size={16} color={t.accent} />
                <Txt variant="caption" tone="accent">
                  {tr("list.schedule")}
                </Txt>
              </AnimatedPressable>
            </View>
          </View>
          <View style={s.searchBar}>
            <Ionicons name="search-outline" size={18} color={t.textMuted} />
            <TextInput
              style={s.searchInput}
              placeholder={tr("list.searchPlaceholder")}
              placeholderTextColor={t.textMuted}
              value={search}
              onChangeText={setSearch}
              clearButtonMode="while-editing"
              accessibilityLabel={tr("list.searchA11y")}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
            {FILTERS.map((f) => (
              <Chip key={f.id} label={tr(`list.filters.${f.id}`)} icon={f.icon} selected={filter === f.id} onPress={() => setFilter(f.id)} />
            ))}
            {projects.map((p) => (
              <Chip
                key={p.id}
                label={p.name}
                icon="folder-outline"
                tone="timber"
                selected={projectId === p.id}
                onPress={() => setProjectId(projectId === p.id ? null : p.id)}
              />
            ))}
            {allTags.map((tg) => (
              <Chip key={tg} label={`#${tg}`} tone="timber" selected={tag === tg} onPress={() => setTag(tag === tg ? null : tg)} />
            ))}
          </ScrollView>
        </View>

        {viewMode === "board" ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.boardScroll}
          >
            {(() => {
              const boardTasks = tasks.filter((item) => {
                if (projectId && item.projectId !== projectId) return false;
                if (tag && !item.tags.includes(tag)) return false;
                if (search.trim()) {
                  const q = search.trim().toLowerCase();
                  const hit =
                    item.title.toLowerCase().includes(q) ||
                    item.tags.some((tg) => tg.toLowerCase().includes(q));
                  if (!hit) return false;
                }
                return true;
              });
              const grouped = groupTasksForKanban(boardTasks);
              return KANBAN_COLUMNS.map((col) => {
                const colTasks = grouped[col];
                const prevCol = adjacentKanbanColumn(col, -1);
                const nextCol = adjacentKanbanColumn(col, 1);
                return (
                  <View key={col} style={s.boardColumn}>
                    <View style={s.boardColHeader}>
                      <Txt variant="label" tone="muted">
                        {tr(`list.board.${col}`)}
                      </Txt>
                      <Badge label={String(colTasks.length)} tone="neutral" />
                    </View>
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
                      {colTasks.length === 0 ? (
                        <Txt variant="caption" tone="muted" style={{ paddingVertical: 12 }}>
                          {tr("list.board.emptyCol")}
                        </Txt>
                      ) : (
                        colTasks.map((item) => (
                          <View key={item.id} style={s.boardCard}>
                            <AnimatedPressable
                              onPress={() => router.push({ pathname: "/task/[id]", params: { id: item.id } })}
                            >
                              <Txt
                                variant="callout"
                                weight="600"
                                numberOfLines={2}
                                style={item.completed ? { textDecorationLine: "line-through", opacity: 0.6 } : undefined}
                              >
                                {item.title}
                              </Txt>
                              <View style={[s.metaRow, { marginTop: 6 }]}>
                                {item.dueAt && <Meta icon="calendar-outline" text={fmtDue(item.dueAt)} />}
                                {item.estimateMinutes != null && <Meta icon="timer-outline" text={`${item.estimateMinutes}m`} />}
                              </View>
                            </AnimatedPressable>
                            <View style={s.boardActions}>
                              {prevCol ? (
                                <AnimatedPressable
                                  onPress={() => moveTaskKanbanColumn(item.id, prevCol)}
                                  accessibilityLabel={tr("list.board.moveLeftA11y", { title: item.title })}
                                  style={s.boardMoveBtn}
                                  hitSlop={8}
                                >
                                  <Ionicons name="arrow-back" size={14} color={t.textMuted} />
                                </AnimatedPressable>
                              ) : (
                                <View style={{ width: 28 }} />
                              )}
                              {nextCol && (
                                <AnimatedPressable
                                  onPress={() => moveTaskKanbanColumn(item.id, nextCol)}
                                  accessibilityLabel={tr("list.board.moveRightA11y", { title: item.title })}
                                  style={s.boardMoveBtn}
                                  hitSlop={8}
                                >
                                  <Ionicons name="arrow-forward" size={14} color={t.accent} />
                                </AnimatedPressable>
                              )}
                            </View>
                          </View>
                        ))
                      )}
                    </ScrollView>
                  </View>
                );
              });
            })()}
          </ScrollView>
        ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={s.list}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            tasksEmpty !== "none" ? (
              <EmptyState
                variant="open-gate"
                card
                compact
                testID="tasks-empty-state"
                style={{ marginTop: 16 }}
                title={
                  tasksEmpty === "no-tasks"
                    ? tr("empty.noTasksTitle")
                    : tasksEmpty === "all-done"
                      ? tr("empty.allDoneTitle")
                      : tasksEmpty === "none-done"
                      ? tr("empty.noneDoneTitle")
                      : tr("empty.noMatchesTitle")
                }
                body={
                  tasksEmpty === "no-tasks"
                    ? tr("empty.noTasksBody")
                    : tasksEmpty === "all-done"
                      ? tr("empty.allDoneBody")
                      : tasksEmpty === "none-done"
                      ? tr("empty.noneDoneBody")
                      : tr("empty.noMatchesBody")
                }
                ctaLabel={
                  tasksEmpty === "no-tasks"
                    ? tr("empty.noTasksCta")
                    : tasksEmpty === "all-done"
                      ? tr("empty.allDoneCta")
                      : tasksEmpty === "none-done"
                      ? tr("empty.noneDoneCta")
                      : tr("empty.noMatchesCta")
                }
                ctaIcon={tasksEmpty === "no-matches" ? "refresh-outline" : tasksEmpty === "none-done" ? "list-outline" : "add-circle-outline"}
                onCtaPress={
                  tasksEmpty === "no-matches" || tasksEmpty === "none-done"
                    ? clearAllFilters
                    : () => quickAddRef.current?.focus()
                }
              />
            ) : null
          }
          renderSectionHeader={({ section }) => (
            <Txt variant="label" tone={section.id === "overdue" ? "breach" : "muted"} style={s.sectionHeader}>
              {section.title} · {section.data.length}
            </Txt>
          )}
          renderItem={({ item }) => <TaskRow task={item} projectName={projects.find((p) => p.id === item.projectId)?.name} />}
        />
        )}

        <View style={s.quickAdd}>
          {preview && input.trim().length > 0 && (
            <Animated.View entering={FadeIn.duration(150)} style={[s.preview, fromAi && s.previewAi]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Txt variant="headline" style={{ flex: 1 }} numberOfLines={1}>
                  {preview.title || tr("header")}
                </Txt>
                {fromAi && <Badge label={tr("list.aiDraft")} tone="info" />}
              </View>
              <View style={s.metaRow}>
                {preview.dueAt && <Meta icon="calendar-outline" text={fmtDue(preview.dueAt.toISOString())} />}
                {describeRrule(preview.rrule, language) && <Meta icon="repeat" text={describeRrule(preview.rrule, language)!} />}
                {preview.estimateMinutes != null && <Meta icon="timer-outline" text={`${preview.estimateMinutes}m`} />}
                {preview.priority !== "none" && <Meta icon="flag-outline" text={tr(`priority.${preview.priority}`)} />}
                {preview.tags.map((tg) => (
                  <Meta key={tg} text={`#${tg}`} />
                ))}
              </View>
              {!fromAi &&
                preview.ambiguities.map((a) => (
                  <View key={`${a.kind}-${a.text}`} style={{ marginTop: 8 }}>
                    <Txt variant="caption" tone="breach">
                      {a.message}
                    </Txt>
                    {a.options && (
                      <View style={[s.metaRow, { marginTop: 6 }]}>
                        {a.options.map((option) => (
                          <Chip key={option} label={option} onPress={() => setInput(applyClarification(input, a.text, option, language))} />
                        ))}
                      </View>
                    )}
                  </View>
                ))}
              {!fromAi && preview.isAmbiguous && llmOk && (
                <AnimatedPressable onPress={() => void askAi()} disabled={aiLoading || !auth.isSignedIn} style={s.askAi}>
                  <Txt variant="caption" tone="accent">
                    {aiLoading ? tr("list.askingAi") : auth.isSignedIn ? tr("list.askAi") : tr("list.signInAi")}
                  </Txt>
                </AnimatedPressable>
              )}
              {aiError && (
                <Txt variant="caption" tone="error" style={{ marginTop: 6 }}>
                  {aiError}
                </Txt>
              )}
            </Animated.View>
          )}
          <View style={s.inputRow}>
            <TextInput
              ref={quickAddRef}
              style={s.input}
              placeholder={tr("list.quickPlaceholder")}
              placeholderTextColor={t.textMuted}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={submitTask}
              blurOnSubmit={false}
              returnKeyType="done"
              accessibilityLabel={tr("list.quickA11y")}
            />
            <AnimatedPressable
              onPress={submitTask}
              disabled={!input.trim()}
              accessibilityLabel={tr("list.addTaskA11y")}
              haptic="soft"
              style={s.addButton}
            >
              <Ionicons name="add" size={24} color={t.onPrimary} />
            </AnimatedPressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Meta({ icon, text }: { icon?: React.ComponentProps<typeof Ionicons>["name"]; text: string }) {
  const t = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      {icon && <Ionicons name={icon} size={12} color={t.textMuted} />}
      <Txt variant="caption" tone="muted" numeric>
        {text}
      </Txt>
    </View>
  );
}

const PRIORITY_TONE: Record<string, "breach" | "timber" | "muted"> = { urgent: "breach", high: "breach", medium: "timber", low: "muted" };

const TaskRow = memo(function TaskRow({ task, projectName }: { task: LocalTask; projectName?: string }) {
  const language = useLanguage(); // memoized, so it needs its own subscription
  const { t: tr } = useTranslation(["tasks", "common"]);
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const toast = useToast();
  const doneItems = task.checklist.filter((c) => c.done).length;
  const remove = () => {
    const removed = deleteTask(task.id);
    if (!removed) return;
    toast.show(tr("deletedToast"), "default", { label: tr("common:undo"), onPress: () => restoreTask(removed) });
  };

  const renderDelete = () => (
    <AnimatedPressable
      onPress={remove}
      accessibilityLabel={tr("list.deleteA11y", { title: task.title })}
      style={s.deleteAction}
    >
      <Ionicons name="trash-outline" size={20} color={t.onPrimary} />
      <Txt variant="caption" tone="onPrimary">
        {tr("common:delete")}
      </Txt>
    </AnimatedPressable>
  );

  return (
    <Animated.View layout={LinearTransition.duration(200)}>
      <Swipeable renderRightActions={renderDelete} overshootRight={false} friction={2}>
        <View
          style={s.taskRow}
          accessibilityActions={[{ name: "delete", label: tr("delete") }, { name: "focus", label: tr("list.startFocusAction") }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === "delete") remove();
            if (e.nativeEvent.actionName === "focus") router.push({ pathname: "/session-sheet", params: { linkedTaskId: task.id } });
          }}
        >
          <AnimatedPressable
            onPress={() => {
              hapticTaskCheck();
              toggleTask(task.id);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: task.completed }}
            accessibilityLabel={tr(task.completed ? "list.reopenA11y" : "list.completeA11y", { title: task.title })}
            style={s.iconHit}
            pressScale={0.85}
          >
            {/* Fixed-size box: the circle and the check overlay each other,
                so the checkmark can animate in on completion without the
                two glyphs stacking in the flow. Centering keeps the circle
                aligned with the check when the icon's line box is taller
                than the glyph (Android). */}
            <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
              {!task.completed && <Ionicons name="ellipse-outline" size={24} color={t.borderStrong} />}
              <View style={StyleSheet.absoluteFill}>
                <AnimatedCheck size={24} checked={task.completed} color={t.success} />
              </View>
            </View>
          </AnimatedPressable>
          <AnimatedPressable onPress={() => router.push(`/task/${task.id}`)} style={{ flex: 1, paddingVertical: 10 }} pressScale={1}>
            <Txt variant="body" tone={task.completed ? "muted" : "default"} style={task.completed && { textDecorationLine: "line-through" }} numberOfLines={2}>
              {task.title}
            </Txt>
            <View style={s.metaRow}>
              {task.priority !== "none" && (
                <Txt variant="caption" tone={PRIORITY_TONE[task.priority]}>
                  {task.priority === "urgent" ? "!!" : task.priority === "high" ? "!" : ""}
                  {tr(`priority.${task.priority}`)}
                </Txt>
              )}
              {task.dueAt && <Meta icon="calendar-outline" text={fmtDue(task.dueAt)} />}
              {task.estimateMinutes != null && <Meta icon="timer-outline" text={`${task.estimateMinutes}m`} />}
              {describeRrule(task.rrule, language) && <Meta icon="repeat" text={describeRrule(task.rrule, language)!} />}
              {task.checklist.length > 0 && <Meta icon="list-outline" text={`${doneItems}/${task.checklist.length}`} />}
              {task.blockedByTaskIds.length > 0 && <Meta icon="git-merge-outline" text={tr("list.blocked")} />}
              {projectName && <Meta icon="folder-outline" text={projectName} />}
              {task.tags.map((tg) => (
                <Txt key={tg} variant="caption" tone="timber">
                  #{tg}
                </Txt>
              ))}
            </View>
          </AnimatedPressable>
          {!task.completed && (
            <AnimatedPressable
              onPress={() => router.push({ pathname: "/session-sheet", params: { linkedTaskId: task.id } })}
              accessibilityLabel={tr("list.focusOnA11y", { title: task.title })}
              haptic="selection"
              style={s.iconHit}
            >
              <Ionicons name="shield-half-outline" size={22} color={t.accent} />
            </AnimatedPressable>
          )}
        </View>
      </Swipeable>
    </Animated.View>
  );
});

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { paddingTop: 12, paddingBottom: 4 },
    headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10, paddingHorizontal: 20 },
    planChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: radii.pill,
      backgroundColor: t.accentTint,
    },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginHorizontal: 20,
      paddingHorizontal: 12,
      minHeight: HIT_TARGET,
      borderRadius: radii.md,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    searchInput: { flex: 1, color: t.text, fontSize: 16, minHeight: HIT_TARGET },
    filters: { gap: 8, paddingHorizontal: 20, paddingVertical: 12 },
    list: { paddingHorizontal: 20, paddingBottom: 24 },
    sectionHeader: { marginTop: 16, marginBottom: 6 },
    taskRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.bg,
      borderBottomWidth: 1,
      borderColor: t.borderSubtle,
      minHeight: 56,
    },
    iconHit: { width: HIT_TARGET, height: HIT_TARGET, alignItems: "center", justifyContent: "center" },
    metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 3 },
    deleteAction: { width: 88, backgroundColor: t.error, alignItems: "center", justifyContent: "center", gap: 2 },
    empty: { alignItems: "center", gap: 10, paddingVertical: 48, paddingHorizontal: 24 },
    quickAdd: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, borderTopWidth: 1, borderColor: t.borderSubtle, backgroundColor: t.bg },
    preview: { padding: 12, borderRadius: radii.md, backgroundColor: t.surface, borderWidth: 1, borderColor: t.cardBorder, marginBottom: 8 },
    previewAi: { borderColor: t.info },
    askAi: { marginTop: 10, minHeight: 36, justifyContent: "center" },
    inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    input: {
      flex: 1,
      minHeight: 48,
      borderRadius: radii.md,
      paddingHorizontal: 14,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.borderStrong,
      color: t.text,
      fontSize: 16,
    },
    addButton: { width: 48, height: 48, borderRadius: radii.md, backgroundColor: t.primary, alignItems: "center", justifyContent: "center" },
    boardScroll: { paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
    boardColumn: {
      width: 260,
      backgroundColor: t.surface,
      borderRadius: radii.lg,
      padding: 12,
      borderWidth: 1,
      borderColor: t.borderSubtle,
    },
    boardColHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
    },
    boardCard: {
      backgroundColor: t.bg,
      borderRadius: radii.md,
      padding: 12,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    boardActions: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 10,
      paddingTop: 8,
      borderTopWidth: 1,
      borderColor: t.borderSubtle,
    },
    boardMoveBtn: {
      width: 28,
      height: 28,
      borderRadius: radii.sm,
      backgroundColor: t.surface,
      alignItems: "center",
      justifyContent: "center",
    },
  });
