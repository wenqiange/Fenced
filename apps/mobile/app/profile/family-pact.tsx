import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { validatePactCompliance, type FamilyPact } from "@fenced/core";
import { radii } from "@fenced/ui";
import { Badge, Button, FenceCard, IconButton, ProgressBar, SectionHeader, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useProgress } from "../../src/hooks/use-progress";
import { useTranslation } from "../../src/lib/i18n";
import { uuidv4 } from "../../src/lib/ids";
import {
  clearFamilyPact,
  setFamilyPact,
  signFamilyPactAsGuardian,
  signFamilyPactAsStudent,
} from "../../src/lib/local-store";
import { useOnboarding } from "../../src/hooks/use-onboarding";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

function freshPact(
  guardianEmail: string,
  studentName: string,
  descriptions: { focus: string; passes: string },
): FamilyPact {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    guardianEmail,
    studentDisplayName: studentName,
    status: "draft",
    rules: [
      {
        id: uuidv4(),
        type: "daily_focus_target",
        description: descriptions.focus,
        targetValue: 60,
        allowedTokens: [],
      },
      {
        id: uuidv4(),
        type: "emergency_passes",
        description: descriptions.passes,
        targetValue: 3,
        allowedTokens: [],
      },
    ],
    guardianSignedAt: null,
    studentSignedAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export default function FamilyPactScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["settings", "common"]);
  const s = useThemedStyles(createStyles);
  const pact = useAppSelector((st) => st.familyPact);
  const { onboarding } = useOnboarding();
  const progress = useProgress();
  const [guardianEmail, setGuardianEmail] = useState(pact?.guardianEmail ?? onboarding.guardianEmail ?? "");
  const [studentName, setStudentName] = useState(pact?.studentDisplayName ?? onboarding.displayName ?? tr("common:student"));

  const compliance = useMemo(() => {
    if (!pact) return null;
    return validatePactCompliance(pact, {
      weeklyFocusMinutes: progress.weekFocusMinutes,
      emergencyPassesUsed: 0,
    });
  }, [pact, progress.weekFocusMinutes]);

  const bothSigned = Boolean(pact?.guardianSignedAt && pact?.studentSignedAt);
  const dailyRule = pact?.rules.find((r) => r.type === "daily_focus_target");
  const passRule = pact?.rules.find((r) => r.type === "emergency_passes");
  const weeklyTarget = (dailyRule?.targetValue ?? 60) * 5;

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("familyPact.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <Txt variant="callout" tone="muted" style={{ marginBottom: 16 }}>
          {tr("familyPact.intro")}
        </Txt>

        {!pact ? (
          <FenceCard>
            <Txt variant="headline" style={{ marginBottom: 10 }}>
              {tr("familyPact.startTitle")}
            </Txt>
            <Txt variant="caption" tone="muted" style={{ marginBottom: 4 }}>
              {tr("familyPact.studentNameLabel")}
            </Txt>
            <TextInput
              value={studentName}
              onChangeText={setStudentName}
              placeholder={tr("familyPact.studentNameLabel")}
              placeholderTextColor={t.textMuted}
              style={s.input}
              accessibilityLabel={tr("familyPact.studentNameLabel")}
            />
            <Txt variant="caption" tone="muted" style={{ marginTop: 12, marginBottom: 4 }}>
              {tr("familyPact.guardianEmailLabel")}
            </Txt>
            <TextInput
              value={guardianEmail}
              onChangeText={setGuardianEmail}
              placeholder={tr("familyPact.guardianEmailPlaceholder")}
              placeholderTextColor={t.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={s.input}
              accessibilityLabel={tr("familyPact.guardianEmailLabel")}
            />
            <Button
              label={tr("familyPact.createCta")}
              icon="people-outline"
              disabled={!guardianEmail.trim() || !studentName.trim()}
              onPress={() =>
                setFamilyPact(
                  freshPact(guardianEmail.trim(), studentName.trim(), {
                    focus: tr("familyPact.ruleFocusDesc"),
                    passes: tr("familyPact.rulePassesDesc"),
                  }),
                )
              }
              style={{ marginTop: 16 }}
            />
          </FenceCard>
        ) : (
          <>
            <FenceCard style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Txt variant="headline">{tr("familyPact.pactTitle", { name: pact.studentDisplayName })}</Txt>
                <Badge
                  label={tr(bothSigned ? "familyPact.activeBadge" : "familyPact.awaitingBadge")}
                  tone={bothSigned ? "success" : "neutral"}
                />
              </View>
              <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
                {tr("familyPact.withGuardian", { email: pact.guardianEmail })}
              </Txt>

              <View style={{ marginTop: 16, gap: 10 }}>
                {dailyRule && (
                  <View style={s.ruleRow}>
                    <Ionicons name="time-outline" size={18} color={t.accent} />
                    <Txt variant="callout" style={{ flex: 1 }}>
                      {tr("familyPact.ruleFocus", { minutes: dailyRule.targetValue })}
                    </Txt>
                  </View>
                )}
                {passRule && (
                  <View style={s.ruleRow}>
                    <Ionicons name="flash-outline" size={18} color={t.accent} />
                    <Txt variant="callout" style={{ flex: 1 }}>
                      {tr("familyPact.rulePasses", { count: passRule.targetValue })}
                    </Txt>
                  </View>
                )}
              </View>

              {compliance && (
                <View style={{ marginTop: 16 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                    <Txt variant="caption" tone="muted">
                      {tr("familyPact.thisWeek")}
                    </Txt>
                    <Txt variant="caption" tone="muted" numeric>
                      {tr(compliance.targetMet ? "familyPact.goalAchieved" : "familyPact.inProgress", {
                        done: progress.weekFocusMinutes,
                        target: weeklyTarget,
                      })}
                    </Txt>
                  </View>
                  <ProgressBar value={Math.min(1, progress.weekFocusMinutes / Math.max(1, weeklyTarget))} />
                </View>
              )}

              <View style={{ marginTop: 18, gap: 10 }}>
                <SignRow
                  label={tr("familyPact.studentSignature")}
                  signedLabel={tr("familyPact.signed")}
                  signActionLabel={tr("familyPact.signAction")}
                  signedAt={pact.studentSignedAt}
                  onSign={signFamilyPactAsStudent}
                />
                <SignRow
                  label={tr("familyPact.guardianSignature")}
                  signedLabel={tr("familyPact.signed")}
                  signActionLabel={tr("familyPact.signAction")}
                  signedAt={pact.guardianSignedAt}
                  onSign={signFamilyPactAsGuardian}
                />
              </View>
            </FenceCard>

            <SectionHeader title={tr("familyPact.neverSection")} />
            <FenceCard style={{ marginBottom: 16 }}>
              <PactPromise text={tr("familyPact.neverApps")} />
              <PactPromise text={tr("familyPact.neverTasks")} />
              <PactPromise text={tr("familyPact.neverStreak")} />
            </FenceCard>

            <Button
              label={tr("familyPact.endPact")}
              kind="ghost"
              icon="close-circle-outline"
              onPress={() => clearFamilyPact()}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SignRow({
  label,
  signedLabel,
  signActionLabel,
  signedAt,
  onSign,
}: {
  label: string;
  signedLabel: string;
  signActionLabel: string;
  signedAt: string | null;
  onSign: () => void;
}) {
  const t = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Ionicons name={signedAt ? "checkmark-circle" : "ellipse-outline"} size={20} color={signedAt ? t.success : t.borderStrong} />
      <Txt variant="callout" style={{ flex: 1 }}>
        {label}
      </Txt>
      {signedAt ? (
        <Txt variant="caption" tone="muted" numeric>
          {signedLabel}
        </Txt>
      ) : (
        <Button label={signActionLabel} kind="secondary" onPress={onSign} />
      )}
    </View>
  );
}

function PactPromise({ text }: { text: string }) {
  const t = useThemeColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
      <Ionicons name="shield-checkmark-outline" size={16} color={t.success} style={{ marginTop: 2 }} />
      <Txt variant="callout" tone="muted" style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4 },
    scroll: { padding: 20, paddingBottom: 48 },
    input: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: t.borderStrong,
      color: t.text,
      fontSize: 16,
    },
    ruleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  });
