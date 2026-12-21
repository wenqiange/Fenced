import { useEffect } from "react";
import { Modal, View } from "react-native";
import Animated, { FadeIn, useReducedMotion, ZoomIn } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { colors, darkTheme, fenceMaterial, motion, radii } from "@fenced/ui";
import { useAppSelector } from "../../hooks/use-app-state";
import { hapticShieldKnock } from "../../lib/haptics";
import { useTranslation } from "../../lib/i18n";
import { formatTimeWithArticle } from "../../lib/i18n/format";
import { playSfx } from "../../lib/sound-engine";
import { AnimatedPressable, Txt } from "../ui";

const t = darkTheme; // Focus surfaces are dark regardless of system setting.

/**
 * The shield: what a user sees when they reach for a fenced app. Fast and
 * fully opaque (reads as interception, not as arriving late). Copy states the
 * fact and the time, and offers the honest exit — never a lecture.
 */
export function ShieldOverlay({
  visible,
  appName,
  endsAt,
  sandbox,
  styleId,
  passesLeft,
  customMessage,
  onReturn,
  onEmergencyPass,
}: {
  visible: boolean;
  appName: string | null;
  endsAt: Date | null;
  sandbox: boolean;
  styleId?: string;
  passesLeft?: number;
  customMessage?: string;
  onReturn: () => void;
  onEmergencyPass?: () => void;
}) {
  const { t: tr } = useTranslation("session");
  const reduce = useReducedMotion();
  const storedMessage = useAppSelector((s) => s.settings.customShieldMessage ?? "");
  const shieldQuote = (customMessage ?? storedMessage).trim().slice(0, 140);
  const m = fenceMaterial(styleId);

  useEffect(() => {
    if (!visible) return;
    void hapticShieldKnock();
    void playSfx("knock");
  }, [visible]);

  if (!visible) return null;
  const minsLeft = endsAt ? Math.max(1, Math.ceil((endsAt.getTime() - Date.now()) / 60_000)) : null;
  const until = endsAt && formatTimeWithArticle(endsAt);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onReturn} statusBarTranslucent>
      <Animated.View
        entering={reduce ? undefined : FadeIn.duration(motion.shieldIn)}
        accessibilityViewIsModal
        style={{ flex: 1, backgroundColor: t.bg, padding: 28, justifyContent: "center" }}
      >
        {sandbox && (
          <View
            style={{
              position: "absolute",
              top: 60,
              alignSelf: "center",
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: radii.sm,
              backgroundColor: t.surfaceAlt,
            }}
          >
            <Txt variant="label" style={{ color: t.textMuted }}>
              {tr("shield.sandboxBadge")}
            </Txt>
          </View>
        )}

        <Animated.View entering={reduce ? undefined : ZoomIn.duration(220)} style={{ alignItems: "center", marginBottom: 28 }}>
          {/* A closed gate: two posts, a latched bar. */}
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
            <View style={{ width: 12, height: 86, backgroundColor: m.post, borderRadius: 2 }} />
            <View style={{ width: 104, height: 72, justifyContent: "space-between", paddingVertical: 10 }}>
              <View style={{ height: 8, backgroundColor: m.rail, borderRadius: 2 }} />
              <View style={{ height: 14, width: 44, alignSelf: "center", backgroundColor: m.latch, borderRadius: 7 }} />
              <View style={{ height: 8, backgroundColor: m.rail, borderRadius: 2 }} />
            </View>
            <View style={{ width: 12, height: 86, backgroundColor: m.post, borderRadius: 2 }} />
          </View>
        </Animated.View>

        <Txt variant="title1" align="center" style={{ color: t.text }} accessibilityRole="header">
          {appName ? tr("shield.appBlocked", { app: appName }) : tr("shield.genericBlocked")}
        </Txt>
        {until && minsLeft != null && (
          <Txt variant="body" align="center" numeric style={{ color: t.textMuted, marginTop: 8 }}>
            {tr("shield.until", { time: until, count: minsLeft })}
          </Txt>
        )}

        {shieldQuote.length > 0 && (
          <View
            style={{
              marginTop: 20,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderRadius: radii.md,
              backgroundColor: t.surfaceAlt,
              borderLeftWidth: 3,
              borderLeftColor: colors.pine600,
            }}
          >
            <Txt variant="callout" align="center" style={{ color: t.text, fontStyle: "italic" }}>
              “{shieldQuote}”
            </Txt>
          </View>
        )}

        <AnimatedPressable
          onPress={onReturn}
          accessibilityLabel={tr("shield.returnToFocus")}
          haptic="selection"
          style={{
            marginTop: 36,
            minHeight: 56,
            borderRadius: radii.md,
            backgroundColor: colors.pine600,
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "row",
            gap: 8,
          }}
        >
          <Ionicons name="arrow-undo" size={18} color={t.onPrimary} />
          <Txt variant="headline" style={{ color: t.onPrimary }}>
            {tr("shield.returnToFocus")}
          </Txt>
        </AnimatedPressable>

        {onEmergencyPass && (passesLeft ?? 0) > 0 && (
          <AnimatedPressable
            onPress={onEmergencyPass}
            accessibilityLabel={tr("shield.urgentPassA11y", { count: passesLeft ?? 0 })}
            style={{ marginTop: 12, minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Txt variant="callout" style={{ color: t.textMuted }}>
              {tr("shield.urgentPass", { count: passesLeft ?? 0 })}
            </Txt>
          </AnimatedPressable>
        )}
      </Animated.View>
    </Modal>
  );
}
