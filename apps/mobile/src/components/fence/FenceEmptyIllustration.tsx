import { memo } from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect } from "react-native-svg";
import { fenceMaterial, type FenceMaterial } from "@fenced/ui";
import { useAppSelector } from "../../hooks/use-app-state";
import { useThemeColors, type ThemeColors } from "../../lib/theme";

export type FenceEmptyVariant = "open-gate" | "calendar-slots" | "horizon" | "study-hall";

const VIEW_W = 160;
const VIEW_H = 80;

/**
 * Small, still SVG illustration built from the active fence material palette.
 * Follows the brand rule ("reward a glance, never invite a stare"): no motion,
 * no binary assets, and identical rendering on native and react-native-web.
 */
export const FenceEmptyIllustration = memo(function FenceEmptyIllustration({
  variant,
  compact = false,
  styleId,
}: {
  variant: FenceEmptyVariant;
  compact?: boolean;
  styleId?: string;
}) {
  const t = useThemeColors();
  const settingsStyle = useAppSelector((s) => s.settings.fenceStyle);
  const m = fenceMaterial(styleId ?? settingsStyle);
  const width = compact ? 124 : 156;
  const height = compact ? 62 : 78;

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, height, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        {/* Quiet paper/sage backdrop oval so dark wood styles stay legible in Slate mode. */}
        <Ellipse cx={80} cy={46} rx={68} ry={28} fill={t.accentTint} />
        {/* Ground baseline. */}
        <Line x1={14} y1={68} x2={146} y2={68} stroke={t.borderStrong} strokeWidth={1.5} strokeLinecap="round" />

        {variant === "open-gate" && <OpenGateScene m={m} t={t} />}
        {variant === "calendar-slots" && <CalendarSlotsScene m={m} t={t} />}
        {variant === "horizon" && <HorizonScene m={m} t={t} />}
        {variant === "study-hall" && <StudyHallScene m={m} t={t} />}
      </Svg>
    </View>
  );
});

function PicketShape({
  x,
  top,
  w = 10,
  bottom = 67,
  fill,
  stroke,
  dashed = false,
  opacity = 1,
}: {
  x: number;
  top: number;
  w?: number;
  bottom?: number;
  fill: string;
  stroke?: string;
  dashed?: boolean;
  opacity?: number;
}) {
  const tip = 5;
  const points = `${x},${top + tip} ${x + w / 2},${top} ${x + w},${top + tip} ${x + w},${bottom} ${x},${bottom}`;
  return (
    <Polygon
      points={points}
      fill={fill}
      stroke={stroke}
      strokeWidth={stroke ? 1 : 0}
      strokeDasharray={dashed ? "2.5 2.5" : undefined}
      opacity={opacity}
    />
  );
}

function PostShape({ x, top = 24, w = 7, bottom = 68, m }: { x: number; top?: number; w?: number; bottom?: number; m: FenceMaterial }) {
  return (
    <G>
      <Rect x={x} y={top} width={w} height={bottom - top} rx={1.5} fill={m.post} />
      <Rect x={x - 1.2} y={top - 2.5} width={w + 2.4} height={3.5} rx={1.2} fill={m.postCap} />
    </G>
  );
}

/** Today & Tasks: two warm fence wings with an inviting open gate and a small sprout. */
function OpenGateScene({ m, t }: { m: FenceMaterial; t: ThemeColors }) {
  return (
    <G>
      {/* Left fence wing */}
      <Rect x={22} y={39} width={36} height={3.2} rx={1.5} fill={m.rail} />
      <Rect x={22} y={56} width={36} height={3.2} rx={1.5} fill={m.rail} />
      <PicketShape x={30} top={29} fill={m.picket} stroke={m.picketEdge} />
      <PicketShape x={43} top={31} fill={m.picket} stroke={m.picketEdge} />
      <PostShape x={20} top={25} m={m} />
      <PostShape x={55} top={25} m={m} />

      {/* Open center threshold with one gentle ghost picket + tiny sprout */}
      <PicketShape x={75} top={31} fill={m.picketEmpty} stroke={m.picketEdge} dashed opacity={0.75} />
      <Path d="M80 68 C80 61, 80 58, 80 54" stroke={t.accent} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      <Path d="M80 59 C76 56, 74 53, 76 50 C79 51, 80 55, 80 59 Z" fill={t.accent} opacity={0.85} />
      <Path d="M80 56 C84 53, 86 50, 84 47 C81 48, 80 52, 80 56 Z" fill={t.accent} />

      {/* Right fence wing with latch */}
      <Rect x={102} y={39} width={36} height={3.2} rx={1.5} fill={m.rail} />
      <Rect x={102} y={56} width={36} height={3.2} rx={1.5} fill={m.rail} />
      <PicketShape x={107} top={31} fill={m.picket} stroke={m.picketEdge} />
      <PicketShape x={120} top={29} fill={m.picket} stroke={m.picketEdge} />
      <PostShape x={98} top={25} m={m} />
      <PostShape x={133} top={25} m={m} />
      <Rect x={93} y={45} width={8} height={3.5} rx={1.75} fill={m.latch} />
    </G>
  );
}

