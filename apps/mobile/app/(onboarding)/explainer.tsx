import { Platform, View, StyleSheet, Pressable, ScrollView } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { FencedBlocking } from "@fenced/blocking";
import { FenceDemo } from "../../src/components/fence";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { ensureDefaultFence, updateFence } from "../../src/lib/local-store";
import { resolveNextDeferredRoute } from "../../src/lib/onboarding-flow";
import {
  getOnboardingState,
  setPracticeMode,
} from "../../src/lib/onboarding-state";
import { pushOnboardingProfile } from "../../src/lib/sync/profile";
import { useTranslation } from "../../src/lib/i18n";
import { useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function ExplainerScreen() {
  const { t: tr } = useTranslation("onboarding");
  const styles = useThemedStyles(createStyles);
  const auth = useAuth();
  const api = useApi();
  const caps = FencedBlocking.getCapabilities();

  async function grant() {
    const status = await FencedBlocking.requestAuthorization();
    // Android just opened Settings, for the first of two switches. Stay here so
    // the button is still there for the next one, or to move on.
    if (caps.platform === "android" && !caps.practiceOnly && status !== "approved") return;
    if (caps.platform === "ios" && status === "approved") {
      const fence = ensureDefaultFence(getOnboardingState().categories);
      updateFence(fence.id, await FencedBlocking.presentAppPicker(fence));
    }

    const practice = status !== "approved" || caps.practiceOnly;
    setPracticeMode(practice);
    if (auth.isSignedIn) {
      void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
    }
    router.push(resolveNextDeferredRoute("explainer"));
  }

  function skip() {
    setPracticeMode(true);
    if (auth.isSignedIn) {
      void pushOnboardingProfile(api, auth.user?.displayName, auth.user?.email);
    }
    router.push(resolveNextDeferredRoute("explainer"));
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
      <Text style={styles.kicker}>{tr("explainer.kicker")}</Text>
      <Text style={styles.title}>{tr("explainer.title")}</Text>
      <Text style={styles.body}>{tr(Platform.OS === "ios" ? "explainer.ios" : "explainer.android")}</Text>

      <View style={{ marginTop: 20 }}>
        <FenceDemo caption={tr("explainer.demoCaption")} />
      </View>

      <View style={styles.preview}>
        <Text style={styles.previewLabel}>{tr("explainer.next")}</Text>
        <Text style={styles.previewText}>
          {tr(Platform.OS === "ios" ? "explainer.nextIos" : "explainer.nextAndroid")}
        </Text>
        {caps.practiceOnly && (
          <Text style={styles.previewNote}>{tr("explainer.sandbox")}</Text>
        )}
      </View>

      <View style={styles.footer}>
        <Pressable style={styles.button} onPress={() => void grant()}>
          <Text style={styles.buttonText}>{tr("explainer.grant")}</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={skip}>
          <Text style={styles.secondaryText}>{tr("explainer.skip")}</Text>
        </Pressable>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg, padding: 24 },
    kicker: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.6,
      marginBottom: 8,
    },
    title: { fontSize: 28, fontWeight: "700", color: t.text, lineHeight: 34 },
    body: { fontSize: 16, color: t.textMuted, marginTop: 16, lineHeight: 24 },
    preview: {
      marginTop: 28,
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 18,
    },
    previewLabel: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textMuted,
      marginBottom: 6,
    },
    previewText: { fontSize: 16, fontWeight: "600", color: t.text },
    previewNote: { fontSize: 13, color: t.textMuted, marginTop: 10, lineHeight: 18 },
    footer: { marginTop: "auto", gap: 8, paddingBottom: 12 },
    button: {
      backgroundColor: t.primary,
      borderRadius: 16,
      paddingVertical: 18,
      alignItems: "center",
    },
    buttonText: { fontSize: 17, fontWeight: "700", color: t.onPrimary },
    secondary: { paddingVertical: 14, alignItems: "center" },
    secondaryText: { fontSize: 15, fontWeight: "600", color: t.accent },
  });
