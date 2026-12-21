import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { radii } from "@fenced/ui";
import { Badge, Button, FenceCard, IconButton, SectionHeader, Txt, useToast } from "../../src/components/ui";
import { useTranslation } from "../../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

type PlanOption = "annual" | "monthly" | "founder";

export default function FencedProScreen() {
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { t: tr } = useTranslation(["settings", "common"]);
  const toast = useToast();
  const [selected, setSelected] = useState<PlanOption>("annual");

  const benefits = [
    tr("pro.benefitExam"),
    tr("pro.benefitRules"),
    tr("pro.benefitRooms"),
    tr("pro.benefitInsights"),
    tr("pro.benefitThemes"),
  ];

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("pro.title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        <FenceCard style={{ alignItems: "center", marginBottom: 16 }}>
          <Badge label={tr("pro.trialBadge")} tone="accent" />
          <Txt variant="title1" align="center" style={{ marginTop: 10 }}>
            {tr("pro.headline")}
          </Txt>
          <Txt variant="body" tone="muted" align="center" style={{ marginTop: 6 }}>
            {tr("pro.subtitle")}
          </Txt>
        </FenceCard>

        <SectionHeader title={tr("pro.plansTitle")} />
        <View style={{ gap: 10 }}>
          {(
            [
              ["annual", tr("pro.annualTitle"), tr("pro.annualPrice"), tr("pro.annualSub")],
              ["monthly", tr("pro.monthlyTitle"), tr("pro.monthlyPrice"), tr("pro.monthlySub")],
              ["founder", tr("pro.founderTitle"), tr("pro.founderPrice"), tr("pro.founderSub")],
            ] as const
          ).map(([id, title, price, sub]) => {
            const active = selected === id;
            return (
              <Pressable
                key={id}
                onPress={() => setSelected(id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[s.planCard, active && s.planCardActive]}
              >
                <View style={{ flex: 1 }}>
                  <Txt variant="headline">{title}</Txt>
                  <Txt variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    {sub}
                  </Txt>
                </View>
                <Txt variant="title2" weight="700" tone="accent">
                  {price}
                </Txt>
              </Pressable>
            );
          })}
        </View>

        <SectionHeader title={tr("pro.includedTitle")} />
        <FenceCard>
          <View style={{ gap: 10 }}>
            {benefits.map((b) => (
              <View key={b} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="checkmark-circle" size={18} color={t.accent} />
                <Txt variant="callout" style={{ flex: 1 }}>
                  {b}
                </Txt>
              </View>
            ))}
          </View>
        </FenceCard>

        <FenceCard style={{ marginTop: 14 }}>
          <Txt variant="headline">{tr("pro.referralTitle")}</Txt>
          <Txt variant="caption" tone="muted" style={{ marginTop: 4 }}>
            {tr("pro.referralBody")}
          </Txt>
        </FenceCard>

        <Button
          label={tr("pro.cta")}
          icon="star-outline"
          style={{ marginTop: 18 }}
          onPress={() => toast.show(tr("pro.trialStartedToast"))}
        />
        <Txt variant="caption" tone="muted" align="center" style={{ marginTop: 10 }}>
          {tr("pro.freeCoreNote")}
        </Txt>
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
    scroll: { padding: 20, paddingBottom: 48 },
    planCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: t.surface,
      borderRadius: radii.lg,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
    },
    planCardActive: {
      borderColor: t.primary,
      borderWidth: 2,
    },
  });
