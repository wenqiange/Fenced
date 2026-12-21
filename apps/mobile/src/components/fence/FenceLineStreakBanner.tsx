import { memo, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { FadeInRight, useReducedMotion } from "react-native-reanimated";
import Svg, { Line, Polygon, Rect } from "react-native-svg";
import { fenceMaterial, motion, type FenceMaterial } from "@fenced/ui";
import { useAppSelector } from "../../hooks/use-app-state";
import { useTranslation } from "../../lib/i18n";
import { formatDate, formatWeekdayInitial } from "../../lib/i18n/format";
import { freezeStreakDay } from "../../lib/local-store";
import { currentStreak, fenceLine, streakFreezeStatus, type FenceLineDay } from "../../lib/stats";
import { useThemeColors } from "../../lib/theme";
import { Txt } from "../ui";

const DAY_W = 30;
const H = 56;

/** Wood richness from minutes focused: more time, deeper and taller panel. */
function richness(minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.min(1, 0.35 + minutes / 180);
}

/**
 * The fence line: one panel per day, oldest left, today right. Descriptive,
 * never loss-framed (UK Children's Code): it states the length, and a quiet
 * day is just a stretch with posts and no pickets yet.
 */
export const FenceLineStreakBanner = memo(function FenceLineStreakBanner({
  days = 21,
  styleId,
  showSummary = true,
  infoTip,
}: {
  days?: number;
  styleId?: string;
  showSummary?: boolean;
  infoTip?: ReactNode;
}) {
  const t = useThemeColors();
  const { t: tr } = useTranslation("metrics");
  const history = useAppSelector((s) => s.sessionHistory);
  const frozenDates = useAppSelector((s) => s.streakFrozenDates);
  const settingsStyle = useAppSelector((s) => s.settings.fenceStyle);
  const m = fenceMaterial(styleId ?? settingsStyle);
  const line = useMemo(() => fenceLine(history, days, undefined, frozenDates), [history, days, frozenDates]);
  const streak = useMemo(() => currentStreak(history, undefined, frozenDates), [history, frozenDates]);
  const freeze = useMemo(() => streakFreezeStatus(history, frozenDates), [history, frozenDates]);
  const scroll = useRef<ScrollView>(null);
  const reduce = useReducedMotion();
  const totalMinutes = line.reduce((s, d) => s + d.minutes, 0);
  const [containerW, setContainerW] = useState(0);

  // Fit every day inside the card whenever possible; only very narrow screens
  // fall back to horizontal scrolling. Fixed 30px panels used to overflow the
  // card by a third and clip the last day's label.
  const dayW = containerW > 0 ? Math.max(10, Math.min(DAY_W, (containerW - 4) / days)) : DAY_W;

  return (
    <View onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}>
      {showSummary && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flex: 1 }}>
            <Txt variant="headline">
              {streak > 0 ? tr("streak.long", { count: streak }) : tr("streak.start")}
            </Txt>
            {infoTip}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {freeze.available && freeze.targetDate && (
              <Pressable
                onPress={() => freezeStreakDay(freeze.targetDate!)}
                accessibilityRole="button"
                hitSlop={8}
                style={{
                  backgroundColor: t.accentSoft,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 8,
                }}
              >
                <Txt variant="micro" weight="600" style={{ color: t.accent }}>
                  {tr("streak.bridgeRestDay")}
                </Txt>
              </Pressable>
            )}
            <Txt variant="caption" tone="muted" numeric>
              {Math.round(totalMinutes / 60)}h · {days}d
            </Txt>
          </View>
        </View>
      )}
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        accessibilityLabel={tr("streak.a11y", { days, active: line.filter((d) => d.sessions > 0).length })}
        contentContainerStyle={{ paddingRight: 4 }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          {line.map((d, i) => (
            <Animated.View
              key={d.key}
              entering={!reduce && i === line.length - 1 ? FadeInRight.duration(motion.streakExtend) : undefined}
            >
              <DayPanel day={d} width={dayW} m={m} isToday={i === line.length - 1} mutedInk={t.textMuted} accent={t.accent} />
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
});

const DayPanel = memo(function DayPanel({
  day,
  width,
  m,
  isToday,
  mutedInk,
  accent,
}: {
  day: FenceLineDay;
  width: number;
  m: FenceMaterial;
  isToday: boolean;
  mutedInk: string;
  accent: string;
}) {
  // Memoized on its day, so it subscribes to the language by itself.
  const { t: tr } = useTranslation("metrics");
  const r = richness(day.minutes);
  const pickets = 3;
  const pw = Math.min(6, width * 0.2);
  const gap = (width - 4 - pickets * pw) / (pickets + 1);
  const label = formatWeekdayInitial(day.date);

  return (
    <View
      accessible
      accessibilityLabel={`${formatDate(day.date, { weekday: "long", month: "short", day: "numeric" })}: ${
        day.minutes > 0
          ? tr("streak.dayFocused", { minutes: day.minutes })
          : day.frozen
            ? tr("streak.dayRested")
            : tr("streak.dayNone")
      }${day.repaired ? `, ${tr("streak.repaired")}` : ""}`}
      style={{ width, alignItems: "center" }}
    >
      <Svg width={width} height={H}>
        {/* Rails run continuously across days: the line stays connected. */}
        <Rect x={0} y={H * 0.38} width={width} height={3} fill={m.rail} opacity={r > 0 || day.frozen ? 0.9 : 0.35} />
        <Rect x={0} y={H * 0.72} width={width} height={3} fill={m.rail} opacity={r > 0 || day.frozen ? 0.9 : 0.35} />
        {day.frozen && r === 0 && (
          <Line
            x1={3}
            y1={H * 0.55}
            x2={width - 3}
            y2={H * 0.55}
            stroke={accent}
            strokeWidth={2}
            strokeDasharray="3,3"
            strokeLinecap="round"
          />
        )}
        {r > 0 &&
          Array.from({ length: pickets }, (_, i) => {
            const x = 2 + gap * (i + 1) + pw * i;
            const top = H * (1 - (0.55 + 0.4 * r));
            return (
              <Polygon
                key={i}
                points={`${x},${top + 4} ${x + pw / 2},${top} ${x + pw},${top + 4} ${x + pw},${H} ${x},${H}`}
                fill={m.picket}
                opacity={0.45 + 0.55 * r}
              />
            );
          })}
        {/* Repaired joint: a diagonal brace, craft rather than damage. */}
        {day.repaired && (
          <Line x1={3} y1={H * 0.74} x2={width - 3} y2={H * 0.4} stroke={m.latch} strokeWidth={2} strokeLinecap="round" />
        )}
        <Rect x={0} y={H * 0.2} width={2.5} height={H * 0.8} fill={m.post} />
      </Svg>
      {/* Today's panel is the one that matters: bold ink, not a muted gray. */}
      <Txt variant="micro" weight={isToday ? "700" : undefined} style={{ color: isToday ? accent : mutedInk, marginTop: 4 }}>
        {label}
      </Txt>
    </View>
  );
});
