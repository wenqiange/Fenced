import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import type { WeeklyCoachBrief } from "@fenced/ai/client";
import { computeEnergyCurve } from "@fenced/core";
import { radii } from "@fenced/ui";
import { FenceLineStreakBanner } from "../../src/components/fence";
import { Badge, Button, EmptyState, FenceCard, IconButton, InfoTip, SectionHeader, SkeletonLines, Txt } from "../../src/components/ui";
import { useAppSelector } from "../../src/hooks/use-app-state";
import { useProgress } from "../../src/hooks/use-progress";
import { useAuth } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { canUseLlmUi } from "../../src/lib/ai-access";
import { getInsightsEmptyState } from "../../src/lib/empty-states";
import { useTranslation } from "../../src/lib/i18n";
import { formatDate, formatHour, formatHourWithArticle } from "../../src/lib/i18n/format";
import { addFencedHour, formatFocusHours, spendDistractionDebt, totalDistractionDebtSpent } from "../../src/lib/local-store";
import { sessionLabel } from "../../src/lib/session-label";
import {
  computeReachMap,
  hourlyBreaches,
  MINUTES_PER_INTERCEPT,
  timeReclaimedMinutes,
  vulnerableHour,
} from "../../src/lib/stats";
import { buildWeeklyMetrics } from "../../src/lib/weekly-metrics";
import { computeWeeklyChallenges } from "../../src/lib/challenges";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

/** Below this the energy curve is only the generic baseline. */
const MIN_ENERGY_SESSIONS = 5;
const COACH_CACHE_KEY = "fenced.ai.weeklyCoach.v1";
const pad = (n: number) => String(n).padStart(2, "0");

