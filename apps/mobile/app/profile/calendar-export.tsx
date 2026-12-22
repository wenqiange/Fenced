import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  ActivityIndicator,
  Linking,
} from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { useApi } from "../../src/lib/api";
import { useAuth } from "../../src/lib/auth";
import { useTranslation } from "../../src/lib/i18n";
import { formatDate } from "../../src/lib/i18n/format";
import {
  useThemeColors,
  useThemedStyles,
  type ThemeColors,
} from "../../src/lib/theme";
import { ConfirmDialog, useToast } from "../../src/components/ui";

interface Feed {
  httpsUrl: string;
  webcalUrl: string;
  includeEvents: boolean;
  includeFencedHours: boolean;
  includeTaskDueDates: boolean;
  lastAccessedAt: Date | null;
  accessCount: number;
}

type FeedOptionKey =
  | "includeEvents"
  | "includeFencedHours"
  | "includeTaskDueDates";

const FEED_OPTION_KEYS: FeedOptionKey[] = [
  "includeEvents",
  "includeFencedHours",
  "includeTaskDueDates",
];

/** Google Calendar's "add by URL" entry point. */
function googleSubscribeUrl(feedUrl: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedUrl)}`;
}

export default function CalendarExportScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["calendar", "common"]);
  const styles = useThemedStyles(createStyles);
  const api = useApi();
  const auth = useAuth();

  const [feed, setFeed] = useState<Feed | null>(null);
  const [feedAllowed, setFeedAllowed] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [confirming, setConfirming] = useState<"rotate" | "disable" | null>(null);
  const toast = useToast();

  const refresh = useCallback(async () => {
    try {
      const result = await api.calendar.feed.query();
      setFeed(result.feed as Feed | null);
      setFeedAllowed(result.feedAllowed);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("export.loadError"));
    } finally {
      setLoading(false);
    }
  }, [api, tr]);

  useEffect(() => {
    if (!auth.isSignedIn) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [auth.isSignedIn, refresh]);

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    try {
      await action();
    } catch (err) {
      toast.show(err instanceof Error ? err.message : tr("common:unknownError"), "error");
    } finally {
      setBusy(null);
    }
  };

  const enableFeed = () =>
    run("enable", async () => {
      setFeed((await api.calendar.enableFeed.mutate()) as Feed);
      setRevealed(true);
    });

  const toggleOption = (key: FeedOptionKey, value: boolean) =>
    run(`option:${key}`, async () => {
      setFeed((await api.calendar.setFeedOptions.mutate({ [key]: value })) as Feed);
    });

  const copyUrl = () =>
    run("copy", async () => {
      if (!feed) return;
      await Clipboard.setStringAsync(feed.httpsUrl);
      toast.show(tr("export.alerts.linkCopiedBody"));
    });

  const rotate = () => setConfirming("rotate");

  const disable = () => setConfirming("disable");

  const openIn = (url: string) =>
    run("open", async () => {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        toast.show(tr("export.alerts.cantOpenBody"), "error");
        return;
      }
      await Linking.openURL(url);
    });

  const shareIcsFile = () =>
    run("share", async () => {
      const { filename, content } = await api.calendar.exportIcs.query({});

      // Written to the cache directory: it is a throwaway snapshot, and the
      // share sheet needs a file URI rather than an in-memory string.
      const file = new File(Paths.cache, filename);
      if (file.exists) file.delete();
      file.create();
      file.write(content);

      if (!(await Sharing.isAvailableAsync())) {
        toast.show(tr("export.alerts.sharingUnavailableBody", { uri: file.uri }));
        return;
      }

      await Sharing.shareAsync(file.uri, {
        mimeType: "text/calendar",
        UTI: "com.apple.ical.ics",
        dialogTitle: tr("export.shareDialogTitle"),
      });
    });

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityLabel={tr("common:back")}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("export.header")}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="share-outline" size={32} color={t.accent} />
          </View>
          <Text style={styles.title}>{tr("export.title")}</Text>
          <Text style={styles.subTitle}>
            {tr("export.subtitle")}
          </Text>
        </View>

        {!auth.isSignedIn ? (
          <View style={styles.notice}>
            <Ionicons name="person-circle-outline" size={20} color={t.textMuted} />
            <Text style={styles.noticeText}>
              {tr("export.signInNotice")}
            </Text>
          </View>
        ) : loading ? (
          <ActivityIndicator color={t.accent} style={styles.loader} />
        ) : error ? (
          <View style={styles.notice}>
            <Ionicons name="alert-circle-outline" size={20} color={t.error} />
            <Text style={styles.noticeText}>{error}</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>{tr("export.subscribableSection")}</Text>

            {!feedAllowed ? (
              <View style={styles.notice}>
                <Ionicons name="shield-outline" size={20} color={t.accent} />
                <Text style={styles.noticeText}>
                  {tr("export.feedNotAllowed")}
                </Text>
              </View>
            ) : !feed ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  {tr("export.noFeedBody")}
                </Text>
                <Pressable
                  style={[styles.primaryBtn, busy !== null && styles.btnDisabled]}
                  disabled={busy !== null}
                  onPress={() => void enableFeed()}
                >
                  {busy === "enable" ? (
                    <ActivityIndicator color={t.onPrimary} />
                  ) : (
                    <>
                      <Ionicons name="link-outline" size={18} color={t.onPrimary} />
                      <Text style={styles.primaryBtnText}>{tr("export.createLinkCta")}</Text>
                    </>
                  )}
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.urlCard}>
                  <View style={styles.urlHeader}>
                    <Ionicons name="lock-closed-outline" size={16} color={t.textMuted} />
                    <Text style={styles.urlLabel}>{tr("export.privateFeedUrl")}</Text>
                    <Pressable onPress={() => setRevealed((v) => !v)}>
                      <Text style={styles.revealText}>
                        {revealed ? tr("export.hide") : tr("export.reveal")}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.urlText} numberOfLines={revealed ? 4 : 1}>
                    {revealed
                      ? feed.httpsUrl
                      : feed.httpsUrl.replace(/\/[^/]+\.ics$/, "/••••••••.ics")}
                  </Text>
                  <Text style={styles.urlMeta}>
                    {feed.accessCount === 0
                      ? tr("export.notFetchedYet")
                      : tr("export.fetched", { count: feed.accessCount })}
                    {feed.lastAccessedAt
                      ? tr("export.lastFetched", { date: formatDate(new Date(feed.lastAccessedAt), { year: "numeric", month: "numeric", day: "numeric" }) })
                      : ""}
                  </Text>
                </View>

                <View style={styles.buttonRow}>
                  <Pressable
                    style={[styles.secondaryBtn, busy !== null && styles.btnDisabled]}
                    disabled={busy !== null}
                    onPress={() => void copyUrl()}
                  >
                    <Ionicons name="copy-outline" size={16} color={t.accent} />
                    <Text style={styles.secondaryBtnText}>{tr("export.copyLink")}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryBtn, busy !== null && styles.btnDisabled]}
                    disabled={busy !== null}
                    onPress={() => void openIn(googleSubscribeUrl(feed.httpsUrl))}
                  >
                    <Ionicons name="logo-google" size={16} color={t.accent} />
                    <Text style={styles.secondaryBtnText}>Google</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryBtn, busy !== null && styles.btnDisabled]}
                    disabled={busy !== null}
                    onPress={() => void openIn(feed.webcalUrl)}
                  >
                    <Ionicons name="calendar-outline" size={16} color={t.accent} />
                    <Text style={styles.secondaryBtnText}>Apple / Outlook</Text>
                  </Pressable>
                </View>

                <Text style={styles.sectionTitle}>{tr("export.includesSection")}</Text>
                <View style={styles.list}>
                  {FEED_OPTION_KEYS.map((optionKey, i) => (
                    <View
                      key={optionKey}
                      style={[styles.row, i < FEED_OPTION_KEYS.length - 1 && styles.rowBorder]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowTitle}>{tr(`export.options.${optionKey}.label`)}</Text>
                        <Text style={styles.rowSub}>{tr(`export.options.${optionKey}.detail`)}</Text>
                      </View>
                      <Switch
                        value={feed[optionKey]}
                        disabled={busy !== null}
                        onValueChange={(value) => void toggleOption(optionKey, value)}
                        trackColor={{ false: t.border, true: t.primary }}
                        thumbColor={t.onPrimary}
                      />
                    </View>
                  ))}
                </View>

                <View style={styles.buttonRow}>
                  <Pressable
                    style={[styles.secondaryBtn, busy !== null && styles.btnDisabled]}
                    disabled={busy !== null}
                    onPress={rotate}
                  >
                    <Ionicons name="refresh-outline" size={16} color={t.accent} />
                    <Text style={styles.secondaryBtnText}>{tr("export.newLink")}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryBtn, busy !== null && styles.btnDisabled]}
                    disabled={busy !== null}
                    onPress={disable}
                  >
                    <Ionicons name="close-circle-outline" size={16} color={t.error} />
                    <Text style={[styles.secondaryBtnText, { color: t.error }]}>
                      {tr("export.turnOff")}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}

            <Text style={styles.sectionTitle}>{tr("export.oneOffSection")}</Text>
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                {tr("export.oneOffBody")}
              </Text>
              <Pressable
                style={[styles.primaryBtn, busy !== null && styles.btnDisabled]}
                disabled={busy !== null}
                onPress={() => void shareIcsFile()}
              >
                {busy === "share" ? (
                  <ActivityIndicator color={t.onPrimary} />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={18} color={t.onPrimary} />
                    <Text style={styles.primaryBtnText}>{tr("export.exportIcsCta")}</Text>
                  </>
                )}
              </Pressable>
            </View>

            <Text style={styles.footnote}>
              {tr("export.footnote")}
            </Text>
          </>
        )}
      </ScrollView>
      <ConfirmDialog
        visible={confirming !== null}
        onClose={() => setConfirming(null)}
        title={confirming === "rotate" ? tr("export.alerts.rotateTitle") : tr("export.alerts.disableTitle")}
        message={confirming === "rotate" ? tr("export.alerts.rotateBody") : tr("export.alerts.disableBody")}
        confirmLabel={confirming === "rotate" ? tr("export.alerts.rotateAction") : tr("export.turnOff")}
        onConfirm={() => {
          const which = confirming;
          setConfirming(null);
          if (which === "rotate") {
            void run("rotate", async () => {
              setFeed((await api.calendar.rotateFeedToken.mutate()) as Feed);
              setRevealed(true);
            });
          } else if (which === "disable") {
            void run("disable", async () => {
              await api.calendar.disableFeed.mutate();
              setFeed(null);
              setRevealed(false);
            });
          }
        }}
      />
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
    scroll: { padding: 20, paddingBottom: 40 },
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
    subTitle: {
      fontSize: 13,
      color: t.textMuted,
      marginTop: 6,
      textAlign: "center",
      lineHeight: 19,
    },
    loader: { marginVertical: 32 },
    notice: {
      flexDirection: "row",
      gap: 10,
      alignItems: "flex-start",
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 14,
      marginBottom: 16,
    },
    noticeText: { flex: 1, fontSize: 13, color: t.textMuted, lineHeight: 19 },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginTop: 8,
      marginBottom: 8,
    },
    emptyCard: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 16,
      marginBottom: 16,
      gap: 12,
    },
    emptyText: { fontSize: 13, color: t.textMuted, lineHeight: 19 },
    urlCard: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 14,
      marginBottom: 12,
    },
    urlHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
    urlLabel: {
      flex: 1,
      fontSize: 12,
      fontWeight: "600",
      color: t.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    revealText: { fontSize: 13, fontWeight: "600", color: t.accent },
    urlText: {
      fontSize: 12,
      color: t.text,
      marginTop: 10,
      backgroundColor: t.bg,
      borderRadius: 8,
      padding: 10,
    },
    urlMeta: { fontSize: 12, color: t.textMuted, marginTop: 8 },
    buttonRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
    primaryBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: t.primary,
      borderRadius: 10,
      paddingVertical: 14,
    },
    primaryBtnText: { fontSize: 15, fontWeight: "600", color: t.onPrimary },
    secondaryBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      backgroundColor: t.surface,
      borderRadius: 10,
      paddingVertical: 12,
    },
    secondaryBtnText: { fontSize: 13, fontWeight: "600", color: t.accent },
    btnDisabled: { opacity: 0.5 },
    list: {
      backgroundColor: t.surface,
      borderRadius: 12,
      overflow: "hidden",
      marginBottom: 16,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 14,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.border },
    rowTitle: { fontSize: 15, fontWeight: "600", color: t.text },
    rowSub: { fontSize: 12, color: t.textMuted, marginTop: 2, lineHeight: 17 },
    footnote: {
      fontSize: 12,
      color: t.textMuted,
      lineHeight: 18,
      marginTop: 8,
      textAlign: "center",
    },
  });
