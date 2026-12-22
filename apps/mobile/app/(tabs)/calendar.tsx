import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { isDateOnly } from "@fenced/nlp";
import { Ionicons } from "@expo/vector-icons";
import { radii } from "@fenced/ui";
import { EventSheet, type EventDraft } from "../../src/components/calendar/EventSheet";
import { MonthTaskChip } from "../../src/components/calendar/MonthTaskChip";
import { AnimatedPressable, EmptyState, IconButton, SegmentedControl, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useNow } from "../../src/hooks/use-now";
import { cellAtPoint, layoutDay, monthMatrix } from "../../src/lib/calendar-grid";
import { getCalendarEmptyState } from "../../src/lib/empty-states";
import { useLanguage, useTranslation } from "../../src/lib/i18n";
import { formatDate, formatTime, formatTimeWithArticle, formatWeekdayInitial } from "../../src/lib/i18n/format";
import { getFencedHoursForToday, parseHour, updateTask, type LocalCalendarEvent, type LocalTask } from "../../src/lib/local-store";
import { fencedHourDisplayLabel } from "../../src/lib/session-label";
import { dateKey } from "../../src/lib/stats";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

type ViewMode = "day" | "week" | "month";

const HOUR_H = 56;
const GUTTER = 52;
/** Monday to Sunday of some week; named at render so they follow the language. */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i));

const sameDay = (a: Date, b: Date) => dateKey(a) === dateKey(b);

function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

const dueOn = (tasks: LocalTask[], day: Date) =>
  tasks.filter((x) => !x.completed && x.dueAt && sameDay(new Date(x.dueAt), day));

