import { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Card, CardHeader, Chip, StatusDot } from "./ui.jsx";
import { MiniSparkline } from "./TrendSparkline.jsx";
import { MUSCLE_GROUPS } from "../lib/metrics.js";
import { weeklyStrengthProgress } from "../lib/weeklyProgress.js";

const STATUS = {
  low: { tone: "warn", label: "Por debajo", bar: "bg-warn" },
  ok: { tone: "good", label: "En meta", bar: "bg-good" },
  high: { tone: "cool", label: "Por encima", bar: "bg-cool" },
};

const fmtDelta = (n, unit = "") => (n == null || n === 0 ? null : `${n > 0 ? "+" : "−"}${Math.abs(n)}${unit}`);
const fmtKg = (n) => `${Math.round(n).toLocaleString("es")} kg`;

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

/** Tarjeta bento: 1RM estimado de levantamientos clave (c2). */
export function WeeklyE1rmCard({ progress, bodyKg = null }) {
  const lifts = Array.isArray(progress?.lifts) ? progress.lifts : [];
  const liftsWithData = lifts.filter((l) => l.last != null);
  const best = liftsWithData
    .filter((l) => typeof l.change === "number" && Number.isFinite(l.change))
    .sort((a, b) => b.change - a.change)[0] || null;
  const pill = best && best.change !== 0
    ? <Chip tone={best.change > 0 ? "good" : "warn"}>{fmtDelta(Math.round(best.change), " kg")}</Chip>
    : <Chip tone="muted">6 semanas</Chip>;

  return (
    <Card className="h-full min-w-0" source="Shift">
      <CardHeader title="1RM estimado · 6 semanas" right={pill} />
      {liftsWithData.length === 0 ? (
        <p className="py-2 text-sm text-muted">Aparece cuando registres reps y carga en los levantamientos clave.</p>
      ) : (
        <ul className="space-y-2.5">
          {liftsWithData.map((l) => (
            <li key={l.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-sm">{l.label}</span>
              <span className="w-16 shrink-0">
                <MiniSparkline spark={l.points.map((value) => ({ value }))} stroke="var(--str)" height={22} ariaLabel={`Tendencia de ${l.label}`} />
              </span>
              <span className="w-14 shrink-0 text-right font-mono text-sm tabular-nums">{Math.round(l.last)} kg</span>
              <span className={`w-10 shrink-0 text-right font-mono text-[12px] tabular-nums ${l.change > 0 ? "text-good" : l.change < 0 ? "text-warn" : "text-faint"}`}>
                {fmtDelta(l.change == null ? null : Math.round(l.change)) || "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {bodyKg ? (
        <p className="mt-3 text-[11px] text-faint">Dominadas y fondos usan tu peso ({bodyKg} kg) + el lastre del cinturón.</p>
      ) : null}
    </Card>
  );
}

/** Tarjeta bento: Volumen semanal (6 semanas) en kg × reps y series duras (c2). */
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
      <div className="mt-4" aria-label="Volumen de las últimas 6 semanas">
        <div className="flex h-24 items-end gap-2">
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
        <div className="mt-1.5 flex gap-2">
          {weeks.map((w, i) => (
            <span key={w.mk} className={`flex-1 text-center font-mono text-[11px] tabular-nums ${i === weeks.length - 1 ? "font-semibold text-str" : "text-faint"}`}>
              {w.hardSets}
            </span>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-faint">Barras: volumen (kg × reps) · número: series duras por semana</div>
      </div>
    </Card>
  );
}

/**
 * Contenedor compatible que agrupa progreso semanal, 1RM estimado y volumen en la rejilla bento.
 */
export function WeeklyProgressCard({ setLog, customExercises, bodyKg, today }) {
  const p = useMemo(
    () => weeklyStrengthProgress(setLog, { today, weeks: 6, customExercises, bodyKg }),
    [setLog, today, customExercises, bodyKg],
  );
  return (
    <div className="bento-grid">
      <div className="c2 r2 min-w-0"><WeeklySetsCard progress={p} /></div>
      <div className="c2 min-w-0"><WeeklyE1rmCard progress={p} bodyKg={bodyKg} /></div>
      <div className="c2 min-w-0"><WeeklyVolumeCard progress={p} /></div>
    </div>
  );
}
