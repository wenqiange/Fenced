import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useAppState } from "../../src/hooks/use-app-state";
import { useTranslation } from "../../src/lib/i18n";
import { updateUserSettings } from "../../src/lib/local-store";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function NotificationsScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const { state } = useAppState();
  const notifs = state.settings.notifications;

  const toggleSetting = (key: keyof typeof notifs) => {
    updateUserSettings({
      notifications: {
        ...notifs,
        [key]: !notifs[key],
      },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("notifications.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="notifications" size={32} color={t.accent} />
          </View>
          <Text style={styles.title}>{tr("notifications.title")}</Text>
          <Text style={styles.subTitle}>
            {tr("notifications.subtitle")}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("notifications.section")}</Text>
          <View style={styles.list}>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.sessionRemindersTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.sessionRemindersSub")}</Text>
              </View>
              <Switch
                value={notifs.sessionReminders}
                onValueChange={() => toggleSetting("sessionReminders")}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>

            <View style={[styles.row, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.streakTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.streakSub")}</Text>
              </View>
              <Switch
                value={notifs.streakAlerts}
                onValueChange={() => toggleSetting("streakAlerts")}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>

            <View style={[styles.row, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.scheduledTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.scheduledSub")}</Text>
              </View>
              <Switch
                value={notifs.scheduledHoursAlerts}
                onValueChange={() => toggleSetting("scheduledHoursAlerts")}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.dailySummaryTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.dailySummarySub")}</Text>
              </View>
              <Switch
                value={notifs.dailySummary}
                onValueChange={() => toggleSetting("dailySummary")}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>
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
    list: {
      backgroundColor: t.surface,
      borderRadius: 12,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      padding: 16,
      gap: 12,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.border },
    rowTitle: { fontSize: 16, fontWeight: "600", color: t.text },
    rowSub: { fontSize: 13, color: t.textMuted, marginTop: 2 },
  });
