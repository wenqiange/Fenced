import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { HIT_TARGET, radii } from "@fenced/ui";
import { GateLatchSlider } from "../../src/components/fence";
import { AnimatedPressable, FenceCard, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { useTranslation } from "../../src/lib/i18n";
import { resolveFirstSessionDurations } from "../../src/lib/onboarding-flow";
import {
  completeOnboarding,
  getOnboardingState,
  setFirstSessionMinutes,
  setPracticeMode,
} from "../../src/lib/onboarding-state";
import { beginSession } from "../../src/lib/session-actions";
import { pushOnboardingProfile } from "../../src/lib/sync/profile";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function FirstSessionScreen() {
  const { t: tr } = useTranslation("onboarding");
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ taskId?: string; estimate?: string }>();
  const auth = useAuth();
  const api = useApi();

  const onboarding = getOnboardingState();
  const taskId = params.taskId ?? onboarding.firstTaskId;
  const linkedTask = useAppSelector((st) => (taskId ? st.tasks.find((x) => x.id === taskId) ?? null : null));

  const parsedEstimate = useMemo(() => {
    if (params.estimate) {
      const n = Number(params.estimate);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return linkedTask?.estimateMinutes ?? null;
  }, [params.estimate, linkedTask?.estimateMinutes]);

  const { options, initial } = useMemo(
    () => resolveFirstSessionDurations(parsedEstimate),
    [parsedEstimate],
  );
  const [minutes, setMinutes] = useState(initial);

  function start() {
    setFirstSessionMinutes(minutes);
    // Mark quick-start entered before launching so a mid-session restart never
    // sends the user back to the welcome screen; deferred setup stays pending
    // until the post-session flow finishes.
    completeOnboarding();
    // Shield permissions are deferred until after the first session, so this
    // initial run uses practice mode and starts immediately without OS prompts.
    setPracticeMode(true);
    beginSession({
      presetLabel: linkedTask?.title ?? "First panel",
      taskId: linkedTask?.id ?? null,
      durationMinutes: minutes,
      practice: true,
    });
    router.replace("/session");
  }

  function skip() {
    setFirstSessionMinutes(minutes);
    completeOnboarding();
    if (auth.isSignedIn) void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
    router.replace("/(tabs)");
  }

  return (
    <SafeAreaView style={s.container}>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <Txt variant="label" tone="accent">
          {tr("first.kicker")}
        </Txt>
        <Txt variant="title1" style={{ marginTop: 8 }} accessibilityRole="header">
          {tr("first.durationTitle")}
        </Txt>
        <Txt variant="body" tone="muted" style={{ marginTop: 8 }}>
          {tr("first.durationBody")}
        </Txt>

        {linkedTask && (
          <FenceCard style={s.taskCard}>
            <View style={s.taskRow}>
              <Ionicons name="book-outline" size={18} color={t.accent} />
              <Txt variant="headline" numberOfLines={2} style={{ flex: 1 }}>
                {linkedTask.title}
              </Txt>
            </View>
          </FenceCard>
        )}

        <View style={s.grid} accessibilityRole="radiogroup" accessibilityLabel={tr("first.durationA11y")}>
          {options.map((min) => {
            const selected = min === minutes;
            return (
              <AnimatedPressable
                key={min}
                onPress={() => setMinutes(min)}
                haptic="selection"
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={tr("first.optionMinutes", { minutes: min })}
                style={[
                  s.durationChip,
                  selected && {
                    borderColor: t.primary,
                    backgroundColor: t.primary,
                  },
                ]}
              >
                <Txt
                  variant="title2"
                  numeric
                  style={{ color: selected ? t.onPrimary : t.text }}
                >
                  {min}
                </Txt>
                <Txt
                  variant="caption"
                  style={{ color: selected ? t.onPrimary : t.textMuted }}
                >
                  {tr("first.minutesUnit")}
                </Txt>
              </AnimatedPressable>
            );
          })}
        </View>

        <Txt variant="caption" tone="muted" style={{ marginTop: 18 }}>
          {tr("first.deferredHint")}
        </Txt>
      </ScrollView>

      <View style={s.footer}>
        <GateLatchSlider onLatched={start} label={tr("first.slideMinutes", { minutes })} />
        <AnimatedPressable onPress={skip} style={s.secondary} accessibilityLabel={tr("first.notNow")}>
          <Txt variant="callout" tone="muted">
            {tr("first.notNow")}
          </Txt>
        </AnimatedPressable>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    content: { padding: 24, paddingBottom: 24, flexGrow: 1, justifyContent: "center" },
    taskCard: { marginTop: 20, padding: 14 },
    taskRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      marginTop: 24,
    },
    durationChip: {
      minWidth: 74,
      flexGrow: 1,
      minHeight: HIT_TARGET + 20,
      borderRadius: radii.lg,
      borderWidth: 1.5,
      borderColor: t.borderStrong,
      backgroundColor: t.surface,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    footer: { paddingHorizontal: 24, paddingBottom: 16, paddingTop: 8 },
    secondary: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 8 },
  });
