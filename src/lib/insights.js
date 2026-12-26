// Motor analítico 100 % puro de insights compartidos (PWA + servidor MCP + Coach IA).
// Cero React, JSX, lucide-react, window, document, localStorage ni fetch.
import { dkey, fromKey, addDays, mondayOf, dayDiff } from "./dates.js";
import { median } from "./baselines.js";
import { computeBevelHistory, normalizeHealthPrefs } from "./bevel.js";
import {
  trendCard,
  seriesOf,
  dailyStress,
  trainingLoads,
  muscleGroups,
  recommendTraining,
  projectMuscleFreshness,
  effectiveWeekDone,
  cardioFocus,
  exerciseMuscles,
  MUSCLE_GROUPS,
  hasFreeWorkout,
} from "./metrics.js";
import {
  normalizeDopamineDefs,
  dopamineDayCount,
  isOverLimit,
  isGoalMet,
  dopamineDayFailures,
} from "./dopamine.js";
import { SLEEP_GOAL_MIN, POOR_SLEEP_MIN, bedMinutes, isRested } from "./sleep.js";
import { suggestProgression } from "./progression.js";
import { parseLoad, isTimedSpec, seriesVolume, exerciseRecord } from "./workout.js";
import { isWarmupSet } from "./setLog.js";
import { validWorkouts, WORKOUT_KINDS, KIND_LABELS, isExtraActivity, isTrainingWorkout, resolveFitbitWeek } from "./workouts.js";
import { resolveFreeExercise } from "./freeWorkout.js";
import { deriveWeek } from "./health.js";
import { DEFAULT_IDENTITIES, ATHLETE_ID, habitIdentity } from "../data/identities.js";
import { ROUTINES, day3Exercises } from "../data/program.js";
import { SUBS, EXERCISE_LIBRARY } from "../data/subs.js";

// ───────────────────────── Constantes y reglas ─────────────────────────

export const COACH_SYSTEM_RULES = [
  "Eres el Coach personal de Shift. Habla siempre en español tratando al usuario de «tú», con tono claro, práctico y directo.",
  "Usa únicamente las cifras, tendencias y fechas presentes en el digest o en las herramientas consultadas; nunca inventes datos, promedios ni distribuciones de zonas de pulso.",
  "Cuando una métrica sea null o today.dataPending sea true (por ejemplo, mañana sin sincronizar de Fitbit o entrenos sin datos de pulso/zonas), dilo explícitamente en lugar de estimar o asumir un valor.",
  "Prioriza siempre el bajo impacto y la estabilidad de rodilla y tobillo. Si sugieres cardio o entrenamiento de pierna, ofrece siempre una alternativa sin saltos (por ejemplo, bici estática, caminata rápida, split squat estático, wall sit o swings).",
  "Al mencionar correlaciones, cita siempre el tamaño de muestra (n) de cada grupo y aclara que son tendencias observadas en tus datos y no causalidad clínica; si reliable es false, indícalo como señal preliminar.",
  "Nunca emitas diagnósticos médicos ni prescripciones clínicas: ante dolor agudo, fiebre o biomarcadores persistentemente fuera de rango, recomienda descansar y consultar con un profesional de la salud.",
  "Responde de forma concisa y estructurada en viñetas (alrededor de 180 palabras por defecto, salvo que te pidan mayor profundidad).",
].join("\n");

const ALLOWED_STATE_KEYS = Object.freeze([
  "sets",
  "log",
  "habits",
  "health",
  "block",
  "swaps",
  "loads",
  "lastLoads",
  "weekPlan",
  "habitDefs",
  "setLog",
  "runLevel",
  "workouts",
  "calBusy",
  "identities",
  "dopamineDefs",
  "dopamine",
  "sleep",
  "wins",
  "reviews",
  "routineVariants",
  "skips",
  "vitals",
  "healthPrefs",
  "customExercises",
  "freeSessions",
  "soreness",
  "workoutLinks",
  "meals",
  "mealsHidden",
  "nutritionPrefs",
  // `exerciseNotes` y `routineExtras`: `exerciseNotes` se excluye por privacidad (como diario privado) y `routineExtras` no afecta analíticas.
]);

const ALLOWED_KEY_SET = new Set(ALLOWED_STATE_KEYS);

// Equivalente puro (sin iconos de lucide-react) de DEFAULT_HABIT_DEFS en src/data/habits.js.
const DEFAULT_HABIT_DEFS_PURE = Object.freeze([
  { id: "o_creatine", label: "Tomar creatina todos los días.", group: "req", kind: "check", target: 1, unit: "", remindAt: "12:00", identity: "atleta" },
  { id: "o_prep", label: "Alistar la creatina del día siguiente.", group: "req", kind: "check", target: 1, unit: "", remindAt: null, identity: "atleta" },
  { id: "o_water", label: "Tomar 2 botellas de agua (2L en total).", group: "req", kind: "count", target: 2, unit: "botellas", remindAt: null, identity: "atleta" },
  { id: "o_pills", label: "Tomar pastillas (magnesio, omega 3, vitamina C).", group: "req", kind: "check", target: 1, unit: "", remindAt: null, identity: "atleta" },
  { id: "o_screens", label: "Dejar dispositivos electrónicos a las 10:30 p.m.", group: "req", kind: "check", target: 1, unit: "", remindAt: null, identity: "descanso" },
  { id: "f_read", label: "Leer 15 min de libro personal.", group: "opt", kind: "check", target: 1, unit: "", remindAt: null, identity: "lector" },
  { id: "f_shake", label: "Tomar batido de proteína.", group: "opt", kind: "check", target: 1, unit: "", remindAt: null, identity: "atleta" },
  { id: "f_fruit", label: "Comer una fruta.", group: "opt", kind: "check", target: 1, unit: "", remindAt: null, identity: "atleta" },
]);

const REST_ID = "descanso";
const MAIN_ROUTINES = new Set(["d1", "d2", "d3", "d4", "d5"]);
const FIT_SESSION_MIN = 20;
const MAX_DAY_DETAIL_DAYS = 14;
const MAX_LONG_TERM_WEEKS = 156;

// ───────────────────────── Helpers puros internos ─────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDateKey = (k) => typeof k === "string" && DATE_RE.test(k);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const roundN = (v, dec = 1) => {
  const f = 10 ** dec;
  return Math.round(v * f) / f;
};
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const shiftDate = (k, n) => dkey(addDays(fromKey(k), n));

function resolveToday(today) {
  if (isDateKey(today)) return today;
  if (today instanceof Date && !Number.isNaN(today.getTime())) return dkey(today);
  return dkey();
}

function datesInRange(from, to) {
  if (!isDateKey(from) || !isDateKey(to)) return [];
  const a = from <= to ? from : to;
  const b = from <= to ? to : from;
  const span = dayDiff(b, a);
  if (span < 0) return [];
  const base = fromKey(a);
  return Array.from({ length: span + 1 }, (_, i) => dkey(addDays(base, i)));
}

function isWrappedEnvelope(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  if (!Object.prototype.hasOwnProperty.call(entry, "v")) return false;
  const keys = Object.keys(entry);
  if (keys.length === 2 && typeof entry.at === "number" && Number.isFinite(entry.at)) return true;
  if (keys.length === 1) return true;
  return false;
}

/**
 * Convierte data.json ({ key: { v, at } }) o un objeto plano a estado plano de Shift.
 * Aplica lista blanca estricta de claves válidas, descartando tokens, @*, push/subs/* y claves desconocidas.
 */
export function unpackDataJson(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_KEY_SET.has(key)) continue;
    const entry = raw[key];
    if (entry === undefined) continue;
    out[key] = isWrappedEnvelope(entry) ? entry.v : entry;
  }
  return out;
}

function normalizeState(raw) {
  return unpackDataJson(raw);
}

// ── Hábitos puros (mismas reglas que src/data/habits.js y src/lib/habitStats.js) ──

function resolveHabitDefs(habitDefs) {
  const list = Array.isArray(habitDefs) && habitDefs.length ? habitDefs : DEFAULT_HABIT_DEFS_PURE;
  return list.filter((d) => d && typeof d.id === "string" && d.id && !d.archived);
}

function isHabitDonePure(def, val) {
  if (val === true) return true;
  if (val === false || val == null) return false;
  if (def && def.kind === "count") {
    const num = typeof val === "number" ? val : Number(val);
    const target = def.target != null ? Number(def.target) : 1;
    return !Number.isNaN(num) && num >= target;
  }
  return Boolean(val);
}

function isHabitDoneOrMiniPure(def, dayMap) {
  if (!def || !dayMap || typeof dayMap !== "object") return false;
  if (isHabitDonePure(def, dayMap[def.id])) return true;
  return Boolean(dayMap._mini && dayMap._mini[def.id]);
}

function isHabitMiniOnly(def, dayMap) {
  if (!def || !dayMap || typeof dayMap !== "object") return false;
  return !isHabitDonePure(def, dayMap[def.id]) && Boolean(dayMap._mini && dayMap._mini[def.id]);
}

function hasAnyKeys(obj) {
  return Boolean(obj && typeof obj === "object" && !Array.isArray(obj) && Object.keys(obj).length > 0);
}

function computeHabitStatsPure(def, habits, todayKey, windowDays = 30) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const todayDate = fromKey(todayKey);
  const totalWindow = Math.max(1, Number(windowDays) || 30);

  const daysWindow = Array.from({ length: totalWindow }, (_, i) => {
    const date = dkey(addDays(todayDate, i - (totalWindow - 1)));
    const dayData = safeHabits[date];
    const done = isHabitDoneOrMiniPure(def, dayData);
    return { date, done };
  });

  const doneWindow = daysWindow.filter((d) => d.done).length;
  const hasAnyInWindow = daysWindow.some((d) => hasAnyKeys(safeHabits[d.date]));
  const rate30 = hasAnyInWindow ? Math.round((doneWindow / totalWindow) * 100) : null;

  const windowStartKey = daysWindow[0].date;
  const earlierKeys = Object.keys(safeHabits)
    .filter((k) => isDateKey(k) && k < windowStartKey)
    .sort();

  let allDays = daysWindow;
  if (earlierKeys.length > 0) {
    const earliestDate = fromKey(earlierKeys[0]);
    const extraCount = dayDiff(windowStartKey, earlierKeys[0]);
    if (extraCount > 0 && extraCount <= 3650) {
      const prefix = Array.from({ length: extraCount }, (_, i) => {
        const date = dkey(addDays(earliestDate, i));
        return { date, done: isHabitDoneOrMiniPure(def, safeHabits[date]) };
      });
      allDays = [...prefix, ...daysWindow];
    }
  }

  let bestStreak = 0;
  let run = 0;
  for (const d of allDays) {
    if (d.done) {
      run += 1;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 0;
    }
  }

  let currentStreak = 0;
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].done) currentStreak += 1;
    else if (i !== allDays.length - 1) break;
  }

  const isReq = !def.group || def.group === "req";
  const hasPriorHistory = Object.keys(safeHabits).some((k) => isDateKey(k) && k < todayKey);
  const yesterdayKey = shiftDate(todayKey, -1);
  const missedYesterday = Boolean(
    isReq
      && hasPriorHistory
      && !isHabitDoneOrMiniPure(def, safeHabits[todayKey])
      && !isHabitDoneOrMiniPure(def, safeHabits[yesterdayKey]),
  );

  return {
    id: def.id,
    label: def.label || def.id,
    group: def.group || "req",
    currentStreak,
    bestStreak,
    missedYesterday,
    done30: doneWindow,
    rate30,
  };
}

