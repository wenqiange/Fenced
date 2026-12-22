import { View, StyleSheet, ScrollView, Pressable } from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useProgress } from "../../src/hooks/use-progress";
import { useAuth } from "../../src/lib/auth";
import { LANGUAGE_NAMES, useTranslation } from "../../src/lib/i18n";
import { formatFocusHours } from "../../src/lib/local-store";
import { resolveVisibleFeatures } from "../../src/lib/feature-flags";
import { TUTORIAL_ROUTE } from "../../src/lib/tutorial-state";
import { useToast } from "../../src/components/ui";
import {
  useThemeColors,
  useThemedStyles,
  type ThemeColors,
} from "../../src/lib/theme";

interface MenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  detail?: string;
  route?: string;
}

function Section({ title, items }: { title: string; items: MenuItem[] }) {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionCard}>
        {items.map((item, i) => (
          <Pressable
            key={item.label}
            style={[styles.row, i < items.length - 1 && styles.rowBorder]}
            onPress={() => {
              if (item.route) {
                router.push(item.route as any);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel={item.detail ? `${item.label}. ${item.detail}` : item.label}
          >
            <Ionicons name={item.icon} size={20} color={t.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{item.label}</Text>
              {item.detail && (
                <Text style={styles.rowDetail}>{item.detail}</Text>
              )}
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function YouScreen() {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const { onboarding } = useOnboarding();
  const progress = useProgress();
  const theme = useAppSelector((s) => s.settings.theme);
  const language = useAppSelector((s) => s.settings.language);
  const history = useAppSelector((s) => s.sessionHistory);
  const hasClassSchedule = useAppSelector((s) => s.classSchedule !== null);
  const totalFocusedMinutes = history
    .filter((h) => !h.practice && h.status === "completed")
    .reduce((sum, h) => sum + h.durationMinutes, 0);
  const visible = resolveVisibleFeatures({
    ageBand: onboarding.ageBand,
    totalFocusedMinutes,
    hasClassSchedule,
  });
  const { t: tr } = useTranslation("settings");
  const toast = useToast();
  const auth = useAuth();
  const ageBandLabel = onboarding.ageBand ? tr(`ageBandNames.${onboarding.ageBand}`) : "—";

  const displayName =
    auth.user?.displayName ?? onboarding.displayName ?? tr("you.yourAccount");
  const signedIn = auth.isSignedIn || onboarding.signedIn;

  const progressItems: MenuItem[] = [
    {
      icon: "analytics-outline",
      label: tr("you.items.insights"),
      detail: tr("you.items.insightsDetail", {
        amount: formatFocusHours(progress.weekFocusMinutes),
        count: progress.streakDays,
      }),
      route: "/profile/insights",
    },
    {
      icon: "sparkles-outline",
      label: tr("examMode.title"),
      detail: tr("examMode.menuDetail"),
      route: "/exam-mode",
    },
    {
      icon: "share-social-outline",
      label: tr("recap.title"),
      detail: tr("recap.menuDetail"),
      route: "/profile/recap",
    },
    ...(visible.showCertificate
      ? [
          {
            icon: "ribbon-outline" as const,
            label: tr("you.items.certificate"),
            detail: tr("you.items.certificateDetail"),
            route: "/profile/certificate",
          },
        ]
      : []),
    {
      icon: "star-outline",
      label: tr("pro.title"),
      detail: tr("pro.menuDetail"),
      route: "/profile/pro",
    },
  ];

  const familyItems: MenuItem[] = [
    {
      icon: "library-outline",
      label: tr("you.items.rooms"),
      detail: tr("you.items.roomsDetail"),
      route: "/profile/circles",
    },
    ...(visible.showClassMode
      ? [
          {
            icon: "school-outline" as const,
            label: tr("you.items.classMode"),
            detail: tr("you.items.classModeDetail"),
            route: "/profile/class-mode",
          },
        ]
      : []),
    ...(visible.showFamilyPact
      ? [
          {
            icon: "people-circle-outline" as const,
            label: tr("you.items.familyPact"),
            detail: tr("you.items.familyPactDetail"),
            route: "/profile/family-pact",
          },
        ]
      : []),
  ];

  const settingsItems: MenuItem[] = [
    {
      icon: "compass-outline",
      label: tr("tutorial.title"),
      detail: tr("tutorial.detail"),
      route: TUTORIAL_ROUTE,
    },
    { icon: "notifications-outline", label: tr("you.items.notifications"), route: "/profile/notifications" },
    {
      icon: "moon-outline",
      label: tr("you.items.appearance"),
      detail: tr(`theme.${theme}`),
      route: "/profile/appearance",
    },
    {
      icon: "language-outline",
      label: tr("language.title"),
      detail: language === "auto" ? tr("language.auto") : LANGUAGE_NAMES[language],
      route: "/profile/language",
    },
    { icon: "musical-notes-outline", label: tr("you.items.focusSounds"), route: "/profile/focus-sounds" },
    { icon: "shield-checkmark-outline", label: tr("you.items.privacy"), route: "/profile/privacy" },
  ];

  const calendarItems: MenuItem[] = [
    {
      icon: "sync-outline",
      label: tr("you.items.calendarSync"),
      detail: tr("you.items.calendarSyncDetail"),
      route: "/profile/calendar-sync",
    },
    {
      icon: "share-outline",
      label: tr("you.items.calendarExport"),
      detail: tr("you.items.calendarExportDetail"),
      route: "/profile/calendar-export",
    },
  ];

  const accountItems: MenuItem[] = [
    ...(!signedIn
      ? [
          {
            icon: "log-in-outline" as const,
            label: tr("you.items.signInRegister"),
            detail: tr("you.items.signInRegisterDetail"),
            route: "/(onboarding)/auth",
          },
        ]
      : []),
    { icon: "person-outline", label: tr("you.items.profile"), route: "/profile/details" },
    { icon: "download-outline", label: tr("you.items.exportData"), route: "/profile/export" },
    { icon: "trash-outline", label: tr("you.items.deleteAccount"), route: "/profile/delete" },
    { icon: "help-circle-outline", label: tr("you.items.help"), route: "/profile/help" },
  ];

  const complianceItems: MenuItem[] = [
    {
      icon: "people-outline",
      label: tr("you.items.ageBand"),
      detail: ageBandLabel,
      route: "/profile/age-band",
    },
    {
      icon: "document-text-outline",
      label: tr("you.items.privacyNotice"),
      detail: onboarding.childrensCodeApplies
        ? tr("you.items.childrensCodeOn")
        : tr("you.items.standardPrivacy"),
      route: "/profile/privacy-notice",
    },
  ];

  if (onboarding.needsGuardianConsent) {
    complianceItems.push({
      icon: "mail-outline",
      label: tr("you.items.parentalConsent"),
      detail: onboarding.guardianEmail
        ? tr("you.items.pendingEmail", { email: onboarding.guardianEmail })
        : tr("you.items.required"),
      route: "/profile/guardian",
    });
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{tr("you.title")}</Text>

        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={28} color={t.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{displayName}</Text>
            <Text style={styles.profileMeta}>
              {signedIn ? tr("you.signedIn") : tr("you.notSignedIn")}
              {" · "}
              {onboarding.completed ? tr("you.setupComplete") : tr("you.setupInProgress")}
              {onboarding.practiceMode ? ` · ${tr("you.practiceMode")}` : ""}
            </Text>
          </View>
        </View>

        <Section title={tr("you.sections.privacyAge")} items={complianceItems} />
        <Section title={tr("you.sections.progress")} items={progressItems} />
        <Section title={tr("you.sections.familySchool")} items={familyItems} />
        <Section title={tr("you.sections.settings")} items={settingsItems} />
        <Section title={tr("you.sections.calendar")} items={calendarItems} />
        <Section title={tr("you.sections.account")} items={accountItems} />

        {signedIn ? (
          <Pressable
            style={styles.signOut}
            accessibilityRole="button"
            onPress={() => {
              void auth
                .signOut()
                .then(() => router.replace("/(onboarding)/auth"))
                .catch(() => toast.show(tr("you.signOutErrorBody"), "error"));
            }}
          >
            <Text style={styles.signOutText}>{tr("you.signOut")}</Text>
          </Pressable>
        ) : (
          <Pressable
            style={styles.signIn}
            accessibilityRole="button"
            onPress={() => {
              router.push("/(onboarding)/auth");
            }}
          >
            <Text style={styles.signInText}>{tr("you.signIn")}</Text>
          </Pressable>
        )}

        <Text style={styles.version}>Fenced v{Constants.expoConfig?.version}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 20, paddingBottom: 40 },
    title: { fontSize: 28, fontWeight: "700", color: t.text, marginBottom: 24 },
    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 24,
    },
    avatar: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: t.accentSoft,
      justifyContent: "center",
      alignItems: "center",
    },
    profileName: { fontSize: 17, fontWeight: "700", color: t.text },
    profileMeta: { fontSize: 13, color: t.textMuted, marginTop: 2 },
    section: { marginBottom: 24 },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
      marginBottom: 8,
    },
    sectionCard: {
      backgroundColor: t.surface,
      borderRadius: 12,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 14,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: t.border },
    rowLabel: { fontSize: 16, color: t.text },
    rowDetail: { fontSize: 13, color: t.textMuted, marginTop: 2 },
    signOut: {
      backgroundColor: t.surface,
      borderRadius: 12,
      paddingVertical: 16,
      alignItems: "center",
      marginBottom: 8,
    },
    signOutText: { fontSize: 16, fontWeight: "600", color: t.error },
    signIn: {
      backgroundColor: t.primary,
      borderRadius: 12,
      paddingVertical: 16,
      alignItems: "center",
      marginBottom: 8,
    },
    signInText: { fontSize: 16, fontWeight: "700", color: t.onPrimary },
    version: {
      fontSize: 12,
      color: t.textMuted,
      textAlign: "center",
      marginTop: 20,
    },
  });
