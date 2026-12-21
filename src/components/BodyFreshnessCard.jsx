import { useMemo, useState } from "react";
import { ChevronRight, ShieldAlert, CalendarClock } from "lucide-react";
import {
  muscleGroups,
  recommendTraining,
  projectMuscleFreshness,
  effectiveWeekDone,
  hasFreeWorkout,
  FRESH_STATUS,
} from "../lib/metrics.js";
import { MAIN, TAG } from "../lib/planner.js";
import { dkey, fromKey, addDays, fmtShort } from "../lib/dates.js";
import { routineById } from "../data/program.js";
import { Card, CardHeader, StatusDot } from "./ui.jsx";
import { BodyMap, TONE_RGB } from "./BodyMap.jsx";
import { MuscleGroupsSheet } from "./MuscleGroupsSheet.jsx";

const STATUS_TEXT_CLS = {
  recovered: "text-good",
  fatigued: "text-accent",
  depleted: "text-warn",
};

function describePlannedToday(rid, plannedFitbit, routineVariants) {
  if (plannedFitbit && (plannedFitbit.label || plannedFitbit.exerciseType)) {
    return `${plannedFitbit.label || "Deporte"} (Fitbit)`;
  }
  if (rid) {
    const r = routineById(rid, 1, routineVariants?.[rid]);
    return `${r.short} · ${r.name}`;
  }
  return null;
}

/**
 * Widget compartido de frescura muscular (Inicio y Salud) con vista Hoy | Mañana,
 * simulación opcional de lo planeado hoy y «Buenas opciones mañana».
 */
