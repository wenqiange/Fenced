import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { useAppState } from "../../src/hooks/use-app-state";
import { useApi } from "../../src/lib/api";
import { useAuth } from "../../src/lib/auth";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useTranslation } from "../../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function ExportDataScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const styles = useThemedStyles(createStyles);
  const { state } = useAppState();
  const { onboarding } = useOnboarding();
  const api = useApi();
  const auth = useAuth();
  const [exportedJson, setExportedJson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverNote, setServerNote] = useState<string | null>(null);

  const generateExport = async () => {
    setBusy(true);
    let server: unknown = null;
    if (auth.isSignedIn) {
      try {
        server = await api.user.exportData.query();
        setServerNote(tr("dataExport.serverIncluded"));
      } catch {
        setServerNote(tr("dataExport.serverUnavailable"));
      }
    } else {
      setServerNote(tr("dataExport.notSignedIn"));
    }
    const data = {
      exportedAt: new Date().toISOString(),
      format: "fenced-export/1",
      device: { onboarding, appState: state },
      server,
    };
    setExportedJson(JSON.stringify(data, null, 2));
    setBusy(false);
  };

  const copyToClipboard = async () => {
    if (!exportedJson) return;
    await Clipboard.setStringAsync(exportedJson);
    Alert.alert(tr("dataExport.copiedTitle"), tr("dataExport.copiedBody"));
  };

  const shareFile = async () => {
    if (!exportedJson) return;
    try {
      const file = new File(Paths.cache, `fenced-export-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      file.create();
      file.write(exportedJson);
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(tr("certificate.sharingUnavailableTitle"), tr("certificate.useCopyInstead"));
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: tr("dataExport.shareDialogTitle") });
    } catch {
      Alert.alert(tr("certificate.createFileErrorTitle"), tr("certificate.useCopyInstead"));
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("dataExport.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="download" size={32} color={t.accent} />
          </View>
          <Text style={styles.title}>{tr("dataExport.title")}</Text>
          <Text style={styles.subTitle}>
            {tr("dataExport.subtitle")}
          </Text>
        </View>

        {!exportedJson ? (
          <Pressable style={[styles.generateBtn, busy && { opacity: 0.6 }]} onPress={() => void generateExport()} disabled={busy}>
            <Ionicons name="code-download-outline" size={20} color={t.onPrimary} />
            <Text style={styles.generateText}>{busy ? tr("dataExport.gathering") : tr("dataExport.generateCta")}</Text>
          </Pressable>
        ) : (
          <View style={styles.exportContainer}>
            <View style={styles.exportHeader}>
              <Text style={styles.exportTitle}>{tr("dataExport.packageTitle")}</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable style={styles.copyBtn} onPress={() => void copyToClipboard()} accessibilityRole="button" hitSlop={8}>
                  <Ionicons name="copy-outline" size={16} color={t.accent} />
                  <Text style={styles.copyText}>{tr("dataExport.copy")}</Text>
                </Pressable>
                <Pressable style={styles.copyBtn} onPress={() => void shareFile()} accessibilityRole="button" hitSlop={8}>
                  <Ionicons name="share-outline" size={16} color={t.accent} />
                  <Text style={styles.copyText}>{tr("dataExport.shareJson")}</Text>
                </Pressable>
              </View>
            </View>
            {serverNote && <Text style={[styles.subTitle, { textAlign: "left", marginBottom: 8 }]}>{serverNote}</Text>}
            <ScrollView style={styles.jsonBox}>
              <Text style={styles.jsonText}>{exportedJson}</Text>
            </ScrollView>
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
    title: { fontSize: 18, fontWeight: "700", color: t.text },
    subTitle: { fontSize: 13, color: t.textMuted, marginTop: 4, textAlign: "center" },
    generateBtn: {
      flexDirection: "row",
      backgroundColor: t.primary,
      padding: 16,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    generateText: { fontSize: 16, fontWeight: "600", color: t.onPrimary },
    exportContainer: {
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 16,
    },
    exportHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 12,
    },
    exportTitle: { fontSize: 16, fontWeight: "700", color: t.text },
    copyBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: t.accentSoft,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    copyText: { fontSize: 13, fontWeight: "600", color: t.accent },
    jsonBox: {
      maxHeight: 300,
      backgroundColor: t.bg,
      borderRadius: 8,
      padding: 12,
    },
    jsonText: { fontFamily: Platform.OS === "ios" ? "Courier" : "monospace", fontSize: 12, color: t.text },
  });
