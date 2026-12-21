// Plan 10K guiado por frecuencia cardiaca (programa 2027).
// El Fitbit Air no muestra el pulso en vivo: cada carrera se prescribe por tiempo y, cuando
// Google Health sincroniza la FC promedio y los minutos en zona pico, se decide el siguiente paso.
import { validWorkouts } from "./workouts.js";
import { dkey, dayDiff, mondayOf, fromKey } from "./dates.js";

export const RUN_PROGRAM_START = "2026-12-21";

/**
 * Umbrales de FC (estimación para validar con el cardiólogo).
 * Meta: promedio cerca de 140 ppm, sin pasar de 150, y pocos minutos en zona pico.
 */
export const HR_TARGET = 140;
export const HR_CAP = 150;
export const HR_RED = 160;
export const PEAK_OK_MIN = 5;
export const PEAK_RED_MIN = 12;
export const INACTIVITY_DAYS = 14;
export const GOAL_KM = 10;

/**
 * Escalones del plan. longMin/baseMin = minutos de trote (sin calentamiento ni vuelta a la calma).
 * runBlock = minutos de trote antes de 1 min caminando (0 = continuo). Las pausas cortas dejan
 * que el pulso baje antes de dispararse, que es justo lo que le cuesta a tu corazón.
 */
export const RUN_STEPS = Object.freeze([
  { step: 1, longMin: 30, baseMin: 25, runBlock: 4 },
  { step: 2, longMin: 35, baseMin: 25, runBlock: 5 },
  { step: 3, longMin: 40, baseMin: 30, runBlock: 6 },
  { step: 4, longMin: 45, baseMin: 30, runBlock: 7 },
  { step: 5, longMin: 50, baseMin: 30, runBlock: 8 },
  { step: 6, longMin: 55, baseMin: 35, runBlock: 9 },
  { step: 7, longMin: 60, baseMin: 35, runBlock: 10 },
  { step: 8, longMin: 65, baseMin: 35, runBlock: 12 },
  { step: 9, longMin: 70, baseMin: 40, runBlock: 15 },
  { step: 10, longMin: 75, baseMin: 40, runBlock: 20 },
  { step: 11, longMin: 80, baseMin: 45, runBlock: 25 },
  { step: 12, longMin: 85, baseMin: 45, runBlock: 0 },
]);
export const MAX_RUN_STEP = RUN_STEPS.length;

const clampStep = (n) => Math.min(MAX_RUN_STEP, Math.max(1, n));
export const runStep = (n) => RUN_STEPS[clampStep(Number(n) || 1) - 1];

/** Prescripción de una carrera: tiempo total, bloques y cuántas repeticiones. */
export function runPrescription(stepN, kind = "long") {
  const s = runStep(stepN);
  const totalMin = kind === "base" ? s.baseMin : s.longMin;
  const runBlock = s.runBlock && s.runBlock < totalMin ? s.runBlock : 0;
  const blocks = runBlock ? Math.max(1, Math.round(totalMin / (runBlock + 1))) : 1;
  return { kind, step: s.step, totalMin, runBlock, walkMin: runBlock ? 1 : 0, blocks, warmupMin: 5, cooldownMin: 5 };
}

/**
 * Veredicto de una carrera sincronizada frente a lo planeado.
 * green = avanza · yellow = repite · red = baja un escalón · nohr = sin datos, repite.
 */
export function judgeRun(run, plannedMin, { symptoms = false } = {}) {
  const avgHr = Number(run?.avgHr) || null;
  const peak = run?.zones && Number.isFinite(run.zones.peak) ? run.zones.peak : null;
  const min = Number(run?.min) || 0;
  if (symptoms) return { verdict: "red", reason: "Marcaste mareo o falta de aire: bajamos un escalón." };
  if (!avgHr) return { verdict: "nohr", reason: "Sin FC sincronizada: repetimos el escalón." };
  if (avgHr > HR_RED || (peak != null && peak > PEAK_RED_MIN)) {
    return { verdict: "red", reason: `Promedio ${avgHr} ppm${peak != null ? ` y ${peak} min en zona pico` : ""}: demasiado intenso, bajamos un escalón.` };
  }
  if (avgHr > HR_CAP || (peak != null && peak > PEAK_OK_MIN)) {
    return { verdict: "yellow", reason: `Promedio ${avgHr} ppm${peak != null ? ` y ${peak} min en pico` : ""}: repetimos más lento, con las pausas completas.` };
  }
  if (plannedMin && min < plannedMin * 0.85) {
    return { verdict: "yellow", reason: `${min} de ${plannedMin} min: repetimos hasta completar el tiempo.` };
  }
  return { verdict: "green", reason: `Promedio ${avgHr} ppm${peak != null ? ` y ${peak} min en pico` : ""}: pulso controlado.` };
}

