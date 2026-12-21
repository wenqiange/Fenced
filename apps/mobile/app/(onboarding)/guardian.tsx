import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { HIT_TARGET, radii } from "@fenced/ui";
import { Button, FenceCard, Txt } from "../../src/components/ui";
import { useTranslation } from "../../src/lib/i18n";
import { resolveNextDeferredRoute } from "../../src/lib/onboarding-flow";
import { setGuardianEmail } from "../../src/lib/onboarding-state";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Shown to `child` accounts instead of sign-in. Fenced works fully on the
 * device; syncing waits for a guardian. No account, no child email, nothing
 * leaves the phone from this screen.
 */
export default function GuardianStep() {
  const { t: tr } = useTranslation("onboarding");
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const [email, setEmail] = useState("");
  const valid = EMAIL.test(email.trim());

  const next = () => router.push(resolveNextDeferredRoute("guardian", "child"));

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Txt variant="label" tone="accent">
            {tr("guardian.kicker")}
          </Txt>
          <Txt variant="title1" style={{ marginTop: 8 }} accessibilityRole="header">
            {tr("guardian.title")}
          </Txt>
          <Txt variant="body" tone="muted" style={{ marginTop: 8 }}>
            {tr("guardian.body")}
          </Txt>

          <FenceCard style={{ marginTop: 24 }}>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <Ionicons name="phone-portrait-outline" size={20} color={t.success} />
              <Txt variant="headline">{tr("guardian.mode")}</Txt>
            </View>
            {[tr("guardian.noAccount"), tr("guardian.nothingSent"), tr("guardian.aiOff")].map((line) => (
              <View key={line} style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <Ionicons name="checkmark" size={16} color={t.success} />
                <Txt variant="callout" tone="muted">
                  {line}
                </Txt>
              </View>
            ))}
          </FenceCard>

          <Txt variant="label" tone="muted" style={{ marginTop: 28, marginBottom: 8 }}>
            {tr("guardian.email")}
          </Txt>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="parent@example.com"
            placeholderTextColor={t.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={tr("guardian.emailA11y")}
            style={s.input}
          />
          <Txt variant="caption" tone="muted" style={{ marginTop: 6 }}>
            {tr("guardian.emailNote")}
          </Txt>
        </ScrollView>

        <View style={s.footer}>
          <Button
            label={tr(valid ? "guardian.save" : "guardian.continue")}
            onPress={() => {
              if (valid) setGuardianEmail(email.trim());
              next();
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 24, paddingBottom: 32 },
    input: {
      minHeight: HIT_TARGET + 4,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: t.borderStrong,
      backgroundColor: t.surface,
      paddingHorizontal: 14,
      fontSize: 16,
      color: t.text,
    },
    footer: { paddingHorizontal: 24, paddingBottom: 12, paddingTop: 8 },
  });
