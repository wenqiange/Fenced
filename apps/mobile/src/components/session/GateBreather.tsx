import { useEffect, useState } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { darkTheme, radii } from "@fenced/ui";
import { useTranslation } from "../../lib/i18n";
import { formatClock } from "../../lib/session-engine";
import { AnimatedPressable, Chip, Txt } from "../ui";

const t = darkTheme;

// Box-ish breathing: 4s in, 2s hold, 6s out. A long exhale is calming.
const IN = 4000;
const HOLD = 2000;
const OUT = 6000;

const REASON_IDS = ["urgent", "bored", "stuck", "habit", "break"] as const;
type BreathPhase = "breatheIn" | "hold" | "breatheOut";

/**
 * Strict mode's gate. The user chose this delay when arming the session; it
 * runs from the first request, can't be reset or shortened, and the exit only
 * appears at 00:00. Going back to focus is always one tap away.
 */
export function GateBreather({
  remainingMs,
  delayMinutes,
  onBackToFocus,
  onLeave,
}: {
  remainingMs: number;
  delayMinutes: number;
  onBackToFocus: () => void;
  onLeave: (reason: string | null) => void;
}) {
  const { t: tr } = useTranslation("session");
  const reduce = useReducedMotion();
  const [reason, setReason] = useState<string | null>(null);
  const [phase, setPhase] = useState<BreathPhase>("breatheIn");
  const scale = useSharedValue(0.6);
  const unlocked = remainingMs <= 0;

  useEffect(() => {
    if (reduce) return;
    scale.value = withRepeat(
      withSequence(
        withTiming(1, { duration: IN, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: HOLD }),
        withTiming(0.6, { duration: OUT, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    );
    return () => cancelAnimation(scale);
  }, [reduce, scale]);

  // Text cue for everyone (and the only cue with Reduce Motion on).
  useEffect(() => {
    let alive = true;
    const loop = () => {
      if (!alive) return;
      setPhase("breatheIn");
      setTimeout(() => alive && setPhase("hold"), IN);
      setTimeout(() => alive && setPhase("breatheOut"), IN + HOLD);
      setTimeout(loop, IN + HOLD + OUT);
    };
    loop();
    return () => {
      alive = false;
    };
  }, []);

  const ring = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: 0.35 + 0.4 * scale.value }));
  const minsLeft = Math.ceil(remainingMs / 60000);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: 24, justifyContent: "center" }}>
      <Txt variant="label" align="center" style={{ color: t.textMuted }}>
        {tr("breather.title")}
      </Txt>
      <Txt
        variant="display"
        align="center"
        numeric
        style={{ color: unlocked ? t.success : t.text, marginTop: 6 }}
        accessibilityLiveRegion="polite"
        accessibilityLabel={unlocked ? tr("breather.finishedA11y") : tr("breather.minutesLeftA11y", { count: minsLeft })}
      >
        {formatClock(remainingMs)}
      </Txt>
      <Txt variant="callout" align="center" style={{ color: t.textMuted, marginTop: 4 }}>
        {tr("breather.delaySet", { minutes: delayMinutes })}
      </Txt>

      <View style={{ height: 220, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          style={[{ width: 170, height: 170, borderRadius: 85, backgroundColor: t.pineGlow, borderWidth: 2, borderColor: t.accent }, ring]}
        />
        <View style={{ position: "absolute" }}>
          <Txt variant="headline" style={{ color: t.text }} accessibilityLiveRegion="polite">
            {tr(`breather.${phase}`)}
          </Txt>
        </View>
      </View>

      <Txt variant="callout" align="center" style={{ color: t.textMuted, marginBottom: 10 }}>
        {tr("breather.prompt")}
      </Txt>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        {REASON_IDS.map((id) => {
          const label = tr(`breather.reasons.${id}`);
          return <Chip key={id} label={label} selected={reason === id} onPress={() => setReason(reason === id ? null : id)} />;
        })}
      </View>

      <AnimatedPressable
        onPress={onBackToFocus}
        accessibilityLabel={tr("breather.backToFocus")}
        haptic="selection"
        style={{
          marginTop: 32,
          minHeight: 56,
          borderRadius: radii.md,
          backgroundColor: t.primary,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Txt variant="headline" style={{ color: t.onPrimary }}>
          {tr("breather.backToFocus")}
        </Txt>
      </AnimatedPressable>
      <AnimatedPressable
        onPress={() => unlocked && onLeave(reason)}
        disabled={!unlocked}
        accessibilityLabel={unlocked ? tr("breather.leaveEarly") : tr("breather.leaveEarlyLockedA11y")}
        style={{ marginTop: 10, minHeight: 48, alignItems: "center", justifyContent: "center" }}
      >
        <Txt variant="callout" style={{ color: unlocked ? t.breach : t.textMuted }}>
          {unlocked ? tr("breather.leaveEarly") : tr("breather.leaveEarlyLocked")}
        </Txt>
      </AnimatedPressable>
    </View>
  );
}