/** Una carrera por día (si Fitbit duplicó, gana la más larga), desde el inicio del programa. */
function programRuns(workouts, start) {
  const byDate = new Map();
  for (const w of validWorkouts(workouts)) {
    if (w.kind !== "run" || w.date < start) continue;
    const prev = byDate.get(w.date);
    const better = !prev || (w.min || 0) > (prev.min || 0) || ((w.min || 0) === (prev.min || 0) && w.zones && !prev.zones);
    if (better) byDate.set(w.date, w);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Recorre las carreras desde el inicio del programa y devuelve el escalón actual y la próxima carrera.
 * - La primera carrera de cada semana (lunes a domingo) es la larga; las demás, base.
 * - Dos carreras verdes seguidas → sube un escalón (≈ uno por semana).
 * - Amarilla o sin FC → repite. Roja o síntomas → baja uno.
 * - 14 días sin correr → baja uno.
 */
export function computeRunCoach(workouts, { today = dkey(), symptoms = {}, start = RUN_PROGRAM_START } = {}) {
  const runs = programRuns(workouts, start);
  let step = 1;
  let greens = 0;
  let prevDate = null;
  const weekCount = new Map();
  const history = [];
  for (const r of runs) {
    if (prevDate && dayDiff(r.date, prevDate) >= INACTIVITY_DAYS) {
      step = clampStep(step - 1);
      greens = 0;
    }
    const n = weekCount.get(r.weekStart) || 0;
    weekCount.set(r.weekStart, n + 1);
    const kind = n === 0 ? "long" : "base";
    const rx = runPrescription(step, kind);
    const j = judgeRun(r, rx.totalMin, { symptoms: Boolean(symptoms && symptoms[r.date]) });
    const before = step;
    if (j.verdict === "green") {
      greens += 1;
      if (greens >= 2) {
        step = clampStep(step + 1);
        greens = 0;
      }
    } else if (j.verdict === "red") {
      step = clampStep(step - 1);
      greens = 0;
    } else {
      greens = 0;
    }
    history.push({
      date: r.date, kind, step: before, plannedMin: rx.totalMin, min: r.min, km: r.km ?? null,
      avgHr: r.avgHr ?? null, peak: r.zones?.peak ?? null, verdict: j.verdict, reason: j.reason, nextStep: step,
    });
    prevDate = r.date;
  }

  const last = history.length ? history[history.length - 1] : null;
  const idle = last && dayDiff(today, last.date) >= INACTIVITY_DAYS;
  if (idle) step = clampStep(step - 1);

  const doneToday = last && last.date === today ? last : null;
  const thisWeek = dkey(mondayOf(fromKey(today)));
  const runsThisWeek = history.filter((h) => h.date >= thisWeek && h.date !== today).length;
  const next = doneToday
    ? runPrescription(doneToday.step, doneToday.kind)
    : runPrescription(step, runsThisWeek === 0 ? "long" : "base");
  const bestKm = history.reduce((m, h) => Math.max(m, h.km || 0), 0);

  return {
    step,
    greens,
    next,
    doneToday,
    last,
    idle: Boolean(idle),
    history,
    bestKm: Math.round(bestKm * 100) / 100,
    reached10k: bestKm >= GOAL_KM,
    electrolytes: electrolyteTips(next, last),
  };
}

/** Recordatorios de electrolitos (el cardiólogo pidió tomar muchos, sobre todo tras mucho tiempo en zona alta). */
export function electrolyteTips(rx, last) {
  const tips = ["Antes: 500 ml de agua con electrolitos (suero oral o sobre) 1–2 h antes de salir."];
  if (rx && rx.totalMin >= 45) tips.push("Durante: lleva bebida con electrolitos y toma unos sorbos cada 15–20 min.");
  else tips.push("Durante: si hace calor, lleva agua con electrolitos aunque sea corta.");
  if (last && ((last.peak || 0) > PEAK_OK_MIN || (last.avgHr || 0) > HR_CAP)) {
    tips.push(`Después: tu última carrera tuvo ${last.peak ?? "varios"} min en zona pico; repón con otra bebida con electrolitos y sal en la comida.`);
  } else {
    tips.push("Después: otra bebida con electrolitos en la primera hora.");
  }
  return tips;
}