// ── Identidades puras (mismas reglas que src/lib/identity.js) ──

function normalizeIdentitiesPure(list) {
  if (!Array.isArray(list)) return DEFAULT_IDENTITIES;
  const seen = new Set();
  const out = [];
  for (const it of list) {
    if (!it || typeof it.id !== "string" || !it.id || seen.has(it.id)) continue;
    seen.add(it.id);
    out.push({
      id: it.id,
      label: typeof it.label === "string" && it.label.trim() ? it.label : "Identidad",
      emoji: typeof it.emoji === "string" ? it.emoji : "",
    });
  }
  return out;
}

function resolveWindowWorkoutLinks(state, cleanWorkouts, dates) {
  const fromFitbitByDate = {};
  const linkById = {};
  if (!Array.isArray(dates) || !dates.length) return { fromFitbitByDate, linkById };
  const workoutLinks = state.workoutLinks && typeof state.workoutLinks === "object" ? state.workoutLinks : {};
  const weekPlan = state.weekPlan && typeof state.weekPlan === "object" ? state.weekPlan : {};
  const log = state.log && typeof state.log === "object" ? state.log : {};
  const mondays = new Set();
  for (const d of dates) {
    if (isDateKey(d)) mondays.add(dkey(mondayOf(fromKey(d))));
  }
  for (const mk of mondays) {
    const base = fromKey(mk);
    const keys = Array.from({ length: 7 }, (_, i) => dkey(addDays(base, i)));
    const stored = weekPlan[mk];
    const targets = stored?.targets || weekPlan.defaultTargets || null;
    const planned = Array.isArray(stored?.plan) ? stored.plan : null;
    const fit = resolveFitbitWeek(cleanWorkouts, keys, { workoutLinks, targets, planned, log });
    fit.forEach((f, i) => {
      if (!f) return;
      const k = keys[i];
      if (f.sessionSlot && !log[k]?.r) {
        fromFitbitByDate[k] = f.sessionSlot;
      }
      for (const link of f.links || []) {
        if (link?.workout?.id) {
          linkById[link.workout.id] = {
            linkedTo: link.resolvedSlot || null,
            linkSource: link.linkSource || "none",
          };
        }
      }
    });
  }
  return { fromFitbitByDate, linkById };
}

function computeIdentityVotesForDates(state, dates, workoutsByDate, fromFitbitByDate = {}) {
  const ids = normalizeIdentitiesPure(state.identities);
  const defs = resolveHabitDefs(state.habitDefs);
  const dopaDefs = normalizeDopamineDefs(state.dopamineDefs).filter((d) => d.kind === "good" && d.identity);
  const rows = ids.map((it) => ({ id: it.id, label: it.label, emoji: it.emoji, votes: 0, days: 0 }));
  const byId = new Map(rows.map((r) => [r.id, r]));

  for (const k of dates) {
    const dayVotes = new Map();
    const add = (id) => {
      if (byId.has(id)) dayVotes.set(id, (dayVotes.get(id) || 0) + 1);
    };
    const h = state.habits?.[k];
    if (h && typeof h === "object") {
      for (const d of defs) {
        if (isHabitDoneOrMiniPure(d, h)) add(habitIdentity(d));
      }
    }
    const dayWorkouts = workoutsByDate[k] || [];
    const hasLegacyFitbitSession = dayWorkouts.some(
      (w) => (w.kind === "strength" || w.kind === "run") && (w.min || 0) >= FIT_SESSION_MIN,
    );
    if (state.log?.[k] || fromFitbitByDate[k] || hasLegacyFitbitSession || hasFreeWorkout(state.setLog, k)) {
      add(ATHLETE_ID);
    }
    const dopaDay = state.dopamine?.[k];
    if (dopaDay && typeof dopaDay === "object") {
      for (const d of dopaDefs) {
        if (isGoalMet(d, Number(dopaDay[d.id]) || 0)) add(d.identity);
      }
    }
    if (isRested(state.sleep?.[k])) add(REST_ID);

    for (const [id, n] of dayVotes.entries()) {
      const r = byId.get(id);
      r.votes += n;
      r.days += 1;
    }
  }
  return rows;
}

// ── Calendario y weekPlan puros (sin importar planner.js ni calendar.js) ──

function resolveWeekPlanDay(state, dateKey) {
  const weekPlan = state.weekPlan && typeof state.weekPlan === "object" ? state.weekPlan : null;
  const calBusy = state.calBusy && typeof state.calBusy === "object" ? state.calBusy : null;
  const d = fromKey(dateKey);
  const mk = dkey(mondayOf(d));
  const dow = (d.getDay() + 6) % 7;

  let office = null;
  let nightFree = null;
  let plannedRid = null;
  let pinned = false;
  let plannedFitbit = null;

  if (weekPlan) {
    const stored = weekPlan[mk];
    if (stored && Array.isArray(stored.office)) {
      office = Boolean(stored.office[dow]);
    } else {
      const prevKey = Object.keys(weekPlan)
        .filter((k) => isDateKey(k) && k <= mk && Array.isArray(weekPlan[k]?.office))
        .sort()
        .pop();
      if (prevKey) office = Boolean(weekPlan[prevKey].office[dow]);
    }
    if (stored && Array.isArray(stored.night)) {
      nightFree = Boolean(stored.night[dow]);
    }
    if (stored && Array.isArray(stored.plan)) {
      plannedRid = stored.plan[dow] || null;
    }
    if (stored && stored.pinned && typeof stored.pinned === "object" && Object.prototype.hasOwnProperty.call(stored.pinned, dow)) {
      pinned = true;
      plannedRid = stored.pinned[dow] || null;
    }
    const rawPf = stored && stored.plannedFitbit && typeof stored.plannedFitbit === "object" ? stored.plannedFitbit[dow] : null;
    if (rawPf && typeof rawPf === "object" && (rawPf.exerciseType || rawPf.label)) {
      plannedFitbit = {
        exerciseType: rawPf.exerciseType || "SPORT",
        label: rawPf.label || "Deporte",
        kind: rawPf.kind || "sport",
        countAs: rawPf.countAs || "none",
      };
      plannedRid = null;
    }
  }

  const calDay = calBusy?.days?.[dateKey] || null;
  const calNext = calBusy?.days?.[shiftDate(dateKey, 1)] || null;
  if (nightFree === null && calDay) {
    nightFree = !calDay.nightBusy;
  }
  const examSoon = Boolean(calDay?.exam || calNext?.exam);

  return { office, nightFree, examSoon, plannedRid, pinned, plannedFitbit };
}

// ── Entrenos y sanitización noHr / zonas ──

function extractWorkouts(state) {
  const rawList = Array.isArray(state.workouts) ? state.workouts : [];
  const valid = validWorkouts(rawList).map((w) => {
    if (w.noHr === true) {
      const copy = { ...w, noHr: true };
      delete copy.zones;
      delete copy.avgHr;
      return copy;
    }
    return w;
  });

  const byDate = {};
  for (const w of valid) {
    if (!byDate[w.date]) byDate[w.date] = [];
    byDate[w.date].push(w);
  }
  return { valid, byDate };
}

function emptyByKind() {
  return Object.fromEntries(WORKOUT_KINDS.map((k) => [k, { count: 0, min: 0 }]));
}

function hasWorkingSetOnDay(setLogDay) {
  if (!setLogDay || typeof setLogDay !== "object") return false;
  for (const exMap of Object.values(setLogDay)) {
    if (!exMap || typeof exMap !== "object") continue;
    for (const series of Object.values(exMap)) {
      if (!Array.isArray(series)) continue;
      if (series.some((s) => s && !isWarmupSet(s) && s.reps !== "" && s.reps != null && Number.isFinite(Number(s.reps)) && Number(s.reps) > 0)) {
        return true;
      }
    }
  }
  return false;
}

function hasDayDataRecord(state, dateKey, workoutsByDate) {
  if (hasAnyKeys(state.vitals?.[dateKey])) return true;
  if (state.sleep?.[dateKey] && isNum(state.sleep[dateKey].min) && state.sleep[dateKey].min > 0) return true;
  if (state.log?.[dateKey]) return true;
  if (hasWorkingSetOnDay(state.setLog?.[dateKey])) return true;
  if (hasAnyKeys(state.sets?.[dateKey])) return true;
  if ((workoutsByDate[dateKey] || []).length > 0) return true;
  return false;
}

function ensureBevelHistory(state, endDate, spanDays = 60, provided = null, cleanWorkouts = null) {
  if (provided && provided.byDate && typeof provided.byDate === "object" && provided.byDate[endDate]) {
    return provided;
  }
  return computeBevelHistory({
    sleep: state.sleep || {},
    workouts: cleanWorkouts || state.workouts || [],
    vitals: state.vitals || {},
    healthPrefs: state.healthPrefs || null,
    setLog: state.setLog || {},
    sets: state.sets || {},
    loads: state.loads || {},
    log: state.log || {},
    block: state.block || null,
    today: endDate,
    maxDays: Math.max(180, spanDays + 65),
  });
}

// ── Índice estático de metadatos de ejercicios (reps + sets de rutinas/sustitutos) ──

let staticExerciseMeta = null;
function getStaticExerciseMeta() {
  if (staticExerciseMeta) return staticExerciseMeta;
  staticExerciseMeta = {};
  const put = (ex) => {
    if (!ex || !ex.id || staticExerciseMeta[ex.id]) return;
    staticExerciseMeta[ex.id] = {
      name: ex.name || ex.id,
      reps: ex.reps || null,
      sets: isNum(ex.sets) ? ex.sets : null,
      pattern: ex.pattern || null,
      loadUnit: ex.loadUnit || null,
      maxLoadKg: isNum(ex.maxLoadKg) ? ex.maxLoadKg : null,
      stepLb: isNum(ex.stepLb) ? ex.stepLb : null,
      plateLb: isNum(ex.plateLb) ? ex.plateLb : null,
      unilateralId: ex.unilateralId || null,
    };
  };
  for (const r of ROUTINES) {
    for (const ex of r.exercises || []) put(ex);
    for (const v of r.variants || []) {
      for (const ex of v.exercises || []) put(ex);
    }
  }
  for (const ex of day3Exercises(1)) put(ex);
  for (const ex of EXERCISE_LIBRARY) put(ex);
  for (const [baseId, alts] of Object.entries(SUBS || {})) {
    const base = staticExerciseMeta[baseId];
    for (const a of Array.isArray(alts) ? alts : []) {
      put({ ...a, sets: a.sets ?? base?.sets ?? null, pattern: a.pattern ?? base?.pattern ?? null });
    }
  }
  return staticExerciseMeta;
}

function resolveExerciseInfo(exId, customExercises) {
  const free = resolveFreeExercise(exId, customExercises || []);
  const stat = getStaticExerciseMeta()[exId] || null;
  const muscleMap = exerciseMuscles(exId, customExercises || null);
  const groupSet = new Set([
    ...Object.keys(muscleMap).filter((g) => MUSCLE_GROUPS[g]),
    ...(Array.isArray(free.groups) ? free.groups.filter((g) => MUSCLE_GROUPS[g]) : []),
  ]);
  return {
    id: exId,
    name: free.name || stat?.name || exId,
    reps: stat?.reps || free.reps || "8–12",
    sets: stat?.sets ?? null,
    groups: [...groupSet],
    loadUnit: stat?.loadUnit || free.loadUnit || "kg",
    maxLoadKg: stat?.maxLoadKg ?? free.maxLoadKg ?? null,
    stepLb: stat?.stepLb ?? free.stepLb ?? null,
    plateLb: stat?.plateLb ?? free.plateLb ?? 10,
    unilateralId: stat?.unilateralId || free.unilateralId || null,
  };
}

