import { useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { computeYardProgression } from "@fenced/core";
import { radii } from "@fenced/ui";
import { Button, FenceCard, IconButton, SectionHeader, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useTranslation } from "../../src/lib/i18n";
import { formatDate } from "../../src/lib/i18n/format";
import { formatFocusHours } from "../../src/lib/local-store";
import { currentStreak, timeReclaimedMinutes } from "../../src/lib/stats";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

/**
 * Deterministic, dependency-free digest over a string. Not cryptographic —
 * it is a tamper-evidence check for a certificate the user controls and
 * shares themselves, not a security boundary.
 */
function digest(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = (Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)) >>> 0;
  h2 = (Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)) >>> 0;
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export default function CertificateScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "metrics", "common"]);
  const s = useThemedStyles(createStyles);
  const history = useAppSelector((st) => st.sessionHistory);
  const { onboarding } = useOnboarding();
  const [busy, setBusy] = useState(false);

  const yard = useMemo(() => computeYardProgression(history), [history]);
  const streak = useMemo(() => currentStreak(history), [history]);
  const reclaimed = useMemo(() => timeReclaimedMinutes(history), [history]);
  const completed = history.filter((h) => h.status === "completed");
  const totalFocusMinutes = completed.reduce((sum, h) => sum + h.durationMinutes, 0);
  const totalSessions = completed.length;
  const tierLabel = tr(`metrics:yard.tier.${yard.tier}`);
  const streakLabel = tr("certificate.streakDays", { count: streak });

  const payload = useMemo(() => {
    const body = {
      kind: "fenced-focus-certificate/1",
      issuedAt: new Date().toISOString(),
      holder: onboarding.displayName ?? tr("certificate.defaultHolder"),
      totals: {
        sessions: totalSessions,
        focusMinutes: totalFocusMinutes,
        currentStreakDays: streak,
        reclaimedMinutes: Math.round(reclaimed),
        yardTier: yard.tier,
      },
      note: "Generated entirely on-device from local session history. Not independently verified by a third party.",
    };
    const json = JSON.stringify(body);
    return { body, signature: digest(json) };
  }, [onboarding.displayName, totalSessions, totalFocusMinutes, streak, reclaimed, yard.tier, tr]);

  const certificateText = useMemo(
    () =>
      [
        tr("certificate.textHeader"),
        "",
        tr("certificate.textHolder", { holder: payload.body.holder }),
        tr("certificate.textIssued", {
          date: formatDate(new Date(payload.body.issuedAt), { year: "numeric", month: "long", day: "numeric" }),
        }),
        "",
        tr("certificate.textTotalFocused", { value: formatFocusHours(totalFocusMinutes) }),
        tr("certificate.textSessions", { count: totalSessions }),
        tr("certificate.textStreak", { value: streakLabel }),
        tr("certificate.textReclaimed", { value: formatFocusHours(Math.round(reclaimed)) }),
        tr("certificate.textLevel", { level: tierLabel }),
        "",
        tr("certificate.textCode", { code: payload.signature }),
        "",
        tr("certificate.textFooter1"),
        tr("certificate.textFooter2"),
      ].join("\n"),
    [payload, totalFocusMinutes, totalSessions, streakLabel, reclaimed, tierLabel, tr],
  );

  async function copyToClipboard() {
    await Clipboard.setStringAsync(certificateText);
    Alert.alert(tr("certificate.copiedTitle"), tr("certificate.copiedBody"));
  }

  async function shareFile() {
    setBusy(true);
    try {
      const file = new File(Paths.cache, `fenced-focus-certificate-${new Date().toISOString().slice(0, 10)}.txt`);
      if (file.exists) file.delete();
      file.create();
      file.write(certificateText);
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(tr("certificate.sharingUnavailableTitle"), tr("certificate.useCopyInstead"));
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType: "text/plain", dialogTitle: tr("certificate.shareDialogTitle") });
    } catch {
      Alert.alert(tr("certificate.createFileErrorTitle"), tr("certificate.useCopyInstead"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("certificate.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <Txt variant="callout" tone="muted" style={{ marginBottom: 16 }}>
          {tr("certificate.intro")}
        </Txt>

        <FenceCard style={s.certificate}>
          <View style={{ alignItems: "center", marginBottom: 16 }}>
            <Ionicons name="ribbon-outline" size={40} color={t.accent} />
            <Txt variant="title2" align="center" style={{ marginTop: 8 }}>
              {tr("certificate.cardTitle")}
            </Txt>
            <Txt variant="caption" tone="muted" align="center">
              {payload.body.holder}
            </Txt>
          </View>

          <View style={{ gap: 10 }}>
            <CertRow icon="time-outline" label={tr("certificate.totalFocused")} value={formatFocusHours(totalFocusMinutes)} />
            <CertRow icon="checkmark-done-outline" label={tr("certificate.sessionsCompleted")} value={String(totalSessions)} />
            <CertRow icon="git-commit-outline" label={tr("certificate.currentStreak")} value={streakLabel} />
            <CertRow icon="hourglass-outline" label={tr("certificate.timeReclaimed")} value={`~${formatFocusHours(Math.round(reclaimed))}`} />
            <CertRow icon="leaf-outline" label={tr("certificate.progressLevel")} value={tierLabel} />
          </View>

          <View style={s.sigBox}>
            <Txt variant="micro" tone="muted">
              {tr("certificate.verificationCode")}
            </Txt>
            <Txt variant="caption" numeric tone="accent" style={{ fontWeight: "700" }}>
              {payload.signature}
            </Txt>
          </View>
        </FenceCard>

        <SectionHeader title={tr("certificate.shareSection")} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button label={tr("certificate.copyText")} kind="secondary" icon="copy-outline" onPress={() => void copyToClipboard()} style={{ flex: 1 }} />
          <Button label={busy ? tr("certificate.preparing") : tr("certificate.shareFile")} icon="share-outline" disabled={busy} onPress={() => void shareFile()} style={{ flex: 1 }} />
        </View>

        <Txt variant="caption" tone="muted" style={{ marginTop: 16 }}>
          {tr("certificate.footnote")}
        </Txt>
      </ScrollView>
    </SafeAreaView>
  );
}

function CertRow({ icon, label, value }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; value: string }) {
  const t = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Ionicons name={icon} size={18} color={t.accent} />
      <Txt variant="callout" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt variant="callout" numeric style={{ fontWeight: "700" }}>
        {value}
      </Txt>
    </View>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4 },
    scroll: { padding: 20, paddingBottom: 48 },
    certificate: {
      borderWidth: 1,
      borderColor: t.accent,
      marginBottom: 20,
    },
    sigBox: {
      marginTop: 16,
      padding: 10,
      borderRadius: radii.md,
      backgroundColor: t.accentSoft,
      alignItems: "center",
    },
  });
