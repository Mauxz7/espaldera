import { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Card, CardHeader, Chip, StatusDot, CHART_AXIS_TICK, CHART_AXIS_LINE, CHART_GRID_PROPS } from "./ui.jsx";
import { MUSCLE_GROUPS } from "../lib/metrics.js";
import { weeklyStrengthProgress, normalizeE1rmSeries } from "../lib/weeklyProgress.js";

const STATUS = {
  low: { tone: "warn", label: "Por debajo", bar: "bg-warn" },
  ok: { tone: "good", label: "En meta", bar: "bg-good" },
  high: { tone: "cool", label: "Por encima", bar: "bg-cool" },
};

const fmtKg = (n) => `${Math.round(n).toLocaleString("es")} kg`;
const fmtPct = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "0 %";
  return `${n > 0 ? "+" : "−"}${Math.abs(n)} %`;
};

/** Barra de series semanales con la franja de la meta (min–max) marcada. */
function SetsBar({ sets, min, max, status }) {
  const scale = Math.max(max * 1.25, sets, 1);
  const pct = (v) => `${Math.min(100, (v / scale) * 100)}%`;
  return (
    <div className="relative h-2 w-full rounded-full bg-surface2" aria-hidden="true">
      <span className="absolute inset-y-0 rounded-full bg-line" style={{ left: pct(min), width: `calc(${pct(max)} - ${pct(min)})` }} />
      <span className={`absolute inset-y-0 left-0 rounded-full ${STATUS[status].bar}`} style={{ width: pct(sets) }} />
    </div>
  );
}

