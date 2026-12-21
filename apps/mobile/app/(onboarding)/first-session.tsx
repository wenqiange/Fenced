import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { FenceDemo, GateLatchSlider } from "../../src/components/fence";
import { AnimatedPressable, Badge, Txt } from "../../src/components/ui";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { completeOnboarding, getOnboardingState } from "../../src/lib/onboarding-state";
import { beginSession } from "../../src/lib/session-actions";
import { pushOnboardingProfile } from "../../src/lib/sync/profile";
import { useTranslation } from "../../src/lib/i18n";
import { useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function FirstSessionScreen() {
  const { t: tr } = useTranslation("onboarding");
  const s = useThemedStyles(createStyles);
  const { practiceMode } = getOnboardingState();
  const auth = useAuth();
  const api = useApi();

  function start() {
    beginSession({ presetLabel: "First panel", durationMinutes: 5, practice: practiceMode });
    router.replace({ pathname: "/session", params: { onboarding: "1" } });
  }

  function skip() {
    completeOnboarding();
    if (auth.isSignedIn) void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
    router.replace("/(tabs)");
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.content}>
        <Txt variant="label" tone="accent">
          Fenced
        </Txt>
        <Txt variant="title1" style={{ marginTop: 12 }} accessibilityRole="header">
          {tr("first.title")}
        </Txt>
        <Txt variant="body" tone="muted" style={{ marginTop: 8 }}>
          {tr(practiceMode ? "first.practiceBody" : "first.body")}
        </Txt>
        {practiceMode && (
          <View style={{ marginTop: 12 }}>
            <Badge label={tr("first.practice")} tone="accent" />
          </View>
        )}
        <View style={{ marginTop: 28 }}>
          <FenceDemo />
        </View>
      </View>

      <GateLatchSlider onLatched={start} label={tr("first.slide")} />
      <AnimatedPressable onPress={skip} style={s.secondary} accessibilityLabel={tr("first.notNow")}>
        <Txt variant="callout" tone="muted">
          {tr("first.notNow")}
        </Txt>
      </AnimatedPressable>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg, padding: 24 },
    content: { flex: 1, justifyContent: "center" },
    secondary: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 8 },
  });
