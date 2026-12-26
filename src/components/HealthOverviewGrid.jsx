import { useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine } from "recharts";
import { HeartPulse, Zap } from "lucide-react";
import { dkey, fromKey, addDays, DAYS, fmtShort } from "../lib/dates.js";
import { fmtSleep } from "../lib/sleep.js";
import { DEFAULT_HEALTH_PREFS } from "../lib/bevel.js";
import { trendCard, seriesOf, dailyStress } from "../lib/metrics.js";
import { Card, CardHeader, Chip, StatusDot, CHART_TOOLTIP, CHART_AXIS_TICK, CHART_AXIS_LINE, CHART_GRID_PROPS } from "./ui.jsx";
import { Expandable } from "./Expandable.jsx";
import { lastReading } from "../lib/lastReading.js";
import { TileBar, TileColumns, TileSpark } from "./Tile.jsx";
import { RangeMiniBar, MiniSparkline, trendPill } from "./TrendSparkline.jsx";
import { TrendDetailSheet } from "./TrendDetailSheet.jsx";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const shiftKey = (k, n) => dkey(addDays(fromKey(k), n));

const fmtSigned = (v, decimals = 1, unit = "") => {
  if (!isNum(v)) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
};

const RHR_METRIC = {
  id: "rhr",
  label: "FC en reposo",
  fullLabel: "FC en reposo",
  unit: "lpm",
  polarity: "lowerGood",
  icon: HeartPulse,
  accent: "text-hr",
  stroke: "var(--hr)",
  fmtValue: (v) => (isNum(v) ? String(Math.round(v)) : "—"),
  fmtRange: (r) => (r ? `${r.low}–${r.high} lpm` : "—"),
  fmtDelta: (d) => fmtSigned(d, 1, "lpm"),
};

const STRESS_METRIC = {
  id: "stress",
  label: "Estrés",
  fullLabel: "Estrés diario",
  unit: "pts",
  polarity: "lowerGood",
  icon: Zap,
  accent: "text-strain",
  stroke: "rgb(var(--c-strain))",
  fmtValue: (v) => (isNum(v) ? String(Math.round(v)) : "—"),
  fmtRange: (r) => (r ? `${Math.round(r.low)}–${Math.round(r.high)} pts` : "—"),
  fmtDelta: (d) => fmtSigned(d, 1, "pts"),
};

const STRESS_BADGE = Object.freeze({
  low: { label: "Bajo", tone: "good", textCls: "text-good" },
  medium: { label: "Medio", tone: "accent", textCls: "text-accent" },
  high: { label: "Alto", tone: "warn", textCls: "text-warn" },
  missing: { label: "Sin datos", tone: "plain", textCls: "text-muted" },
});

/**
 * Primeras 5 tarjetas de Salud en el orden del demo:
 * 1. Sueño de anoche (c2), 2. Sueño 7 noches (c2),
 * 3. VFC y FC en reposo (c2), 4. FC en reposo, 5. Estrés diario.
 */
