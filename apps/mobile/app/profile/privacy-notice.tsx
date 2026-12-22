import React from "react";
import { View, StyleSheet, ScrollView, Pressable } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useTranslation } from "../../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function PrivacyNoticeScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const { onboarding } = useOnboarding();
  const isMinor = onboarding.ageBand === "child" || onboarding.ageBand === "teen";

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {tr(isMinor ? "privacyNotice.headerMinor" : "privacyNotice.headerAdult")}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="shield-checkmark" size={32} color={t.accent} />
          </View>
          <Text style={styles.title}>
            {tr(isMinor ? "privacyNotice.titleMinor" : "privacyNotice.titleAdult")}
          </Text>
          <Text style={styles.subTitle}>
            {tr(isMinor ? "privacyNotice.subMinor" : "privacyNotice.subAdult")}
          </Text>
        </View>

        {isMinor ? (
          <View style={styles.noticeList}>
            <View style={styles.noticeItem}>
              <Ionicons name="lock-closed-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.minor1Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.minor1Body")}</Text>
              </View>
            </View>

            <View style={styles.noticeItem}>
              <Ionicons name="analytics-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.minor2Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.minor2Body")}</Text>
              </View>
            </View>

            <View style={styles.noticeItem}>
              <Ionicons name="sparkles-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.minor3Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.minor3Body")}</Text>
              </View>
            </View>

            <View style={styles.noticeItem}>
              <Ionicons name="download-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.minor4Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.minor4Body")}</Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.noticeList}>
            <View style={styles.noticeItem}>
              <Ionicons name="document-text-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.adult1Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.adult1Body")}</Text>
              </View>
            </View>

            <View style={styles.noticeItem}>
              <Ionicons name="shield-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.adult2Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.adult2Body")}</Text>
              </View>
            </View>

            <View style={styles.noticeItem}>
              <Ionicons name="phone-portrait-outline" size={22} color={t.accent} />
              <View style={styles.noticeTextCol}>
                <Text style={styles.itemTitle}>{tr("privacyNotice.adult3Title")}</Text>
                <Text style={styles.itemBody}>{tr("privacyNotice.adult3Body")}</Text>
              </View>
            </View>
          </View>
        )}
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
    iconCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: t.accentSoft,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 12,
    },
    title: { fontSize: 18, fontWeight: "700", color: t.text, textAlign: "center" },
    subTitle: { fontSize: 13, color: t.textMuted, marginTop: 4, textAlign: "center" },
    noticeList: { gap: 14 },
    noticeItem: {
      flexDirection: "row",
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 16,
      gap: 14,
      alignItems: "flex-start",
    },
    noticeTextCol: { flex: 1 },
    itemTitle: { fontSize: 16, fontWeight: "700", color: t.text, marginBottom: 4 },
    itemBody: { fontSize: 14, color: t.textMuted, lineHeight: 20 },
  });