// ───────────────────────── 3. summarizeWindow ─────────────────────────

/**
 * Resumen determinista del rango inclusivo [from, to] (YYYY-MM-DD).
 */
export function summarizeWindow(state, { from, to, bevelHistory = null } = {}) {
  const st = normalizeState(state);
  const endKey = isDateKey(to) ? to : dkey();
  const startKey = isDateKey(from) ? from : shiftDate(endKey, -6);
  const fromNorm = startKey <= endKey ? startKey : endKey;
  const toNorm = startKey <= endKey ? endKey : startKey;
  const dates = datesInRange(fromNorm, toNorm);

  const { valid: allWorkouts, byDate: workoutsByDate } = extractWorkouts(st);
  const { fromFitbitByDate } = resolveWindowWorkoutLinks(st, allWorkouts, dates);
  const bevel = ensureBevelHistory(st, toNorm, dates.length, bevelHistory, allWorkouts);
  const prefs = normalizeHealthPrefs(st.healthPrefs);
  const hrvSeries = seriesOf(st.vitals || {}, "hrv");

  // 1. Recovery
  const recScores = [];
  let lowDays = 0;
  let highDays = 0;
  for (const d of dates) {
    const rec = bevel.byDate[d]?.recovery;
    if (rec && isNum(rec.score)) {
      recScores.push(rec.score);
      if (rec.score < 34) lowDays += 1;
      if (rec.score >= 67) highDays += 1;
    }
  }
  const recovery = {
    avg: recScores.length ? r1(mean(recScores)) : null,
    min: recScores.length ? Math.min(...recScores) : null,
    max: recScores.length ? Math.max(...recScores) : null,
    lowDays,
    highDays,
    n: recScores.length,
  };

  // 2. Biometrics
  const hrvVals = [];
  const rhrVals = [];
  const respVals = [];
  const spo2Vals = [];
  const tempVals = [];
  const stressVals = [];
  const stepsVals = [];
  let vitalsDays = 0;

  for (const d of dates) {
    const v = st.vitals?.[d];
    if (!v || typeof v !== "object") continue;
    let dayHasAny = false;
    if (isNum(v.hrv) && v.hrv > 0) { hrvVals.push(v.hrv); dayHasAny = true; }
    if (isNum(v.rhr) && v.rhr > 0) { rhrVals.push(v.rhr); dayHasAny = true; }
    if (isNum(v.resp) && v.resp > 0) { respVals.push(v.resp); dayHasAny = true; }
    if (isNum(v.spo2) && v.spo2 > 0) { spo2Vals.push(v.spo2); dayHasAny = true; }
    if (isNum(v.tempDev)) { tempVals.push(v.tempDev); dayHasAny = true; }
    if (isNum(v.steps) && v.steps > 0) { stepsVals.push(v.steps); dayHasAny = true; }
    const hrvRange = trendCard(hrvSeries, d, { sparkDays: 1 }).range;
    const stDay = dailyStress(v, { age: prefs.age, maxHr: prefs.maxHr, hrvRange });
    if (isNum(stDay.score)) { stressVals.push(stDay.score); dayHasAny = true; }
    if (dayHasAny) vitalsDays += 1;
  }

  const biometrics = {
    hrvMed: hrvVals.length ? r1(median(hrvVals)) : null,
    rhrMed: rhrVals.length ? r1(median(rhrVals)) : null,
    respMed: respVals.length ? r1(median(respVals)) : null,
    spo2Med: spo2Vals.length ? r1(median(spo2Vals)) : null,
    tempDevMed: tempVals.length ? r2(median(tempVals)) : null,
    stressAvg: stressVals.length ? r1(mean(stressVals)) : null,
    stepsAvg: stepsVals.length ? Math.round(mean(stepsVals)) : null,
    n: vitalsDays,
    counts: {
      hrv: hrvVals.length,
      rhr: rhrVals.length,
      resp: respVals.length,
      spo2: spo2Vals.length,
      tempDev: tempVals.length,
      stress: stressVals.length,
      steps: stepsVals.length,
    },
  };

  // 3. Sleep
  const sleepMins = [];
  const bedMins = [];
  const sleepScores = [];
  const sleepEffs = [];
  let nights7h = 0;
  let nightsUnder6h = 0;

  for (const d of dates) {
    const night = st.sleep?.[d];
    if (night && isNum(night.min) && night.min > 0) {
      sleepMins.push(night.min);
      if (night.min >= SLEEP_GOAL_MIN) nights7h += 1;
      if (night.min < POOR_SLEEP_MIN) nightsUnder6h += 1;
      const bm = bedMinutes(night.bed);
      if (bm != null) bedMins.push(bm);
    }
    const bs = bevel.byDate[d]?.sleep;
    if (bs && isNum(bs.score)) sleepScores.push(bs.score);
    if (bs && isNum(bs.eff)) sleepEffs.push(bs.eff);
  }

  const sleep = {
    avgMin: sleepMins.length ? Math.round(mean(sleepMins)) : null,
    medBedMin: bedMins.length ? Math.round(median(bedMins)) : null,
    nights7h,
    nightsUnder6h,
    avgScore: sleepScores.length ? r1(mean(sleepScores)) : null,
    avgEff: sleepEffs.length ? r3(mean(sleepEffs)) : null,
    n: sleepMins.length,
  };

  // 4. Training
  let sessionsShift = 0;
  let sessionsFree = 0;
  let sessionsFitbit = 0;
  let activeDays = 0;
  const strainScores = [];
  const cardioLoads = [];
  const muscularLoads = [];

  for (const d of dates) {
    const logR = st.log?.[d]?.r || null;
    const isShift = Boolean(logR && logR !== "free");
    const isFree = logR === "free" || hasFreeWorkout(st.setLog, d);
    const isFitbitSession = Boolean(!logR && fromFitbitByDate[d]);
    const hasFit = (workoutsByDate[d] || []).some(isTrainingWorkout);
    if (isShift) sessionsShift += 1;
    if (isFree) sessionsFree += 1;
    if (isFitbitSession) sessionsFitbit += 1;
    if (isShift || isFree || hasFit || isFitbitSession) activeDays += 1;

    if (hasDayDataRecord(st, d, workoutsByDate) && bevel.byDate[d]?.strain) {
      const s = bevel.byDate[d].strain;
      if (isNum(s.score)) strainScores.push(s.score);
      if (isNum(s.cardioLoad)) cardioLoads.push(s.cardioLoad);
      if (isNum(s.muscularLoad)) muscularLoads.push(s.muscularLoad);
    }
  }

  const byKind = emptyByKind();
  let workoutsFitbit = 0;
  let totalMin = 0;
  let extraCount = 0;
  let extraMin = 0;
  for (const w of allWorkouts) {
    if (w.date < fromNorm || w.date > toNorm) continue;
    const m = w.min || 0;
    if (isExtraActivity(w)) {
      extraCount += 1;
      extraMin += m;
      continue;
    }
    workoutsFitbit += 1;
    totalMin += m;
    byKind[w.kind].count += 1;
    byKind[w.kind].min += m;
  }

  const training = {
    sessionsShift,
    sessionsFree,
    sessionsFitbit,
    workoutsFitbit,
    totalMin,
    byKind,
    extraActivity: { count: extraCount, min: extraMin },
    strainAvg: strainScores.length ? r1(mean(strainScores)) : null,
    cardioLoadAvg: cardioLoads.length ? r1(mean(cardioLoads)) : null,
    muscularLoadAvg: muscularLoads.length ? r1(mean(muscularLoads)) : null,
    activeDays,
    n: strainScores.length,
  };

  // 5. Habits
  const activeDefs = resolveHabitDefs(st.habitDefs);
  const reqDefs = activeDefs.filter((d) => !d.group || d.group === "req");
  let habitDaysWithData = 0;
  let reqAllDays = 0;
  let reqDoneSum = 0;
  let miniUsedDays = 0;
  const habitCounters = activeDefs.map((def) => ({
    id: def.id,
    label: def.label || def.id,
    group: def.group || "req",
    done: 0,
    mini: 0,
  }));

  for (const d of dates) {
    const dayMap = st.habits?.[d];
    if (hasAnyKeys(dayMap)) habitDaysWithData += 1;
    let dayReqDone = 0;
    let dayUsedMini = false;

    for (let i = 0; i < activeDefs.length; i++) {
      const def = activeDefs[i];
      const done = isHabitDoneOrMiniPure(def, dayMap);
      const mini = isHabitMiniOnly(def, dayMap);
      if (done) habitCounters[i].done += 1;
      if (mini) {
        habitCounters[i].mini += 1;
        dayUsedMini = true;
      }
      if ((!def.group || def.group === "req") && done) dayReqDone += 1;
    }
    if (dayUsedMini) miniUsedDays += 1;
    reqDoneSum += dayReqDone;
    if (reqDefs.length > 0 && dayReqDone === reqDefs.length) reqAllDays += 1;
  }

  const habits = {
    reqAllDaysPct: habitDaysWithData > 0 && reqDefs.length > 0
      ? Math.round((reqAllDays / dates.length) * 100)
      : null,
    avgReqRate: habitDaysWithData > 0 && reqDefs.length > 0
      ? Math.round((reqDoneSum / (dates.length * reqDefs.length)) * 100)
      : null,
    miniUsedDays,
    n: habitDaysWithData,
    byHabit: habitCounters.map((h) => ({
      ...h,
      days: dates.length,
      rate: habitDaysWithData > 0 ? Math.round((h.done / dates.length) * 100) : null,
    })),
  };

  // 6. Dopamine
  const dopaDefs = normalizeDopamineDefs(st.dopamineDefs);
  let goodTotal = 0;
  let cheapTotal = 0;
  let overLimitDays = 0;
  let failedDays = 0;
  let dopaDaysWithData = 0;

  for (const d of dates) {
    const dayObj = st.dopamine?.[d];
    let dayActive = false;
    let dayOver = false;
    for (const def of dopaDefs) {
      const c = dopamineDayCount(st.dopamine, d, def.id);
      if (c > 0) dayActive = true;
      if (def.kind === "cheap") {
        cheapTotal += c;
        if (isOverLimit(def, c)) dayOver = true;
      } else {
        goodTotal += c;
      }
    }
    if (dayActive || hasAnyKeys(dayObj)) dopaDaysWithData += 1;
    if (dayOver) overLimitDays += 1;
    if (dopamineDayFailures(st.dopamine, d, dopaDefs).length > 0) failedDays += 1;
  }

  const dopamine = {
    goodTotal,
    cheapTotal,
    overLimitDays,
    failedDays,
    daysWithData: dopaDaysWithData,
  };

  // 7. Identity votes
  const identityVotes = computeIdentityVotesForDates(st, dates, workoutsByDate, fromFitbitByDate);

  return {
    range: { from: fromNorm, to: toNorm, days: dates.length },
    recovery,
    biometrics,
    sleep,
    training,
    habits,
    dopamine,
    identityVotes,
  };
}

// ───────────────────────── 4. comparePeriods ─────────────────────────