/** Calendar & Schedule: calm sun arc above tidy empty bays ready for focus blocks. */
function CalendarSlotsScene({ m, t }: { m: FenceMaterial; t: ThemeColors }) {
  return (
    <G>
      {/* Gentle horizon sun behind the rails */}
      <Circle cx={80} cy={30} r={11} fill={t.accentAlt} opacity={0.22} />
      <Circle cx={80} cy={30} r={6.5} fill={t.accentAlt} opacity={0.65} />

      {/* Continuous rails across two open bays */}
      <Rect x={24} y={42} width={112} height={3} rx={1.5} fill={m.rail} opacity={0.75} />
      <Rect x={24} y={57} width={112} height={3} rx={1.5} fill={m.rail} opacity={0.75} />

      {/* Ghost slots waiting for blocks, with one solid anchor picket at each end */}
      <PicketShape x={33} top={33} w={9} fill={m.picket} stroke={m.picketEdge} opacity={0.9} />
      <PicketShape x={46} top={33} w={9} fill={m.picketEmpty} stroke={m.picketEdge} dashed opacity={0.7} />
      <PicketShape x={59} top={33} w={9} fill={m.picketEmpty} stroke={m.picketEdge} dashed opacity={0.7} />

      <PicketShape x={92} top={33} w={9} fill={m.picketEmpty} stroke={m.picketEdge} dashed opacity={0.7} />
      <PicketShape x={105} top={33} w={9} fill={m.picketEmpty} stroke={m.picketEdge} dashed opacity={0.7} />
      <PicketShape x={118} top={33} w={9} fill={m.picket} stroke={m.picketEdge} opacity={0.9} />

      {/* Three bay posts */}
      <PostShape x={22} top={28} m={m} />
      <PostShape x={76.5} top={28} m={m} />
      <PostShape x={131} top={28} m={m} />
    </G>
  );
}

/** Insights: five ghost picket slots (for the 5-session peak window) beneath a quiet rising curve. */
function HorizonScene({ m, t }: { m: FenceMaterial; t: ThemeColors }) {
  const slots = [34, 54, 74, 94, 114];
  const heights = [44, 39, 34, 30, 36];
  return (
    <G>
      {/* Dotted focus-rhythm curve emerging over the fence line */}
      <Path
        d="M28 45 C48 44, 62 24, 84 21 C104 18, 118 28, 134 24"
        stroke={t.accent}
        strokeWidth={1.75}
        strokeDasharray="3.5 3.5"
        strokeLinecap="round"
        fill="none"
        opacity={0.85}
      />
      <Circle cx={84} cy={21} r={3} fill={t.accent} />

      {/* Low rails */}
      <Rect x={24} y={47} width={112} height={2.8} rx={1.4} fill={m.rail} opacity={0.55} />
      <Rect x={24} y={59} width={112} height={2.8} rx={1.4} fill={m.rail} opacity={0.55} />

      {/* Five empty/outlined pickets waiting to fill with sessions */}
      {slots.map((x, idx) => (
        <PicketShape
          key={x}
          x={x}
          top={heights[idx]}
          w={11}
          fill={idx === 2 ? m.picket : m.picketEmpty}
          stroke={m.picketEdge}
          dashed={idx !== 2}
          opacity={idx === 2 ? 0.5 : 0.85}
        />
      ))}

      <PostShape x={21} top={34} w={6.5} m={m} />
      <PostShape x={132.5} top={34} w={6.5} m={m} />
    </G>
  );
}

/** Rooms: two quiet neighboring fence bays around a warm study-lamp glow. */
function StudyHallScene({ m, t }: { m: FenceMaterial; t: ThemeColors }) {
  return (
    <G>
      {/* Shared warm study-hall glow in the center */}
      <Circle cx={80} cy={38} r={17} fill={t.accentAlt} opacity={0.16} />
      <Circle cx={80} cy={38} r={9} fill={t.accentAlt} opacity={0.32} />

      {/* Side fence bays */}
      <Rect x={20} y={42} width={40} height={3} rx={1.5} fill={m.rail} />
      <Rect x={20} y={57} width={40} height={3} rx={1.5} fill={m.rail} />
      <PicketShape x={28} top={32} w={9.5} fill={m.picket} stroke={m.picketEdge} />
      <PicketShape x={41} top={32} w={9.5} fill={m.picket} stroke={m.picketEdge} />

      <Rect x={100} y={42} width={40} height={3} rx={1.5} fill={m.rail} />
      <Rect x={100} y={57} width={40} height={3} rx={1.5} fill={m.rail} />
      <PicketShape x={109.5} top={32} w={9.5} fill={m.picket} stroke={m.picketEdge} />
      <PicketShape x={122.5} top={32} w={9.5} fill={m.picket} stroke={m.picketEdge} />

      {/* Quiet open-book / desk table mark between posts */}
      <Path d="M68 55 L92 55" stroke={m.post} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M72 55 L72 67 M88 55 L88 67" stroke={m.post} strokeWidth={1.8} strokeLinecap="round" />
      {/* Tiny calm reading lamp on the desk */}
      <Line x1={80} y1={55} x2={80} y2={42} stroke={m.latch} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M74 42 Q80 34 86 42 Z" fill={t.accent} />
      <Circle cx={80} cy={43} r={2} fill={t.accentAlt} />

      {/* Four framing posts */}
      <PostShape x={18} top={27} w={6.5} m={m} />
      <PostShape x={55} top={27} w={6.5} m={m} />
      <PostShape x={98.5} top={27} w={6.5} m={m} />
      <PostShape x={135.5} top={27} w={6.5} m={m} />
    </G>
  );
}
