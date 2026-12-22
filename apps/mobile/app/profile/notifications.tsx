import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, View, StyleSheet, ScrollView, Pressable, Switch } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useAppState } from "../../src/hooks/use-app-state";
import { useTranslation } from "../../src/lib/i18n";
import { updateUserSettings } from "../../src/lib/local-store";
import { rescheduleNotices } from "../../src/lib/notification-runtime";
import { notifierPermission, requestNotifierPermission, type NotifierPermission } from "../../src/lib/notifier";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function NotificationsScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const { state } = useAppState();
  const notifs = state.settings.notifications;

  const [permission, setPermission] = useState<NotifierPermission | null>(null);
  const granted = permission === "granted";
  const blocked = permission === "denied" || permission === "unsupported";

  useEffect(() => {
    const refresh = () => void notifierPermission().then(setPermission);
    refresh();
    // The user may come back from the system settings with it changed.
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => sub.remove();
  }, []);

  const setSetting = async (key: keyof typeof notifs, on: boolean) => {
    if (on && !granted) {
      const next = await requestNotifierPermission();
      setPermission(next);
      if (next !== "granted") return;
      // Without permission both switches read as off, so only this one turns on.
      updateUserSettings({
        notifications: { sessionReminders: false, scheduledHoursAlerts: false, [key]: true },
      });
      rescheduleNotices();
      return;
    }
    updateUserSettings({ notifications: { ...notifs, [key]: on } });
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
          {permission && (!granted || Platform.OS === "web") && (
            <Text style={styles.notice}>
              {tr(`notifications.permission.${granted ? "tabOpen" : permission}`)}
            </Text>
          )}
          {permission === "denied" && Platform.OS !== "web" && (
            <Pressable
              style={styles.settingsLink}
              onPress={() => void Linking.openSettings()}
              accessibilityRole="button"
            >
              <Text style={styles.settingsText}>{tr("notifications.openSettings")}</Text>
            </Pressable>
          )}
          <View style={styles.list}>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.sessionRemindersTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.sessionRemindersSub")}</Text>
              </View>
              <Switch
                value={granted && notifs.sessionReminders}
                disabled={blocked}
                onValueChange={(on) => void setSetting("sessionReminders", on)}
                accessibilityLabel={tr("notifications.sessionRemindersTitle")}
                trackColor={{ false: t.border, true: t.primary }}
              />
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tr("notifications.scheduledTitle")}</Text>
                <Text style={styles.rowSub}>{tr("notifications.scheduledSub")}</Text>
              </View>
              <Switch
                value={granted && notifs.scheduledHoursAlerts}
                disabled={blocked}
                onValueChange={(on) => void setSetting("scheduledHoursAlerts", on)}
                accessibilityLabel={tr("notifications.scheduledTitle")}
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
    notice: { fontSize: 13, color: t.textMuted, marginBottom: 12, lineHeight: 18 },
    settingsLink: { minHeight: 44, justifyContent: "center", marginBottom: 8 },
    settingsText: { fontSize: 15, fontWeight: "600", color: t.accent },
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