function resolvePresetRanges(preset, todayKey, rangeA, rangeB) {
  if (rangeA && rangeB && isDateKey(rangeA.from) && isDateKey(rangeA.to) && isDateKey(rangeB.from) && isDateKey(rangeB.to)) {
    return {
      resolvedPreset: preset && preset !== "7d_vs_prev7d" ? preset : "custom",
      cur: { from: rangeA.from, to: rangeA.to },
      prev: { from: rangeB.from, to: rangeB.to },
    };
  }
  const p = preset || "7d_vs_prev7d";
  if (p === "14d_vs_prev14d") {
    return {
      resolvedPreset: p,
      cur: { from: shiftDate(todayKey, -13), to: todayKey },
      prev: { from: shiftDate(todayKey, -27), to: shiftDate(todayKey, -14) },
    };
  }
  if (p === "30d_vs_prev30d") {
    return {
      resolvedPreset: p,
      cur: { from: shiftDate(todayKey, -29), to: todayKey },
      prev: { from: shiftDate(todayKey, -59), to: shiftDate(todayKey, -30) },
    };
  }
  if (p === "week_vs_prev") {
    const thisMon = dkey(mondayOf(fromKey(todayKey)));
    const elapsed = dayDiff(todayKey, thisMon);
    const prevMon = shiftDate(thisMon, -7);
    return {
      resolvedPreset: p,
      cur: { from: thisMon, to: todayKey },
      prev: { from: prevMon, to: shiftDate(prevMon, elapsed) },
    };
  }
  if (p === "month_vs_prev") {
    const td = fromKey(todayKey);
    const y = td.getFullYear();
    const m = td.getMonth();
    const dom = td.getDate();
    const curFrom = dkey(new Date(y, m, 1));
    const prevStart = new Date(y, m - 1, 1);
    const prevLastDay = new Date(y, m, 0).getDate();
    const prevTo = dkey(new Date(prevStart.getFullYear(), prevStart.getMonth(), Math.min(dom, prevLastDay)));
    return {
      resolvedPreset: p,
      cur: { from: curFrom, to: todayKey },
      prev: { from: dkey(prevStart), to: prevTo },
    };
  }
  return {
    resolvedPreset: "7d_vs_prev7d",
    cur: { from: shiftDate(todayKey, -6), to: todayKey },
    prev: { from: shiftDate(todayKey, -13), to: shiftDate(todayKey, -7) },
  };
}

function metricDelta(cur, prev, dec = 1) {
  if (!isNum(cur) || !isNum(prev)) return { diff: null, pct: null };
  const diff = roundN(cur - prev, dec);
  const pct = prev !== 0 ? r1(((cur - prev) / Math.abs(prev)) * 100) : null;
  return { diff, pct };
}

