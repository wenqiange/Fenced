import { useMemo } from "react";
import { ScrollView, Share, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { colors, radii } from "@fenced/ui";
import { FenceAssemblyView } from "../../src/components/fence";
import { Button, IconButton, Txt, useToast } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useTranslation } from "../../src/lib/i18n";
import { formatFocusHours } from "../../src/lib/local-store";
import { computeWeeklyRecap, formatWeeklyRecapShareText } from "../../src/lib/weekly-recap";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

export default function WeeklyRecapScreen() {
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { t: tr } = useTranslation(["settings", "common"]);
  const toast = useToast();
  const history = useAppSelector((st) => st.sessionHistory);
  const frozenDates = useAppSelector((st) => st.streakFrozenDates);
  const fenceStyle = useAppSelector((st) => st.settings.fenceStyle);

  const recap = useMemo(
    () => computeWeeklyRecap(history, frozenDates),
    [history, frozenDates],
  );
  const shareText = useMemo(() => formatWeeklyRecapShareText(recap), [recap]);

  async function shareRecap() {
    try {
      await Share.share({ message: shareText });
    } catch {
      await Clipboard.setStringAsync(shareText);
      toast.show(tr("recap.copiedToast"));
    }
  }

  async function copyRecap() {
    await Clipboard.setStringAsync(shareText);
    toast.show(tr("recap.copiedToast"));
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("recap.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {/* 9:16 shareable story card */}
        <View style={s.storyCard}>
          <Txt variant="label" style={{ color: colors.sand, letterSpacing: 1.5 }}>
            FENCED · {tr("recap.badge")}
          </Txt>

          <View style={{ alignItems: "center", marginVertical: 20 }}>
            <FenceAssemblyView
              progress={Math.max(0.15, recap.fenceProgressPct / 100)}
              pickets={10}
              styleId={fenceStyle}
              state="complete"
            />
          </View>

          <Txt variant="display" numeric align="center" style={{ color: colors.paper }}>
            {formatFocusHours(recap.weekFocusMinutes)}
          </Txt>
          <Txt variant="callout" align="center" style={{ color: colors.sand, marginTop: 4 }}>
            {tr("recap.focusedLabel")}
          </Txt>

          <View style={s.metricsRow}>
            <View style={s.metricBox}>
              <Txt variant="title2" numeric style={{ color: colors.paper }}>
                {recap.weekSessions}
              </Txt>
              <Txt variant="caption" style={{ color: colors.sand }}>
                {tr("recap.sessionsLabel")}
              </Txt>
            </View>
            <View style={s.metricBox}>
              <Txt variant="title2" numeric style={{ color: colors.paper }}>
                {recap.streakDays}d
              </Txt>
              <Txt variant="caption" style={{ color: colors.sand }}>
                {tr("recap.streakLabel")}
              </Txt>
            </View>
            <View style={s.metricBox}>
              <Txt variant="title2" numeric style={{ color: colors.paper }}>
                {recap.weekShieldHits}
              </Txt>
              <Txt variant="caption" style={{ color: colors.sand }}>
                {tr("recap.blockedLabel")}
              </Txt>
            </View>
          </View>

          <Txt variant="caption" align="center" style={{ color: colors.sand, opacity: 0.85, marginTop: 20 }}>
            {tr("recap.footer")}
          </Txt>
        </View>

        <View style={{ gap: 10, marginTop: 18 }}>
          <Button label={tr("recap.shareCta")} icon="share-social-outline" onPress={() => void shareRecap()} />
          <Button label={tr("recap.copyCta")} kind="secondary" icon="copy-outline" onPress={() => void copyRecap()} />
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
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    scroll: { padding: 20, paddingBottom: 40, alignItems: "center" },
    storyCard: {
      width: "100%",
      maxWidth: 360,
      aspectRatio: 9 / 16,
      backgroundColor: colors.pine,
      borderRadius: radii.lg,
      padding: 24,
      justifyContent: "space-between",
      alignItems: "center",
    },
    metricsRow: {
      flexDirection: "row",
      width: "100%",
      justifyContent: "space-around",
      marginTop: 18,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: "rgba(232,213,186,0.22)",
    },
    metricBox: { alignItems: "center", gap: 2 },
  });
