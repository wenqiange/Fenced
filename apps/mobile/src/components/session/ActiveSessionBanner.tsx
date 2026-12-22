import { router, usePathname } from "expo-router";
import { View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { radii } from "@fenced/ui";
import { useAppSelector } from "../../hooks/use-app-state";
import { useNow } from "../../hooks/use-now";
import { useTranslation } from "../../lib/i18n";
import { formatClock, remainingMs } from "../../lib/session-engine";
import { sessionLabel } from "../../lib/session-label";
import { isTutorialDemo } from "../../lib/tutorial-state";
import { useThemeColors } from "../../lib/theme";
import { AnimatedPressable, Txt } from "../ui";

/**
 * If the app was backgrounded or restarted mid-session, this pill brings the
 * user straight back. Time is wall-clock, so it is exact after any restart.
 * A session that ends while another screen is open leaves a link to its summary.
 * It sits below the screens, not over them, so it never hides a button.
 */
export function ActiveSessionBanner() {
  const t = useThemeColors();
  const { t: tr } = useTranslation("session");
  const insets = useSafeAreaInsets();
  const session = useAppSelector((s) => s.activeSession);
  const finished = useAppSelector((s) => s.unacknowledgedCompletedSession);
  const path = usePathname();
  const done = !session && finished && !isTutorialDemo(finished) ? finished : null;
  const hidden = (!session && !done) || path === "/session" || path === "/tutorial" || path.startsWith("/(onboarding)");
  const now = useNow(1000, !hidden && !!session);
  if (hidden) return null;

  const clock = session ? formatClock(remainingMs(session, now)) : null;
  const phase = tr(session?.phase === "break" ? "live.break" : "live.focusing");
  const title = session
    ? session.taskId
      ? session.presetLabel
      : sessionLabel(session.presetLabel)
    : tr("live.finishedBanner");

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(160)}
      style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 8, backgroundColor: t.bg }}
    >
      <AnimatedPressable
        onPress={() => router.push("/session")}
        accessibilityLabel={clock ? tr("live.bannerA11y", { phase, time: clock }) : title}
        haptic="selection"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          minHeight: 52,
          borderRadius: radii.lg,
          backgroundColor: t.primary,
          shadowColor: "#000",
          shadowOpacity: 0.2,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
        }}
      >
        <Ionicons name={!session ? "checkmark-circle" : session.phase === "break" ? "cafe-outline" : "lock-closed"} size={18} color={t.onPrimary} />
        <View style={{ flex: 1 }}>
          <Txt variant="headline" tone="onPrimary" numberOfLines={1}>
            {title}
          </Txt>
        </View>
        {clock && (
          <Txt variant="headline" tone="onPrimary" numeric>
            {clock}
          </Txt>
        )}
        <Ionicons name="chevron-forward" size={18} color={t.onPrimary} />
      </AnimatedPressable>
    </Animated.View>
  );
}