/** Tarjeta bento: Progreso semanal de series por grupo muscular (c2 r2). */
export function WeeklySetsCard({ progress }) {
  const [showAll, setShowAll] = useState(false);
  const current = progress?.current || { hardSets: 0, tonnageKg: 0 };
  const previous = progress?.previous || null;
  const groups = Array.isArray(progress?.groups) ? progress.groups : [];
  const inTarget = groups.filter((g) => g.status === "ok").length;
  const shownGroups = showAll ? groups : groups.slice(0, 6);
  const prevLine = previous && previous.hardSets
    ? `Semana pasada: ${previous.hardSets} series · ${fmtKg(previous.tonnageKg)}`
    : null;

  return (
    <Card className="h-full min-w-0" source="Shift">
      <CardHeader
        title="Progreso semanal · lunes a domingo"
        right={<Chip tone={inTarget > 0 ? "good" : "plain"}>{inTarget} de {groups.length} en meta</Chip>}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="big text-[36px] text-fg">
            {current.hardSets ? current.hardSets : "0"}
            <small className="ml-1 text-[15px] font-medium tracking-normal text-muted">
              {current.hardSets === 1 ? "serie esta semana" : "series esta semana"}
            </small>
          </div>
          {prevLine && <p className="mt-1 text-xs text-faint">{prevLine}</p>}
        </div>
        <TrendingUp size={18} className="mt-1 shrink-0 text-str" aria-hidden="true" />
      </div>

      <div className="mt-4 space-y-2.5">
        {shownGroups.map((g) => (
          <div key={g.group}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{MUSCLE_GROUPS[g.group] || g.group}</span>
              <span className="flex items-baseline gap-2">
                {g.prev ? <span className="text-[11px] text-faint">ant. <span className="font-mono tabular-nums">{g.prev}</span></span> : null}
                <span className="font-mono tabular-nums">{g.sets}</span>
                <span className="text-[12px] text-faint">/ {g.min}–{g.max}</span>
              </span>
            </div>
            <SetsBar sets={g.sets} min={g.min} max={g.max} status={g.status} />
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap gap-x-2.5 gap-y-1">
          <StatusDot tone="good">En meta</StatusDot>
          <StatusDot tone="warn">Faltan series</StatusDot>
        </span>
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[13px] font-medium text-accent">
          {showAll ? "Ver menos" : "Pierna y core"}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-faint">Las series indirectas cuentan a medias (un remo suma 0,5 a bíceps).</p>
    </Card>
  );
}

function E1rmTooltip({ active, payload, activeLifts }) {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const liftMap = new Map(activeLifts.map((l) => [l.id, l]));
  return (
    <div
      className="rounded-[10px] border px-3 py-2 text-xs shadow-lg"
      style={{ background: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--fg)" }}
    >
      <div className="mb-1 font-semibold text-muted">{row.label} · {row.weekShort}</div>
      <div className="space-y-1">
        {payload.map((entry) => {
          const lift = liftMap.get(entry.dataKey);
          if (!lift) return null;
          const rawKg = row[`${lift.id}_kg`];
          const norm = row[lift.id];
          if (rawKg == null) return null;
          const delta = norm != null ? Math.round(norm - 100) : null;
          return (
            <div key={lift.id} className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-fg/90">
                <span className="h-2 w-2 rounded-full" style={{ background: lift.color }} aria-hidden="true" />
                <span>{lift.label}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-fg">
                {rawKg.toFixed(1).replace(".", ",")} kg
                {delta != null && (
                  <span className={`ml-1.5 text-[11px] ${delta > 0 ? "text-good" : delta < 0 ? "text-warn" : "text-muted"}`}>
                    ({fmtPct(delta)})
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Tarjeta bento grande: Fuerza · 1RM estimado normalizado (8 semanas, c4). */
export function WeeklyE1rmCard({ progress, bodyKg = null }) {
  const norm = useMemo(() => normalizeE1rmSeries(progress), [progress]);
  const { activeLifts, bestLift, rows, yDomain, weekCount } = norm;
  const pill = bestLift
    ? (
      <Chip tone={bestLift.pctChange > 0 ? "good" : bestLift.pctChange < 0 ? "warn" : "plain"}>
        {fmtPct(bestLift.pctChange)} en {weekCount} semanas
      </Chip>
    )
    : <Chip tone="muted">{weekCount} semanas</Chip>;

  return (
    <Card className="h-full min-w-0" source="Shift · reps y carga (Epley)">
      <div className="space-y-4">
        <CardHeader title={`Fuerza · 1RM estimado (${weekCount} semanas)`} className="!mb-0" right={pill} />
        {activeLifts.length === 0 ? (
          <p className="py-2 text-sm text-muted">Aparece cuando registres reps y carga en los levantamientos clave.</p>
        ) : (
          <>
            <div className="h-56 min-w-0" aria-label={`1RM estimado normalizado de las últimas ${weekCount} semanas`}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={rows} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="weekShort" tick={CHART_AXIS_TICK} axisLine={CHART_AXIS_LINE} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} domain={yDomain} width={44} tickFormatter={(v) => `${Math.round(v)}%`} />
                  <ReferenceLine y={100} stroke="var(--faint)" strokeDasharray="3 3" />
                  <Tooltip content={<E1rmTooltip activeLifts={activeLifts} />} cursor={{ stroke: "var(--line)" }} />
                  {activeLifts.map((l) => (
                    <Line
                      key={l.id}
                      isAnimationActive={false}
                      type="monotone"
                      dataKey={l.id}
                      name={l.label}
                      stroke={l.color}
                      strokeWidth={2.3}
                      dot={{ r: 3, fill: l.color, stroke: "var(--surface)", strokeWidth: 1.5 }}
                      activeDot={{ r: 5, fill: l.color }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {activeLifts.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface3 px-3 py-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} aria-hidden="true" />
                    <span className="truncate font-medium text-fg">{l.label}</span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    <span className="font-semibold text-fg">{l.last != null ? `${Math.round(l.last)} kg` : "—"}</span>
                    <span className={`ml-1.5 ${l.pctChange > 0 ? "text-good" : l.pctChange < 0 ? "text-warn" : "text-faint"}`}>
                      {fmtPct(l.pctChange)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="space-y-1 text-[11px] text-faint">
          <p>Cada línea se normaliza a su primer valor (100 %); al tocar un punto ves el 1RM real en kg.</p>
          {bodyKg ? (
            <p>Dominadas y fondos usan tu peso ({bodyKg} kg) + el lastre del cinturón.</p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** Tarjeta bento: Volumen semanal (en kg × reps y series duras, c2). */
export function WeeklyVolumeCard({ progress }) {
  const weeks = Array.isArray(progress?.weeks) ? progress.weeks : [];
  const current = progress?.current || { hardSets: 0, tonnageKg: 0 };
  const max = Math.max(...weeks.map((x) => x.tonnageKg), 1);

  return (
    <Card className="h-full min-w-0" source="Shift">
      <CardHeader
        title="Volumen semanal"
        right={<Chip tone="str">{current.hardSets} {current.hardSets === 1 ? "serie" : "series"}</Chip>}
      />
      <div className="big text-[36px] text-fg">
        {Math.round(current.tonnageKg).toLocaleString("es")}
        <small className="ml-1 text-[15px] font-medium tracking-normal text-muted">kg</small>
      </div>
      <div className="mt-4" aria-label={`Volumen de las últimas ${weeks.length} semanas`}>
        <div className="flex h-24 items-end gap-1.5 sm:gap-2">
          {weeks.map((w, i) => {
            const isCur = i === weeks.length - 1;
            const hPct = w.tonnageKg > 0 ? Math.max(10, Math.round((w.tonnageKg / max) * 100)) : 5;
            return (
              <div
                key={w.mk}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                title={`${w.mk}: ${w.hardSets} series · ${fmtKg(w.tonnageKg)}`}
              >
                <span
                  className={`w-full rounded-t-md rounded-b-[3px] ${isCur ? "bg-str" : "bg-str/35"}`}
                  style={{ height: `${hPct}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1.5 sm:gap-2">
          {weeks.map((w, i) => (
            <span key={w.mk} className={`flex-1 text-center font-mono text-[10px] sm:text-[11px] tabular-nums ${i === weeks.length - 1 ? "font-semibold text-str" : "text-faint"}`}>
              {w.hardSets}
            </span>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-faint">Últimas {weeks.length} semanas · barras: volumen (kg × reps) · número: series duras</div>
      </div>
    </Card>
  );
}

/**
 * Contenedor compatible que agrupa progreso semanal, volumen y 1RM estimado en la rejilla bento.
 */
export function WeeklyProgressCard({ setLog, customExercises, bodyKg, today }) {
  const p = useMemo(
    () => weeklyStrengthProgress(setLog, { today, weeks: 8, customExercises, bodyKg }),
    [setLog, today, customExercises, bodyKg],
  );
  return (
    <div className="bento-grid">
      <div className="c2 min-w-0"><WeeklySetsCard progress={p} /></div>
      <div className="c2 min-w-0"><WeeklyVolumeCard progress={p} /></div>
      <div className="c4 min-w-0"><WeeklyE1rmCard progress={p} bodyKg={bodyKg} /></div>
    </div>
  );
}
