import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { radii } from "@fenced/ui";
import { Badge, Button, FenceCard, IconButton, SectionHeader, Txt, useToast } from "../../src/components/ui";
import { useBilling } from "../../src/hooks/use-billing";
import { useApi } from "../../src/lib/api";
import { useTranslation } from "../../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

type PlanOption = "annual" | "monthly" | "founder";

/** Stripe's webhook usually lands within seconds of the redirect back. */
const CONFIRM_ATTEMPTS = 8;

export default function FencedProScreen() {
  const t = useThemeColors();
  const s = useThemedStyles(createStyles);
  const { t: tr } = useTranslation(["settings", "common"]);
  const toast = useToast();
  const api = useApi();
  const { checkout } = useLocalSearchParams<{ checkout?: string }>();
  const { status, state, refresh } = useBilling();
  const [selected, setSelected] = useState<PlanOption>("annual");
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);

  const isPro = !!status && status.planTier !== "free";
  const forSale = Platform.OS === "web" && !!status?.purchasable;
  const confirming = checkout === "success" && !isPro && attempts < CONFIRM_ATTEMPTS;

  useEffect(() => {
    if (!confirming || state === "loading") return;
    const timer = setTimeout(() => {
      void refresh().then(() => setAttempts((n) => n + 1));
    }, 2000);
    return () => clearTimeout(timer);
  }, [confirming, state, attempts, refresh]);

  async function openStripe(getUrl: () => Promise<{ url: string }>) {
    setBusy(true);
    try {
      window.location.assign((await getUrl()).url);
    } catch {
      toast.show(tr("pro.checkoutError"), "error");
      setBusy(false);
    }
  }

  const plans = (
    [
      ["annual", tr("pro.annualTitle"), tr("pro.annualPrice"), tr("pro.annualSub")],
      ["monthly", tr("pro.monthlyTitle"), tr("pro.monthlyPrice"), tr("pro.monthlySub")],
      ["founder", tr("pro.founderTitle"), tr("pro.founderPrice"), tr("pro.founderSub")],
    ] as const
  ).filter(([id]) => id !== "founder" || status?.founderAvailable);
  const trial = !!status?.trialAvailable && selected !== "founder";

  function renderContent() {
    if (state === "loading" || confirming) {
      return (
        <View style={s.center}>
          <ActivityIndicator color={t.accent} size="large" />
          {confirming && (
            <Txt variant="body" tone="muted" align="center">
              {tr("pro.confirming")}
            </Txt>
          )}
        </View>
      );
    }
    if (state === "error") {
      return (
        <FenceCard>
          <Txt variant="body" align="center">
            {tr("pro.statusError")}
          </Txt>
          <Button label={tr("pro.retry")} style={{ marginTop: 14 }} onPress={() => void refresh()} />
        </FenceCard>
      );
    }
    if (isPro) {
      return (
        <FenceCard style={{ alignItems: "center" }}>
          <Badge label={tr("pro.activeBadge")} tone="accent" />
          <Txt variant="title1" align="center" style={{ marginTop: 10 }}>
            {tr("pro.activeTitle")}
          </Txt>
          {forSale && status?.manageable && (
            <Button
              label={tr("pro.manageCta")}
              style={{ marginTop: 14, alignSelf: "stretch" }}
              disabled={busy}
              onPress={() => void openStripe(() => api.billing.portal.mutate())}
            />
          )}
        </FenceCard>
      );
    }
    if (!forSale) {
      return (
        <FenceCard style={{ alignItems: "center" }}>
          <Txt variant="title1" align="center">
            {tr("pro.allFreeTitle")}
          </Txt>
          <Txt variant="body" tone="muted" align="center" style={{ marginTop: 6 }}>
            {tr("pro.allFreeBody")}
          </Txt>
        </FenceCard>
      );
    }
    return (
      <>
        <FenceCard style={{ alignItems: "center", marginBottom: 16 }}>
          {status?.trialAvailable && <Badge label={tr("pro.trialBadge")} tone="accent" />}
          <Txt variant="title1" align="center" style={{ marginTop: 10 }}>
            {tr("pro.headline")}
          </Txt>
          <Txt variant="body" tone="muted" align="center" style={{ marginTop: 6 }}>
            {tr("pro.subtitle")}
          </Txt>
        </FenceCard>

        <SectionHeader title={tr("pro.plansTitle")} />
        <View style={{ gap: 10 }} accessibilityRole="radiogroup">
          {plans.map(([id, title, price, sub]) => {
            const active = selected === id;
            return (
              <Pressable
                key={id}
                onPress={() => setSelected(id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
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
            {[tr("pro.benefitExam"), tr("pro.benefitRooms"), tr("pro.benefitSupport")].map((b) => (
              <View key={b} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Ionicons name="checkmark-circle" size={18} color={t.accent} />
                <Txt variant="callout" style={{ flex: 1 }}>
                  {b}
                </Txt>
              </View>
            ))}
          </View>
        </FenceCard>

        <Button
          label={trial ? tr("pro.cta") : tr("pro.buyCta")}
          icon="star-outline"
          style={{ marginTop: 18 }}
          disabled={busy}
          onPress={() => void openStripe(() => api.billing.checkout.mutate({ plan: selected }))}
        />
        <Txt variant="caption" tone="muted" align="center" style={{ marginTop: 10 }}>
          {selected === "founder" ? tr("pro.founderNote") : tr("pro.renewNote")}
        </Txt>
        <Txt variant="caption" tone="muted" align="center" style={{ marginTop: 10 }}>
          {tr("pro.freeCoreNote")}
        </Txt>
      </>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton
          icon="chevron-back"
          label={tr("common:back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/you"))}
        />
        <Txt variant="title2" accessibilityRole="header">
          {tr("pro.title")}
        </Txt>
      </View>
      <ScrollView contentContainerStyle={s.scroll}>{renderContent()}</ScrollView>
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
    center: { alignItems: "center", gap: 16, paddingVertical: 48 },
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