export default function CalendarScreen() {
  useLanguage(); // this tab stays mounted while the language changes
  const { t: tr } = useTranslation(["calendar", "common"]);
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const [mode, setMode] = useState<ViewMode>("day");
  const [selected, setSelected] = useState(() => new Date());
  const [draft, setDraft] = useState<EventDraft | null>(null);
  // Opened from a plan (task sheet, auto-schedule): show the day it was placed on.
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  useEffect(() => {
    if (!dateParam) return;
    const target = new Date(`${dateParam}T00:00:00`);
    if (!Number.isNaN(target.getTime())) {
      setSelected(target);
      setMode("day");
    }
    router.setParams({ date: undefined });
  }, [dateParam]);
  const events = useAppSelector((st) => st.calendarEvents);
  const tasks = useAppSelector((st) => st.tasks);
  const fencedHours = useAppSelector((st) => st.fencedHours);
  const now = useNow(60_000, mode === "day");
  const scroll = useRef<ScrollView>(null);
  const { width } = useWindowDimensions();
  const gridRef = useRef<View>(null);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  // The desktop shell subtracts a 240px sidebar; month cells get task chips
  // once they are wide enough to show one legibly.
  const usableWidth = Platform.OS === "web" && width >= 1024 ? width - 240 : width;
  const wideCells = usableWidth >= 88 * 7 + 32;

  const isToday = sameDay(selected, now);
  const dayEvents = useMemo(() => events.filter((e) => sameDay(new Date(e.startAt), selected) && !e.allDay), [events, selected]);
  const allDay = useMemo(() => events.filter((e) => sameDay(new Date(e.startAt), selected) && e.allDay), [events, selected]);
  const due = useMemo(() => dueOn(tasks, selected), [tasks, selected]);
  const placed = useMemo(
    () => layoutDay(dayEvents.map((e) => ({ id: e.id, start: new Date(e.startAt), end: new Date(e.endAt), event: e })), selected),
    [dayEvents, selected],
  );
  const fenced = useMemo(() => getFencedHoursForToday(selected), [fencedHours, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Everything the week list shows, so it never says "nothing planned" above real rows.
  const weekItemCount = useMemo(() => {
    const start = startOfWeek(selected);
    let count = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      count +=
        events.filter((e) => sameDay(new Date(e.startAt), d)).length +
        dueOn(tasks, d).length +
        getFencedHoursForToday(d).length;
    }
    return count;
  }, [events, tasks, fencedHours, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthItemCount = useMemo(() => {
    const month = dateKey(selected).slice(0, 7);
    const inMonth = (iso: string) => dateKey(new Date(iso)).startsWith(month);
    return (
      events.filter((e) => inMonth(e.startAt)).length +
      tasks.filter((x) => !x.completed && x.dueAt && inMonth(x.dueAt)).length
    );
  }, [events, tasks, selected]);

  const calendarEmpty = useMemo(
    () =>
      getCalendarEmptyState({
        mode,
        dayEventCount: dayEvents.length,
        dayAllDayCount: allDay.length,
        dayFencedCount: fenced.length,
        periodEventCount: mode === "week" ? weekItemCount : monthItemCount,
      }),
    [mode, dayEvents.length, allDay.length, fenced.length, weekItemCount, monthItemCount],
  );

  const openNewFocusBlock = () => {
    const d = new Date(selected);
    d.setHours(isToday ? Math.min(23, now.getHours() + 1) : 9, 0, 0, 0);
    setDraft({ mode: "create", start: d });
  };

  // Open the day view around "now" (other days: around the first event, or 8am).
  useEffect(() => {
    if (mode !== "day") return;
    const first = placed.length ? Math.floor(Math.min(...placed.map((p) => p.top)) / 60) : 8;
    const h = isToday ? Math.max(0, now.getHours() - 1) : first;
    requestAnimationFrame(() => scroll.current?.scrollTo({ y: h * HOUR_H, animated: false }));
  }, [mode, selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (dir: 1 | -1) => {
    const next = new Date(selected);
    if (mode === "day") next.setDate(next.getDate() + dir);
    else if (mode === "week") next.setDate(next.getDate() + 7 * dir);
    else next.setMonth(next.getMonth() + dir, 1);
    setSelected(next);
  };

  const createAt = (hour: number, minute = 0) => {
    const d = new Date(selected);
    d.setHours(hour, minute, 0, 0);
    setDraft({ mode: "create", start: d });
  };

  // Month-grid drag & drop: the chip reports the pointer's absolute window
  // position; the grid geometry measured at drop time turns it into a cell.
  // Measuring on drop — not on drag start — keeps a fast flick correct even
  // when the async measurement from an earlier gesture phase has not landed
  // yet. The dimmed chip is the drag's visible feedback while it is in flight.
  const startDrag = useCallback((taskId: string) => {
    setDragTaskId(taskId);
  }, []);

  // The chip's gesture finalizer calls this so a cancelled drag or a plain
  // tap never leaves the chip dimmed.
  const endDrag = useCallback(() => setDragTaskId(null), []);

  const dropTask = useCallback(
    (taskId: string, px: number, py: number) => {
      setDragTaskId(null);
      gridRef.current?.measureInWindow((x, y, w, h) => {
        const matrix = monthMatrix(selected);
        const idx = cellAtPoint({ x, y, width: w, height: h, rows: Math.ceil(matrix.length / 7) }, px, py, matrix.length);
        if (idx === null) return;
        const task = tasks.find((item) => item.id === taskId);
        if (!task?.dueAt) return;
        const target = matrix[idx].date;
        const orig = new Date(task.dueAt);
        updateTask(taskId, {
          dueAt: new Date(target.getFullYear(), target.getMonth(), target.getDate(), orig.getHours(), orig.getMinutes()).toISOString(),
        });
      });
    },
    [selected, tasks],
  );

  // A chip can unmount mid-drag (a sync removed the task) and its gesture
  // finalizer never runs; clear the dim then instead of leaving it stale.
  useEffect(() => {
    if (dragTaskId && !tasks.some((task) => task.id === dragTaskId)) setDragTaskId(null);
  }, [tasks, dragTaskId]);

  const title =
    mode === "month"
      ? formatDate(selected, { month: "long", year: "numeric" })
      : formatDate(selected, { weekday: mode === "day" ? "long" : undefined, month: "long", day: "numeric" });

  return (
    <SafeAreaView style={s.container} edges={["top"]}>
      <View style={s.header}>
        <View style={s.headerTop}>
          <Txt variant="title1" accessibilityRole="header">
            {tr("title")}
          </Txt>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {!isToday && (
              <AnimatedPressable onPress={() => setSelected(new Date())} style={s.todayChip} accessibilityLabel={tr("goToTodayA11y")}>
                <Txt variant="caption" tone="accent">
                  {tr("common:today")}
                </Txt>
              </AnimatedPressable>
            )}
            <IconButton
              icon="add"
              label={tr("newEventA11y")}
              onPress={openNewFocusBlock}
              color={t.accent}
            />
          </View>
        </View>
        <View style={s.navRow}>
          <IconButton icon="chevron-back" label={tr("common:previous")} onPress={() => step(-1)} color={t.textMuted} />
          <Txt variant="headline" style={{ flex: 1, textAlign: "center" }}>
            {title}
          </Txt>
          <IconButton icon="chevron-forward" label={tr("common:next")} onPress={() => step(1)} color={t.textMuted} />
        </View>
        <SegmentedControl
          accessibilityLabel={tr("viewA11y")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "day", label: tr("views.day") },
            { value: "week", label: tr("views.week") },
            { value: "month", label: tr("views.month") },
          ]}
        />
      </View>

      {mode === "day" && (
        <>
          {(allDay.length > 0 || due.length > 0) && (
            <View style={s.strip}>
              {allDay.map((e) => (
                <AnimatedPressable key={e.id} onPress={() => setDraft({ mode: "edit", event: e })} style={s.stripItem}>
                  <Txt variant="caption" numberOfLines={1}>
                    {e.title}
                  </Txt>
                </AnimatedPressable>
              ))}
              {due.map((x) => (
                <AnimatedPressable key={x.id} onPress={() => router.push(`/task/${x.id}`)} style={[s.stripItem, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="checkbox-outline" size={12} color={t.onAccentSoft} />
                  <Txt variant="caption" numberOfLines={1} style={{ color: t.onAccentSoft }}>
                    {x.title}
                    {isDateOnly(x.dueAt!) ? "" : ` · ${formatTime(new Date(x.dueAt!))}`}
                  </Txt>
                </AnimatedPressable>
              ))}
            </View>
          )}
          {/* Pinned above the auto-scrolled 24h timeline so empty days show guidance immediately. */}
          {calendarEmpty === "day-empty" && (
            <View style={s.emptyWrap}>
              <EmptyState
                variant="calendar-slots"
                compact
                card
                testID="calendar-empty-state"
                title={tr("empty.dayTitle")}
                body={tr("empty.dayBody")}
                ctaLabel={tr("empty.planCta")}
                ctaIcon="calendar-outline"
                onCtaPress={openNewFocusBlock}
              />
            </View>
          )}
          <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 140 }}>
            <View style={{ height: 24 * HOUR_H }}>
              {Array.from({ length: 24 }, (_, h) => (
                <Pressable
                  key={h}
                  onPress={() => createAt(h)}
                  accessibilityRole="button"
                  accessibilityLabel={tr("addAtA11y", { time: formatTimeWithArticle(new Date(2000, 0, 1, h)) })}
                  style={[s.hourRow, { top: h * HOUR_H }]}
                >
                  <Txt variant="micro" tone="muted" numeric style={s.hourLabel}>
                    {h === 0 ? "" : formatTime(new Date(2000, 0, 1, h))}
                  </Txt>
                  <View style={s.hourLine} />
                </Pressable>
              ))}

              {fenced.map((f) => {
                const top = (parseHour(f.startTime) / 60) * HOUR_H;
                const height = Math.max(HOUR_H / 2, ((parseHour(f.endTime) - parseHour(f.startTime)) / 60) * HOUR_H);
                return (
                  <View
                    key={f.id}
                    pointerEvents="none"
                    accessibilityLabel={tr("fencedBandA11y", { label: fencedHourDisplayLabel(f.label), start: f.startTime, end: f.endTime })}
                    style={[s.fenced, { top, height }]}
                  >
                    <Ionicons name="shield-outline" size={12} color={t.accent} />
                    <Txt variant="micro" tone="accent" numeric numberOfLines={1} style={{ flex: 1 }}>
                      {fencedHourDisplayLabel(f.label)} · {f.startTime}–{f.endTime}
                    </Txt>
                  </View>
                );
              })}

              {placed.map((p) => {
                const e = p.item.event;
                const block = e.source === "time-block";
                const provider = e.source === "google";
                const width = `${(100 / p.columns) * 0.98}%` as const;
                return (
                  <View
                    key={e.id}
                    style={{ position: "absolute", top: (p.top / 60) * HOUR_H, height: (p.height / 60) * HOUR_H - 2, left: GUTTER, right: 8 }}
                    pointerEvents="box-none"
                  >
                    <AnimatedPressable
                      onPress={() => setDraft({ mode: "edit", event: e })}
                      accessibilityLabel={tr(block ? "eventFocusBlockA11y" : "eventA11y", {
                        title: e.title,
                        start: formatTime(new Date(e.startAt)),
                        end: formatTime(new Date(e.endAt)),
                      })}
                      pressScale={0.98}
                      style={[
                        s.event,
                        { width, marginLeft: `${(100 / p.columns) * p.column}%` },
                        block && { backgroundColor: t.accentSoft, borderLeftColor: t.accentAlt },
                        provider && { backgroundColor: t.infoSoft, borderLeftColor: t.info },
                      ]}
                    >
                      <Txt variant="caption" numberOfLines={1} weight="600" style={{ color: block ? t.onAccentSoft : t.text }}>
                        {e.title}
                      </Txt>
                      {p.height >= 40 && (
                        <Txt variant="micro" tone="muted" numeric numberOfLines={1}>
                          {formatTime(new Date(e.startAt))} – {formatTime(new Date(e.endAt))}
                        </Txt>
                      )}
                    </AnimatedPressable>
                  </View>
                );
              })}

              {isToday && (
                <View
                  pointerEvents="none"
                  accessibilityLabel={tr("nowA11y", { time: formatTime(now) })}
                  style={[s.nowLine, { top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_H }]}
                >
                  <View style={[s.nowDot, { backgroundColor: t.error }]} />
                  <View style={{ flex: 1, height: 2, backgroundColor: t.error }} />
                </View>
              )}
            </View>
          </ScrollView>
        </>
      )}

      {mode === "week" && (
        <WeekView
          selected={selected}
          onSelect={setSelected}
          events={events}
          tasks={tasks}
          onOpen={(e) => setDraft({ mode: "edit", event: e })}
          empty={calendarEmpty === "week-empty"}
          onPlanBlock={openNewFocusBlock}
        />
      )}

      {mode === "month" && (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 140 }}>
          <View style={s.monthHeader}>
            {WEEKDAYS.map((d, i) => (
              <Txt key={i} variant="micro" tone="muted" align="center" style={{ flex: 1 }}>
                {formatWeekdayInitial(d)}
              </Txt>
            ))}
          </View>
          <View ref={gridRef} style={s.monthGrid}>
            {monthMatrix(selected).map(({ date, inMonth }) => {
              const key = dateKey(date);
              const cellTasks = tasks.filter((x) => !x.completed && x.dueAt && dateKey(new Date(x.dueAt)) === key);
              const hasDue = cellTasks.length > 0;
              const hasEvent = events.some((e) => dateKey(new Date(e.startAt)) === key);
              const isSel = sameDay(date, selected);
              const isNow = sameDay(date, now);
              return (
                <Pressable
                  key={key}
                  onPress={() => {
                    setSelected(date);
                    setMode("day");
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatDate(date, { weekday: "long", month: "long", day: "numeric" })}${hasEvent ? `, ${tr("hasEventsA11y")}` : ""}${hasDue ? `, ${tr("hasTasksDueA11y")}` : ""}`}
                  style={[s.monthCell, isSel && { backgroundColor: t.primary }]}
                >
                  <Txt
                    variant="callout"
                    numeric
                    weight={isNow ? "700" : "400"}
                    style={{ color: isSel ? t.onPrimary : !inMonth ? t.textMuted : isNow ? t.accent : t.text, opacity: inMonth ? 1 : 0.45 }}
                  >
                    {date.getDate()}
                  </Txt>
                  {wideCells && cellTasks.length > 0 && (
                    <View style={{ gap: 3, width: "100%", alignItems: "center" }}>
                      {cellTasks.slice(0, 2).map((x) => (
                        <MonthTaskChip
                          key={x.id}
                          task={x}
                          dragging={dragTaskId === x.id}
                          onOpen={() => router.push(`/task/${x.id}`)}
                          onDragStart={startDrag}
                          onDrop={dropTask}
                          onDragEnd={endDrag}
                        />
                      ))}
                    </View>
                  )}
                  <View style={{ flexDirection: "row", gap: 3, height: 5 }}>
                    {hasEvent && <View style={[s.dot, { backgroundColor: isSel ? t.onPrimary : t.info }]} />}
                    {hasDue && !wideCells && <View style={[s.dot, { backgroundColor: isSel ? t.onPrimary : t.accentAlt }]} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {calendarEmpty === "month-empty" && (
            <EmptyState
              variant="calendar-slots"
              compact
              card
              testID="calendar-empty-state"
              style={{ marginTop: 16 }}
              title={tr("empty.monthTitle")}
              body={tr("empty.monthBody")}
              ctaLabel={tr("empty.planCta")}
              ctaIcon="calendar-outline"
              onCtaPress={openNewFocusBlock}
            />
          )}
        </ScrollView>
      )}

      <EventSheet draft={draft} onClose={() => setDraft(null)} />
    </SafeAreaView>
  );
}

function WeekView({
  selected,
  onSelect,
  events,
  tasks,
  onOpen,
  empty,
  onPlanBlock,
}: {
  selected: Date;
  onSelect: (d: Date) => void;
  events: LocalCalendarEvent[];
  tasks: LocalTask[];
  onOpen: (e: LocalCalendarEvent) => void;
  empty: boolean;
  onPlanBlock: () => void;
}) {
  const { t: tr } = useTranslation("calendar");
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const start = startOfWeek(selected);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return d;
  });
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 140 }}>
      {empty && (
        <EmptyState
          variant="calendar-slots"
          compact
          card
          testID="calendar-empty-state"
          style={{ marginTop: 8, marginBottom: 12 }}
          title={tr("empty.weekTitle")}
          body={tr("empty.weekBody")}
          ctaLabel={tr("empty.planCta")}
          ctaIcon="calendar-outline"
          onCtaPress={onPlanBlock}
        />
      )}
      {days.map((d) => {
        const list = events.filter((e) => sameDay(new Date(e.startAt), d));
        const due = dueOn(tasks, d);
        const fenced = getFencedHoursForToday(d);
        const isSel = sameDay(d, selected);
        return (
          <View key={dateKey(d)} style={s.weekRow}>
            <Pressable onPress={() => onSelect(d)} style={[s.weekDay, isSel && { backgroundColor: t.primary }]} accessibilityRole="button">
              <Txt variant="micro" style={{ color: isSel ? t.onPrimary : t.textMuted }}>
                {formatDate(d, { weekday: "short" })}
              </Txt>
              <Txt variant="headline" numeric style={{ color: isSel ? t.onPrimary : t.text }}>
                {d.getDate()}
              </Txt>
            </Pressable>
            <View style={{ flex: 1, gap: 6, paddingVertical: 4 }}>
              {fenced.map((f) => (
                <View key={f.id} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="shield-outline" size={12} color={t.accent} />
                  <Txt variant="micro" tone="accent" numeric numberOfLines={1} style={{ flex: 1 }}>
                    {fencedHourDisplayLabel(f.label)} · {f.startTime}–{f.endTime}
                  </Txt>
                </View>
              ))}
              {due.map((x) => (
                <AnimatedPressable key={x.id} onPress={() => router.push(`/task/${x.id}`)} style={[s.stripItem, { maxWidth: "100%", backgroundColor: t.accentSoft }]}>
                  <Ionicons name="checkbox-outline" size={12} color={t.onAccentSoft} />
                  <Txt variant="caption" numberOfLines={1} style={{ flex: 1, color: t.onAccentSoft }}>
                    {x.title}
                    {isDateOnly(x.dueAt!) ? "" : ` · ${formatTime(new Date(x.dueAt!))}`}
                  </Txt>
                </AnimatedPressable>
              ))}
              {list.length + due.length + fenced.length === 0 ? (
                <Txt variant="caption" tone="muted" style={{ paddingTop: 10 }}>
                  —
                </Txt>
              ) : (
                list.map((e) => (
                  <AnimatedPressable key={e.id} onPress={() => onOpen(e)} style={[s.weekEvent, e.source === "time-block" && { borderLeftColor: t.accentAlt }]}>
                    <Txt variant="caption" numberOfLines={1} weight="600">
                      {e.title}
                    </Txt>
                    <Txt variant="micro" tone="muted" numeric>
                      {formatTime(new Date(e.startAt))}
                    </Txt>
                  </AnimatedPressable>
                ))
              )}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, gap: 6 },
    headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    navRow: { flexDirection: "row", alignItems: "center" },
    todayChip: { minHeight: 32, paddingHorizontal: 12, justifyContent: "center", borderRadius: radii.pill, backgroundColor: t.accentTint },
    emptyWrap: { paddingHorizontal: 20, paddingBottom: 10 },
    strip: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 20, paddingBottom: 8 },
    stripItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      maxWidth: "48%",
      minHeight: 30,
      paddingHorizontal: 10,
      borderRadius: radii.sm,
      backgroundColor: t.infoSoft,
    },
    hourRow: { position: "absolute", left: 0, right: 0, height: HOUR_H, flexDirection: "row" },
    hourLabel: { width: GUTTER - 6, textAlign: "right", marginTop: -7, paddingRight: 6 },
    hourLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: t.border },
    fenced: {
      position: "absolute",
      left: GUTTER,
      right: 8,
      borderRadius: radii.sm,
      borderLeftWidth: 3,
      borderLeftColor: t.pineGlow,
      backgroundColor: t.accentTint,
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 4,
      paddingHorizontal: 6,
      paddingTop: 4,
      overflow: "hidden",
    },
    event: {
      flex: 1,
      borderRadius: radii.sm,
      backgroundColor: t.surface,
      borderLeftWidth: 3,
      borderLeftColor: t.accent,
      paddingHorizontal: 8,
      paddingVertical: 4,
      overflow: "hidden",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.cardBorder,
    },
    nowLine: { position: "absolute", left: GUTTER - 5, right: 0, flexDirection: "row", alignItems: "center", height: 10, marginTop: -5 },
    nowDot: { width: 10, height: 10, borderRadius: 5 },
    monthHeader: { flexDirection: "row", paddingVertical: 8 },
    monthGrid: { flexDirection: "row", flexWrap: "wrap" },
    monthCell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: radii.md, gap: 3 },
    dot: { width: 5, height: 5, borderRadius: 2.5 },
    weekRow: { flexDirection: "row", gap: 12, minHeight: 56, borderBottomWidth: 1, borderColor: t.borderSubtle, paddingVertical: 6 },
    weekDay: { width: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.md, paddingVertical: 6 },
    weekEvent: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.sm,
      backgroundColor: t.surface,
      borderLeftWidth: 3,
      borderLeftColor: t.accent,
    },
  });
