import React, { useState } from "react";
import { View, StyleSheet, ScrollView, Pressable, TextInput } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { FencedBlocking } from "@fenced/blocking";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { pushOnboardingProfile } from "../../src/lib/sync/profile";
import { syncAllowed } from "../../src/lib/sync/bootstrap";
import { useToast } from "../../src/components/ui";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useTranslation } from "../../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function ProfileDetailsScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const auth = useAuth();
  const { onboarding, updateState } = useOnboarding();
  const api = useApi();
  const [displayName, setDisplayName] = useState(
    auth.user?.displayName ?? onboarding.displayName ?? tr("common:student")
  );
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const saveName = async () => {
    const name = displayName.trim();
    if (!name) return;
    setSaving(true);
    await updateState({ displayName: name });
    // Same COPPA gate as the sync engine: a child awaiting consent stays local.
    const synced = syncAllowed(auth.isSignedIn) ? await pushOnboardingProfile(api, name, auth.user?.email) : null;
    setSaving(false);
    toast.show(
      synced === false ? tr("details.savedOffline") : tr("details.savedSynced"),
      synced ? "success" : "default",
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("details.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={32} color={t.accent} />
          </View>
          <Text style={styles.profileName}>{displayName}</Text>
          <Text style={styles.profileMeta}>
            {auth.isSignedIn
              ? auth.mode === "neon"
                ? tr("details.signedIn")
                : tr("details.devUser")
              : tr("details.notSignedIn")}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("details.displayNameSection")}</Text>
          <View style={styles.inputCard}>
            <TextInput
              style={styles.input}
              value={displayName}
              onChangeText={setDisplayName}
              placeholder={tr("details.namePlaceholder")}
              placeholderTextColor={t.textMuted}
            />
            <Pressable
              style={[styles.saveBtn, saving && { opacity: 0.5 }]}
              onPress={saveName}
              disabled={saving}
            >
              <Text style={styles.saveBtnText}>{tr("common:save")}</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("details.accountInfoSection")}</Text>
          <View style={styles.list}>
            <View style={[styles.row, styles.rowBorder]}>
              <Text style={styles.label}>{tr("details.email")}</Text>
              <Text style={styles.val}>{auth.user?.email ?? "—"}</Text>
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <Text style={styles.label}>{tr("details.ageBand")}</Text>
              <Text style={styles.val}>{onboarding.ageBand ? tr(`ageBandNames.${onboarding.ageBand}`) : "—"}</Text>
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <Text style={styles.label}>{tr("details.setupStatus")}</Text>
              <Text style={styles.val}>{tr(onboarding.completed ? "details.statusComplete" : "details.statusInProgress")}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>{tr("details.blocking")}</Text>
              <Text style={styles.val}>{tr(onboarding.practiceMode || FencedBlocking.isSandbox() ? "details.blockingOff" : "details.blockingOn")}</Text>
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
    avatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: t.accentSoft,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 12,
    },
    profileName: { fontSize: 20, fontWeight: "700", color: t.text },
    profileMeta: { fontSize: 13, color: t.textMuted, marginTop: 2 },
    section: { marginBottom: 20 },
    sectionTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: t.textMuted,
      marginBottom: 8,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    inputCard: {
      flexDirection: "row",
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 8,
      alignItems: "center",
      gap: 8,
    },
    input: {
      flex: 1,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      color: t.text,
    },
    saveBtn: {
      backgroundColor: t.primary,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 8,
    },
    saveBtnText: { fontSize: 14, fontWeight: "600", color: t.onPrimary },
    list: {
      backgroundColor: t.surface,
      borderRadius: 12,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      padding: 16,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.border },
    label: { fontSize: 15, color: t.text },
    val: { fontSize: 14, fontWeight: "600", color: t.textMuted },
  });
