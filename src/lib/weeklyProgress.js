// Progreso semanal de fuerza (programa 2027): series por músculo frente a la meta, volumen y 1RM estimado.
// Lógica pura: recibe el setLog y devuelve números listos para pintar.
import { ROUTINES } from "../data/program.js";
import { EXERCISE_LIBRARY, SUBS } from "../data/subs.js";
import { mondayOf, addDays, dkey, fromKey, fmtShort } from "./dates.js";
import { parseLoad, splitSeries } from "./setLog.js";
import { exerciseMuscles } from "./metrics.js";
import { exerciseAliasIds } from "./routines.js";

/** Metas de series semanales por grupo: 15–20 en torso; menos en pierna porque las carreras también la cargan. */
export const WEEKLY_SET_TARGETS = Object.freeze({
  chest: [15, 20],
  lats: [15, 20],
  upperBack: [15, 20],
  shoulders: [15, 20],
  biceps: [15, 20],
  triceps: [15, 20],
  quads: [8, 12],
  hamstrings: [8, 12],
  glutes: [8, 12],
  calves: [6, 10],
  core: [6, 12],
});

/** Levantamientos que se siguen con 1RM estimado (con su historial anterior vía aliasId). */
export const KEY_LIFTS = Object.freeze([
  { id: "ps1", label: "Press pecho" },
  { id: "ps3", label: "Fondos" },
  { id: "pl1", label: "Dominadas" },
  { id: "pl3", label: "Remo barra" },
  { id: "lg1", label: "Sentadilla" },
  { id: "lg3", label: "RDL" },
]);

const r1 = (n) => Math.round(n * 10) / 10;
const halfRound = (n) => Math.round(n * 2) / 2;

let exerciseIndex = null;
function exerciseInfo(exId, customExercises) {
  if (!exerciseIndex) {
    exerciseIndex = new Map();
    const add = (ex) => {
      if (ex && ex.id && !exerciseIndex.has(ex.id)) exerciseIndex.set(ex.id, ex);
    };
    for (const r of ROUTINES) {
      (r.exercises || []).forEach(add);
      for (const v of r.variants || []) (v.exercises || []).forEach(add);
    }
    EXERCISE_LIBRARY.forEach(add);
    for (const list of Object.values(SUBS)) (list || []).forEach(add);
  }
  return exerciseIndex.get(exId) || (customExercises || []).find((c) => c && c.id === exId) || null;
}

/**
 * Kilos de una serie. En la Torre Marcy un número suelto de hasta 15 se anota como placas (7 → 70 lb).
 * Con lastre (cinturón) suma el peso corporal para el 1RM; para el volumen solo cuenta la carga externa.
 */
export function setLoadKg(load, info) {
  if (load == null || load === "") return null;
  const unit = info?.loadUnit || "kg";
  const plateLb = info?.plateLb || 10;
  const raw = String(load).trim();
  if (unit === "lb" && /^\d+(?:[.,]\d+)?$/.test(raw) && Number(raw.replace(",", ".")) <= 15) {
    return parseLoad(`P${raw.replace(",", ".")}`, { defaultUnit: "lb", plateLb });
  }
  return parseLoad(raw, { defaultUnit: unit, plateLb });
}

/** 1RM estimado (Epley) de una serie; null si no hay carga o pasa de 15 reps (poco fiable). */
export function epley(kg, reps) {
  if (!(kg > 0) || !(reps > 0) || reps > 15) return null;
  return reps === 1 ? kg : kg * (1 + reps / 30);
}

function weekSets(setLog, mk, customExercises) {
  const sets = {};
  let hardSets = 0;
  let tonnageKg = 0;
  let reps = 0;
  const days = new Set();
  for (let i = 0; i < 7; i++) {
    const day = setLog?.[dkey(addDays(fromKey(mk), i))];
    if (!day || typeof day !== "object") continue;
    for (const byEx of Object.values(day)) {
      if (!byEx || typeof byEx !== "object") continue;
      for (const [exId, raw] of Object.entries(byEx)) {
        const working = splitSeries(raw).working.filter((s) => s && Number(s.reps) > 0);
        if (!working.length) continue;
        days.add(i);
        const info = exerciseInfo(exId, customExercises);
        const weights = exerciseMuscles(exId, customExercises) || {};
        for (const [g, w] of Object.entries(weights)) sets[g] = (sets[g] || 0) + working.length * w;
        hardSets += working.length;
        for (const s of working) {
          const n = Number(s.reps);
          reps += n;
          const kg = setLoadKg(s.load, info);
          if (kg) tonnageKg += kg * n;
        }
      }
    }
  }
  return {
    sets: Object.fromEntries(Object.entries(sets).map(([g, v]) => [g, halfRound(v)])),
    hardSets,
    tonnageKg: Math.round(tonnageKg),
    reps,
    sessions: days.size,
  };
}

