import { useMemo, useState } from "react";
import { Flame, Dumbbell, HeartPulse } from "lucide-react";
import { trainingLoads, cardioFocus } from "../lib/metrics.js";
import { fitnessHeadline } from "../lib/headlines.js";
import { Card, CardHeader, CardSource, ScreenHeadline, StatusDot } from "./ui.jsx";
import { LOAD_STATUS_META, TrainingLoadSheet } from "./TrainingLoadSheet.jsx";
import { BodyFreshnessCard } from "./BodyFreshnessCard.jsx";

function semiPoint(cx, cy, r, frac) {
  const theta = Math.PI * (1 - frac);
  return {
    x: cx + r * Math.cos(theta),
    y: cy - r * Math.sin(theta),
  };
}

function semiArcPath(cx, cy, r, f1, f2) {
  const a = semiPoint(cx, cy, r, f1);
  const b = semiPoint(cx, cy, r, f2);
  return `M ${a.x.toFixed(2)},${a.y.toFixed(2)} A ${r},${r} 0 0,1 ${b.x.toFixed(2)},${b.y.toFixed(2)}`;
}

function SemiGaugeCard({ title, icon: Icon, load, onClick, source }) {
  const meta = LOAD_STATUS_META[load.status] || LOAD_STATUS_META.calibrating;
  const optMin = load.optimal?.min ?? 0;
  const optMax = load.optimal?.max ?? 0;
  const hasOpt = load.status !== "calibrating" && optMax > optMin;

  const scaleMax = Math.max(optMax / 0.72, (load.value || 0) * 1.1, 10);
  const fVal = Math.max(0, Math.min(1, (load.value || 0) / scaleMax));
  const fOptMin = Math.max(0, Math.min(1, optMin / scaleMax));
  const fOptMax = Math.max(fOptMin, Math.min(1, optMax / scaleMax));

  const cx = 70;
  const cy = 72;
  const r = 52;
  const marker = semiPoint(cx, cy, r, fVal);
  const optSub = load.status === "calibrating"
    ? "Calibrando (<14 d)"
    : `Óptimo ${optMin}–${optMax}`;

  return (
    <button
      type="button"
      onClick={onClick}
      className="card flex h-full w-full min-w-0 flex-col items-center justify-between p-4 text-center transition active:scale-[0.99]"
    >
      <div className="flex w-full items-center justify-between gap-1 text-sm font-medium text-muted">
        <span className="truncate">{title}</span>
        <Icon size={15} className={`shrink-0 ${meta.textCls}`} aria-hidden="true" />
      </div>

      <div className="relative mt-1.5 w-full max-w-[152px]">
        <svg viewBox="0 0 140 84" className="block w-full" aria-hidden="true">
          <path
            d={semiArcPath(cx, cy, r, 0, 1)}
            fill="none"
            stroke="var(--surface-2)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          {hasOpt && fOptMax - fOptMin > 0.005 && (
            <>
              <path
                d={semiArcPath(cx, cy, r, fOptMin, fOptMax)}
                fill="none"
                stroke="rgb(var(--c-good) / 0.28)"
                strokeWidth="10"
              />
              <path
                d={semiArcPath(cx, cy, r + 8, fOptMin, fOptMax)}
                fill="none"
                stroke="rgb(var(--c-good) / 0.85)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </>
          )}
          {fVal > 0.01 && (
            <path
              d={semiArcPath(cx, cy, r, 0, fVal)}
              fill="none"
              stroke={meta.stroke}
              strokeWidth="10"
              strokeLinecap="round"
            />
          )}
          {fVal > 0 && (
            <circle
              cx={marker.x}
              cy={marker.y}
              r="5"
              fill={meta.stroke}
              stroke="rgb(var(--c-surface))"
              strokeWidth="2"
            />
          )}
        </svg>

        <div className="absolute inset-x-0 bottom-0.5 flex flex-col items-center">
          <span className="num-big text-[34px] text-fg">
            {load.value}
          </span>
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        <div className="font-mono text-[11px] text-muted tabular-nums">{optSub}</div>
        <StatusDot tone={meta.tone === "plain" ? "muted" : meta.tone}>{meta.label}</StatusDot>
      </div>
      {source && <CardSource className="w-full justify-start">{source}</CardSource>}
    </button>
  );
}

/**
 * Sección Fitness dentro de Salud: Carga cardio, Carga muscular, Cardio Focus y Frescura muscular.
 */
