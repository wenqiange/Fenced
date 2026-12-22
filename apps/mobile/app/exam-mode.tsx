import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { radii } from "@fenced/ui";
import { Badge, Button, ConfirmDialog, FenceCard, IconButton, SectionHeader, Txt, useToast } from "../src/components/ui";
import { useAppSelector } from "../src/hooks/use-app-state";
import { useBilling } from "../src/hooks/use-billing";
import { buildExamStudyPlan, isFutureDateKey, parseExamTopics } from "../src/lib/exam-mode";
import { useTranslation } from "../src/lib/i18n";
import { formatDate, formatDateTime } from "../src/lib/i18n/format";
import { addCalendarEvents, addExam, addTask, deleteExam } from "../src/lib/local-store";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../src/lib/theme";

function defaultExamDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function ExamModeScreen() {
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { t: tr } = useTranslation(["settings", "common"]);
  const toast = useToast();
  const exams = useAppSelector((st) => st.exams);
  const events = useAppSelector((st) => st.calendarEvents);
  const { needsPro } = useBilling();

  const [subject, setSubject] = useState("");
  const [examDate, setExamDate] = useState(defaultExamDate);
  const [topicsRaw, setTopicsRaw] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const dateOk = isFutureDateKey(examDate.trim());
  const topics = useMemo(() => parseExamTopics(topicsRaw), [topicsRaw]);
  const preview = useMemo(
    () =>
      subject.trim() && dateOk
        ? buildExamStudyPlan({
            subject,
            examDate: examDate.trim(),
            topics,
            busy: events.filter((e) => !e.allDay),
            reviewLabel: tr("examMode.kindReview"),
          })
        : null,
    [subject, examDate, dateOk, topics, events, tr],
  );

  function createExamPlan() {
    if (!preview || preview.blocks.length === 0) return;
    // Free covers one upcoming exam; past ones do not count against it.
    if (needsPro && exams.some((e) => new Date(`${e.examDate}T23:59:59`) >= new Date())) {
      router.push("/profile/pro");
      return;
    }
    const taskByTopic = new Map(
      topics.map((topic) => [
        topic,
        addTask({
          title: `${preview.subject}: ${topic}`,
          dueAt: new Date(`${preview.examDate}T09:00:00`).toISOString(),
          estimateMinutes: 45,
          priority: "high",
          tags: [tr("examMode.tag")],
          rrule: null,
        }).id,
      ]),
    );
    addExam({
      subject: preview.subject,
      examDate: preview.examDate,
      topics,
      taskIds: [...taskByTopic.values()],
    });
    addCalendarEvents(
      preview.blocks.map((b) => ({
        title: b.title,
        startAt: b.startAt,
        endAt: b.endAt,
        linkedTaskId: taskByTopic.get(b.topic) ?? null,
        source: "time-block" as const,
        notes: `${tr("examMode.title")} · ${tr(b.kind === "study" ? "examMode.kindStudy" : "examMode.kindReview")}`,
      })),
    );
    toast.show(tr("examMode.createdToast", { count: preview.blocks.length }));
    setSubject("");
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("examMode.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <FenceCard>
          <Txt variant="body" tone="muted" style={{ marginBottom: 14 }}>
            {tr("examMode.subtitle")}
          </Txt>

          <Txt variant="label" tone="muted" style={s.label}>
            {tr("examMode.subjectLabel")}
          </Txt>
          <TextInput
            value={subject}
            onChangeText={setSubject}
            placeholder={tr("examMode.subjectPlaceholder")}
            placeholderTextColor={t.textMuted}
            style={s.input}
          />

          <Txt variant="label" tone="muted" style={s.label}>
            {tr("examMode.dateLabel")}
          </Txt>
          <TextInput
            value={examDate}
            onChangeText={setExamDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={t.textMuted}
            accessibilityLabel={tr("examMode.dateLabel")}
            style={s.input}
          />
          {!dateOk && (
            <Txt variant="caption" tone="error" style={{ marginTop: 6 }}>
              {tr("examMode.dateInvalid")}
            </Txt>
          )}

          <Txt variant="label" tone="muted" style={s.label}>
            {tr("examMode.topicsLabel")}
          </Txt>
          <TextInput
            value={topicsRaw}
            onChangeText={setTopicsRaw}
            placeholder={tr("examMode.topicsPlaceholder")}
            placeholderTextColor={t.textMuted}
            multiline
            style={[s.input, { minHeight: 72 }]}
          />

          {preview && topics.length > 0 && preview.blocks.length === 0 && (
            <Txt variant="caption" tone="error" style={{ marginTop: 10 }}>
              {tr("examMode.noRoom")}
            </Txt>
          )}

          {preview && preview.blocks.length > 0 && (
            <View style={s.previewBox}>
              <Txt variant="headline">
                {tr("examMode.previewSummary", {
                  count: preview.blocks.length,
                  days: preview.daysUntilExam,
                  hours: Math.max(1, Math.round(preview.totalMinutes / 60)),
                })}
              </Txt>
              {preview.blocks.slice(0, 6).map((b) => (
                <Txt key={b.id} variant="caption" tone="muted" style={{ marginTop: 4 }}>
                  {formatDateTime(new Date(b.startAt), { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                  {b.title} ({b.minutes}m)
                </Txt>
              ))}
              {preview.blocks.length > 6 && (
                <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                  {tr("examMode.previewMore", { count: preview.blocks.length - 6 })}
                </Txt>
              )}
            </View>
          )}

          <Button
            label={tr("examMode.generateCta")}
            icon="sparkles-outline"
            disabled={!preview || preview.blocks.length === 0}
            onPress={createExamPlan}
            style={{ marginTop: 14 }}
          />
        </FenceCard>

        {exams.length > 0 && (
          <>
            <SectionHeader title={tr("examMode.upcomingTitle")} />
            {exams.map((ex) => {
              const daysLeft = Math.max(
                0,
                Math.ceil((new Date(`${ex.examDate}T00:00:00`).getTime() - Date.now()) / 86_400_000),
              );
              return (
                <FenceCard key={ex.id} style={{ marginBottom: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="headline">{ex.subject}</Txt>
                      <Txt variant="caption" tone="muted">
                        {formatDate(new Date(`${ex.examDate}T00:00:00`), { day: "numeric", month: "long", year: "numeric" })} ·{" "}
                        {tr("examMode.topicsCount", { count: ex.topics.length })}
                      </Txt>
                    </View>
                    <Badge label={tr("examMode.daysLeft", { count: daysLeft })} tone="accent" />
                    <Pressable
                      onPress={() => setDeletingId(ex.id)}
                      hitSlop={12}
                      accessibilityRole="button"
                      accessibilityLabel={`${tr("common:delete")}: ${ex.subject}`}
                    >
                      <Ionicons name="trash-outline" size={18} color={t.textMuted} />
                    </Pressable>
                  </View>
                </FenceCard>
              );
            })}
          </>
        )}
      </ScrollView>
      <ConfirmDialog
        visible={deletingId !== null}
        onClose={() => setDeletingId(null)}
        title={tr("examMode.deleteTitle")}
        message={tr("examMode.deleteBody")}
        confirmLabel={tr("common:delete")}
        onConfirm={() => {
          if (deletingId) deleteExam(deletingId);
          setDeletingId(null);
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    scroll: { padding: 20, paddingBottom: 40 },
    label: { marginTop: 10, marginBottom: 6 },
    input: {
      backgroundColor: t.bg,
      color: t.text,
      borderWidth: 1,
      borderColor: t.borderStrong,
      borderRadius: radii.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 15,
    },
    previewBox: {
      marginTop: 14,
      padding: 12,
      borderRadius: radii.md,
      backgroundColor: t.accentSoft,
    },
  });
