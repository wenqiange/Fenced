import { useEffect } from "react";
import { View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useThemeColors } from "../../lib/theme";

/**
 * Loading placeholder bar: a rounded track-coloured stroke sitting where
 * content will arrive. The shimmer is subtle and stops under Reduce Motion —
 * the shape alone already says "still coming", and the brand rule is that
 * motion never carries comprehension.
 */
export function SkeletonBar({
  width = "100%",
  height = 12,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useThemeColors();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reduce) {
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(withTiming(0.55, { duration: 500, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [reduce, pulse]);

  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return <Animated.View style={[{ width, height, borderRadius: height / 2, backgroundColor: t.track }, animated, style]} />;
}

/** A stack of placeholder bars approximating a text list; the last one runs short. */
export function SkeletonLines({
  count = 3,
  style,
}: {
  count?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: 8 }, style]}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonBar key={i} width={i === count - 1 ? "70%" : "100%"} />
      ))}
    </View>
  );
}