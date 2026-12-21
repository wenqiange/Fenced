import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { describeRrule, parseTaskInput } from "@fenced/nlp";
import { HIT_TARGET, radii } from "@fenced/ui";
import { AnimatedPressable, Button, Chip, FenceCard, Txt } from "../../src/components/ui";
import { hapticSelection, hapticTaskCheck } from "../../src/lib/haptics";
import { useLanguage, useTranslation } from "../../src/lib/i18n";
import { formatDateTime } from "../../src/lib/i18n/format";
import { addTask, getTaskById, updateTask } from "../../src/lib/local-store";
import { getOnboardingState, setFirstTaskId } from "../../src/lib/onboarding-state";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

const SUGGESTION_KEYS = ["firstTask.suggestions.one", "firstTask.suggestions.two", "firstTask.suggestions.three"] as const;

export default function FirstTaskScreen() {
  const { t: tr } = useTranslation(["onboarding", "common", "tasks"]);
  const language = useLanguage();
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);

  const existingTask = useMemo(() => {
    const id = getOnboardingState().firstTaskId;
    return id ? getTaskById(id) : undefined;
  }, []);

  const [input, setInput] = useState(existingTask?.title ?? "");

  const parsed = useMemo(
    () => (input.trim() ? parseTaskInput(input.trim(), undefined, language) : null),
    [input, language],
  );

  function continueWithTask() {
    const raw = input.trim();
    if (!raw) {
      skip();
      return;
    }
    const result = parsed ?? parseTaskInput(raw, undefined, language);
    const title = result.title || raw;
    const dueAt = result.dueAt ? result.dueAt.toISOString() : null;
    hapticTaskCheck();

    const currentId = getOnboardingState().firstTaskId;
    const existing = currentId ? getTaskById(currentId) : undefined;
    let taskId: string;
    if (existing) {
      updateTask(existing.id, {
        title,
        priority: result.priority,
        tags: result.tags,
        dueAt,
        estimateMinutes: result.estimateMinutes,
        rrule: result.rrule,
      });
      taskId = existing.id;
    } else {
      const created = addTask({
        title,
        priority: result.priority,
        tags: result.tags,
        dueAt,
        estimateMinutes: result.estimateMinutes,
        rrule: result.rrule,
      });
      taskId = created.id;
    }

    setFirstTaskId(taskId);
    router.push({
      pathname: "/(onboarding)/first-session",
      params: {
        taskId,
        ...(result.estimateMinutes != null ? { estimate: String(result.estimateMinutes) } : {}),
      },
    });
  }

  function skip() {
    hapticSelection();
    setFirstTaskId(null);
    router.push("/(onboarding)/first-session");
  }

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Txt variant="label" tone="accent">
            {tr("firstTask.kicker")}
          </Txt>
          <Txt variant="title1" style={{ marginTop: 8 }} accessibilityRole="header">
            {tr("firstTask.title")}
          </Txt>
          <Txt variant="body" tone="muted" style={{ marginTop: 8 }}>
            {tr("firstTask.subtitle")}
          </Txt>

          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={tr("firstTask.placeholder")}
            placeholderTextColor={t.textMuted}
            accessibilityLabel={tr("firstTask.inputA11y")}
            returnKeyType="done"
            onSubmitEditing={continueWithTask}
            autoFocus={Platform.OS !== "web"}
            style={s.input}
          />

          {parsed && (
            <FenceCard style={s.preview}>
              <Txt variant="caption" tone="accent" style={{ fontWeight: "700", marginBottom: 4 }}>
                {tr("firstTask.parsedLabel")}
              </Txt>
              <Txt variant="headline" numberOfLines={2}>
                {parsed.title || input.trim()}
              </Txt>
              <View style={s.metaRow}>
                {parsed.dueAt && (
                  <Meta
                    icon="calendar-outline"
                    text={formatDateTime(parsed.dueAt, { month: "short", day: "numeric" })}
                  />
                )}
                {parsed.estimateMinutes != null && (
                  <Meta icon="timer-outline" text={`${parsed.estimateMinutes}m`} />
                )}
                {describeRrule(parsed.rrule, language) && (
                  <Meta icon="repeat" text={describeRrule(parsed.rrule, language)!} />
                )}
                {parsed.priority !== "none" && (
                  <Meta icon="flag-outline" text={tr(`tasks:priority.${parsed.priority}`)} />
                )}
                {parsed.tags.map((tg) => (
                  <Meta key={tg} text={`#${tg}`} />
                ))}
              </View>
            </FenceCard>
          )}

          <Txt variant="caption" tone="muted" style={s.examplesLabel}>
            {tr("firstTask.tryExample")}
          </Txt>
          <View style={s.chips}>
            {SUGGESTION_KEYS.map((key) => {
              const sample = tr(key);
              return (
                <Chip
                  key={key}
                  label={sample}
                  selected={input.trim() === sample}
                  onPress={() => setInput(sample)}
                />
              );
            })}
          </View>
        </ScrollView>

        <View style={s.footer}>
          <Button
            label={tr("common:continue")}
            disabled={!input.trim()}
            onPress={continueWithTask}
          />
          <AnimatedPressable
            onPress={skip}
            style={s.secondary}
            accessibilityRole="button"
            accessibilityLabel={tr("firstTask.skip")}
          >
            <Txt variant="callout" tone="muted">
              {tr("firstTask.skip")}
            </Txt>
          </AnimatedPressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Meta({ icon, text }: { icon?: React.ComponentProps<typeof Ionicons>["name"]; text: string }) {
  const t = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {icon && <Ionicons name={icon} size={13} color={t.textMuted} />}
      <Txt variant="caption" tone="muted" numeric>
        {text}
      </Txt>
    </View>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 24, paddingBottom: 32 },
    input: {
      marginTop: 24,
      minHeight: HIT_TARGET + 8,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.surface,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 17,
      color: t.text,
    },
    preview: {
      marginTop: 14,
      padding: 14,
    },
    metaRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      marginTop: 6,
    },
    examplesLabel: {
      marginTop: 22,
      marginBottom: 10,
    },
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    footer: {
      paddingHorizontal: 24,
      paddingBottom: 16,
      paddingTop: 8,
    },
    secondary: {
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 6,
    },
  });