export function FitnessSection({ bevelHistory, workouts, setLog, log, customExercises = [], soreness = {}, setSoreness = null, wp = null, routineVariants = {}, goTrain = null, selectedDate, todayKey }) {
  const [openLoad, setOpenLoad] = useState(null); // null | "cardio" | "muscular"

  const loads = useMemo(
    () => trainingLoads(bevelHistory, selectedDate),
    [bevelHistory, selectedDate],
  );
  const focus = useMemo(
    () => cardioFocus(workouts, selectedDate, { days: 30 }),
    [workouts, selectedDate],
  );

  const focusTotalMin = focus
    ? Math.round((focus.minutes.light || 0) + (focus.minutes.moderate || 0) + (focus.minutes.vigorous || 0) + (focus.minutes.peak || 0))
    : 0;

  const focusBuckets = focus
    ? [
        { key: "low", label: "Aeróbico bajo", pct: focus.focus.lowAerobic, min: Math.round((focus.minutes.light || 0) + (focus.minutes.moderate || 0)), barCls: "bg-cool", dotCls: "bg-cool", textCls: "text-cool" },
        { key: "high", label: "Aeróbico alto", pct: focus.focus.highAerobic, min: Math.round(focus.minutes.vigorous || 0), barCls: "bg-good", dotCls: "bg-good", textCls: "text-good" },
        { key: "ana", label: "Anaeróbico", pct: focus.focus.anaerobic, min: Math.round(focus.minutes.peak || 0), barCls: "bg-strain", dotCls: "bg-strain", textCls: "text-strain" },
      ]
    : [];

  const fitnessHead = useMemo(
    () => fitnessHeadline({ loads, bevelHistory, workouts, log, selectedDate }),
    [loads, bevelHistory, workouts, log, selectedDate],
  );

  return (
    <section className="space-y-4">
      <ScreenHeadline
        as="h2"
        eyebrow="Fitness · carga y sesiones"
        lead={fitnessHead.lead}
        accent={fitnessHead.accent}
        facts={fitnessHead.facts}
        emptyNote={fitnessHead.emptyNote}
      />

      <div className="bento-grid">
        <div className="min-w-0">
          <SemiGaugeCard
            title="Carga cardio"
            icon={Flame}
            load={loads.cardio}
            onClick={() => setOpenLoad("cardio")}
            source="Google Health"
          />
        </div>
        <div className="min-w-0">
          <SemiGaugeCard
            title="Carga muscular"
            icon={Dumbbell}
            load={loads.muscular}
            onClick={() => setOpenLoad("muscular")}
            source="Shift"
          />
        </div>

        {/* Tarjeta Cardio Focus */}
        <div className="c2 min-w-0">
          <Card className="h-full min-w-0" source="Google Health">
            <CardHeader
              title="Cardio Focus"
              right={focus ? <span className="text-xs font-medium text-faint">{focusTotalMin} min · últimos 30 d</span> : null}
            />
            {focus === null ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-medium text-muted">
                  <HeartPulse size={16} className="text-cool" aria-hidden="true" />
                  <span>Sin datos de pulso de los entrenos</span>
                </div>
                <p className="text-xs text-muted/80">
                  Cuando tus entrenos incluyan minutos por zona cardíaca, verás el reparto entre aeróbico bajo, alto y anaeróbico.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface2" aria-hidden="true">
                  {focusBuckets.map((b) => b.pct > 0 && (
                    <div
                      key={b.key}
                      className={b.barCls}
                      style={{ width: `${b.pct}%` }}
                      title={`${b.label}: ${b.pct}%`}
                    />
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {focusBuckets.map((b) => (
                    <div key={b.key} className="flex min-w-0 flex-col justify-between rounded-2xl border border-line bg-surface3 p-3">
                      <div className="flex items-start gap-1.5 text-[11px] leading-tight text-muted">
                        <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${b.dotCls}`} aria-hidden="true" />
                        <span>{b.label}</span>
                      </div>
                      <div className="mt-2">
                        <div className={`num-big text-[28px] ${b.textCls}`}>
                          {b.pct}%
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">{b.min} min</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted tabular-nums">
                  <span>Ligera: {Math.round(focus.minutes.light || 0)} min</span>
                  <span>Moderada: {Math.round(focus.minutes.moderate || 0)} min</span>
                  <span>Vigorosa: {Math.round(focus.minutes.vigorous || 0)} min</span>
                  <span>Pico: {Math.round(focus.minutes.peak || 0)} min</span>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Grupos musculares: mapa corporal con Hoy | Mañana y detalle */}
        <div className="c4 min-w-0">
          <BodyFreshnessCard
            mode="health"
            setLog={setLog}
            log={log}
            workouts={workouts}
            customExercises={customExercises}
            soreness={soreness}
            setSoreness={setSoreness}
            bevelHistory={bevelHistory}
            wp={wp}
            routineVariants={routineVariants}
            selectedDate={selectedDate}
            todayKey={todayKey}
            onPickRoutine={goTrain}
          />
        </div>
      </div>

      {openLoad && (
        <TrainingLoadSheet
          kind={openLoad}
          load={openLoad === "cardio" ? loads.cardio : loads.muscular}
          selectedDate={selectedDate}
          todayKey={todayKey}
          onClose={() => setOpenLoad(null)}
        />
      )}
    </section>
  );
}