export default function InsightsScreen() {
  const t = useThemeColors();
  const { t: tr } = useTranslation(["insights", "today", "common"]);
  const s = useThemedStyles(createStyles);
  const history = useAppSelector((st) => st.sessionHistory);
  const fencedHours = useAppSelector((st) => st.fencedHours);
  const progress = useProgress();
  const auth = useAuth();
  const insightsEmpty = getInsightsEmptyState(history.length);

  const energyProfile = useMemo(
    () =>
      computeEnergyCurve(
        history.map((h) => ({
          startedAt: h.startedAt || h.completedAt,
          durationMinutes: h.durationMinutes,
          status: h.status,
          shieldHits: h.shieldHits,
        }))
      ),
    [history]
  );
  const api = useApi();
  const llmOk = canUseLlmUi("llm-weekly-coach");
  const [brief, setBrief] = useState<WeeklyCoachBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  const recent = useMemo(() => history.filter((h) => Date.now() - new Date(h.completedAt).getTime() < 30 * 86_400_000), [history]);
  const completionRate = recent.length ? Math.round((recent.filter((h) => h.status === "completed").length / recent.length) * 100) : null;
  const buckets = useMemo(() => hourlyBreaches(history), [history]);
  const weak = useMemo(() => vulnerableHour(buckets), [buckets]);
  const reclaimed = useMemo(() => timeReclaimedMinutes(history), [history]);
  const maxSessions = Math.max(1, ...buckets.map((b) => b.sessions));
  const maxHits = Math.max(1, ...buckets.map((b) => b.shieldHits));
  const totalHits = buckets.reduce((sum, b) => sum + b.shieldHits, 0);
  const alreadyFenced = weak && fencedHours.some((h) => h.enabled && Number(h.startTime.slice(0, 2)) <= weak.hour && Number(h.endTime.slice(0, 2)) > weak.hour);
  const reachMap = useMemo(() => computeReachMap(history), [history]);
  const challenges = useMemo(() => computeWeeklyChallenges(history), [history]);
  const debtSpent = useMemo(() => totalDistractionDebtSpent(), [history]);
  const debtBalance = Math.max(0, Math.round(reclaimed) - debtSpent);
  const [debtSpentNow, setDebtSpentNow] = useState(false);
  const maxCellDensity = Math.max(1, ...reachMap.grid.flat().map((c) => c.focusMinutes + c.shieldHits * 5));
  // Jan 1 2024 was a Monday, the first row of the grid.
  const dayLabels = Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), { weekday: "short" }));

  useEffect(() => {
    if (!llmOk) return;
    void AsyncStorage.getItem(COACH_CACHE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as { at: string; brief: WeeklyCoachBrief };
        if (Date.now() - new Date(parsed.at).getTime() < 7 * 86_400_000) setBrief(parsed.brief);
      } catch {
        /* ignore */
      }
    });
  }, [llmOk]);

  async function generateCoach() {
    if (!llmOk || !auth.isSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.ai.weeklyCoach.mutate(buildWeeklyMetrics());
      setBrief(result);
      await AsyncStorage.setItem(COACH_CACHE_KEY, JSON.stringify({ at: new Date().toISOString(), brief: result }));
    } catch {
      setError(tr("coach.error"));
    } finally {
      setLoading(false);
    }
  }

  function fenceWeakHour() {
    if (!weak) return;
    addFencedHour({
      label: tr("radar.guardLabel", { hour: formatHour(weak.hour) }),
      daysOfWeek: [1, 2, 3, 4, 5],
      startTime: `${pad(weak.hour)}:00`,
      endTime: `${pad((weak.hour + 1) % 24)}:00`,
    });
    setAdded(true);
  }

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <IconButton icon="chevron-back" label={tr("common:back")} onPress={() => router.back()} />
        <Txt variant="title2" accessibilityRole="header">
          {tr("title")}
        </Txt>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {insightsEmpty === "no-sessions" ? (
          <>
            <EmptyState
              variant="horizon"
              card
              testID="insights-empty-state"
              title={tr("empty.title")}
              body={tr("energy.empty", { n: MIN_ENERGY_SESSIONS })}
              footnote={tr("recent.empty")}
              ctaLabel={tr("today:start.title")}
              ctaIcon="shield-outline"
              onCtaPress={() => router.push("/session-sheet")}
            />
            <View style={s.notice}>
              <Ionicons name="information-circle-outline" size={20} color={t.accent} />
              <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                {tr(Platform.OS === "ios" ? "notice.ios" : "notice.other")}
              </Txt>
            </View>
          </>
        ) : (
          <>
        <View style={s.grid}>
          <Stat icon="time-outline" value={formatFocusHours(progress.weekFocusMinutes)} label={tr("stats.focused")} color={t.accent} />
          <Stat icon="git-commit-outline" value={`${progress.streakDays}d`} label={tr("stats.streak")} color={t.accentAlt} infoTip={<InfoTip id="streak" size={16} />} />
          <Stat icon="checkmark-done-outline" value={completionRate == null ? "—" : `${completionRate}%`} label={tr("stats.finished")} color={t.success} infoTip={<InfoTip id="completionRate" size={16} />} />
          <Stat icon="hourglass-outline" value={`~${formatFocusHours(reclaimed)}`} label={tr("stats.reclaimed")} color={t.info} infoTip={<InfoTip id="distractionDebt" size={16} />} />
        </View>
        <Txt variant="caption" tone="muted" style={{ marginTop: 6 }}>
          {tr("estimate", { minutes: MINUTES_PER_INTERCEPT })}
        </Txt>

        <SectionHeader title={tr("fenceLine")} accessory={<InfoTip id="streak" />} />
        <FenceCard>
          <FenceLineStreakBanner days={30} />
        </FenceCard>

        <SectionHeader title={tr("challenges.title")} />
        <FenceCard>
          <View style={{ gap: 14 }}>
            {challenges.map((ch) => (
              <View key={ch.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <Ionicons
                      name={ch.icon}
                      size={18}
                      color={ch.completed ? t.success : t.accent}
                    />
                    <Txt variant="headline">{tr(`challenges.${ch.id}.name`)}</Txt>
                  </View>
                  <Badge
                    label={
                      ch.completed
                        ? `${tr("challenges.unlocked")} · ${tr(`challenges.${ch.id}.reward`)}`
                        : tr(`challenges.${ch.id}.reward`)
                    }
                    tone={ch.completed ? "success" : "neutral"}
                  />
                </View>
                <Txt variant="caption" tone="muted">
                  {tr(`challenges.${ch.id}.goal`, { progress: ch.progress, target: ch.target })}
                </Txt>
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: t.track,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${ch.pct}%`,
                      height: "100%",
                      backgroundColor: ch.completed ? t.success : t.primary,
                      borderRadius: 3,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        </FenceCard>

        <SectionHeader title={tr("radar.title")} accessory={<InfoTip id="breachRadar" />} />
        <FenceCard>
          <View style={{ flexDirection: "row", gap: 14, marginBottom: 12 }}>
            <Legend color={t.accent} icon="shield-checkmark-outline" label={tr("radar.sessions")} />
            <Legend color={t.breach} icon="hand-left-outline" label={tr("radar.hits")} />
          </View>
          <View
            accessible
            accessibilityLabel={`${tr("radar.a11y", { hits: totalHits })}${weak ? ` ${tr("radar.a11yWeak", { hour: formatHour(weak.hour) })}` : ""}`}
            style={s.radar}
          >
            {buckets.map((b) => (
              <View key={b.hour} style={s.radarCol}>
                <View style={s.radarHalf}>
                  <View style={[s.bar, { height: `${(b.sessions / maxSessions) * 100}%`, backgroundColor: t.accent }]} />
                </View>
                <View style={[s.radarHalf, { justifyContent: "flex-start" }]}>
                  <View style={[s.bar, { height: `${(b.shieldHits / maxHits) * 100}%`, backgroundColor: t.breach, opacity: weak?.hour === b.hour ? 1 : 0.65 }]} />
                </View>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
            {[0, 6, 12, 18, 23].map((h) => (
              <Txt key={h} variant="micro" tone="muted" numeric>
                {formatHour(h)}
              </Txt>
            ))}
          </View>

          {weak ? (
            <View style={s.reco}>
              <Ionicons name="bulb-outline" size={18} color={t.breach} />
              <View style={{ flex: 1 }}>
                <Txt variant="callout">
                  {tr("radar.cluster", { hour: formatHour(weak.hour), hits: weak.shieldHits, count: weak.sessions })}
                </Txt>
                {alreadyFenced || added ? (
                  <View style={{ marginTop: 8 }}>
                    <Badge label={tr("radar.covered")} tone="success" />
                  </View>
                ) : (
                  <Button label={tr("radar.addBlock", { hour: formatHourWithArticle(weak.hour) })} kind="secondary" icon="time-outline" onPress={fenceWeakHour} style={{ marginTop: 10 }} />
                )}
              </View>
            </View>
          ) : (
            <Txt variant="caption" tone="muted" style={{ marginTop: 12 }}>
              {tr("radar.empty")}
            </Txt>
          )}
        </FenceCard>

        <SectionHeader title={tr("energy.title")} accessory={<InfoTip id="energyCurve" />} />
        <FenceCard>
          {energyProfile.hasPersonalPeak && energyProfile.sampleSessions >= MIN_ENERGY_SESSIONS ? (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <Txt variant="headline">
                  {energyProfile.chronotype === "morning_lark"
                    ? tr("energy.lark")
                    : energyProfile.chronotype === "night_owl"
                    ? tr("energy.owl")
                    : tr("energy.balanced")}
                </Txt>
                <Badge
                  label={tr("energy.peak", { hour: formatHour(energyProfile.peakHour) })}
                  tone="accent"
                />
              </View>
              <Txt variant="callout" tone="muted">
                {tr("energy.peakBody", { hour: formatHour(energyProfile.peakHour) })}
              </Txt>
            </>
          ) : energyProfile.sampleSessions >= MIN_ENERGY_SESSIONS ? (
            /* Sessions exist but no hour has enough finished ones to be named. */
            <Txt variant="callout" tone="muted">
              {tr("energy.noPeak")}
            </Txt>
          ) : (
            /* Never present the generic circadian baseline as a personal finding. */
            <Txt variant="callout" tone="muted">
              {tr("energy.empty", { n: MIN_ENERGY_SESSIONS })}
            </Txt>
          )}
        </FenceCard>

        <SectionHeader title={tr("reach.title")} accessory={<InfoTip id="reachMap" />} />
        <FenceCard>
          <Txt variant="caption" tone="muted" style={{ marginBottom: 10 }}>
            {tr("reach.intro")}
          </Txt>
          <View style={{ flexDirection: "row" }}>
            <View style={{ width: 28 }} />
            <View style={{ flex: 1, flexDirection: "row" }}>
              {[0, 6, 12, 18].map((h) => (
                <Txt key={h} variant="micro" tone="muted" numeric style={{ flex: 1 }}>
                  {formatHour(h)}
                </Txt>
              ))}
            </View>
          </View>
          {reachMap.grid.map((row, dayIdx) => (
            <View key={dayIdx} style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
              <Txt variant="micro" tone="muted" style={{ width: 28 }}>
                {dayLabels[dayIdx]}
              </Txt>
              <View style={{ flex: 1, flexDirection: "row", gap: 1 }}>
                {row.map((cell) => {
                  const density = cell.focusMinutes + cell.shieldHits * 5;
                  const intensity = density / maxCellDensity;
                  const isMax = reachMap.maxDensityCell === cell;
                  const bg =
                    density === 0
                      ? t.borderSubtle
                      : cell.shieldHits > cell.sessions
                      ? t.breach
                      : t.accent;
                  return (
                    <View
                      key={cell.hour}
                      accessible
                      accessibilityLabel={tr("reach.cellA11y", {
                        day: dayLabels[dayIdx],
                        hour: formatHour(cell.hour),
                        minutes: cell.focusMinutes,
                        hits: cell.shieldHits,
                      })}
                      style={{
                        flex: 1,
                        height: 14,
                        borderRadius: 2,
                        backgroundColor: bg,
                        opacity: density === 0 ? 1 : 0.25 + intensity * 0.75,
                        borderWidth: isMax ? 1.5 : 0,
                        borderColor: t.text,
                      }}
                    />
                  );
                })}
              </View>
            </View>
          ))}
          {/* The "most active cell" claim needs that CELL to hold real data —
              three sessions in three different cells prove nothing. */}
          {reachMap.maxDensityCell && reachMap.maxDensityCell.sessions >= 3 && (
            <Txt variant="caption" tone="muted" style={{ marginTop: 10 }}>
              {tr("reach.mostActive", {
                day: dayLabels[reachMap.maxDensityCell.dayOfWeek],
                hour: formatHour(reachMap.maxDensityCell.hour),
              })}
            </Txt>
          )}
          {reachMap.maxDensityCell && reachMap.maxDensityCell.sessions < 3 && (
            <Txt variant="caption" tone="muted" style={{ marginTop: 10 }}>
              {tr("reach.tooEarly")}
            </Txt>
          )}
        </FenceCard>

        <SectionHeader title={tr("debt.title")} accessory={<InfoTip id="distractionDebt" />} />
        <FenceCard>
          <Txt variant="caption" tone="muted" style={{ marginBottom: 10 }}>
            {tr("debt.intro", { minutes: MINUTES_PER_INTERCEPT })}
          </Txt>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
            <Txt variant="title1" numeric tone="accent">
              {formatFocusHours(debtBalance)}
            </Txt>
            <Txt variant="callout" tone="muted">
              {tr("debt.available")}
            </Txt>
          </View>
          {debtSpentNow ? (
            <Badge label={tr("debt.enjoy")} tone="success" />
          ) : (
            <Button
              label={tr("debt.spendCta")}
              kind="secondary"
              icon="cafe-outline"
              disabled={debtBalance < 15}
              onPress={() => {
                spendDistractionDebt(15, "Spent from insights");
                setDebtSpentNow(true);
              }}
            />
          )}
          {debtSpent > 0 && (
            <Txt variant="caption" tone="muted" style={{ marginTop: 10 }}>
              {tr("debt.spentSoFar", { amount: formatFocusHours(debtSpent) })}
            </Txt>
          )}
        </FenceCard>

        {llmOk && (
          <>
            <SectionHeader title={tr("coach.title")} accessory={<InfoTip id="weeklyCoach" />} />
            <FenceCard>
              <Badge label={tr("coach.badge")} tone="info" />
              {brief ? (
                <>
                  <Txt variant="headline" style={{ marginTop: 8 }}>
                    {brief.headline}
                  </Txt>
                  {brief.bullets.map((b, i) => (
                    <Txt key={i} variant="callout" tone="muted" style={{ marginTop: 4 }}>
                      · {b}
                    </Txt>
                  ))}
                  <Txt variant="callout" tone="accent" style={{ marginTop: 8 }}>
                    {brief.nextAction}
                  </Txt>
                </>
              ) : loading ? (
                // The brief is coming in as bullets: show the shape, not a spinner.
                <SkeletonLines count={3} style={{ marginTop: 8 }} />
              ) : (
                <Txt variant="callout" tone="muted" style={{ marginTop: 8 }}>
                  {tr("coach.intro")}
                </Txt>
              )}
              {loading ? (
                <ActivityIndicator color={t.accent} style={{ marginTop: 12 }} />
              ) : (
                <Button
                  label={brief ? tr("coach.cached") : auth.isSignedIn ? tr("coach.generate") : tr("coach.signIn")}
                  kind="secondary"
                  disabled={!auth.isSignedIn || Boolean(brief)}
                  onPress={() => void generateCoach()}
                  style={{ marginTop: 12 }}
                />
              )}
              {error && (
                <Txt variant="caption" tone="error" style={{ marginTop: 6 }}>
                  {error}
                </Txt>
              )}
            </FenceCard>
          </>
        )}

        <View style={s.notice}>
          <Ionicons name="information-circle-outline" size={20} color={t.accent} />
          <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
            {tr(Platform.OS === "ios" ? "notice.ios" : "notice.other")}
          </Txt>
        </View>

        <SectionHeader title={tr("recent.title")} />
        <FenceCard style={{ paddingVertical: 4 }}>
          {history.length === 0 ? (
            <Txt variant="callout" tone="muted" style={{ paddingVertical: 12 }}>
              {tr("recent.empty")}
            </Txt>
          ) : (
            history.slice(0, 20).map((h, i, arr) => (
              <View key={h.id} style={[s.histRow, i === arr.length - 1 && { borderBottomWidth: 0 }]}>
                <Ionicons
                  name={h.status === "completed" ? "checkmark-circle-outline" : "remove-circle-outline"}
                  size={20}
                  color={h.status === "completed" ? t.success : t.breach}
                />
                <View style={{ flex: 1 }}>
                  <Txt variant="body" numberOfLines={1}>
                    {h.linkedTaskId ? h.presetLabel : sessionLabel(h.presetLabel)}
                  </Txt>
                  <Txt variant="caption" tone="muted" numeric>
                    {formatDate(new Date(h.completedAt), { weekday: "short", month: "short", day: "numeric" })} ·{" "}
                    {h.durationMinutes} min{h.status === "abandoned" ? ` · ${tr("recent.leftEarly")}` : ""}
                  </Txt>
                </View>
                {h.shieldHits > 0 && (
                  <Txt variant="caption" tone="breach" numeric>
                    {tr("recent.hits", { count: h.shieldHits })}
                  </Txt>
                )}
              </View>
            ))
          )}
        </FenceCard>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({
  icon,
  value,
  label,
  color,
  infoTip,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  value: string;
  label: string;
  color: string;
  infoTip?: ReactNode;
}) {
  const s = useThemedStyles(createStyles);
  return (
    <View style={s.stat}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Ionicons name={icon} size={20} color={color} />
        {infoTip}
      </View>
      <View accessible accessibilityLabel={`${label}: ${value}`}>
        <Txt variant="title2" numeric style={{ marginTop: 6 }}>
          {value}
        </Txt>
        <Txt variant="caption" tone="muted">
          {label}
        </Txt>
      </View>
    </View>
  );
}

function Legend({ color, icon, label }: { color: string; icon: React.ComponentProps<typeof Ionicons>["name"]; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Ionicons name={icon} size={14} color={color} />
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
    </View>
  );
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 4 },
    scroll: { padding: 20, paddingBottom: 48 },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    stat: {
      flexBasis: "47%",
      flexGrow: 1,
      padding: 14,
      borderRadius: radii.card,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.cardBorder,
    },
    radar: { flexDirection: "row", height: 120, gap: 2 },
    radarCol: { flex: 1 },
    radarHalf: { flex: 1, justifyContent: "flex-end" },
    bar: { width: "100%", borderRadius: 2, minHeight: 1 },
    reco: { flexDirection: "row", gap: 10, marginTop: 16, padding: 12, borderRadius: radii.md, backgroundColor: t.breachSoft },
    notice: { flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 20 },
    histRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderBottomWidth: 1, borderColor: t.borderSubtle },
  });