export function BodyFreshnessCard({
  mode = "home",
  setLog,
  log,
  workouts,
  customExercises = [],
  soreness = {},
  setSoreness = null,
  bevelHistory = null,
  wp = null,
  routineVariants = {},
  selectedDate = null,
  todayKey = null,
  onPickRoutine = null,
}) {
  const today = todayKey || dkey();
  const activeDate = selectedDate || today;
  const canProject = activeDate === today;
  const tomorrowKey = useMemo(() => dkey(addDays(fromKey(today), 1)), [today]);

  const [horizon, setHorizon] = useState("today"); // "today" | "tomorrow"
  const [bodySide, setBodySide] = useState("front"); // "front" | "back" (solo mode === "home")
  const [assumePlannedToday, setAssumePlannedToday] = useState(false);
  const [openMuscles, setOpenMuscles] = useState(false);

  const effectiveHorizon = canProject ? horizon : "today";

  const planCtx = useMemo(() => {
    const todayInfo = wp?.info ? wp.info(activeDate) : null;
    const tomorrowInfo = canProject && wp?.info ? wp.info(tomorrowKey) : null;
    const keys = Array.isArray(wp?.keys) ? wp.keys : [];
    const activeIdx = keys.indexOf(activeDate);
    const fromFitbitToday = activeIdx >= 0 ? (wp?.fromFitbit?.[activeIdx] || null) : null;
    const doneToday = log?.[activeDate]?.r || fromFitbitToday || (hasFreeWorkout(setLog, activeDate) ? "free" : null);

    const priorCodes = keys
      .map((k, idx) => (k < activeDate ? (log?.[k]?.r || wp?.fromFitbit?.[idx] || null) : null))
      .filter((c) => c && MAIN.includes(c));

    const plannedTodayRid = !doneToday ? (todayInfo?.rid || null) : null;
    const plannedTodayFitbit = !doneToday ? (todayInfo?.plannedFitbit || null) : null;
    const todayMain = doneToday && MAIN.includes(doneToday) ? doneToday : null;

    const isNewWeekTomorrow = fromKey(tomorrowKey).getDay() === 1;
    const tomorrowDoneCodes = isNewWeekTomorrow
      ? []
      : [...priorCodes, ...(todayMain ? [todayMain] : [])];

    const todayTargets = wp?.targets || null;
    const tomorrowTargets = isNewWeekTomorrow ? (wp?.defaultTargets || wp?.targets || null) : todayTargets;

    return {
      doneToday,
      priorCodes,
      todayTargets,
      plannedTodayRid,
      plannedTodayFitbit,
      plannedTomorrowRid: tomorrowInfo?.rid || null,
      plannedTomorrowFitbit: tomorrowInfo?.plannedFitbit || null,
      tomorrowDoneCodes,
      tomorrowTargets,
    };
  }, [wp, activeDate, tomorrowKey, canProject, log, setLog]);

  const todayMuscles = useMemo(
    () => muscleGroups(setLog, activeDate, { log, workouts, customExercises, soreness }),
    [setLog, activeDate, log, workouts, customExercises, soreness],
  );

  const recDay = bevelHistory?.byDate?.[activeDate]?.recovery;
  const recoveryScore = recDay && recDay.mode !== "missing" && typeof recDay.score === "number" ? recDay.score : null;

  const todayRec = useMemo(
    () => recommendTraining({
      groups: todayMuscles.groups,
      recovery: recoveryScore,
      plannedRid: planCtx.plannedTodayRid,
      doneToday: planCtx.doneToday,
      weekDone: effectiveWeekDone({ doneCodes: planCtx.priorCodes, targets: planCtx.todayTargets }),
      routineVariants,
      setLog,
      today: activeDate,
      workouts,
    }),
    [todayMuscles.groups, recoveryScore, planCtx.plannedTodayRid, planCtx.doneToday, planCtx.priorCodes, planCtx.todayTargets, routineVariants, setLog, activeDate, workouts],
  );

  const projection = useMemo(() => {
    if (!canProject) return null;
    return projectMuscleFreshness(setLog, today, {
      log,
      workouts,
      customExercises,
      soreness,
      assumePlannedToday,
      plannedTodayRid: planCtx.plannedTodayRid,
      plannedTodayFitbit: planCtx.plannedTodayFitbit,
      doneToday: planCtx.doneToday,
      plannedTomorrowRid: planCtx.plannedTomorrowRid,
      plannedTomorrowFitbit: planCtx.plannedTomorrowFitbit,
      tomorrowDoneCodes: planCtx.tomorrowDoneCodes,
      weekTargets: planCtx.tomorrowTargets,
      routineVariants,
    });
  }, [
    canProject,
    setLog,
    today,
    log,
    workouts,
    customExercises,
    soreness,
    assumePlannedToday,
    planCtx.plannedTodayRid,
    planCtx.plannedTodayFitbit,
    planCtx.doneToday,
    planCtx.plannedTomorrowRid,
    planCtx.plannedTomorrowFitbit,
    planCtx.tomorrowDoneCodes,
    planCtx.tomorrowTargets,
    routineVariants,
  ]);

  const isTomorrow = effectiveHorizon === "tomorrow" && Boolean(projection);
  const shownGroups = isTomorrow ? projection.groups : todayMuscles.groups;
  const shownCounts = isTomorrow ? projection.counts : todayMuscles.counts;
  const tiredest = shownGroups.filter((g) => g.status !== "recovered").sort((a, b) => a.pct - b.pct).slice(0, 3);

  const colorFor = (group) => {
    const g = shownGroups.find((x) => x.group === group);
    if (!g) return null;
    if (!g.trained && !g.manual) return { fill: "var(--line)", opacity: 0.85, title: `${g.label}: sin entrenar en 7 días` };
    return { fill: TONE_RGB[FRESH_STATUS[g.status].tone], opacity: 0.35 + 0.6 * (g.pct / 100), title: `${g.label}: ${g.pct} %` };
  };

  const plannedTodayLabel = describePlannedToday(planCtx.plannedTodayRid, planCtx.plannedTodayFitbit, routineVariants);
  const canSimulateToday = isTomorrow && !planCtx.doneToday && Boolean(plannedTodayLabel);

  const activeProtection = isTomorrow ? projection.lowerBodyProtection : todayRec?.lowerBodyProtection;
  const activeRec = isTomorrow ? projection.recommendation : todayRec;
  const safeRoutine = activeRec?.rid && activeRec.rid !== "low"
    ? routineById(activeRec.rid, 1, routineVariants?.[activeRec.rid])
    : null;

  const isCompactHome = mode === "home";
  const titleText = isCompactHome ? "Cuerpo hoy" : "Grupos musculares";
  const asideText = isTomorrow ? `Mañana · ${fmtShort(tomorrowKey)}` : "Toca para ver el detalle";

  return (
    <>
      <Card className="h-full min-w-0" source="Google Health + Shift">
        <CardHeader
          title={titleText}
          right={<span className="text-xs font-medium text-faint">{asideText}</span>}
        />
        {canProject && (
          <div
            className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-surface3 p-1"
            role="group"
            aria-label="Horizonte de frescura muscular"
          >
            {[
              { id: "today", label: "Hoy" },
              { id: "tomorrow", label: "Mañana" },
            ].map((opt) => {
              const active = effectiveHorizon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setHorizon(opt.id)}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                    active ? "bg-surface2 text-fg" : "text-muted hover:text-fg"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}

        {canSimulateToday && (
          <button
            type="button"
            aria-pressed={assumePlannedToday}
            onClick={() => setAssumePlannedToday((v) => !v)}
            className={`mb-3 flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2 text-left transition active:scale-[0.99] ${
              assumePlannedToday
                ? "bg-accent/12 ring-1 ring-inset ring-accent/45"
                : "bg-surface3 hover:bg-surface2"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-fg">Si hago lo planeado hoy</div>
              <div className="truncate text-[11px] text-muted">{plannedTodayLabel}</div>
            </div>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                assumePlannedToday ? "bg-accent" : "bg-line"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-fg shadow transition-transform ${
                  assumePlannedToday ? "translate-x-6 bg-accentInk" : "translate-x-1"
                }`}
              />
            </span>
          </button>
        )}

        <div className="flex items-start gap-3.5">
          {isCompactHome ? (
            <div className="w-[132px] shrink-0 space-y-2">
              <button
                type="button"
                onClick={() => setOpenMuscles(true)}
                aria-label="Abrir detalle de grupos musculares"
                className="block w-full rounded-2xl bg-surface3 p-1.5 transition hover:bg-surface2 active:scale-[0.98]"
              >
                <BodyMap side={bodySide} showLabels={false} colorFor={colorFor} className="mx-auto w-[108px]" />
              </button>
              <div
                className="grid grid-cols-2 gap-1 rounded-xl bg-surface3 p-1"
                role="group"
                aria-label="Lado del cuerpo"
              >
                {[
                  { id: "front", label: "Frente" },
                  { id: "back", label: "Espalda" },
                ].map((s) => {
                  const active = bodySide === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBodySide(s.id)}
                      className={`min-h-[44px] rounded-lg px-1 text-[11px] font-semibold transition-colors ${
                        active ? "bg-surface2 text-fg" : "text-muted hover:text-fg"
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setOpenMuscles(true)}
              aria-label="Abrir detalle de grupos musculares"
              className="w-[144px] shrink-0 rounded-2xl bg-surface3 p-1.5 transition hover:bg-surface2 active:scale-[0.98]"
            >
              <BodyMap side="both" showLabels={false} colorFor={colorFor} className="w-full" />
            </button>
          )}

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="space-y-1">
              <StatusDot tone="good">{shownCounts.recovered} recuperados</StatusDot>
              <div><StatusDot tone="accent">{shownCounts.fatigued} fatigados</StatusDot></div>
              <div><StatusDot tone="warn">{shownCounts.depleted} agotados</StatusDot></div>
            </div>

            {tiredest.length > 0 ? (
              <div className="space-y-1 border-t border-line pt-2 text-xs text-muted">
                {tiredest.map((g) => (
                  <div key={g.group} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <span className="truncate">{g.label}</span>
                      {g.manual && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" title="Marcado como cargado" />
                      )}
                    </span>
                    <span className="shrink-0 font-mono font-bold text-fg tabular-nums">
                      {g.pct} %
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="border-t border-line pt-2 text-xs text-muted">
                {isTomorrow ? "Todo listo para entrenar mañana." : "Todo listo para entrenar."}
              </p>
            )}

            <button
              type="button"
              onClick={() => setOpenMuscles(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-between rounded-full bg-surface2 px-4 text-xs font-semibold text-fg transition-colors hover:bg-line active:scale-[0.99]"
            >
              <span>Ver grupos</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {isTomorrow && (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-surface3 px-3 py-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock size={13} className="shrink-0 text-cool" aria-hidden="true" />
                <span>
                  {projection.assumedToday
                    ? "En teoría (+24 h) con tu sesión de hoy"
                    : "En teoría (+24 h) sin más carga hoy"}
                </span>
              </span>
              <span className="font-mono font-semibold text-fg tabular-nums">
                {projection.deltas.recoveredGain > 0
                  ? `+${projection.deltas.recoveredGain} ${projection.deltas.recoveredGain === 1 ? "recuperado" : "recuperados"}`
                  : projection.deltas.avgDeltaPct !== 0
                    ? `Media ${projection.deltas.avgDeltaPct > 0 ? `+${projection.deltas.avgDeltaPct}` : `−${Math.abs(projection.deltas.avgDeltaPct)}`} %`
                    : `Media ${projection.deltas.avgFreshnessProjected} %`}
              </span>
            </div>

            <div className="mt-3.5 border-t border-line pt-3.5">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-fg">Buenas opciones mañana</h3>
                <span className="text-[11px] text-muted">
                  {planCtx.plannedTomorrowFitbit
                    ? `Plan: ${planCtx.plannedTomorrowFitbit.label} (Fitbit)`
                    : planCtx.plannedTomorrowRid
                      ? `En tu plan: ${routineById(planCtx.plannedTomorrowRid, 1, routineVariants?.[planCtx.plannedTomorrowRid]).short}`
                      : "Según frescura y semana"}
                </span>
              </div>

              <ul className="space-y-1.5">
                {projection.options.map((opt) => {
                  const codeLabel = opt.isLow ? "SUAVE" : TAG[opt.rid] || opt.short;
                  const pctCls = STATUS_TEXT_CLS[opt.status] || "text-fg";
                  const inner = (
                    <>
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          opt.isLow ? "bg-cool/12 text-cool" : "bg-surface2 text-accent"
                        }`}>
                          {codeLabel}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-fg">{opt.name}</div>
                          {(opt.planned || opt.isLow) && (
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {opt.planned && (
                                <span className="rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                                  En tu plan
                                </span>
                              )}
                              {opt.isLow && (
                                <span className="rounded-full bg-cool/12 px-1.5 py-0.5 text-[10px] font-semibold text-cool">
                                  Sin impacto
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className={`font-mono text-xs font-bold tabular-nums ${pctCls}`}>
                          {opt.readiness} %
                        </span>
                        <span className="text-[11px] text-muted">listos</span>
                        {onPickRoutine && <ChevronRight size={14} className="text-muted" aria-hidden="true" />}
                      </div>
                    </>
                  );

                  return (
                    <li key={opt.rid}>
                      {onPickRoutine ? (
                        <button
                          type="button"
                          onClick={() => onPickRoutine(opt.rid)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl bg-surface3 px-3 py-2 text-left transition-colors hover:bg-surface2 active:scale-[0.99]"
                        >
                          {inner}
                        </button>
                      ) : (
                        <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-2xl bg-surface3 px-3 py-2">
                          {inner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}
        {activeProtection && (
          <div className="mt-3 rounded-2xl border border-warn/30 bg-warn/10 p-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-warn">Protección de rodilla y tobillo</div>
                <p className="mt-0.5 text-xs leading-snug text-fg/90">{activeProtection.message}</p>
                {safeRoutine && (
                  <p className="mt-1 text-xs font-medium text-good">
                    Sugerido: {safeRoutine.short} · {safeRoutine.name}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>

      {openMuscles && (
        <MuscleGroupsSheet
          setLog={setLog}
          log={log}
          workouts={workouts}
          customExercises={customExercises}
          soreness={soreness}
          setSoreness={setSoreness}
          initialDate={activeDate}
          todayKey={today}
          initialHorizon={effectiveHorizon}
          assumePlannedToday={assumePlannedToday}
          plannedTodayRid={planCtx.plannedTodayRid}
          plannedTodayFitbit={planCtx.plannedTodayFitbit}
          doneToday={planCtx.doneToday}
          routineVariants={routineVariants}
          weekTargets={planCtx.tomorrowTargets}
          tomorrowDoneCodes={planCtx.tomorrowDoneCodes}
          plannedTomorrowRid={planCtx.plannedTomorrowRid}
          onClose={() => setOpenMuscles(false)}
        />
      )}
    </>
  );
}