function fmtMinEs(min) {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} h ${rem} min` : `${h} h`;
}

function buildComparisonHighlights(current, previous, deltas) {
  const candidates = [];
  const push = (magnitude, text) => {
    if (isNum(magnitude) && magnitude > 0) candidates.push({ magnitude, text });
  };

  if (deltas.recoveryAvg.diff != null && deltas.recoveryAvg.diff !== 0) {
    const d = deltas.recoveryAvg.diff;
    push(
      Math.abs(d) / 8,
      `Tu recuperación promedio ${d > 0 ? "subió" : "bajó"} ${Math.abs(d)} pts (${previous.recovery.avg}% → ${current.recovery.avg}%, n=${current.recovery.n} vs ${previous.recovery.n}).`,
    );
  }
  if (deltas.hrvMed.diff != null && deltas.hrvMed.diff !== 0) {
    const d = deltas.hrvMed.diff;
    const scale = Math.max(5, (previous.biometrics.hrvMed || 50) * 0.1);
    push(
      Math.abs(d) / scale,
      `Tu HRV mediana ${d > 0 ? "subió" : "bajó"} ${Math.abs(d)} ms (${previous.biometrics.hrvMed} → ${current.biometrics.hrvMed} ms).`,
    );
  }
  if (deltas.rhrMed.diff != null && deltas.rhrMed.diff !== 0) {
    const d = deltas.rhrMed.diff;
    push(
      Math.abs(d) / 2.5,
      `Tu pulso en reposo (RHR) ${d > 0 ? "subió" : "bajó"} ${Math.abs(d)} lpm (${previous.biometrics.rhrMed} → ${current.biometrics.rhrMed} lpm).`,
    );
  }
  if (deltas.sleepAvgMin.diff != null && deltas.sleepAvgMin.diff !== 0) {
    const d = deltas.sleepAvgMin.diff;
    push(
      Math.abs(d) / 20,
      `Dormiste ${Math.abs(d)} min ${d > 0 ? "más" : "menos"} por noche (${fmtMinEs(previous.sleep.avgMin)} → ${fmtMinEs(current.sleep.avgMin)}).`,
    );
  }
  if (deltas.stepsAvg.diff != null && deltas.stepsAvg.diff !== 0) {
    const d = deltas.stepsAvg.diff;
    push(
      Math.abs(d) / 1000,
      `Tus pasos diarios ${d > 0 ? "subieron" : "bajaron"} en ${Math.abs(d)} (${previous.biometrics.stepsAvg} → ${current.biometrics.stepsAvg}/día).`,
    );
  }
  if (deltas.trainingMin.diff != null && deltas.trainingMin.diff !== 0 && (current.training.totalMin > 0 || previous.training.totalMin > 0)) {
    const d = deltas.trainingMin.diff;
    push(
      Math.abs(d) / 30,
      `Sumaste ${Math.abs(d)} min ${d > 0 ? "más" : "menos"} de entreno (${previous.training.totalMin} → ${current.training.totalMin} min).`,
    );
  }
  if (deltas.strainAvg.diff != null && deltas.strainAvg.diff !== 0) {
    const d = deltas.strainAvg.diff;
    push(
      Math.abs(d) / 10,
      `Tu Strain promedio ${d > 0 ? "subió" : "bajó"} ${Math.abs(d)} pts (${previous.training.strainAvg}% → ${current.training.strainAvg}%).`,
    );
  }
  if (deltas.habitsReqAllPct.diff != null && deltas.habitsReqAllPct.diff !== 0) {
    const d = deltas.habitsReqAllPct.diff;
    push(
      Math.abs(d) / 15,
      `Tus días con todos los hábitos obligatorios ${d > 0 ? "subieron" : "bajaron"} ${Math.abs(d)} pts (${previous.habits.reqAllDaysPct}% → ${current.habits.reqAllDaysPct}%).`,
    );
  }
  if (deltas.dopamineCheapTotal.diff != null && deltas.dopamineCheapTotal.diff !== 0) {
    const d = deltas.dopamineCheapTotal.diff;
    push(
      Math.abs(d) / 3,
      `Tu dopamina barata ${d > 0 ? "subió" : "bajó"} en ${Math.abs(d)} registros (${previous.dopamine.cheapTotal} → ${current.dopamine.cheapTotal}).`,
    );
  }

  candidates.sort((a, b) => b.magnitude - a.magnitude || a.text.localeCompare(b.text));
  const strong = candidates.filter((c) => c.magnitude >= 0.15);
  const picked = strong.length >= 3 ? strong.slice(0, 5) : candidates.slice(0, 5);
  return picked.map((c) => c.text);
}

/**
 * Compara dos ventanas temporales (presets o rangos arbitrarios rangeA/rangeB).
 */
export function comparePeriods(state, { preset = "7d_vs_prev7d", rangeA = null, rangeB = null, today = null, bevelHistory = null } = {}) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const { resolvedPreset, cur, prev } = resolvePresetRanges(preset, todayKey, rangeA, rangeB);

  const maxTo = cur.to >= prev.to ? cur.to : prev.to;
  const minFrom = cur.from <= prev.from ? cur.from : prev.from;
  const span = Math.max(1, dayDiff(maxTo, minFrom) + 1);
  const { valid: allWorkouts } = extractWorkouts(st);
  const bevel = ensureBevelHistory(st, maxTo, span, bevelHistory, allWorkouts);

  const current = summarizeWindow(st, { from: cur.from, to: cur.to, bevelHistory: bevel });
  const previous = summarizeWindow(st, { from: prev.from, to: prev.to, bevelHistory: bevel });

  const hasTrainCur = current.training.workoutsFitbit > 0 || current.training.activeDays > 0;
  const hasTrainPrev = previous.training.workoutsFitbit > 0 || previous.training.activeDays > 0;

  const deltas = {
    recoveryAvg: metricDelta(current.recovery.avg, previous.recovery.avg, 1),
    hrvMed: metricDelta(current.biometrics.hrvMed, previous.biometrics.hrvMed, 1),
    rhrMed: metricDelta(current.biometrics.rhrMed, previous.biometrics.rhrMed, 1),
    stressAvg: metricDelta(current.biometrics.stressAvg, previous.biometrics.stressAvg, 1),
    stepsAvg: metricDelta(current.biometrics.stepsAvg, previous.biometrics.stepsAvg, 0),
    sleepAvgMin: metricDelta(current.sleep.avgMin, previous.sleep.avgMin, 0),
    sleepAvgScore: metricDelta(current.sleep.avgScore, previous.sleep.avgScore, 1),
    trainingMin: hasTrainCur || hasTrainPrev
      ? metricDelta(current.training.totalMin, previous.training.totalMin, 0)
      : { diff: null, pct: null },
    strainAvg: metricDelta(current.training.strainAvg, previous.training.strainAvg, 1),
    habitsReqAllPct: metricDelta(current.habits.reqAllDaysPct, previous.habits.reqAllDaysPct, 0),
    habitsAvgReqRate: metricDelta(current.habits.avgReqRate, previous.habits.avgReqRate, 0),
    dopamineCheapTotal: current.dopamine.daysWithData > 0 && previous.dopamine.daysWithData > 0
      ? metricDelta(current.dopamine.cheapTotal, previous.dopamine.cheapTotal, 0)
      : { diff: null, pct: null },
    dopamineGoodTotal: current.dopamine.daysWithData > 0 && previous.dopamine.daysWithData > 0
      ? metricDelta(current.dopamine.goodTotal, previous.dopamine.goodTotal, 0)
      : { diff: null, pct: null },
  };

  const highlights = buildComparisonHighlights(current, previous, deltas);

  return {
    preset: resolvedPreset,
    current,
    previous,
    deltas,
    highlights,
  };
}

// ───────────────────────── 5. computeStrengthProgression ─────────────────────────

function epley1RM(kg, reps) {
  if (!isNum(kg) || kg <= 0 || !isNum(reps) || reps <= 0) return null;
  return reps === 1 ? kg : kg * (1 + reps / 30);
}

function collectExerciseSessions(st, fromKeyStr, toKeyStr) {
  const setLog = st.setLog && typeof st.setLog === "object" ? st.setLog : {};
  const loads = st.loads && typeof st.loads === "object" ? st.loads : {};
  const byExByDate = new Map();

  const dates = Object.keys(setLog)
    .filter((d) => isDateKey(d) && d >= fromKeyStr && d <= toKeyStr)
    .sort();

  for (const date of dates) {
    const dayObj = setLog[date];
    if (!dayObj || typeof dayObj !== "object") continue;
    for (const [rid, exMap] of Object.entries(dayObj)) {
      if (!exMap || typeof exMap !== "object") continue;
      for (const [exId, rawSeries] of Object.entries(exMap)) {
        if (!Array.isArray(rawSeries)) continue;
        const fallbackLoad = loads?.[date]?.[rid]?.[exId] || "";
        const valid = rawSeries
          .filter((s) => s && !isWarmupSet(s) && s.reps !== "" && s.reps != null && Number.isFinite(Number(s.reps)) && Number(s.reps) > 0)
          .map((s) => ({
            reps: Number(s.reps),
            load: s.load != null && String(s.load).trim() ? String(s.load).trim() : String(fallbackLoad || "").trim(),
          }));
        if (!valid.length) continue;

        if (!byExByDate.has(exId)) byExByDate.set(exId, new Map());
        const exMapByDate = byExByDate.get(exId);
        const existing = exMapByDate.get(date);
        if (existing) existing.series.push(...valid);
        else exMapByDate.set(date, { date, series: [...valid] });
      }
    }
  }
  return byExByDate;
}

/**
 * Progresión de fuerza por ejercicio en los últimos `days` días.
 */
export function computeStrengthProgression(
  state,
  { days = 90, exerciseId = null, muscleGroup = null, onlyStalled = false, today = null } = {},
) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const winDays = Math.max(1, Math.round(Number(days) || 90));
  const fromKeyStr = shiftDate(todayKey, -(winDays - 1));
  const customExercises = Array.isArray(st.customExercises) ? st.customExercises : [];

  const byExByDate = collectExerciseSessions(st, fromKeyStr, todayKey);
  const results = [];

  for (const [exId, dateMap] of byExByDate.entries()) {
    if (exerciseId && exId !== exerciseId) continue;
    const meta = resolveExerciseInfo(exId, customExercises);
    if (muscleGroup && !meta.groups.includes(muscleGroup)) continue;

    const timed = isTimedSpec(meta.reps);
    const loadOpts = { defaultUnit: meta.loadUnit || "kg", plateLb: meta.plateLb || 10 };
    const sessions = [...dateMap.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((sess) => {
        let topKg = null;
        let maxReps = 0;
        let best1RM = null;
        for (const s of sess.series) {
          if (s.reps > maxReps) maxReps = s.reps;
          if (!timed) {
            const kg = parseLoad(s.load, loadOpts);
            if (kg != null) {
              if (topKg == null || kg > topKg) topKg = kg;
              const est = epley1RM(kg, s.reps);
              if (est != null && (best1RM == null || est > best1RM)) best1RM = est;
            }
          }
        }
        const volRaw = timed || topKg == null ? null : seriesVolume(sess.series, { timed, ...loadOpts });
        const volume = volRaw != null && volRaw > 0 ? volRaw : null;
        return {
          date: sess.date,
          series: sess.series,
          topKg,
          maxReps,
          volume,
          est1RM: best1RM != null ? r1(best1RM) : null,
        };
      });

    if (!sessions.length) continue;

    const first = sessions[0];
    const last = sessions[sessions.length - 1];
    const kgs = sessions.map((s) => s.topKg).filter(isNum);
    const firstTopKg = first.topKg != null ? first.topKg : (kgs.length ? kgs[0] : null);
    const lastTopKg = last.topKg != null ? last.topKg : null;
    const maxKg = kgs.length ? Math.max(...kgs) : null;
    const deltaKg = firstTopKg != null && lastTopKg != null ? r1(lastTopKg - firstTopKg) : null;

    const vols = sessions.map((s) => s.volume).filter(isNum);
    const lastVolume = last.volume != null ? last.volume : null;
    const avgVolume = vols.length ? r1(mean(vols)) : null;

    const est1RM = last.est1RM != null ? last.est1RM : null;

    let stalled = false;
    if (sessions.length >= 3) {
      const tail = sessions.slice(-3);
      const baseKg = tail[0].topKg;
      const baseReps = tail[0].maxReps;
      const loadUp = tail.slice(1).some((s) => s.topKg != null && (baseKg == null || s.topKg > baseKg));
      const repsUp = tail.slice(1).some((s) => s.maxReps > baseReps);
      stalled = !loadUp && !repsUp;
    }

    if (onlyStalled && !stalled) continue;

    const nextTarget = suggestProgression(last.series, meta.reps, meta.sets || last.series.length, meta);

    results.push({
      id: exId,
      name: meta.name,
      groups: meta.groups,
      sessionsCount: sessions.length,
      firstDate: first.date,
      lastDate: last.date,
      firstTopKg,
      lastTopKg,
      maxKg,
      deltaKg,
      lastVolume,
      avgVolume,
      est1RM,
      stalled,
      nextTarget,
    });
  }

  results.sort((a, b) => (
    b.lastDate.localeCompare(a.lastDate)
    || b.sessionsCount - a.sessionsCount
    || a.id.localeCompare(b.id)
  ));
  return results;
}

// ───────────────────────── 6. computeCorrelations ─────────────────────────

function buildCorrelationEntry({ id, factorLabel, outcomeLabel, unit, trueVals, falseVals, minGroupN, scale }) {
  const nTrue = trueVals.length;
  const nFalse = falseVals.length;
  const avgTrue = nTrue > 0 ? r1(mean(trueVals)) : null;
  const avgFalse = nFalse > 0 ? r1(mean(falseVals)) : null;
  const diff = avgTrue != null && avgFalse != null ? r1(avgTrue - avgFalse) : null;
  const direction = diff == null ? null : diff > 0 ? "positive" : diff < 0 ? "negative" : "neutral";
  const reliable = nTrue >= minGroupN && nFalse >= minGroupN;
  const _score = diff != null ? Math.abs(diff) / (scale || 1) : -1;

  return {
    id,
    factorLabel,
    outcomeLabel,
    unit,
    whenTrue: { avg: avgTrue, n: nTrue },
    whenFalse: { avg: avgFalse, n: nFalse },
    diff,
    direction,
    reliable,
    _score,
  };
}

function isEveningWorkoutDay(st, dateKey, workoutsByDate) {
  const dayW = (workoutsByDate[dateKey] || []).filter(isTrainingWorkout);
  for (const w of dayW) {
    const dt = new Date(w.start);
    if (!Number.isNaN(dt.getTime()) && dt.getHours() >= 18) return true;
  }
  const logAt = Number(st.log?.[dateKey]?.at);
  if (Number.isFinite(logAt) && logAt > 0) {
    const dt = new Date(logAt);
    if (dkey(dt) === dateKey && dt.getHours() >= 18) return true;
  }
  const hasShiftOrFree = Boolean(st.log?.[dateKey] || hasFreeWorkout(st.setLog, dateKey));
  if (hasShiftOrFree) {
    const wpDay = resolveWeekPlanDay(st, dateKey);
    if (wpDay.office === true && wpDay.nightFree === true) return true;
  }
  return false;
}

/**
 * Evalúa pares fisiológicos predefinidos en una ventana de `days` días.
 */
export function computeCorrelations(state, { days = 60, minGroupN = 5, today = null, bevelHistory = null } = {}) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const winDays = Math.max(1, Math.round(Number(days) || 60));
  const minN = Math.max(1, Math.round(Number(minGroupN) || 5));
  const fromKeyStr = shiftDate(todayKey, -(winDays - 1));
  const dates = datesInRange(fromKeyStr, todayKey);

  const { valid: allWorkouts, byDate: workoutsByDate } = extractWorkouts(st);
  const { fromFitbitByDate: corrFitbit } = resolveWindowWorkoutLinks(st, allWorkouts, dates);
  const bevel = ensureBevelHistory(st, todayKey, winDays, bevelHistory, allWorkouts);
  const activeDefs = resolveHabitDefs(st.habitDefs);
  const reqDefs = activeDefs.filter((d) => !d.group || d.group === "req");
  const screensDef = activeDefs.find((d) => d.id === "o_screens")
    || activeDefs.find((d) => /pantalla|dispositivo|celular|screen/i.test(d.label || ""))
    || DEFAULT_HABIT_DEFS_PURE.find((d) => d.id === "o_screens");
  const dopaDefs = normalizeDopamineDefs(st.dopamineDefs);
  const cheapDefs = dopaDefs.filter((d) => d.kind === "cheap");
  const hasAnyDopamine = hasAnyKeys(st.dopamine);
  const hasAnyWeekPlan = Object.keys(st.weekPlan || {}).some((k) => isDateKey(k) && Array.isArray(st.weekPlan[k]?.office));

  // Acumuladores por par
  const buckets = {
    screens_sleep_min: [[], []],
    screens_bedtime: [[], []],
    screens_recovery: [[], []],
    dopa_sleep_min: [[], []],
    dopa_hrv: [[], []],
    dopa_habits: [[], []],
    strain_sleep_min: [[], []],
    strain_recovery: [[], []],
    evening_bedtime: [[], []],
    evening_sleep_score: [[], []],
    office_steps: [[], []],
    office_sleep_min: [[], []],
    office_session: [[], []],
  };

  const pushPair = (key, cond, val) => {
    if (!isNum(val)) return;
    buckets[key][cond ? 0 : 1].push(val);
  };

  for (const d of dates) {
    const nextD = shiftDate(d, 1);
    const nextSleep = st.sleep?.[nextD];
    const nextSleepMin = nextSleep && isNum(nextSleep.min) && nextSleep.min > 0 ? nextSleep.min : null;
    const nextBedMin = nextSleep ? bedMinutes(nextSleep.bed) : null;
    const nextSleepScore = bevel.byDate[nextD]?.sleep?.score ?? null;
    const nextRecovery = bevel.byDate[nextD]?.recovery?.score ?? null;
    const nextHrv = st.vitals?.[nextD] && isNum(st.vitals[nextD].hrv) && st.vitals[nextD].hrv > 0 ? st.vitals[nextD].hrv : null;
    const dayHabits = st.habits?.[d];
    const hasHabitsDay = hasAnyKeys(dayHabits);

    // 1. Pantallas nocturnas (o_screens)
    if (screensDef && hasHabitsDay) {
      const screensOff = isHabitDoneOrMiniPure(screensDef, dayHabits);
      pushPair("screens_sleep_min", screensOff, nextSleepMin);
      pushPair("screens_bedtime", screensOff, nextBedMin);
      pushPair("screens_recovery", screensOff, nextRecovery);
    }

    // 2. Dopamina barata (día limpio vs. sobre límite/fallado)
    if (hasAnyDopamine && (hasAnyKeys(st.dopamine?.[d]) || hasHabitsDay)) {
      const over = cheapDefs.some((def) => isOverLimit(def, dopamineDayCount(st.dopamine, d, def.id)));
      const failed = dopamineDayFailures(st.dopamine, d, dopaDefs).length > 0;
      const cleanDay = !over && !failed;
      pushPair("dopa_sleep_min", cleanDay, nextSleepMin);
      pushPair("dopa_hrv", cleanDay, nextHrv);
      if (hasHabitsDay && reqDefs.length > 0) {
        const doneReq = reqDefs.filter((def) => isHabitDoneOrMiniPure(def, dayHabits)).length;
        pushPair("dopa_habits", cleanDay, Math.round((doneReq / reqDefs.length) * 100));
      }
    }

    // 3. Strain alto (>= 65) vs. bajo (< 45)
    if (hasDayDataRecord(st, d, workoutsByDate) && bevel.byDate[d]?.strain) {
      const strainScore = bevel.byDate[d].strain.score;
      if (isNum(strainScore) && (strainScore >= 65 || strainScore < 45)) {
        const highStrain = strainScore >= 65;
        pushPair("strain_sleep_min", highStrain, nextSleepMin);
        pushPair("strain_recovery", highStrain, nextRecovery);
      }
    }

    // 4. Entreno nocturno vs. matutino / descanso
    if (nextBedMin != null || isNum(nextSleepScore)) {
      const evening = isEveningWorkoutDay(st, d, workoutsByDate);
      pushPair("evening_bedtime", evening, nextBedMin);
      pushPair("evening_sleep_score", evening, nextSleepScore);
    }

    // 5. Día de oficina vs. casa en weekPlan
    if (hasAnyWeekPlan) {
      const wpDay = resolveWeekPlanDay(st, d);
      if (wpDay.office !== null) {
        const steps = st.vitals?.[d] && isNum(st.vitals[d].steps) && st.vitals[d].steps > 0 ? st.vitals[d].steps : null;
        pushPair("office_steps", wpDay.office, steps);
        pushPair("office_sleep_min", wpDay.office, nextSleepMin);
        if (hasDayDataRecord(st, d, workoutsByDate) || hasHabitsDay) {
          const dayW = workoutsByDate[d] || [];
          const fitSession = Boolean(corrFitbit[d]) || dayW.some((w) => (w.kind === "strength" || w.kind === "run") && (w.min || 0) >= FIT_SESSION_MIN);
          const sessionDone = Boolean(st.log?.[d] || hasFreeWorkout(st.setLog, d) || fitSession);
          pushPair("office_session", wpDay.office, sessionDone ? 100 : 0);
        }
      }
    }
  }

  const specs = [
    ["screens_sleep_min", "Dejar pantallas a tiempo", "Duración de sueño esa noche", "min", 25],
    ["screens_bedtime", "Dejar pantallas a tiempo", "Hora de acostarse", "min", 25],
    ["screens_recovery", "Dejar pantallas a tiempo", "Recuperación al día siguiente", "pts", 10],
    ["dopa_sleep_min", "Dopamina barata controlada (en límite)", "Duración de sueño esa noche", "min", 25],
    ["dopa_hrv", "Dopamina barata controlada (en límite)", "HRV al día siguiente", "ms", 10],
    ["dopa_habits", "Dopamina barata controlada (en límite)", "Cumplimiento de hábitos obligatorios", "%", 15],
    ["strain_sleep_min", "Strain alto (≥ 65) vs. bajo (< 45)", "Duración de sueño esa noche", "min", 25],
    ["strain_recovery", "Strain alto (≥ 65) vs. bajo (< 45)", "Recuperación al día siguiente", "pts", 10],
    ["evening_bedtime", "Entreno nocturno vs. matutino/descanso", "Hora de acostarse", "min", 25],
    ["evening_sleep_score", "Entreno nocturno vs. matutino/descanso", "Sleep Score esa noche", "pts", 10],
    ["office_steps", "Día de oficina vs. casa", "Pasos diarios", "pasos", 1500],
    ["office_sleep_min", "Día de oficina vs. casa", "Duración de sueño esa noche", "min", 25],
    ["office_session", "Día de oficina vs. casa", "Cumplimiento de sesión", "%", 20],
  ];

  const entries = specs.map(([id, factorLabel, outcomeLabel, unit, scale]) => buildCorrelationEntry({
    id,
    factorLabel,
    outcomeLabel,
    unit,
    trueVals: buckets[id][0],
    falseVals: buckets[id][1],
    minGroupN: minN,
    scale,
  }));

  entries.sort((a, b) => (
    Number(b.reliable) - Number(a.reliable)
    || b._score - a._score
    || (b.whenTrue.n + b.whenFalse.n) - (a.whenTrue.n + a.whenFalse.n)
    || a.id.localeCompare(b.id)
  ));

  return entries.map(({ _score, ...pub }) => pub);
}

/**
 * Calcula frescura muscular de hoy, recomendación actual y proyección teórica «mañana» (+24 h)
 * reutilizando exactamente `muscleGroups`, `recommendTraining` y `projectMuscleFreshness` (sin notas ni logros).
 */
export function computeBodyReadiness(
  state,
  { today = null, days = 7, assumePlannedToday = false, now = null, bevelHistory = null } = {},
) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const tomorrowKey = shiftDate(todayKey, 1);

  const { valid: cleanWorkouts } = extractWorkouts(st);
  const bevel = ensureBevelHistory(st, todayKey, 90, bevelHistory, cleanWorkouts);
  const rec = bevel.byDate[todayKey]?.recovery || null;
  const recoveryScore = rec && isNum(rec.score) ? rec.score : null;

  const wpToday = resolveWeekPlanDay(st, todayKey);
  const wpTomorrow = resolveWeekPlanDay(st, tomorrowKey);

  const thisMon = dkey(mondayOf(fromKey(todayKey)));
  const weekDates = datesInRange(thisMon, todayKey);
  const { fromFitbitByDate: weekFitbit } = resolveWindowWorkoutLinks(st, cleanWorkouts, weekDates);

  const weekPlan = st.weekPlan && typeof st.weekPlan === "object" ? st.weekPlan : null;
  const thisWeekEntry = weekPlan && typeof weekPlan[thisMon] === "object" ? weekPlan[thisMon] : null;
  const todayTargets = thisWeekEntry?.targets || weekPlan?.defaultTargets || null;

  const tomorrowMon = dkey(mondayOf(fromKey(tomorrowKey)));
  const tomorrowWeekEntry = weekPlan && typeof weekPlan[tomorrowMon] === "object" ? weekPlan[tomorrowMon] : null;
  const tomorrowTargets = tomorrowWeekEntry?.targets || weekPlan?.defaultTargets || null;

  const priorDoneCodes = [];
  for (const d of weekDates) {
    if (d >= todayKey) continue;
    const rid = st.log?.[d]?.r || weekFitbit[d] || null;
    if (rid && MAIN_ROUTINES.has(rid)) priorDoneCodes.push(rid);
  }
  const doneToday = st.log?.[todayKey]?.r
    || weekFitbit[todayKey]
    || (hasFreeWorkout(st.setLog, todayKey) ? "free" : null);

  const weekDone = effectiveWeekDone({ doneCodes: priorDoneCodes, targets: todayTargets });
  const isNewWeekTomorrow = fromKey(tomorrowKey).getDay() === 1;
  const todayMain = doneToday && MAIN_ROUTINES.has(doneToday) ? doneToday : null;
  const tomorrowDoneCodes = isNewWeekTomorrow
    ? []
    : [...priorDoneCodes, ...(todayMain ? [todayMain] : [])];

  const mg = muscleGroups(st.setLog || {}, todayKey, {
    log: st.log || null,
    workouts: cleanWorkouts,
    customExercises: st.customExercises || null,
    soreness: st.soreness || null,
    now,
    days,
  });

  const recTrain = recommendTraining({
    groups: mg.groups,
    recovery: recoveryScore,
    plannedRid: wpToday.plannedRid,
    doneToday,
    weekDone,
    routineVariants: st.routineVariants || {},
    setLog: st.setLog || null,
    today: todayKey,
    workouts: cleanWorkouts,
  });

  const proj = projectMuscleFreshness(st.setLog || {}, todayKey, {
    log: st.log || null,
    workouts: cleanWorkouts,
    customExercises: st.customExercises || null,
    soreness: st.soreness || null,
    now,
    days,
    assumePlannedToday: assumePlannedToday === true,
    plannedTodayRid: !doneToday ? wpToday.plannedRid : null,
    plannedTodayFitbit: !doneToday ? wpToday.plannedFitbit : null,
    doneToday,
    plannedTomorrowRid: wpTomorrow.plannedRid,
    plannedTomorrowFitbit: wpTomorrow.plannedFitbit,
    tomorrowDoneCodes,
    weekTargets: tomorrowTargets,
    routineVariants: st.routineVariants || {},
  });

  const routineMetaById = Object.fromEntries(ROUTINES.map((r) => [r.id, r]));
  const ranking = recTrain.ranking.map((entry) => ({
    ...entry,
    short: routineMetaById[entry.rid]?.short || entry.rid,
    name: routineMetaById[entry.rid]?.name || entry.rid,
  }));

  return {
    date: todayKey,
    tomorrowDate: tomorrowKey,
    windowDays: days,
    recoveryScore,
    today: {
      plannedRid: wpToday.plannedRid,
      ...(wpToday.pinned ? { pinned: true } : {}),
      ...(wpToday.plannedFitbit && !doneToday ? { plannedFitbit: wpToday.plannedFitbit } : {}),
      doneToday,
      weekDone,
      counts: mg.counts,
      groups: mg.groups,
      recommendation: {
        rid: recTrain.rid,
        kind: recTrain.kind,
        readiness: recTrain.readiness,
        reason: recTrain.reason,
        fresh: recTrain.fresh,
        tired: recTrain.tired,
      },
      lowerBodyProtection: recTrain.lowerBodyProtection || null,
      ranking,
    },
    tomorrow: {
      date: proj.targetDate,
      hoursAhead: proj.hoursAhead,
      assumedToday: proj.assumedToday,
      plannedRid: wpTomorrow.plannedRid,
      ...(wpTomorrow.pinned ? { pinned: true } : {}),
      ...(wpTomorrow.plannedFitbit ? { plannedFitbit: wpTomorrow.plannedFitbit } : {}),
      counts: proj.counts,
      groups: proj.groups,
      deltas: proj.deltas,
      recommendation: proj.recommendation,
      lowerBodyProtection: proj.lowerBodyProtection || null,
      options: proj.options,
      allOptions: proj.allOptions,
    },
  };
}

// ───────────────────────── 7. buildCoachDigest ─────────────────────────

function buildTodayBevelAdjustment(rec, plannedRid, doneToday) {
  if (!rec || rec.mode === "missing") return null;
  const biometricsOff = rec.alert === "biometrics_off";
  const score = isNum(rec.score) ? Math.round(rec.score) : null;
  const zone = biometricsOff || (score != null && score <= 33) ? "low" : (rec.zone || null);
  if (!zone) return null;

  if (doneToday) {
    return { zone, action: "completed", recommendedCode: doneToday };
  }
  if (zone === "low" || biometricsOff) {
    if (!plannedRid || !MAIN_ROUTINES.has(plannedRid)) {
      return { zone, action: "keep_rest", recommendedCode: plannedRid };
    }
    return {
      zone,
      action: biometricsOff ? "rest" : "swap_low",
      originalCode: plannedRid,
      recommendedCode: biometricsOff ? null : "low",
    };
  }
  if (zone === "mid") {
    return {
      zone,
      action: plannedRid && MAIN_ROUTINES.has(plannedRid) ? "control_effort" : "keep_rest",
      recommendedCode: plannedRid,
    };
  }
  return {
    zone,
    action: plannedRid ? "ready_push" : "keep_rest",
    recommendedCode: plannedRid,
  };
}

function shortLabel(text, maxLen = 34) {
  const s = String(text || "").trim().replace(/\.+$/, "");
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

function compactTrend(tc) {
  return {
    value: tc.value,
    status: tc.status,
    range: tc.range,
    d7: tc.changes.d7,
    d30: tc.changes.d30,
  };
}

function compactComparison(comp) {
  const d = comp.deltas;
  return {
    range: `${comp.current.range.from}..${comp.current.range.to}`,
    deltas: {
      recoveryAvg: d.recoveryAvg.diff,
      hrvMed: d.hrvMed.diff,
      rhrMed: d.rhrMed.diff,
      sleepAvgMin: d.sleepAvgMin.diff,
      stepsAvg: d.stepsAvg.diff,
      trainingMin: d.trainingMin.diff,
      habitsReqAllPct: d.habitsReqAllPct.diff,
      dopamineCheap: d.dopamineCheapTotal.diff,
    },
    highlights: comp.highlights.slice(0, 2),
  };
}

function computeRecentRecords(st, todayKey, customExercises) {
  const fromKeyStr = shiftDate(todayKey, -89);
  const recentCutoff = shiftDate(todayKey, -13);
  const byExByDate = collectExerciseSessions(st, fromKeyStr, todayKey);
  const records = [];

  for (const [exId, dateMap] of byExByDate.entries()) {
    const sessions = [...dateMap.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (sessions.length < 2) continue;
    const last = sessions[sessions.length - 1];
    if (last.date < recentCutoff) continue;
    const prev = sessions[sessions.length - 2];
    const meta = resolveExerciseInfo(exId, customExercises);
    const timed = isTimedSpec(meta.reps);
    const rec = exerciseRecord(last.series, prev.series, { timed });
    if (rec) {
      records.push({
        id: exId,
        name: meta.name,
        date: last.date,
        type: rec.type,
        text: rec.text,
      });
    }
  }
  records.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return records.slice(0, 5);
}

/**
 * Construye el digest compacto (~3.5–5.5 KB JSON) listo para el Coach IA o MCP.
 * `includeJournal` es `false` por defecto: nunca incluye `reviews` ni `wins` salvo solicitud explícita.
 */
export function buildCoachDigest(state, { today = null, includeJournal = false } = {}) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const wantJournal = includeJournal === true;

  const { valid: cleanWorkouts, byDate: workoutsByDate } = extractWorkouts(st);
  const bevel = ensureBevelHistory(st, todayKey, 90, null, cleanWorkouts);
  const hrWorkouts = cleanWorkouts.filter((w) => !w.noHr);

  const bToday = bevel.byDate[todayKey] || null;
  const rec = bToday?.recovery || null;
  const dataPending = !rec || rec.mode === "missing";

  const hrvSeries = seriesOf(st.vitals || {}, "hrv");
  const rhrSeries = seriesOf(st.vitals || {}, "rhr");
  const sleepSeries = seriesOf(st.sleep || {}, "min");
  const stepsSeries = seriesOf(st.vitals || {}, "steps");

  const hrvTrend = trendCard(hrvSeries, todayKey, { sparkDays: 1 });
  const rhrTrend = trendCard(rhrSeries, todayKey, { sparkDays: 1 });
  const sleepTrend = trendCard(sleepSeries, todayKey, { sparkDays: 1 });
  const stepsTrend = trendCard(stepsSeries, todayKey, { sparkDays: 1 });

  const stressToday = dailyStress(st.vitals?.[todayKey], {
    age: bevel.prefs.age,
    maxHr: bevel.prefs.maxHr,
    hrvRange: hrvTrend.range,
  });

  // Semana actual, calendario y estado muscular (hoy + proyección mañana)
  const wpToday = resolveWeekPlanDay(st, todayKey);
  const body = computeBodyReadiness(st, { today: todayKey, bevelHistory: bevel });
  const doneToday = body.today.doneToday;

  // Hábitos de hoy y 30d
  const activeDefs = resolveHabitDefs(st.habitDefs);
  const todayHabits = st.habits?.[todayKey] || {};
  const habitsPending = activeDefs
    .filter((d) => !isHabitDoneOrMiniPure(d, todayHabits))
    .map((d) => ({ id: d.id, label: shortLabel(d.label, 24), group: d.group || "req" }));

  const allHabitStats = activeDefs.map((d) => computeHabitStatsPure(d, st.habits || {}, todayKey, 30));
  const habitsMissedYesterday = allHabitStats
    .filter((h) => h.missedYesterday)
    .map((h) => ({ id: h.id, label: shortLabel(h.label, 24) }));

  const topRisk = allHabitStats
    .filter((h) => h.missedYesterday || (h.rate30 != null && h.rate30 < 85))
    .sort((a, b) => (
      Number(b.missedYesterday) - Number(a.missedYesterday)
      || (a.rate30 ?? 101) - (b.rate30 ?? 101)
      || a.id.localeCompare(b.id)
    ))
    .slice(0, 4)
    .map((h) => ({
      id: h.id,
      label: shortLabel(h.label, 24),
      rate30: h.rate30,
      streak: h.currentStreak,
      ...(h.missedYesterday ? { missedYesterday: true } : {}),
    }));

  const bestStreaks = allHabitStats
    .filter((h) => h.currentStreak > 0)
    .sort((a, b) => b.currentStreak - a.currentStreak || b.bestStreak - a.bestStreak || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map((h) => ({
      id: h.id,
      label: shortLabel(h.label, 24),
      streak: h.currentStreak,
      best: h.bestStreak,
      rate30: h.rate30,
    }));

  // Tendencias y cargas
  const loadsRaw = trainingLoads(bevel, todayKey);
  const focus = cardioFocus(hrWorkouts, todayKey, { days: 30 });

  // Comparaciones 7d y 30d (reusando bevelHistory)
  const compWeek = comparePeriods(st, { preset: "7d_vs_prev7d", today: todayKey, bevelHistory: bevel });
  const compMonth = comparePeriods(st, { preset: "30d_vs_prev30d", today: todayKey, bevelHistory: bevel });

  // Fuerza
  const strengthAll = computeStrengthProgression(st, { days: 90, today: todayKey });
  const topProgressing = strengthAll
    .filter((e) => e.deltaKg != null && e.deltaKg > 0)
    .sort((a, b) => b.deltaKg - a.deltaKg || (b.est1RM || 0) - (a.est1RM || 0))
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      name: shortLabel(e.name, 28),
      firstKg: e.firstTopKg,
      lastKg: e.lastTopKg,
      deltaKg: e.deltaKg,
      est1RM: e.est1RM,
      n: e.sessionsCount,
    }));

  const stalled = strengthAll
    .filter((e) => e.stalled)
    .slice(0, 5)
    .map((e) => ({
      id: e.id,
      name: shortLabel(e.name, 28),
      lastKg: e.lastTopKg,
      n: e.sessionsCount,
      next: e.nextTarget?.text ? shortLabel(e.nextTarget.text, 42) : null,
    }));

  const recentRecords = computeRecentRecords(st, todayKey, st.customExercises || []).map((r) => ({
    ...r,
    name: shortLabel(r.name, 28),
  }));

  // Correlaciones (top 5 confiables o con señal, formato compacto para prompt)
  const allCorr = computeCorrelations(st, { days: 60, minGroupN: 5, today: todayKey, bevelHistory: bevel });
  const correlations = allCorr
    .filter((c) => c.diff != null)
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      factor: shortLabel(c.factorLabel, 30),
      outcome: shortLabel(c.outcomeLabel, 26),
      unit: c.unit,
      whenTrue: c.whenTrue,
      whenFalse: c.whenFalse,
      diff: c.diff,
      reliable: c.reliable,
    }));

  const hasTodayActivity = hasDayDataRecord(st, todayKey, workoutsByDate);

  const digest = {
    meta: {
      generatedFor: todayKey,
      units: { hrv: "ms", rhr: "lpm", sleep: "min", load: "kg", strain: "%", recovery: "%" },
      constraints: ["lowImpact", "kneeAnkleStability", "alwaysOfferNoJumpAlt"],
      journalIncluded: wantJournal,
    },
    today: {
      dataPending,
      recovery: rec
        ? {
            score: rec.score,
            zone: rec.zone,
            mode: rec.mode,
            calibration: rec.calibration,
            alert: rec.alert,
            hrv: rec.biomarkers?.hrv?.value ?? null,
            rhr: rec.biomarkers?.rhr?.value ?? null,
            tempDev: rec.biomarkers?.tempDev?.value ?? null,
            spo2: rec.biomarkers?.spo2?.value ?? null,
            resp: rec.biomarkers?.resp?.value ?? null,
          }
        : null,
      sleep: bToday?.sleep && isNum(bToday.sleep.min)
        ? {
            min: bToday.sleep.min,
            score: bToday.sleep.score,
            bed: bToday.sleep.bed,
            wake: bToday.sleep.wake,
            eff: bToday.sleep.eff,
            needMin: bToday.sleep.need?.needMin ?? null,
            debt7dMin: bToday.sleep.need?.debt7dMin ?? null,
          }
        : null,
      energyBank: bToday?.energyBank || { start: null, now: null },
      strain: bToday?.strain
        ? {
            score: hasTodayActivity ? bToday.strain.score : null,
            target: bToday.strain.target ? { min: bToday.strain.target.min, max: bToday.strain.target.max } : null,
            cardioLoad: hasTodayActivity ? bToday.strain.cardioLoad : null,
            muscularLoad: hasTodayActivity ? bToday.strain.muscularLoad : null,
          }
        : null,
      stress: stressToday,
      bevelAdjustment: buildTodayBevelAdjustment(rec, wpToday.plannedRid, doneToday),
      calendar: {
        office: wpToday.office,
        nightFree: wpToday.nightFree,
        examSoon: wpToday.examSoon,
        plannedRid: wpToday.plannedRid,
        ...(wpToday.pinned ? { pinned: true } : {}),
        ...(wpToday.plannedFitbit && !doneToday ? { plannedFitbit: wpToday.plannedFitbit } : {}),
        doneToday,
      },
      muscleReadiness: {
        counts: body.today.counts,
        tired: body.today.groups
          .filter((g) => g.status !== "recovered")
          .sort((a, b) => a.pct - b.pct)
          .slice(0, 5)
          .map((g) => ({ group: g.group, pct: g.pct, ...(g.manual ? { manual: true } : {}) })),
        recommendation: {
          rid: body.today.recommendation.rid,
          kind: body.today.recommendation.kind,
          readiness: body.today.recommendation.readiness,
          reason: body.today.recommendation.reason,
        },
        tomorrow: {
          counts: body.tomorrow.counts,
          tired: body.tomorrow.groups
            .filter((g) => g.status !== "recovered")
            .sort((a, b) => a.pct - b.pct)
            .slice(0, 4)
            .map((g) => ({ group: g.group, pct: g.pct })),
          options: body.tomorrow.options.slice(0, 3).map((o) => ({
            rid: o.rid,
            readiness: o.readiness,
            ...(o.planned ? { planned: true } : {}),
          })),
          ...(body.tomorrow.lowerBodyProtection ? { lowerBodyProtection: true } : {}),
        },
      },
      habitsPending,
      habitsMissedYesterday,
    },
    trends: {
      hrv: compactTrend(hrvTrend),
      rhr: compactTrend(rhrTrend),
      sleepMin: compactTrend(sleepTrend),
      steps: compactTrend(stepsTrend),
      trainingLoads: {
        cardio: {
          value: loadsRaw.cardio.value,
          optimal: loadsRaw.cardio.optimal,
          ratio: loadsRaw.cardio.ratio,
          status: loadsRaw.cardio.status,
        },
        muscular: {
          value: loadsRaw.muscular.value,
          optimal: loadsRaw.muscular.optimal,
          ratio: loadsRaw.muscular.ratio,
          status: loadsRaw.muscular.status,
        },
      },
      cardioFocus: focus,
    },
    comparisons: {
      week: compactComparison(compWeek),
      month: compactComparison(compMonth),
    },
    strength: {
      topProgressing,
      stalled,
      recentRecords,
    },
    habitsAndDopamine: {
      topRisk,
      bestStreaks,
      dopamine7d: compWeek.current.dopamine,
    },
    correlations,
  };

  if (wantJournal) {
    const winCutoff = shiftDate(todayKey, -13);
    const wins = (Array.isArray(st.wins) ? st.wins : [])
      .filter((w) => w && isDateKey(w.date) && w.date >= winCutoff && w.date <= todayKey && typeof w.text === "string" && w.text.trim())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map((w) => ({ date: w.date, text: w.text.trim() }));

    const reviewEntries = Object.entries(st.reviews && typeof st.reviews === "object" ? st.reviews : {})
      .filter(([mk, r]) => isDateKey(mk) && mk <= todayKey && r && typeof r === "object" && ((r.good && r.good.trim()) || (r.adjust && r.adjust.trim())))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 4)
      .map(([weekStart, r]) => ({
        weekStart,
        good: typeof r.good === "string" ? r.good.trim() : "",
        adjust: typeof r.adjust === "string" ? r.adjust.trim() : "",
      }));

    digest.journal = { wins, reviews: reviewEntries };
  }

  return digest;
}

// ───────────────────────── 8. getDayDetail ─────────────────────────

/**
 * Drill-down día por día validado a un máximo de 14 días.
 * Excluye `reviews` y `wins` salvo que `includeJournal: true`.
 */
export function getDayDetail(state, { from = null, to = null, includeJournal = false } = {}) {
  const st = normalizeState(state);
  const wantJournal = includeJournal === true;
  const endKey = isDateKey(to) ? to : (isDateKey(from) ? from : dkey());
  const startKey = isDateKey(from) ? from : endKey;
  const fromNorm = startKey <= endKey ? startKey : endKey;
  const toNorm = startKey <= endKey ? endKey : startKey;

  const span = dayDiff(toNorm, fromNorm) + 1;
  if (span > MAX_DAY_DETAIL_DAYS) {
    throw new RangeError(
      `getDayDetail permite un máximo de ${MAX_DAY_DETAIL_DAYS} días por consulta (se pidieron ${span} días).`,
    );
  }

  const dates = datesInRange(fromNorm, toNorm);
  const { valid: cleanWorkouts, byDate: workoutsByDate } = extractWorkouts(st);
  const { linkById } = resolveWindowWorkoutLinks(st, cleanWorkouts, dates);
  const bevel = ensureBevelHistory(st, toNorm, span, null, cleanWorkouts);

  const winsByDate = {};
  if (wantJournal) {
    for (const w of Array.isArray(st.wins) ? st.wins : []) {
      if (!w || !isDateKey(w.date) || typeof w.text !== "string" || !w.text.trim()) continue;
      if (!winsByDate[w.date]) winsByDate[w.date] = [];
      winsByDate[w.date].push({ id: w.id || null, date: w.date, text: w.text.trim() });
    }
  }

  return dates.map((date) => {
    const bDay = bevel.byDate[date] || null;
    const dayWorkouts = (workoutsByDate[date] || []).map((w) => {
      const linkInfo = linkById[w.id] || null;
      return {
        ...w,
        kindLabel: KIND_LABELS[w.kind] || "Otro",
        extraActivity: isExtraActivity(w),
        linkedTo: linkInfo ? linkInfo.linkedTo : null,
        linkSource: linkInfo ? linkInfo.linkSource : "none",
        zones: w.noHr ? null : (w.zones || null),
      };
    });

    const row = {
      date,
      sleep: st.sleep?.[date] || null,
      vitals: st.vitals?.[date] || null,
      workouts: dayWorkouts,
      setLog: st.setLog?.[date] || null,
      log: st.log?.[date] || null,
      freeSession: st.freeSessions?.[date] || null,
      habits: st.habits?.[date] || null,
      dopamine: st.dopamine?.[date] || null,
      soreness: st.soreness?.[date] || null,
      bevel: bDay
        ? {
            recovery: bDay.recovery,
            sleep: {
              score: bDay.sleep.score,
              min: bDay.sleep.min,
              eff: bDay.sleep.eff,
              need: bDay.sleep.need,
            },
            strain: {
              score: hasDayDataRecord(st, date, workoutsByDate) ? bDay.strain.score : null,
              target: bDay.strain.target,
              cardioLoad: bDay.strain.cardioLoad,
              muscularLoad: bDay.strain.muscularLoad,
              passiveLoad: bDay.strain.passiveLoad,
            },
            energyBank: bDay.energyBank,
          }
        : null,
    };

    if (wantJournal) {
      const mk = dkey(mondayOf(fromKey(date)));
      const rev = st.reviews?.[mk];
      row.wins = winsByDate[date] || [];
      row.review = rev && typeof rev === "object"
        ? {
            weekStart: mk,
            good: typeof rev.good === "string" ? rev.good : "",
            adjust: typeof rev.adjust === "string" ? rev.adjust : "",
          }
        : null;
    }

    return row;
  });
}

// ───────────────────────── 9. getLongTermHealth ─────────────────────────

function alignHealthWeekToMonday(weekStartKey) {
  // Si el reporte empieza en sábado o domingo (Google Health), +2 días cae dentro de su semana lun–dom principal;
  // si ya es lunes, +2 días es miércoles y mondayOf devuelve el mismo lunes.
  return dkey(mondayOf(addDays(fromKey(weekStartKey), 2)));
}

/**
 * Histórico largo combinando `health` (hasta 156 semanas) y `workouts` (hasta 400 días)
 * agregados por semana y tipo.
 */
export function getLongTermHealth(state, { weeks = 26, today = null } = {}) {
  const st = normalizeState(state);
  const todayKey = resolveToday(today);
  const cappedWeeks = Math.max(1, Math.min(MAX_LONG_TERM_WEEKS, Math.round(Number(weeks) || 26)));

  const thisMonday = dkey(mondayOf(fromKey(todayKey)));
  const firstMonday = shiftDate(thisMonday, -7 * (cappedWeeks - 1));

  // 1. Indexar semanas de `health`
  const healthByMonday = new Map();
  for (const raw of Array.isArray(st.health) ? st.health : []) {
    if (!raw || raw.hidden || !isDateKey(raw.weekStart) || raw.weekStart > todayKey) continue;
    const derived = deriveWeek(raw);
    if (!derived) continue;
    const mk = alignHealthWeekToMonday(derived.weekStart);
    if (mk < firstMonday || mk > thisMonday) continue;
    healthByMonday.set(mk, {
      weekStart: derived.weekStart,
      totalSteps: isNum(derived.totalSteps) && derived.totalSteps > 0 ? Math.round(derived.totalSteps) : null,
      avgSteps: isNum(derived.avgSteps) && derived.avgSteps > 0 ? Math.round(derived.avgSteps) : null,
      sleepAvgMin: isNum(derived.sleepAvgMin) && derived.sleepAvgMin > 0 ? Math.round(derived.sleepAvgMin) : null,
      restingHr: isNum(derived.restingHr) && derived.restingHr > 0 ? r1(derived.restingHr) : null,
      azmTotal: isNum(derived.azmTotal) && derived.azmTotal >= 0 ? Math.round(derived.azmTotal) : null,
      distanceKm: isNum(derived.distanceKm) && derived.distanceKm > 0 ? r1(derived.distanceKm) : null,
      weightKg: isNum(derived.weightKg) && derived.weightKg > 0 ? r1(derived.weightKg) : null,
    });
  }

  // 2. Agrupar `workouts` por semana (lunes) y tipo (caminatas cotidianas aparte como actividad extra)
  const { valid: allWorkouts } = extractWorkouts(st);
  const workoutsByMonday = new Map();
  for (const w of allWorkouts) {
    if (w.date > todayKey) continue;
    const mk = w.weekStart;
    if (mk < firstMonday || mk > thisMonday) continue;
    let bucket = workoutsByMonday.get(mk);
    if (!bucket) {
      bucket = { count: 0, totalMin: 0, byKind: emptyByKind(), extraActivity: { count: 0, min: 0 } };
      workoutsByMonday.set(mk, bucket);
    }
    const m = w.min || 0;
    if (isExtraActivity(w)) {
      bucket.extraActivity.count += 1;
      bucket.extraActivity.min += m;
      continue;
    }
    bucket.count += 1;
    bucket.totalMin += m;
    bucket.byKind[w.kind].count += 1;
    bucket.byKind[w.kind].min += m;
  }

  // 3. Combinar todas las semanas con datos dentro de la ventana en orden cronológico
  const allMondays = [...new Set([...healthByMonday.keys(), ...workoutsByMonday.keys()])].sort();

  const weekRows = allMondays.map((mk) => ({
    weekStart: mk,
    health: healthByMonday.get(mk) || null,
    workouts: workoutsByMonday.get(mk) || { count: 0, totalMin: 0, byKind: emptyByKind(), extraActivity: { count: 0, min: 0 } },
  }));

  // 4. Agregados con tamaños de muestra n y null explícito si faltan datos
  const stepsArr = [];
  const sleepArr = [];
  const rhrArr = [];
  const weightsArr = [];
  let weeksWithHealth = 0;
  let weeksWithWorkouts = 0;
  let totalWorkouts = 0;
  let totalWorkoutMin = 0;
  let totalExtraActivities = 0;
  let totalExtraMin = 0;
  const workoutsByKind = emptyByKind();

  for (const row of weekRows) {
    if (row.health) {
      weeksWithHealth += 1;
      if (isNum(row.health.avgSteps)) stepsArr.push(row.health.avgSteps);
      if (isNum(row.health.sleepAvgMin)) sleepArr.push(row.health.sleepAvgMin);
      if (isNum(row.health.restingHr)) rhrArr.push(row.health.restingHr);
      if (isNum(row.health.weightKg)) weightsArr.push(row.health.weightKg);
    }
    if (row.workouts.count > 0) {
      weeksWithWorkouts += 1;
      totalWorkouts += row.workouts.count;
      totalWorkoutMin += row.workouts.totalMin;
      for (const k of WORKOUT_KINDS) {
        workoutsByKind[k].count += row.workouts.byKind[k].count;
        workoutsByKind[k].min += row.workouts.byKind[k].min;
      }
    }
    if (row.workouts.extraActivity && row.workouts.extraActivity.count > 0) {
      totalExtraActivities += row.workouts.extraActivity.count;
      totalExtraMin += row.workouts.extraActivity.min;
    }
  }

  return {
    range: { from: firstMonday, to: todayKey, weeks: cappedWeeks },
    weeks: weekRows,
    summary: {
      weeksWithHealth,
      weeksWithWorkouts,
      totalWorkouts,
      totalWorkoutMin,
      totalExtraActivities,
      totalExtraMin,
      avgWeeklyWorkoutMin: weeksWithWorkouts > 0 ? Math.round(totalWorkoutMin / weeksWithWorkouts) : null,
      workoutsByKind,
      avgSteps: { value: stepsArr.length ? Math.round(mean(stepsArr)) : null, n: stepsArr.length },
      avgSleepMin: { value: sleepArr.length ? Math.round(mean(sleepArr)) : null, n: sleepArr.length },
      avgRestingHr: { value: rhrArr.length ? r1(mean(rhrArr)) : null, n: rhrArr.length },
      weightKg: {
        first: weightsArr.length ? weightsArr[0] : null,
        last: weightsArr.length ? weightsArr[weightsArr.length - 1] : null,
        delta: weightsArr.length >= 2 ? r1(weightsArr[weightsArr.length - 1] - weightsArr[0]) : null,
        n: weightsArr.length,
      },
    },
  };
}
