// Cálculos de la pestaña Inicio (sin interfaz, con pruebas en tests/home.test.mjs).
import { MAIN, normalizeWeekTargets, sumTargets, countMainCodes } from "./planner.js";
import { hasFreeWorkout } from "./metrics.js";
import { DEFAULT_HABIT_DEFS, reqDone } from "../data/habits.js";
import { dkey } from "./dates.js";
import { isPoorSleep, fmtSleep } from "./sleep.js";
import { normalizeWorkout, isExtraActivity, resolveFitbitWeek } from "./workouts.js";

// Progreso de la semana en curso (lunes a hoy) para los tres anillos de Inicio.
// - sesiones: sesiones principales completadas según la meta semanal (en Shift o cubiertas por Fitbit) + días con entreno libre sin rutina principal.
// - hábitos: días con todos los obligatorios cumplidos, sobre los días transcurridos.
// - minutos: minutos de entrenos de Fitbit en la semana (sin caminatas cotidianas), contra una meta de 150 (recomendación OMS).
export const MINUTES_GOAL = 150;

export function weekProgress({ keys, todayIdx, fixed, extraDone = null, habits, habitDefs, workouts, setLog = null, targets = null, workoutLinks = null, log = null }) {
  const normTargets = normalizeWeekTargets(targets);
  let resolvedFixed = fixed;
  if (!resolvedFixed && Array.isArray(keys) && keys.length) {
    const fit = resolveFitbitWeek(workouts, keys, { workoutLinks: workoutLinks || {}, targets: normTargets, log: log || {} });
    resolvedFixed = {};
    keys.forEach((k, i) => {
      if (log && log[k]?.r) resolvedFixed[i] = log[k].r;
      else if (fit[i]?.sessionSlot) resolvedFixed[i] = fit[i].sessionSlot;
    });
  }
  let extra = extraDone;
  if (!extra && !fixed && Array.isArray(keys) && keys.length) {
    // Segundas sesiones del día (pesas + fútbol): cuentan para la meta igual que en el planificador.
    const fit = resolveFitbitWeek(workouts, keys, { workoutLinks: workoutLinks || {}, targets: normTargets, log: log || {} });
    extra = {};
    fit.forEach((f, i) => { if (f && f.secondSlot) extra[i] = f.secondSlot; });
  }
  const doneCounts = countMainCodes(resolvedFixed);
  const extraCounts = countMainCodes(extra || {});
  const doneSessions = MAIN.reduce((acc, c) => acc + Math.min((doneCounts[c] || 0) + (extraCounts[c] || 0), normTargets[c] || 0), 0);
  const goalSessions = sumTargets(normTargets);
  const limit = Math.min((keys || []).length - 1, Number.isFinite(todayIdx) ? todayIdx : (keys || []).length - 1);
  let freeDays = 0;
  for (let i = 0; i <= limit; i++) {
    if (!MAIN.includes(resolvedFixed?.[i]) && hasFreeWorkout(setLog, keys[i])) freeDays++;
  }
  const defs = (habitDefs || DEFAULT_HABIT_DEFS).filter((d) => !d.archived && (!d.group || d.group === "req"));
  const days = Math.max(1, Math.min(7, todayIdx + 1));
  let habitDays = 0;
  for (let i = 0; i < days; i++) {
    const h = (habits || {})[keys[i]];
    if (defs.length && h && reqDone(h, defs) === defs.length) habitDays++;
  }
  let minutes = 0;
  let trainingCount = 0;
  let extraMin = 0;
  let extraCount = 0;
  for (const raw of Array.isArray(workouts) ? workouts : []) {
    const nw = normalizeWorkout(raw);
    if (!nw) continue;
    const i = keys.indexOf(nw.date);
    if (i < 0 || i > todayIdx) continue;
    const m = nw.min != null && nw.min > 0 ? Math.round(nw.min) : 0;
    if (isExtraActivity(nw)) {
      extraCount += 1;
      extraMin += m;
    } else {
      trainingCount += 1;
      minutes += m;
    }
  }
  return {
    sessions: { value: doneSessions + freeDays, goal: goalSessions },
    habits: { value: habitDays, goal: days },
    minutes: { value: minutes, goal: MINUTES_GOAL },
    trainingCount,
    extraMin,
    extraCount,
  };
}

// Qué mostrar en la tarjeta «Hoy».
export function todayPlan({ info, logged, fromFitbit }) {
  if (logged) return { state: "done", rid: logged.r };
  if (fromFitbit) return { state: "fitbit", rid: fromFitbit };
  if (info && info.plannedFitbit) return { state: "planned_fitbit", rid: null, plannedFitbit: info.plannedFitbit, office: !!info.office };
  if (info && info.rid) return { state: "planned", rid: info.rid, evening: !!info.evening, office: !!info.office };
  return { state: "rest", rid: null, office: !!(info && info.office) };
}

/**
 * Unifica el aviso del planificador Bevel y la alerta de sueño corto (< 6 h) en la tarjeta «Hoy»
 * para que nunca aparezcan dos avisos duplicados a la vez.
 */
export function buildTodayBevelBanner({ plan, night, bevelAdjustment }) {
  const adj = bevelAdjustment && typeof bevelAdjustment === "object" ? bevelAdjustment : null;
  const isPlannedMain = plan && plan.state === "planned" && plan.rid && plan.rid !== "low";
  const poorSleep = isPoorSleep(night);

  if (adj && adj.applied) {
    const tone = adj.action === "prioritize" ? "good" : adj.action === "unstack" ? "cool" : "warn";
    const text = adj.reason || "";
    const extraGuidance = adj.guidance && !text.includes(adj.guidance) ? ` ${adj.guidance}` : "";
    return {
      tone,
      title: adj.action === "prioritize" ? "Plan ajustado por recuperación alta" : "Plan ajustado por recuperación",
      text: `${text}${extraGuidance}`.trim(),
      offerLow: false,
    };
  }

  if (adj && adj.biometricsOff) {
    return {
      tone: "warn",
      title: "Señales biométricas fuera de rango",
      text: adj.reason || "Prioriza descanso, hidratación y sueño hoy.",
      offerLow: !!isPlannedMain,
    };
  }

  if (isPlannedMain && poorSleep) {
    const guidance = adj && adj.guidance ? ` ${adj.guidance}` : "";
    return {
      tone: "warn",
      title: `Dormiste ${fmtSleep(night.min)}.`,
      text: guidance
        ? `Con poco sueño rinde más una sesión liviana.${guidance}`
        : "Con poco sueño rinde más una sesión liviana: haz la suave de 20 min o quita una serie por ejercicio.",
      offerLow: true,
    };
  }

  if (adj && adj.guidance && plan && plan.state === "planned") {
    return {
      tone: "cool",
      title: "Guía de esfuerzo para hoy",
      text: adj.reason || adj.guidance,
      offerLow: false,
    };
  }

  return null;
}
