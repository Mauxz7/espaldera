import { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { Card, StatusDot } from "./ui.jsx";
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
    <div className="relative h-2 w-full rounded-full bg-white/[0.07]" aria-hidden="true">
      <span className="absolute inset-y-0 rounded-full bg-white/[0.12]" style={{ left: pct(min), width: `calc(${pct(max)} - ${pct(min)})` }} />
      <span className={`absolute inset-y-0 left-0 rounded-full ${STATUS[status].bar}`} style={{ width: pct(sets) }} />
    </div>
  );
}

/**
 * Progreso semanal del programa 2027: series por músculo frente a 15–20 (pierna 8–12),
 * volumen total y 1RM estimado de los levantamientos clave, semana contra semana.
 */
export function WeeklyProgressCard({ setLog, customExercises, bodyKg, today }) {
  const [showAll, setShowAll] = useState(false);
  const p = useMemo(
    () => weeklyStrengthProgress(setLog, { today, weeks: 6, customExercises, bodyKg }),
    [setLog, today, customExercises, bodyKg],
  );
  const { current, previous, groups, lifts, weeks } = p;
  const inTarget = groups.filter((g) => g.status === "ok").length;
  const shownGroups = showAll ? groups : groups.slice(0, 6);
  // A mitad de semana la resta contra una semana completa siempre sale negativa: la semana pasada se muestra como referencia.
  const prevLine = previous && previous.hardSets ? `Semana pasada: ${previous.hardSets} series · ${fmtKg(previous.tonnageKg)}` : null;
  const liftsWithData = lifts.filter((l) => l.last != null);

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-muted">Progreso semanal · lunes a domingo</div>
          <h2 className="mt-0.5 text-xl font-bold tracking-tight">
            {current.hardSets ? `${current.hardSets} series esta semana` : "Sin series esta semana"}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {inTarget} de {groups.length} músculos en meta · {fmtKg(current.tonnageKg)} de volumen
          </p>
          {prevLine && <p className="mt-0.5 text-[12px] text-faint">{prevLine}</p>}
        </div>
        <TrendingUp size={20} className="mt-1 shrink-0 text-accent" aria-hidden="true" />
      </div>

      <div className="mt-3" aria-label="Volumen de las últimas 6 semanas">
        <div className="flex items-end gap-1.5">
          {weeks.map((w, i) => {
            const max = Math.max(...weeks.map((x) => x.tonnageKg), 1);
            const isCur = i === weeks.length - 1;
            return (
              <div key={w.mk} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${w.mk}: ${w.hardSets} series · ${fmtKg(w.tonnageKg)}`}>
                <div className="flex h-12 w-full items-end">
                  <span className={`w-full rounded-md ${isCur ? "bg-accent" : "bg-white/[0.16]"}`} style={{ height: `${Math.max(4, (w.tonnageKg / max) * 100)}%` }} />
                </div>
                <span className={`font-mono text-[10px] tabular-nums ${isCur ? "text-accent" : "text-faint"}`}>{w.hardSets}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-0.5 text-[11px] text-faint">Barras: volumen (kg × reps) · número: series duras por semana</div>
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
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          <StatusDot tone="good">En meta</StatusDot>
          <StatusDot tone="warn">Faltan series</StatusDot>
        </span>
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[13px] font-medium text-accent">
          {showAll ? "Ver menos" : "Pierna y core"}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-faint">Las series indirectas cuentan a medias (un remo suma 0,5 a bíceps).</p>

      <div className="mt-4 border-t border-white/[0.07] pt-3">
        <div className="mb-2 text-[13px] font-medium text-muted">1RM estimado · 6 semanas</div>
        {liftsWithData.length === 0 ? (
          <p className="text-sm text-muted">Aparece cuando registres reps y carga en los levantamientos clave.</p>
        ) : (
          <ul className="space-y-2">
            {liftsWithData.map((l) => (
              <li key={l.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate text-sm">{l.label}</span>
                <span className="w-14 shrink-0">
                  <MiniSparkline spark={l.points.map((value) => ({ value }))} height={22} ariaLabel={`Tendencia de ${l.label}`} />
                </span>
                <span className="w-14 shrink-0 text-right font-mono text-sm tabular-nums">{Math.round(l.last)} kg</span>
                <span className={`w-9 shrink-0 text-right font-mono text-[12px] tabular-nums ${l.change > 0 ? "text-good" : l.change < 0 ? "text-warn" : "text-faint"}`}>
                  {fmtDelta(l.change == null ? null : Math.round(l.change)) || "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {bodyKg ? (
          <p className="mt-2 text-[11px] text-faint">Dominadas y fondos usan tu peso ({bodyKg} kg) + el lastre del cinturón.</p>
        ) : null}
      </div>
    </Card>
  );
}
