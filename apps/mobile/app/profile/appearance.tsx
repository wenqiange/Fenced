import React from "react";
import { View, StyleSheet, ScrollView, Pressable, TextInput } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { FenceStylePicker } from "../../src/components/fence";
import { SectionHeader } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useTranslation } from "../../src/lib/i18n";
import { updateUserSettings } from "../../src/lib/local-store";
import {
  useThemeColors,
  useThemedStyles,
  useThemePreference,
  type ThemeColors,
  type ThemePreference,
} from "../../src/lib/theme";

const OPTIONS: {
  id: ThemePreference;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: "paper", icon: "sunny-outline" },
  { id: "slate", icon: "moon-outline" },
  { id: "system", icon: "phone-portrait-outline" },
];

export default function AppearanceScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const { preference, setPreference } = useThemePreference();
  const customShieldMessage = useAppSelector((s) => s.settings.customShieldMessage ?? "");
  const shieldPresets = [
    tr("appearance.shieldPreset1"),
    tr("appearance.shieldPreset2"),
    tr("appearance.shieldPreset3"),
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("appearance.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons
              name={t.scheme === "dark" ? "moon" : "sunny"}
              size={32}
              color={t.accent}
            />
          </View>
          <Text style={styles.title}>{tr("appearance.title")}</Text>
          <Text style={styles.subTitle}>
            {tr("appearance.subtitle")}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("appearance.themeSection")}</Text>
          <View style={styles.list}>
            {OPTIONS.map((option, i) => (
              <Pressable
                key={option.id}
                style={[styles.row, i < OPTIONS.length - 1 && styles.rowBorder]}
                onPress={() => setPreference(option.id)}
              >
                <Ionicons name={option.icon} size={22} color={t.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{tr(`appearance.options.${option.id}.title`)}</Text>
                  <Text style={styles.rowSub}>{tr(`appearance.options.${option.id}.detail`)}</Text>
                </View>
                {preference === option.id && (
                  <Ionicons name="checkmark-circle" size={22} color={t.accent} />
                )}
              </Pressable>
            ))}
          </View>
          {preference === "system" && (
            <Text style={styles.resolvedNote}>
              {tr(t.scheme === "dark" ? "appearance.systemDarkNote" : "appearance.systemLightNote")}
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr("appearance.previewSection")}</Text>
          <View style={styles.previewCard}>
            <View style={styles.previewRow}>
              <View style={styles.previewSwatch} />
              <Text style={styles.previewLabel}>{tr("appearance.previewSurface")}</Text>
            </View>
            <View style={styles.previewRow}>
              <View style={[styles.previewSwatch, styles.previewSwatchAccent]} />
              <Text style={styles.previewLabel}>{tr("appearance.previewAccent")}</Text>
            </View>
            <View style={styles.previewRow}>
              <View style={[styles.previewSwatch, styles.previewSwatchAlt]} />
              <Text style={styles.previewLabel}>{tr("appearance.previewTimber")}</Text>
            </View>
          </View>
        </View>

        <SectionHeader title={tr("appearance.fenceStyleSection")} />
        <FenceStylePicker />

        <View style={[styles.section, { marginTop: 20 }]}>
          <Text style={styles.sectionTitle}>{tr("appearance.shieldMessageSection")}</Text>
          <View style={styles.previewCard}>
            <Text style={styles.rowSub}>{tr("appearance.shieldMessageHint")}</Text>
            <TextInput
              value={customShieldMessage}
              onChangeText={(text) =>
                updateUserSettings({ customShieldMessage: text.slice(0, 140) })
              }
              placeholder={tr("appearance.shieldMessagePlaceholder")}
              placeholderTextColor={t.textMuted}
              maxLength={140}
              style={styles.shieldInput}
              accessibilityLabel={tr("appearance.shieldMessageSection")}
            />
            <View style={styles.presetRow}>
              {shieldPresets.map((quote) => (
                <Pressable
                  key={quote}
                  style={styles.presetChip}
                  onPress={() => updateUserSettings({ customShieldMessage: quote })}
                  accessibilityRole="button"
                >
                  <Text style={styles.presetChipText}>{quote}</Text>
                </Pressable>
              ))}
              {customShieldMessage.length > 0 && (
                <Pressable
                  style={styles.clearChip}
                  onPress={() => updateUserSettings({ customShieldMessage: "" })}
                  accessibilityRole="button"
                >
                  <Text style={styles.clearChipText}>{tr("appearance.shieldClear")}</Text>
                </Pressable>
              )}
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
    resolvedNote: { fontSize: 12, color: t.textMuted, marginTop: 8, lineHeight: 17 },
    previewCard: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 16,
      gap: 12,
    },
    previewRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    previewSwatch: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    previewSwatchAccent: { backgroundColor: t.primary, borderColor: t.primary },
    previewSwatchAlt: { backgroundColor: t.accentAlt, borderColor: t.accentAlt },
    shieldInput: {
      backgroundColor: t.bg,
      color: t.text,
      borderWidth: 1,
      borderColor: t.borderStrong,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
    },
    presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    presetChip: {
      backgroundColor: t.accentSoft,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    presetChipText: { fontSize: 12, fontWeight: "600", color: t.accent },
    clearChip: {
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.borderStrong,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    clearChipText: { fontSize: 12, fontWeight: "600", color: t.textMuted },
    previewLabel: { fontSize: 14, color: t.text },
  });