export function HealthOverviewGrid({
  day,
  sleep = {},
  vitals = {},
  bevelHistory = null,
  selectedDate,
  todayKey,
  onOpenSleepSheet = null,
}) {
  const [openDetail, setOpenDetail] = useState(null);
  const refDate = selectedDate || todayKey || dkey();

  const sleepGoalMin = isNum(bevelHistory?.prefs?.sleepBaseMin) && bevelHistory.prefs.sleepBaseMin > 0
    ? bevelHistory.prefs.sleepBaseMin
    : DEFAULT_HEALTH_PREFS.sleepBaseMin;
  const sleepGoalH = +(sleepGoalMin / 60).toFixed(2);

  const sleepDay = day?.sleep || null;
  const sleepMin = isNum(sleepDay?.min) && sleepDay.min > 0
    ? sleepDay.min
    : (isNum(sleep?.[refDate]?.min) && sleep[refDate].min > 0 ? sleep[refDate].min : null);
  const sleepHoursText = sleepMin != null ? (sleepMin / 60).toFixed(1) : "—";
  const sleepTone = sleepMin == null ? "muted" : sleepMin >= sleepGoalMin ? "good" : sleepMin >= sleepGoalMin - 60 ? "warn" : "bad";
  const sleepLabel = sleepMin == null ? "Sin datos" : sleepMin >= sleepGoalMin ? "Bueno" : sleepMin >= sleepGoalMin - 60 ? "Adecuado" : "Corto";

  const deepMin = isNum(sleepDay?.deepMin) && sleepDay.deepMin > 0 ? Math.round(sleepDay.deepMin) : 0;
  const remMin = isNum(sleepDay?.remMin) && sleepDay.remMin > 0 ? Math.round(sleepDay.remMin) : 0;
  const lightMin = isNum(sleepDay?.lightMin) && sleepDay.lightMin > 0 ? Math.round(sleepDay.lightMin) : 0;
  const awakeMin = isNum(sleepDay?.awakeMin) && sleepDay.awakeMin > 0 ? Math.round(sleepDay.awakeMin) : 0;
  const stageTotal = deepMin + remMin + lightMin + awakeMin;
  const hasStages = (deepMin + remMin + lightMin) > 0;
  const stages = [
    { key: "deep", label: "Profundo", min: deepMin, color: "var(--stage-deep)" },
    { key: "rem", label: "REM", min: remMin, color: "var(--sleep)" },
    { key: "light", label: "Ligero", min: lightMin, color: "var(--stage-light)" },
    { key: "awake", label: "Despierto", min: awakeMin, color: "var(--stage-awake)" },
  ];

  const sleep7 = useMemo(() => {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const k = shiftKey(refDate, -i);
      const d = fromKey(k);
      const min = isNum(sleep?.[k]?.min) && sleep[k].min > 0 ? sleep[k].min : 0;
      out.push({
        date: k,
        day: DAYS[(d.getDay() + 6) % 7],
        label: fmtShort(k),
        hours: +(min / 60).toFixed(2),
        min,
      });
    }
    return out;
  }, [sleep, refDate]);
  const hasSleep7 = sleep7.some((x) => x.min > 0);

  const hrvSeries = useMemo(() => seriesOf(vitals, "hrv"), [vitals]);
  const rhrSeries = useMemo(() => seriesOf(vitals, "rhr"), [vitals]);
  const hrvCard = useMemo(() => trendCard(hrvSeries, refDate), [hrvSeries, refDate]);
  const rhrCard = useMemo(() => trendCard(rhrSeries, refDate), [rhrSeries, refDate]);

  const dualData = useMemo(() => {
    const out = [];
    for (let i = 29; i >= 0; i--) {
      const k = shiftKey(refDate, -i);
      out.push({
        date: k,
        label: fmtShort(k),
        hrv: isNum(hrvSeries[k]) ? Math.round(hrvSeries[k]) : null,
        rhr: isNum(rhrSeries[k]) ? Math.round(rhrSeries[k]) : null,
      });
    }
    return out;
  }, [hrvSeries, rhrSeries, refDate]);
  const hasDual = dualData.some((d) => d.hrv != null || d.rhr != null);

  const prefs = bevelHistory?.prefs || {};
  const stress = useMemo(
    () => dailyStress(vitals?.[refDate], {
      age: prefs.age ?? null,
      maxHr: prefs.maxHr ?? null,
      hrvRange: hrvCard.range || null,
    }),
    [vitals, refDate, prefs.age, prefs.maxHr, hrvCard.range],
  );
  const stressSeries = useMemo(() => {
    const out = {};
    for (const [k, vDay] of Object.entries(vitals || {})) {
      if (!vDay || typeof vDay !== "object") continue;
      const hrvDay = trendCard(hrvSeries, k);
      const res = dailyStress(vDay, {
        age: prefs.age ?? null,
        maxHr: prefs.maxHr ?? null,
        hrvRange: hrvDay.range,
      });
      if (isNum(res.score)) out[k] = res.score;
    }
    return out;
  }, [vitals, hrvSeries, prefs.age, prefs.maxHr]);
  const stressTrend = useMemo(() => trendCard(stressSeries, refDate), [stressSeries, refDate]);

  const rhrVal = isNum(rhrCard.value) ? Math.round(rhrCard.value) : null;
  const rhrBase = rhrCard.range ? Math.round((rhrCard.range.low + rhrCard.range.high) / 2) : null;
  const rhrPill = trendPill(rhrCard.status, "lowerGood");

  const stressMeta = STRESS_BADGE[stress.level] || STRESS_BADGE.missing;
  const hasStress = isNum(stress.score);

  const loggedNights = sleep7.filter((x) => x.min > 0);
  const sleepAvgH = loggedNights.length ? loggedNights.reduce((s, x) => s + x.min, 0) / loggedNights.length / 60 : null;
  // Cuadros del celular: si aún no llega la lectura del día, muestran la última con su fecha.
  const lastSleep = lastReading({ ...seriesOf(sleep, "min"), ...(sleepMin != null ? { [refDate]: sleepMin } : {}) }, refDate);
  const lastHrv = lastReading(hrvSeries, refDate);
  const lastRhr = lastReading(rhrSeries, refDate);
  const lastStress = lastReading(stressSeries, refDate);

  return (
    <>
      <div className="bento-grid flat-m">
        <Expandable kind="tile" title={lastSleep?.label ? "Último sueño" : "Sueño de anoche"} value={lastSleep ? (lastSleep.value / 60).toFixed(1) : "—"} unit={lastSleep ? "h" : null} stale={lastSleep?.label} onOpen={onOpenSleepSheet} visual={<TileBar pct={((lastSleep?.value || 0) / sleepGoalMin) * 100} color="var(--sleep)" />}>
{/* 1. Sueño de anoche (c2) */}
        <div className="c2 min-w-0">
          <Card
            as={onOpenSleepSheet ? "button" : "section"}
            type={onOpenSleepSheet ? "button" : undefined}
            onClick={onOpenSleepSheet || undefined}
            className="h-full w-full min-w-0 text-left transition active:scale-[0.99]"
            source="Google Health"
          >
            <CardHeader
              title="Sueño de anoche"
              right={<Chip tone={sleepTone}>{sleepLabel}</Chip>}
            />
            <div className="flex items-baseline gap-1.5">
              <span className="big text-[40px] text-fg">{sleepHoursText}</span>
              {sleepMin != null && <span className="text-[15px] font-medium text-muted">h</span>}
              {sleepMin != null && (
                <span className="ml-auto text-xs text-muted">{fmtSleep(sleepMin)}</span>
              )}
            </div>
            {sleepMin == null ? (
              <p className="mt-3 text-sm text-muted">Sincroniza Fitbit para ver la duración y fases de tu sueño.</p>
            ) : hasStages ? (
              <div className="mt-4 space-y-2.5">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                  {stages.map((st) => st.min > 0 && (
                    <div
                      key={st.key}
                      style={{ flexGrow: st.min, background: st.color }}
                      title={`${st.label}: ${st.min} min`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  {stages.map((st) => (
                    <span key={st.key} className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-[3px]" style={{ background: st.color }} aria-hidden="true" />
                      <span>{st.label} {st.min > 0 ? `${st.min}m` : "0m"}</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-1.5">
                <div className="h-3 w-full overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-sleep"
                    style={{ width: `${Math.min(100, Math.round((sleepMin / sleepGoalMin) * 100))}%` }}
                  />
                </div>
                <p className="text-xs text-muted">Meta {fmtSleep(sleepGoalMin)} · sin desglose de fases para esta noche.</p>
              </div>
            )}
          </Card>
        </div>
</Expandable>
<Expandable kind="tile" title="Sueño, 7 noches" value={sleepAvgH != null ? sleepAvgH.toFixed(1) : "—"} unit={sleepAvgH != null ? "h prom." : null} visual={<TileColumns items={sleep7.map((x) => ({ key: x.date, pct: Math.min(100, (x.hours / Math.max(9, sleepGoalH)) * 100), color: x.min ? "var(--sleep)" : "var(--fill)" }))} />}>
{/* 2. Sueño, 7 noches (c2) */}
        <div className="c2 min-w-0">
          <Card className="h-full min-w-0" source="Google Health">
            <CardHeader
              title="Sueño, 7 noches"
              right={<Chip>Meta {fmtSleep(sleepGoalMin)}</Chip>}
            />
            {hasSleep7 ? (
              <div className="h-[150px] min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={sleep7} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="day" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} />
                    <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={[0, (max) => Math.max(9, Math.ceil(max + 1))]} tickFormatter={(v) => `${v}h`} />
                    <ReferenceLine y={sleepGoalH} stroke="var(--faint)" strokeDasharray="3 3" />
                    <Tooltip
                      {...CHART_TOOLTIP}
                      formatter={(_v, _n, item) => [item?.payload?.min ? fmtSleep(item.payload.min) : "Sin registro", "Sueño"]}
                      labelFormatter={(_lbl, payload) => payload?.[0]?.payload?.label || ""}
                    />
                    <Bar isAnimationActive={false} dataKey="hours" name="Sueño" fill="var(--sleep)" radius={[6, 6, 3, 3]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-8 text-sm text-muted">Aún no hay noches registradas en los últimos 7 días.</p>
            )}
          </Card>
        </div>
</Expandable>
<Expandable kind="tile" title="VFC" value={lastHrv ? Math.round(lastHrv.value) : "—"} unit={lastHrv ? "ms" : null} stale={lastHrv?.label} visual={<TileSpark values={dualData.slice(-14).map((x) => x.hrv)} color="var(--hrv)" />}>
{/* 3. VFC y FC en reposo (c2) */}
        <div className="c2 min-w-0">
          <Card className="h-full min-w-0" source="Google Health">
            <CardHeader title="VFC y FC en reposo" right={<Chip>30 días</Chip>} />
            {hasDual ? (
              <div className="h-[164px] min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart data={dualData} margin={{ top: 8, right: 0, left: -22, bottom: 0 }}>
                    <CartesianGrid {...CHART_GRID_PROPS} />
                    <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
                    <YAxis yAxisId="hrv" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                    <YAxis yAxisId="rhr" orientation="right" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={["auto", "auto"]} width={30} />
                    <Tooltip
                      {...CHART_TOOLTIP}
                      cursor={{ stroke: "var(--line)" }}
                      formatter={(v, name) => (v != null ? [name === "VFC" ? `${v} ms` : `${v} lpm`, name] : ["—", name])}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                    <Line isAnimationActive={false} yAxisId="hrv" type="monotone" dataKey="hrv" name="VFC" stroke="var(--hrv)" strokeWidth={2.2} dot={false} connectNulls />
                    <Line isAnimationActive={false} yAxisId="rhr" type="monotone" dataKey="rhr" name="FC reposo" stroke="var(--hr)" strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-8 text-sm text-muted">Sin lecturas de VFC ni FC en reposo en los últimos 30 días.</p>
            )}
          </Card>
        </div>
</Expandable>
<Expandable kind="tile" title="FC en reposo" value={lastRhr ? Math.round(lastRhr.value) : "—"} unit={lastRhr ? "lpm" : null} stale={lastRhr?.label} onOpen={() => setOpenDetail({ metric: RHR_METRIC, card: rhrCard })} visual={<TileSpark values={dualData.slice(-14).map((x) => x.rhr)} color="var(--hr)" />}>
{/* 4. FC en reposo (1 col) */}
        <div className="min-w-0">
          <Card
            as="button"
            type="button"
            onClick={() => setOpenDetail({ metric: RHR_METRIC, card: rhrCard })}
            className="h-full w-full min-w-0 text-left transition active:scale-[0.99]"
            source="Google Health"
          >
            <CardHeader
              title="FC en reposo"
              right={<Chip tone={rhrPill.tone === "plain" ? "muted" : rhrPill.tone}>{rhrBase != null ? `Base ${rhrBase}` : rhrPill.text}</Chip>}
            />
            <div className="flex items-baseline gap-1">
              <span className="big text-[38px] text-fg">{rhrVal != null ? rhrVal : "—"}</span>
              {rhrVal != null && <span className="text-sm font-medium text-muted">lpm</span>}
            </div>
            <div className="mt-3 space-y-2.5">
              <MiniSparkline spark={rhrCard.spark} range={rhrCard.range} stroke="var(--hr)" height={48} ariaLabel="Tendencia FC en reposo 30 días" />
              <RangeMiniBar value={rhrCard.value} range={rhrCard.range} status={rhrCard.status} polarity="lowerGood" />
              <div className="truncate font-mono text-[11px] text-muted tabular-nums">
                {rhrCard.range ? RHR_METRIC.fmtRange(rhrCard.range) : "Sin línea base"}
              </div>
            </div>
          </Card>
        </div>
</Expandable>
<Expandable kind="tile" title="Estrés" value={lastStress ? lastStress.value : "—"} unit={lastStress && !lastStress.label ? "de 100" : null} stale={lastStress?.label} onOpen={() => setOpenDetail({ metric: STRESS_METRIC, card: stressTrend })} visual={<TileBar pct={lastStress?.value || 0} color="var(--strain)" />}>
{/* 5. Estrés diario (1 col) */}
        <div className="min-w-0">
          <Card
            as="button"
            type="button"
            onClick={() => setOpenDetail({ metric: STRESS_METRIC, card: stressTrend })}
            className="h-full w-full min-w-0 text-left transition active:scale-[0.99]"
            source="Google Health + Shift"
          >
            <CardHeader
              title="Estrés diario"
              right={<StatusDot tone={stressMeta.tone === "plain" ? "muted" : stressMeta.tone}>{stressMeta.label}</StatusDot>}
            />
            <div className="flex items-baseline gap-1">
              <span className={`big text-[38px] ${hasStress ? stressMeta.textCls : "text-fg"}`}>{hasStress ? stress.score : "—"}</span>
              {hasStress && <span className="text-xs font-medium text-muted">/ 100</span>}
            </div>
            <div className="mt-3 space-y-2.5">
              <MiniSparkline spark={stressTrend.spark} range={stressTrend.range} stroke="rgb(var(--c-strain))" height={48} ariaLabel="Tendencia estrés 30 días" />
              <div className="relative flex h-2 w-full overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                <div className="h-full bg-good/30" style={{ width: "30%" }} />
                <div className="h-full border-x border-surface bg-accent/30" style={{ width: "30%" }} />
                <div className="h-full bg-warn/30" style={{ width: "40%" }} />
                {hasStress && (
                  <span
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-fg ring-2 ring-surface"
                    style={{ left: `${Math.max(3, Math.min(97, stress.score))}%` }}
                  />
                )}
              </div>
              <div className="truncate text-[11px] text-muted">
                {hasStress ? "Bandas <30 bajo · 30–60 medio · >60 alto" : "Requiere FC despierto y reposo."}
              </div>
            </div>
          </Card>
        </div>
</Expandable>
      </div>

      {openDetail && (
        <TrendDetailSheet
          metric={openDetail.metric}
          card={openDetail.card}
          selectedDate={refDate}
          todayKey={todayKey}
          windowDays={30}
          onClose={() => setOpenDetail(null)}
        />
      )}
    </>
  );
}
