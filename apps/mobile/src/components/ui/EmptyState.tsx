import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FenceEmptyIllustration, type FenceEmptyVariant } from "../fence/FenceEmptyIllustration";
import { Button, FenceCard } from "./primitives";
import { Txt } from "./Txt";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export interface EmptyStateProps {
  variant: FenceEmptyVariant;
  title: string;
  body: string;
  /** Optional muted note below the body (e.g., clarifying demo/baseline state). */
  footnote?: string;
  /** Exactly one primary action so every empty view has a clear next step. */
  ctaLabel: string;
  onCtaPress: () => void;
  ctaIcon?: IconName;
  ctaKind?: "primary" | "secondary";
  /** Tighter spacing and smaller illustration for inline cards. */
  compact?: boolean;
  /** Wrap inside a FenceCard. Set false when already rendered inside a card. */
  card?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Shared intentional empty state: small themed fence illustration,
 * plain-language headline + body, and a single actionable CTA.
 */
export function EmptyState({
  variant,
  title,
  body,
  footnote,
  ctaLabel,
  onCtaPress,
  ctaIcon,
  ctaKind = "primary",
  compact = false,
  card = false,
  style,
  testID,
}: EmptyStateProps) {
  const inner = (
    <View testID={testID} style={[s.root, compact ? s.rootCompact : s.rootFull, !card && style]}>
      <FenceEmptyIllustration variant={variant} compact={compact} />
      <Txt variant={compact ? "headline" : "title2"} align="center" style={s.title}>
        {title}
      </Txt>
      <Txt variant="callout" tone="muted" align="center" style={s.copy}>
        {body}
      </Txt>
      {footnote ? (
        <Txt variant="caption" tone="muted" align="center" style={s.footnote}>
          {footnote}
        </Txt>
      ) : null}
      <Button
        label={ctaLabel}
        icon={ctaIcon}
        kind={ctaKind}
        onPress={onCtaPress}
        style={[s.cta, compact && s.ctaCompact]}
      />
    </View>
  );

  if (card) {
    return <FenceCard style={[compact ? s.cardCompact : s.cardFull, style]}>{inner}</FenceCard>;
  }
  return inner;
}

const s = StyleSheet.create({
  root: {
    alignItems: "center",
    width: "100%",
  },
  rootFull: {
    paddingVertical: 20,
    paddingHorizontal: 12,
  },
  rootCompact: {
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  cardFull: {
    padding: 20,
  },
  cardCompact: {
    padding: 14,
  },
  title: {
    marginTop: 12,
    maxWidth: 320,
  },
  copy: {
    marginTop: 6,
    maxWidth: 320,
  },
  footnote: {
    marginTop: 6,
    maxWidth: 320,
  },
  cta: {
    marginTop: 16,
    width: "100%",
    maxWidth: 280,
  },
  ctaCompact: {
    marginTop: 12,
    minHeight: 44,
  },
});
