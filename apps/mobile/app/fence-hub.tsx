import { useState } from "react";
import { View, StyleSheet, ScrollView, Pressable } from "react-native";
import { Text } from "../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ConfirmDialog, EmptyState, useToast } from "../src/components/ui";
import { useAppState } from "../src/hooks/use-app-state";
import {
  CONTEXTUAL_PROFILES,
  isProfileActive,
  type ContextualBlockingProfile,
} from "../src/lib/blocking-profiles";
import { useTranslation } from "../src/lib/i18n";
import { formatDate } from "../src/lib/i18n/format";
import { fencedHourDisplayLabel, sessionLabel } from "../src/lib/session-label";
import {
  addFencedHour,
  deleteFencedHour,
  skipFencedHourToday,
  toggleFencedHour,
} from "../src/lib/local-store";
import { getOnboardingState } from "../src/lib/onboarding-state";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../src/lib/theme";

// Sunday (0) .. Saturday (6): localized weekday labels via Intl.
const DAY_DATES = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 7 + i));

export default function FenceHubScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["today", "common"]);
  const styles = useThemedStyles(createStyles);
  const { state } = useAppState();
  const toast = useToast();
  const [removing, setRemoving] = useState<{ id: string; label: string; time: string } | null>(null);

  function applyProfile(profile: ContextualBlockingProfile) {
    const label = tr(`fencedHours.profiles.${profile.kind}.name`);
    const existing = state.fencedHours.find(
      (h) =>
        h.label.trim().toLowerCase() === profile.scheduleTag.toLowerCase() ||
        h.label.trim().toLowerCase() === label.toLowerCase(),
    );
    if (existing) {
      if (!existing.enabled) toggleFencedHour(existing.id);
    } else {
      addFencedHour({
        label,
        daysOfWeek: [...profile.defaultSchedule.daysOfWeek],
        startTime: profile.defaultSchedule.startTime,
        endTime: profile.defaultSchedule.endTime,
        strictDelayMinutes: profile.defaultStrictDelayMinutes,
      });
    }
    toast.show(tr("fencedHours.profiles.appliedToast", { name: label }));
  }

  function addStudyBlock() {
    const intent = getOnboardingState().intent;
    addFencedHour({
      label: intent ? tr("fencedHours.defaultAfternoon") : tr("fencedHours.defaultLabel"),
      daysOfWeek: [1, 2, 3, 4, 5],
      startTime: "14:00",
      endTime: "16:00",
    });
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("common:back")}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace("/(tabs)");
            }
          }}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </Pressable>
        <Text style={styles.title}>{tr("fencedHours.hubTitle")}</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.sectionTitle}>{tr("fencedHours.profiles.sectionTitle")}</Text>
        <Text style={styles.sectionSub}>{tr("fencedHours.profiles.sectionSubtitle")}</Text>
        <View style={styles.profileList}>
          {CONTEXTUAL_PROFILES.map((profile) => {
            const name = tr(`fencedHours.profiles.${profile.kind}.name`);
            const detail = tr(`fencedHours.profiles.${profile.kind}.detail`);
            const active = isProfileActive(profile.kind, state.fencedHours, name);
            return (
              <Pressable
                key={profile.kind}
                style={[styles.profileCard, active && styles.profileCardActive]}
                onPress={() => applyProfile(profile)}
                accessibilityRole="button"
              >
                <View style={[styles.profileIcon, active && styles.profileBadgeActive]}>
                  <Ionicons
                    name={profile.icon}
                    size={20}
                    color={active ? t.onPrimary : t.accent}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.profileName}>{name}</Text>
                  <Text style={styles.profileDetail}>{detail}</Text>
                </View>
                <View style={[styles.profileBadge, active && styles.profileBadgeActive]}>
                  <Text style={[styles.profileBadgeText, active && styles.profileBadgeTextActive]}>
                    {active
                      ? tr("fencedHours.profiles.active")
                      : tr("fencedHours.profiles.apply")}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>{tr("fencedHours.hubSection")}</Text>
        <Text style={styles.sectionSub}>{tr("fencedHours.hubSubtitle")}</Text>

        {state.fencedHours.length === 0 ? (
          <EmptyState
            variant="calendar-slots"
            compact
            card
            testID="fence-hub-empty-state"
            title={tr("fencedHours.emptyTitle")}
            body={tr("fencedHours.empty")}
            ctaLabel={tr("fencedHours.addWeekday")}
            ctaIcon="time-outline"
            onCtaPress={addStudyBlock}
          />
        ) : (
          state.fencedHours.map((h) => {
            const displayLabel = fencedHourDisplayLabel(h.label);
            return (
            <View key={h.id} style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.cardTitle}>{displayLabel}</Text>
                <Pressable onPress={() => toggleFencedHour(h.id)}>
                  <Text style={[styles.status, !h.enabled && styles.statusOff]}>
                    {h.enabled ? tr("fencedHours.on") : tr("fencedHours.off")}
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.cardBody}>
                {h.startTime}–{h.endTime} ·{" "}
                {h.daysOfWeek.map((d) => formatDate(DAY_DATES[d], { weekday: "short" })).join(", ")}
              </Text>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <Pressable
                  style={styles.skipButton}
                  onPress={() => skipFencedHourToday(h.id)}
                  accessibilityRole="button"
                  hitSlop={10}
                >
                  <Text style={styles.skipText}>{tr("fencedHours.skipToday")}</Text>
                </Pressable>
                <Pressable
                  style={styles.skipButton}
                  accessibilityRole="button"
                  accessibilityLabel={tr("fencedHours.removeA11y", { label: displayLabel })}
                  hitSlop={10}
                  onPress={() => setRemoving({ id: h.id, label: displayLabel, time: `${h.startTime}–${h.endTime}` })}
                >
                  <Text style={[styles.skipText, { color: t.error }]}>{tr("fencedHours.remove")}</Text>
                </Pressable>
              </View>
            </View>
            );
          })
        )}

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
          {tr("fencedHours.historyTitle")}
        </Text>
        {state.sessionHistory.length === 0 ? (
          <Text style={styles.sectionSub}>{tr("fencedHours.historyEmpty")}</Text>
        ) : (
          state.sessionHistory.slice(0, 8).map((s) => (
            <View key={s.id} style={styles.historyRow}>
              <Text style={styles.historyTitle}>{s.linkedTaskId ? s.presetLabel : sessionLabel(s.presetLabel)}</Text>
              <Text style={styles.historyMeta}>
                {s.durationMinutes}m · {tr("fencedHours.hits", { count: s.shieldHits })} ·{" "}
                {formatDate(new Date(s.completedAt), { month: "short", day: "numeric" })}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <Pressable style={styles.button} onPress={() => router.push("/session-sheet")}>
        <Text style={styles.buttonText}>{tr("fencedHours.startNow")}</Text>
      </Pressable>
      <ConfirmDialog
        visible={removing !== null}
        onClose={() => setRemoving(null)}
        title={tr("fencedHours.removeTitle")}
        message={removing ? `${removing.label}, ${removing.time}` : ""}
        confirmLabel={tr("fencedHours.remove")}
        onConfirm={() => {
          if (removing) deleteFencedHour(removing.id);
          setRemoving(null);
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
      justifyContent: "space-between",
      paddingHorizontal: 20,
      paddingVertical: 12,
    },
    title: { fontSize: 20, fontWeight: "700", color: t.text },
    scroll: { paddingHorizontal: 20, paddingBottom: 24 },
    sectionTitle: {
      fontSize: 13,
      fontWeight: "700",
      color: t.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    },
    sectionSub: { fontSize: 14, color: t.textMuted, marginTop: 6, marginBottom: 12 },
    profileList: { gap: 10 },
    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    profileCardActive: {
      borderColor: t.primary,
    },
    profileIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.accentSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    profileName: { fontSize: 15, fontWeight: "700", color: t.text },
    profileDetail: { fontSize: 12, color: t.textMuted, marginTop: 2 },
    profileBadge: {
      backgroundColor: t.accentSoft,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
    },
    profileBadgeActive: { backgroundColor: t.primary },
    profileBadgeText: { fontSize: 12, fontWeight: "700", color: t.accent },
    profileBadgeTextActive: { color: t.onPrimary },
    card: {
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 16,
      marginBottom: 10,
    },
    cardRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    cardTitle: { fontSize: 17, fontWeight: "700", color: t.text },
    cardBody: { fontSize: 14, color: t.textMuted, marginTop: 8, lineHeight: 20 },
    status: { fontSize: 14, fontWeight: "700", color: t.accent },
    statusOff: { color: t.textMuted },
    skipButton: { marginTop: 12, alignSelf: "flex-start" },
    skipText: { fontSize: 14, fontWeight: "600", color: t.accentAlt },
    chipButton: {
      marginTop: 12,
      alignSelf: "flex-start",
      backgroundColor: t.accentSoft,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    chipButtonText: { fontWeight: "600", color: t.accent },
    historyRow: {
      backgroundColor: t.surface,
      borderRadius: 12,
      padding: 14,
      marginBottom: 8,
    },
    historyTitle: { fontSize: 15, fontWeight: "600", color: t.text },
    historyMeta: { fontSize: 13, color: t.textMuted, marginTop: 4 },
    button: {
      marginHorizontal: 20,
      marginBottom: 20,
      backgroundColor: t.primary,
      borderRadius: 16,
      paddingVertical: 16,
      alignItems: "center",
    },
    buttonText: { color: t.onPrimary, fontWeight: "700", fontSize: 16 },
  });
