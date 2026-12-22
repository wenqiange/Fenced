import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, FenceCard, Txt, AnimatedPressable } from "../../src/components/ui";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { useTranslation } from "../../src/lib/i18n";
import { resolveNextDeferredRoute } from "../../src/lib/onboarding-flow";
import { completeDeferredSetup, getOnboardingState } from "../../src/lib/onboarding-state";
import { pushOnboardingProfile } from "../../src/lib/sync/profile";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

/**
 * Final step of deferred setup (runs after the first focus session).
 * Lets the user link Google Calendar or continue without connecting one.
 */
export default function OnboardingCalendarScreen() {
  const { t: tr } = useTranslation(["onboarding", "common"]);
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const auth = useAuth();
  const api = useApi();
  const onboarding = getOnboardingState();
  const isMinor = onboarding.ageBand === "child" || onboarding.ageBand === "teen";
  const [canConnect, setCanConnect] = useState(false);

  useEffect(() => {
    if (isMinor || !auth.isSignedIn) return;
    api.calendarSync.status.query().then(
      (s) => setCanConnect(s.googleConfigured && s.allowedForAgeBand),
      () => {}, // Offline: the user can still connect later from You.
    );
  }, [api, auth.isSignedIn, isMinor]);

  function finish() {
    completeDeferredSetup();
    if (auth.isSignedIn) {
      void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
    }
  }

  function connectCalendar() {
    finish();
    // Replace the onboarding stack with Tabs first, then push Calendar Sync so
    // pressing Back returns cleanly to Today instead of onboarding.
    router.replace(resolveNextDeferredRoute("calendar"));
    setTimeout(() => {
      router.push("/profile/calendar-sync");
    }, 0);
  }

  function skip() {
    finish();
    router.replace(resolveNextDeferredRoute("calendar"));
  }

  return (
    <SafeAreaView style={s.container}>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <Txt variant="label" tone="accent">
          {tr("calendar.kicker")}
        </Txt>
        <Txt variant="title1" style={{ marginTop: 8 }} accessibilityRole="header">
          {tr("calendar.title")}
        </Txt>
        <Txt variant="body" tone="muted" style={{ marginTop: 8 }}>
          {tr(isMinor ? "calendar.minorBody" : "calendar.body")}
        </Txt>

        <FenceCard style={{ marginTop: 24, gap: 12 }}>
          <View style={s.point}>
            <Ionicons name="calendar-outline" size={20} color={t.accent} />
            <Txt variant="callout" style={{ flex: 1 }}>
              {tr("calendar.pointClasses")}
            </Txt>
          </View>
          <View style={s.point}>
            <Ionicons name="sync-outline" size={20} color={t.accent} />
            <Txt variant="callout" style={{ flex: 1 }}>
              {tr("calendar.pointBlocks")}
            </Txt>
          </View>
          <View style={s.point}>
            <Ionicons name="lock-closed-outline" size={20} color={t.accent} />
            <Txt variant="callout" style={{ flex: 1 }}>
              {tr("calendar.pointControl")}
            </Txt>
          </View>
        </FenceCard>
      </ScrollView>

      <View style={s.footer}>
        {canConnect ? (
          <>
            <Button label={tr("calendar.connect")} icon="logo-google" onPress={connectCalendar} />
            <AnimatedPressable onPress={skip} style={s.secondary} accessibilityLabel={tr("calendar.skip")}>
              <Txt variant="callout" tone="muted">
                {tr("calendar.skip")}
              </Txt>
            </AnimatedPressable>
          </>
        ) : (
          <Button label={tr("calendar.finish")} onPress={skip} />
        )}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 24, paddingBottom: 32 },
    point: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    footer: { paddingHorizontal: 24, paddingBottom: 16, paddingTop: 8 },
    secondary: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 8 },
  });
