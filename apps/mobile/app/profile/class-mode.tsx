import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { evaluateClassMode, type TimetablePeriod } from "@fenced/core";
import { radii } from "@fenced/ui";
import { Badge, Button, Chip, FenceCard, IconButton, SectionHeader, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useTranslation } from "../../src/lib/i18n";
import { formatClockWithArticle, formatDate } from "../../src/lib/i18n/format";
import { localId } from "../../src/lib/ids";
import { clearClassSchedule, setClassSchedule } from "../../src/lib/local-store";
import { useNow } from "../../src/hooks/use-now";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

// Sunday (0) .. Saturday (6): localized weekday labels via Intl.
const DAY_DATES = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + i));
const SCHOOL_DAYS = [1, 2, 3, 4, 5];

export default function ClassModeScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const s = useThemedStyles(createStyles);
  const schedule = useAppSelector((st) => st.classSchedule);
  const now = useNow(30_000);
  const [schoolName, setSchoolName] = useState(schedule?.schoolName ?? tr("classMode.defaultSchool"));
  const [periods, setPeriods] = useState<TimetablePeriod[]>(() => {
    if (schedule?.periods) return schedule.periods;
    const mk = (name: string, start: string, end: string, isBreak = false): TimetablePeriod => ({
      id: localId("period"),
      name,
      startTime: start,
      endTime: end,
      daysOfWeek: SCHOOL_DAYS,
      isBreak,
    });
    return [
      mk(tr("classMode.periodName", { n: 1 }), "08:30", "09:25"),
      mk(tr("classMode.periodName", { n: 2 }), "09:25", "10:20"),
      mk(tr("classMode.breakName"), "10:20", "10:40", true),
      mk(tr("classMode.periodName", { n: 3 }), "10:40", "11:35"),
      mk(tr("classMode.periodName", { n: 4 }), "11:35", "12:30"),
      mk(tr("classMode.lunchName"), "12:30", "13:30", true),
      mk(tr("classMode.periodName", { n: 5 }), "13:30", "14:25"),
      mk(tr("classMode.periodName", { n: 6 }), "14:25", "15:20"),
    ];
  });

  const dayLabel = (dayIndex: number) => formatDate(DAY_DATES[dayIndex] ?? DAY_DATES[1], { weekday: "short" });

  const status = useMemo(
    () =>
      evaluateClassMode(
        { schoolName, enabled: Boolean(schedule?.enabled), periods, strictDelayMinutes: schedule?.strictDelayMinutes ?? 10 },
        now,
      ),
    [schoolName, periods, schedule?.enabled, schedule?.strictDelayMinutes, now],
  );

  function save(enabled: boolean) {
    setClassSchedule({ schoolName, enabled, periods, strictDelayMinutes: schedule?.strictDelayMinutes ?? 10 });
  }

  function removePeriod(id: string) {
    const next = periods.filter((p) => p.id !== id);
    setPeriods(next);
    if (schedule?.enabled) setClassSchedule({ schoolName, enabled: true, periods: next, strictDelayMinutes: schedule.strictDelayMinutes });
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("classMode.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <Txt variant="callout" tone="muted" style={{ marginBottom: 16 }}>
          {tr("classMode.intro")}
        </Txt>

        <FenceCard style={{ marginBottom: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Txt variant="headline">{tr(schedule?.enabled ? "classMode.statusOn" : "classMode.statusOff")}</Txt>
              <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                {status.inClass
                  ? tr("classMode.inClass", { name: status.activePeriod?.name ?? "" })
                  : status.nextPeriod
                  ? tr("classMode.nextClass", { name: status.nextPeriod.name, time: formatClockWithArticle(status.nextPeriod.startTime) })
                  : tr("classMode.noClassNow")}
              </Txt>
            </View>
            {schedule?.enabled && status.inClass && <Badge label={tr("classMode.appsBlockedBadge")} tone="accent" />}
          </View>
          <Button
            label={tr(schedule?.enabled ? "classMode.turnOff" : "classMode.turnOn")}
            kind={schedule?.enabled ? "secondary" : "primary"}
            icon={schedule?.enabled ? "pause-circle-outline" : "school-outline"}
            onPress={() => {
              if (schedule?.enabled) {
                clearClassSchedule();
              } else {
                save(true);
              }
            }}
            style={{ marginTop: 12 }}
          />
        </FenceCard>

        <SectionHeader title={tr("classMode.schoolSection")} />
        <FenceCard style={{ marginBottom: 16 }}>
          <TextInput
            value={schoolName}
            onChangeText={(v) => {
              setSchoolName(v);
            }}
            onBlur={() => schedule?.enabled && save(true)}
            placeholder={tr("classMode.schoolPlaceholder")}
            placeholderTextColor={t.textMuted}
            style={s.input}
            accessibilityLabel={tr("classMode.schoolPlaceholder")}
          />
        </FenceCard>

        <SectionHeader title={tr("classMode.timetableSection")} />
        <FenceCard style={{ paddingVertical: 4, marginBottom: 16 }}>
          {periods.map((p, i) => (
            <View key={p.id} style={[s.row, i === periods.length - 1 && { borderBottomWidth: 0 }]}>
              <Ionicons name={p.isBreak ? "cafe-outline" : "book-outline"} size={18} color={p.isBreak ? t.info : t.accent} />
              <View style={{ flex: 1 }}>
                <Txt variant="body" numberOfLines={1}>
                  {p.name}
                </Txt>
                <Txt variant="caption" tone="muted" numeric>
                  {p.startTime}–{p.endTime} · {dayLabel(p.daysOfWeek[0] ?? 1)}–{dayLabel(p.daysOfWeek[p.daysOfWeek.length - 1] ?? 5)}
                  {p.isBreak ? tr("classMode.breakSuffix") : ""}
                </Txt>
              </View>
              <IconButton icon="close" label={tr("classMode.removeA11y", { name: p.name })} size={18} color={t.textMuted} onPress={() => removePeriod(p.id)} />
            </View>
          ))}
        </FenceCard>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 24 }}>
          <Chip
            label={tr("classMode.addPeriod")}
            icon="add"
            onPress={() => {
              const next = [...periods, { id: localId("period"), name: tr("classMode.periodName", { n: periods.length + 1 }), startTime: "09:00", endTime: "10:00", daysOfWeek: SCHOOL_DAYS, isBreak: false }];
              setPeriods(next);
              if (schedule?.enabled) setClassSchedule({ schoolName, enabled: true, periods: next, strictDelayMinutes: schedule.strictDelayMinutes });
            }}
          />
          <Chip
            label={tr("classMode.addBreak")}
            icon="cafe-outline"
            tone="timber"
            onPress={() => {
              const next = [...periods, { id: localId("period"), name: tr("classMode.breakName"), startTime: "10:00", endTime: "10:15", daysOfWeek: SCHOOL_DAYS, isBreak: true }];
              setPeriods(next);
              if (schedule?.enabled) setClassSchedule({ schoolName, enabled: true, periods: next, strictDelayMinutes: schedule.strictDelayMinutes });
            }}
          />
        </View>

        <Txt variant="caption" tone="muted">
          {tr("classMode.footnote")}
        </Txt>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4 },
    scroll: { padding: 20, paddingBottom: 48 },
    input: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: t.borderStrong,
      color: t.text,
      fontSize: 16,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderBottomWidth: 1, borderColor: t.borderSubtle },
  });
