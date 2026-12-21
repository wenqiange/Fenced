import { useEffect, useRef } from "react";
import Animated, { useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useThemeColors } from "../../lib/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Dash budget: the geometric length of the check path below. */
const CHECK_LENGTH = 22;

/**
 * The house checkmark: the stroke draws itself in when a task completes, in
 * the same beat a picket drops (brand motion: settle, not float). Under
 * Reduce Motion it simply appears — the haptic carries the reward. The
 * surrounding pressable owns the accessibility label; this mark is decorative.
 * A mount that is already checked renders the stroke fully drawn — the draw
 * animation belongs to the completion transition, not to every list re-mount.
 */
export function AnimatedCheck({
  size = 24,
  checked,
  color,
}: {
  size?: number;
  checked: boolean;
  color?: string;
}) {
  const t = useThemeColors();
  const reduce = useReducedMotion();
  const draw = useSharedValue(checked ? 1 : 0);
  const prev = useRef(checked);

  useEffect(() => {
    if (checked && !prev.current) {
      draw.value = reduce ? 1 : withTiming(1, { duration: 220 });
    } else if (!checked && prev.current) {
      draw.value = 0;
    }
    prev.current = checked;
  }, [checked, reduce, draw]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDasharray: `${CHECK_LENGTH}`,
    strokeDashoffset: CHECK_LENGTH * (1 - draw.value),
  }));

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <AnimatedPath
        d="M4.5 12.5 L9.5 17.5 L19.5 7.5"
        stroke={color ?? t.success}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        animatedProps={animatedProps}
      />
    </Svg>
  );
}