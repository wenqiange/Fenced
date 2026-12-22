import React, { useState } from "react";
import { View, StyleSheet, ScrollView, Pressable, TextInput } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { activeLanguage, useTranslation } from "../../src/lib/i18n";
import { resolveApiBaseUrl } from "../../src/lib/api-url";
import { TUTORIAL_ROUTE } from "../../src/lib/tutorial-state";
import { useToast } from "../../src/components/ui";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function HelpScreen() {
  const { t: tr } = useTranslation(["settings", "common"]);
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const submitFeedback = async () => {
    if (feedback.trim().length < 3) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${resolveApiBaseUrl().replace(/\/+$/, "")}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: feedback.trim(), category: "general", locale: activeLanguage() }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setFeedback("");
      toast.show(tr("help.receivedBody"), "success");
    } catch {
      // The text stays in the box so nothing the person wrote is lost.
      toast.show(tr("help.sendError"), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("help.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="help-circle" size={32} color={t.accent} />
          </View>
          <Text style={styles.title}>{tr("help.title")}</Text>
          <Text style={styles.subTitle}>
            {tr("help.subtitle")}
          </Text>
        </View>

        <Pressable
          style={styles.tourCard}
          onPress={() => router.push(TUTORIAL_ROUTE)}
          accessibilityRole="button"
          accessibilityLabel={tr("tutorial.tourA11y")}
        >
          <View style={styles.tourIconCircle}>
            <Ionicons name="sparkles" size={24} color={t.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.tourTitle}>{tr("tutorial.tourTitle")}</Text>
            <Text style={styles.tourSubtitle}>
              {tr("tutorial.tourSubtitle")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={t.accent} />
        </Pressable>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("help.faqSection")}</Text>
          <View style={styles.faqList}>
            <View style={styles.faqItem}>
              <Text style={styles.faqQ}>{tr("help.faq1Q")}</Text>
              <Text style={styles.faqA}>{tr("help.faq1A")}</Text>
            </View>

            <View style={styles.faqItem}>
              <Text style={styles.faqQ}>{tr("help.faq2Q")}</Text>
              <Text style={styles.faqA}>{tr("help.faq2A")}</Text>
            </View>

            <View style={styles.faqItem}>
              <Text style={styles.faqQ}>{tr("help.faq3Q")}</Text>
              <Text style={styles.faqA}>{tr("help.faq3A")}</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("help.feedbackSection")}</Text>
          <View style={styles.feedbackCard}>
            <TextInput
              style={styles.textArea}
              value={feedback}
              onChangeText={setFeedback}
              placeholder={tr("help.feedbackPlaceholder")}
              placeholderTextColor={t.textMuted}
              multiline
              maxLength={2000}
              numberOfLines={4}
            />
            <Pressable
              style={[styles.sendBtn, (feedback.trim().length < 3 || submitting) && { opacity: 0.5 }]}
              onPress={() => void submitFeedback()}
              disabled={feedback.trim().length < 3 || submitting}
            >
              <Text style={styles.sendText}>{tr("help.submitCta")}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    backButton: { padding: 4 },
    headerTitle: { fontSize: 18, fontWeight: "700", color: t.text, marginLeft: 12 },
    scroll: { padding: 20 },
    card: {
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 20,
      alignItems: "center",
      marginBottom: 20,
    },
    tourCard: {
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginBottom: 20,
      borderWidth: 1,
      borderColor: t.accentSoft,
    },
    tourIconCircle: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: t.accentSoft,
      justifyContent: "center",
      alignItems: "center",
    },
    tourTitle: { fontSize: 16, fontWeight: "700", color: t.text },
    tourSubtitle: { fontSize: 13, color: t.textMuted, marginTop: 2, lineHeight: 18 },
    iconCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: t.accentSoft,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 12,
    },
    title: { fontSize: 18, fontWeight: "700", color: t.text },
    subTitle: { fontSize: 13, color: t.textMuted, marginTop: 4, textAlign: "center" },
    section: { marginBottom: 20 },
    sectionTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: t.textMuted,
      marginBottom: 8,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    faqList: { gap: 12 },
    faqItem: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 16,
    },
    faqQ: { fontSize: 15, fontWeight: "700", color: t.text, marginBottom: 4 },
    faqA: { fontSize: 13, color: t.textMuted, lineHeight: 18 },
    feedbackCard: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 12,
      gap: 12,
    },
    textArea: {
      backgroundColor: t.bg,
      borderRadius: 8,
      padding: 12,
      fontSize: 14,
      color: t.text,
      textAlignVertical: "top",
      minHeight: 80,
    },
    sendBtn: {
      backgroundColor: t.primary,
      padding: 12,
      borderRadius: 8,
      alignItems: "center",
    },
    sendText: { fontSize: 14, fontWeight: "600", color: t.onPrimary },
  });