function liftE1rmByWeek(setLog, liftId, weekKeys, { bodyKg, customExercises }) {
  const info = exerciseInfo(liftId, customExercises);
  const ids = new Set([liftId, ...exerciseAliasIds(info || { id: liftId })]);
  return weekKeys.map((mk) => {
    let best = null;
    for (let i = 0; i < 7; i++) {
      const day = setLog?.[dkey(addDays(fromKey(mk), i))];
      if (!day || typeof day !== "object") continue;
      for (const byEx of Object.values(day)) {
        for (const [exId, raw] of Object.entries(byEx || {})) {
          if (!ids.has(exId)) continue;
          for (const s of splitSeries(raw).working) {
            if (!s || !(Number(s.reps) > 0)) continue;
            const ext = setLoadKg(s.load, exerciseInfo(exId, customExercises) || info) || 0;
            const kg = info?.belt ? (bodyKg > 0 ? bodyKg + ext : null) : ext;
            const est = epley(kg, Number(s.reps));
            if (est != null && (best == null || est > best)) best = est;
          }
        }
      }
    }
    return best != null ? r1(best) : null;
  });
}

/**
 * Progreso de las últimas `weeks` semanas (lunes a domingo), de la más antigua a la actual.
 * @returns {{ weeks: Array<{ mk, sets, hardSets, tonnageKg, reps, sessions }>, current, previous,
 *            groups: Array<{ group, sets, min, max, status: "low"|"ok"|"high", delta }>,
 *            lifts: Array<{ id, label, points: Array<number|null>, last, change }> }}
 */
export function weeklyStrengthProgress(setLog, { today = null, weeks = 6, customExercises = null, bodyKg = null } = {}) {
  const todayKey = today || dkey();
  const currentMonday = mondayOf(fromKey(todayKey));
  const weekKeys = [];
  for (let i = weeks - 1; i >= 0; i--) weekKeys.push(dkey(addDays(currentMonday, -7 * i)));
  const series = weekKeys.map((mk) => ({ mk, ...weekSets(setLog, mk, customExercises) }));
  const current = series[series.length - 1];
  const previous = series.length > 1 ? series[series.length - 2] : null;

  const groups = Object.entries(WEEKLY_SET_TARGETS).map(([group, [min, max]]) => {
    const sets = current.sets[group] || 0;
    const prev = previous ? previous.sets[group] || 0 : null;
    return {
      group,
      sets,
      min,
      max,
      status: sets < min ? "low" : sets > max ? "high" : "ok",
      prev,
      delta: prev == null ? null : halfRound(sets - prev),
    };
  });

  const lifts = KEY_LIFTS.map(({ id, label }) => {
    const points = liftE1rmByWeek(setLog, id, weekKeys, { bodyKg, customExercises });
    const known = points.filter((p) => p != null);
    const last = known.length ? known[known.length - 1] : null;
    const first = known.length ? known[0] : null;
    return { id, label, points, last, change: known.length >= 2 ? r1(last - first) : null };
  });

  return { weeks: series, current, previous, groups, lifts };
}

export const LIFT_COLORS = Object.freeze({
  ps1: "var(--accent)",
  ps3: "var(--str)",
  pl1: "var(--run)",
  pl3: "var(--bike)",
  lg1: "var(--hrv)",
  lg3: "var(--other)",
});

/**
 * Normaliza cada serie de 1RM estimado a su primer valor conocido (100 %) para comparar
 * todos los levantamientos en la misma escala, conservando el valor real en kg (`${id}_kg`).
 */
export function normalizeE1rmSeries(progress) {
  const weeks = Array.isArray(progress?.weeks) ? progress.weeks : [];
  const rawLifts = Array.isArray(progress?.lifts) ? progress.lifts : [];

  const meta = rawLifts.map((lift) => {
    const pts = Array.isArray(lift?.points) ? lift.points : [];
    const known = pts.filter((p) => typeof p === "number" && Number.isFinite(p) && p > 0);
    const first = known.length ? known[0] : null;
    const last = known.length ? known[known.length - 1] : null;
    const pctChange = first != null && last != null && known.length >= 2
      ? Math.round(((last - first) / first) * 100)
      : null;
    return {
      id: lift.id,
      label: lift.label,
      color: LIFT_COLORS[lift.id] || "var(--str)",
      points: pts,
      first,
      last,
      changeKg: lift.change ?? null,
      pctChange,
      hasData: known.length > 0,
    };
  });

  const activeLifts = meta.filter((l) => l.hasData);
  let minPct = Infinity;
  let maxPct = -Infinity;

  const rows = weeks.map((w, i) => {
    const row = {
      mk: w.mk,
      label: `S${i + 1}`,
      weekShort: w.mk ? fmtShort(w.mk) : `S${i + 1}`,
    };
    for (const l of activeLifts) {
      const rawKg = l.points[i];
      if (typeof rawKg === "number" && Number.isFinite(rawKg) && rawKg > 0 && l.first > 0) {
        const norm = Math.round((rawKg / l.first) * 1000) / 10;
        row[l.id] = norm;
        row[`${l.id}_kg`] = rawKg;
        if (norm < minPct) minPct = norm;
        if (norm > maxPct) maxPct = norm;
      } else {
        row[l.id] = null;
        row[`${l.id}_kg`] = null;
      }
    }
    return row;
  });

  const withChange = activeLifts.filter((l) => l.pctChange != null);
  const bestLift = withChange.length
    ? [...withChange].sort((a, b) => b.pctChange - a.pctChange)[0]
    : null;

  const yDomain = Number.isFinite(minPct) && Number.isFinite(maxPct)
    ? [Math.min(96, Math.floor(minPct - 4)), Math.max(104, Math.ceil(maxPct + 4))]
    : [90, 110];

  return {
    rows,
    activeLifts,
    bestLift,
    yDomain,
    weekCount: weeks.length,
  };
}
