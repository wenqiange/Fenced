import { useState } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { radii } from "@fenced/ui";
import { useTranslation } from "../../lib/i18n";
import { resolveMetricTip, type MetricTipId } from "../../lib/metric-tips";
import { useThemeColors } from "../../lib/theme";
import { AnimatedPressable } from "./AnimatedPressable";
import { BottomSheetModal, Button } from "./primitives";
import { Txt } from "./Txt";

/**
 * Compact "?" trigger paired with a localized bottom sheet explaining what a
 * metric measures and how it is actually calculated. Uses BottomSheetModal so
 * it stays readable on narrow phones and react-native-web without clipping.
 */
export function InfoTip({
  id,
  size = 18,
  style,
}: {
  id: MetricTipId;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["metrics", "common"]);
  const [open, setOpen] = useState(false);

  const translate = tr as unknown as (key: string, params?: Record<string, string | number>) => string;
  const tip = resolveMetricTip(id, (key, params) => translate(`metrics:${key}`, params));

  return (
    <>
      <AnimatedPressable
        onPress={(e) => {
          e?.stopPropagation?.();
          setOpen(true);
        }}
        haptic="selection"
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={tip.buttonA11y}
        style={[
          {
            width: Math.max(24, size + 6),
            height: Math.max(24, size + 6),
            borderRadius: Math.max(12, (size + 6) / 2),
            alignItems: "center",
            justifyContent: "center",
          },
          style,
        ]}
      >
        <Ionicons name="help-circle-outline" size={size} color={t.textMuted} />
      </AnimatedPressable>

      <BottomSheetModal visible={open} onClose={() => setOpen(false)} title={tip.title}>
        <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8, gap: 12 }}>
          {tip.subtitle ? (
            <Txt variant="label" tone="accent">
              {tip.subtitle}
            </Txt>
          ) : null}

          <Txt variant="body">{tip.summary}</Txt>

          <View
            style={{
              backgroundColor: t.surfaceAlt,
              borderRadius: radii.md,
              padding: 12,
              gap: 4,
              borderWidth: 1,
              borderColor: t.borderSubtle,
            }}
          >
            <Txt variant="label" tone="muted">
              {tip.howItWorksLabel}
            </Txt>
            <Txt variant="callout" tone="muted">
              {tip.howItWorks}
            </Txt>
          </View>

          <Button label={tr("common:gotIt")} kind="secondary" onPress={() => setOpen(false)} style={{ marginTop: 4 }} />
        </View>
      </BottomSheetModal>
    </>
  );
}
