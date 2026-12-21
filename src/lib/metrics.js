// Métricas estilo Bevel que faltaban: tarjetas de tendencia, estrés diario, carga de
// entrenamiento (cardio y muscular), frescura muscular y Cardio Focus.
// Funciones puras: la UI solo las llama y pinta. Contrato completo en METRICAS.md.
import { dkey, fromKey, addDays, dayDiff, pruneDays } from "./dates.js";
import { median, mad, clamp, MAD_SCALE } from "./baselines.js";
import { ROUTINES, day3Exercises, routineById } from "../data/program.js";
import { SUBS, EXERCISE_LIBRARY } from "../data/subs.js";
import { normalizeWorkout, isExtraActivity, resolveWorkoutKind } from "./workouts.js";
import { isWarmupSet } from "./setLog.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const shift = (k, n) => dkey(addDays(fromKey(k), n));

export const TREND_WINDOWS = [3, 7, 14, 30, 90];

// ───────────────────────── Tarjetas de tendencia ─────────────────────────

/**
 * Tarjeta de tendencia (sparkline + pill de estado) para cualquier serie diaria.
 * @param {Record<string, number>} seriesByDate  { "2026-11-21": 113, ... }
 * @param {string} dateKey  Día a evaluar.
 * @param {{ baselineDays?: number, minFloor?: number, sparkDays?: number }} [opts]
 * @returns {{
 *   value: number|null, status: "missing"|"calibrating"|"below"|"normal"|"above",
 *   range: { low: number, high: number }|null,
 *   changes: Record<"d3"|"d7"|"d14"|"d30"|"d90", number|null>,
 *   spark: Array<{ date: string, value: number|null }>
 * }}
 */
export function trendCard(seriesByDate, dateKey, { baselineDays = 30, minFloor = 0.5, sparkDays = 30 } = {}) {
  const s = seriesByDate && typeof seriesByDate === "object" ? seriesByDate : {};
  const val = (k) => (isNum(s[k]) ? s[k] : null);
  const value = val(dateKey);

  const prior = [];
  for (let i = 1; i <= baselineDays; i++) { const v = val(shift(dateKey, -i)); if (v != null) prior.push(v); }
  let range = null;
  if (prior.length >= 7) {
    const c = median(prior);
    const spread = Math.max(MAD_SCALE * (mad(prior, c) ?? 0), minFloor);
    range = { low: r1(c - spread), high: r1(c + spread) };
  }
  const status = value == null ? "missing"
    : !range ? "calibrating"
    : value < range.low ? "below" : value > range.high ? "above" : "normal";

  // Cambio del promedio móvil de 7 días contra el de hace N días (como Bevel).
  const roll7 = (end) => {
    const xs = [];
    for (let i = 0; i < 7; i++) { const v = val(shift(end, -i)); if (v != null) xs.push(v); }
    return xs.length >= 3 ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const now = roll7(dateKey);
  const changes = {};
  for (const n of TREND_WINDOWS) {
    const then = roll7(shift(dateKey, -n));
    changes[`d${n}`] = now != null && then != null ? r1(now - then) : null;
  }

  const spark = [];
  for (let i = sparkDays - 1; i >= 0; i--) { const k = shift(dateKey, -i); spark.push({ date: k, value: val(k) }); }
  return { value, status, range, changes, spark };
}

/** Extrae una serie { fecha: número } de un mapa de objetos por día (vitals, sleep…). */
export function seriesOf(mapByDate, field) {
  const out = {};
  for (const [k, v] of Object.entries(mapByDate || {})) if (v && isNum(v[field])) out[k] = v[field];
  return out;
}

// ───────────────────────── Estrés diario ─────────────────────────

export const STRESS_LEVELS = Object.freeze({ low: [0, 30], medium: [30, 60], high: [60, 100] });

/**
 * Estrés diario 0–100 a partir del pulso despierto (sin ejercicio) frente al reposo,
 * corregido por la HRV del día respecto a su línea base. Fitbit no nos da pulso por
 * minuto, así que es una cifra diaria (Bevel la da por hora).
 * @returns {{ score: number|null, level: "low"|"medium"|"high"|null, sleepScore: number|null }}
 */
export function dailyStress(vitalsDay, { age = null, maxHr = null, hrvRange = null } = {}) {
  const v = vitalsDay || {};
  if (!isNum(v.awakeHr) || !isNum(v.rhr)) return { score: null, level: null, sleepScore: null };
  const hrMax = isNum(maxHr) ? maxHr : isNum(age) ? 208 - 0.7 * age : 190;
  const reserve = Math.max(20, hrMax - v.rhr);
  let hrvFactor = 1;
  if (isNum(v.hrv) && hrvRange && isNum(hrvRange.low) && isNum(hrvRange.high) && hrvRange.high > hrvRange.low) {
    const mid = (hrvRange.low + hrvRange.high) / 2;
    const half = (hrvRange.high - hrvRange.low) / 2;
    hrvFactor = clamp(1 - 0.25 * ((v.hrv - mid) / half), 0.7, 1.3);
  }
  const score = Math.round(clamp(((v.awakeHr - v.rhr) / reserve) * 150 * hrvFactor, 0, 100));
  const sleepScore = isNum(v.sleepHr) ? Math.round(clamp(((v.sleepHr - v.rhr) / reserve) * 150, 0, 100)) : null;
  return { score, level: stressLevel(score), sleepScore };
}

export const stressLevel = (s) => (!isNum(s) ? null : s < 30 ? "low" : s < 60 ? "medium" : "high");

// ───────────────────────── Carga de entrenamiento ─────────────────────────

export const LOAD_STATUS = ["calibrating", "detraining", "maintaining", "productive", "peaking", "fatigued", "overtraining"];

/** Estado según la razón carga aguda (7 d) / crónica (42 d). */
export function loadStatus(ratio, daysOfData) {
  if (daysOfData < 14 || !isNum(ratio)) return "calibrating";
  if (ratio < 0.8) return "detraining";
  if (ratio < 1.0) return "maintaining";
  if (ratio < 1.15) return "productive";
  if (ratio < 1.3) return "peaking";
  if (ratio < 1.5) return "fatigued";
  return "overtraining";
}

/**
 * Carga de entrenamiento estilo Bevel para una serie diaria de carga.
 * value = media 7 d; óptimo = media 42 d × [0.8, 1.3]; breakdown = días en cada estado (últimos 30).
 * @param {Record<string, number>} dailyLoad
 */
export function trainingLoad(dailyLoad, dateKey, { breakdownDays = 30 } = {}) {
  const s = dailyLoad || {};
  const keys = Object.keys(s).filter((k) => isNum(s[k]) && s[k] > 0).sort(); // el historial empieza con la primera carga real
  const first = keys[0] || null;
  const at = (end) => {
    const days = first ? dayDiff(end, first) + 1 : 0;
    // Promedia solo sobre días con historial: sin esto, las semanas antes del primer
    // registro cuentan como 0 y la carga crónica sale baja (todo parece «sobreentreno»).
    const avg = (n) => { const m = Math.max(1, Math.min(n, days)); let t = 0; for (let i = 0; i < m; i++) t += isNum(s[shift(end, -i)]) ? s[shift(end, -i)] : 0; return t / m; };
    const acute = avg(7);
    const chronic = avg(42);
    const ratio = chronic > 0 ? acute / chronic : null;
    return { acute, chronic, ratio, status: loadStatus(ratio, days) };
  };
  const today = at(dateKey);
  const breakdown = Object.fromEntries(LOAD_STATUS.map((k) => [k, 0]));
  const history = [];
  for (let i = breakdownDays - 1; i >= 0; i--) {
    const k = shift(dateKey, -i);
    const x = at(k);
    breakdown[x.status] += 1;
    history.push({ date: k, value: r1(x.acute), low: r1(x.chronic * 0.8), high: r1(x.chronic * 1.3), status: x.status });
  }
  return {
    value: Math.round(today.acute),
    optimal: { min: Math.round(today.chronic * 0.8), max: Math.round(today.chronic * 1.3) },
    ratio: today.ratio != null ? Math.round(today.ratio * 100) / 100 : null,
    status: today.status,
    breakdown,
    history,
  };
}

/** Cardio y muscular a partir del historial Bevel (strain.cardioLoad / strain.muscularLoad por día). */
export function trainingLoads(bevelHistory, dateKey) {
  const cardio = {};
  const muscular = {};
  for (const [k, d] of Object.entries(bevelHistory?.byDate || {})) {
    if (isNum(d?.strain?.cardioLoad)) cardio[k] = d.strain.cardioLoad;
    if (isNum(d?.strain?.muscularLoad)) muscular[k] = d.strain.muscularLoad;
  }
  return { cardio: trainingLoad(cardio, dateKey), muscular: trainingLoad(muscular, dateKey) };
}

// ───────────────────────── Frescura muscular ─────────────────────────

export const MUSCLE_GROUPS = Object.freeze({
  chest: "Pecho", lats: "Dorsales", upperBack: "Espalda alta", shoulders: "Hombros",
  biceps: "Bíceps", triceps: "Tríceps", core: "Core", quads: "Cuádriceps",
  glutes: "Glúteos", hamstrings: "Isquios", calves: "Pantorrillas",
});

// Peso de cada grupo por patrón (1 = motor principal, 0.5 = secundario).
export const PATTERN_MUSCLES = Object.freeze({
  pull_v: { lats: 1, biceps: 0.5, upperBack: 0.5 },
  pull_h: { upperBack: 1, lats: 0.5, biceps: 0.5 },
  push_h: { chest: 1, triceps: 0.5, shoulders: 0.5 },
  push_v: { shoulders: 1, triceps: 0.5 },
  arms: { biceps: 1, triceps: 1 },
  squat: { quads: 1, glutes: 0.5 },
  hinge: { hamstrings: 1, glutes: 1 },
  full: { quads: 0.5, glutes: 0.5, shoulders: 0.5, core: 0.5 },
  core: { core: 1 },
  run: { calves: 0.5, quads: 0.5 },
});

const GROUP_TO_PATTERN = Object.freeze({
  chest: "push_h",
  lats: "pull_v",
  upperBack: "pull_h",
  shoulders: "push_v",
  biceps: "arms",
  triceps: "arms",
  core: "core",
  quads: "squat",
  glutes: "hinge",
  hamstrings: "hinge",
  calves: "run",
});

function findCustomExercise(exId, customExercises) {
  if (!exId || typeof exId !== "string" || !customExercises) return null;
  if (Array.isArray(customExercises)) {
    return customExercises.find((c) => c && c.id === exId) || null;
  }
  if (typeof customExercises === "object") {
    return customExercises[exId] || null;
  }
  return null;
}

function customExerciseMuscles(custom) {
  if (!custom || typeof custom !== "object") return null;
  if (custom.muscles && typeof custom.muscles === "object") {
    const entries = Object.entries(custom.muscles).filter(([g, w]) => MUSCLE_GROUPS[g] && isNum(w) && w > 0);
    if (entries.length) return Object.fromEntries(entries);
  }
  if (custom.primaryGroup && MUSCLE_GROUPS[custom.primaryGroup]) {
    const out = { [custom.primaryGroup]: 1 };
    for (const g of Array.isArray(custom.secondaryGroups) ? custom.secondaryGroups : []) {
      if (g !== custom.primaryGroup && MUSCLE_GROUPS[g] && out[g] == null) out[g] = 0.5;
    }
    return out;
  }
  return null;
}

let exerciseIndex = null;
function getExerciseIndex() {
  if (exerciseIndex) return exerciseIndex;
  exerciseIndex = {};
  const validMuscles = (m) => {
    if (!m || typeof m !== "object") return null;
    const entries = Object.entries(m).filter(([g, w]) => MUSCLE_GROUPS[g] && isNum(w) && w > 0);
    return entries.length ? Object.fromEntries(entries) : null;
  };
  const add = (ex, fallback = null) => {
    if (!ex || !ex.id || exerciseIndex[ex.id]) return;
    exerciseIndex[ex.id] = {
      pattern: ex.pattern || fallback?.pattern || null,
      muscles: validMuscles(ex.muscles) || fallback?.muscles || null,
      rir: isNum(ex.rir) ? ex.rir : fallback?.rir ?? null,
      tempo: typeof ex.tempo === "string" ? ex.tempo : fallback?.tempo ?? null,
      loadUnit: ex.loadUnit || fallback?.loadUnit || "kg",
      plateLb: isNum(ex.plateLb) ? ex.plateLb : fallback?.plateLb ?? 10,
    };
  };
  for (const r of ROUTINES) {
    (r.exercises || []).forEach((ex) => add(ex));
    for (const v of r.variants || []) (v.exercises || []).forEach((ex) => add(ex));
  }
  day3Exercises(1).forEach((ex) => add(ex));
  EXERCISE_LIBRARY.forEach((ex) => add(ex));
  for (const [baseId, alts] of Object.entries(SUBS || {})) {
    const base = exerciseIndex[baseId] || null;
    for (const a of Array.isArray(alts) ? alts : []) add(a, base);
  }
  return exerciseIndex;
}

function lookupExercise(exId) {
  if (!exId || typeof exId !== "string") return null;
  const idx = getExerciseIndex();
  if (idx[exId]) return idx[exId];
  // Ids derivados (p. ej. «d4c2p»): probar quitando sufijos.
  for (let id = exId; id && id.length > 2; id = id.slice(0, -1)) if (idx[id]) return idx[id];
  return null;
}

/** Mapa id de ejercicio → patrón (rutinas, variantes, día 3, sustitutos, biblioteca y personalizados). */
export function exercisePattern(exId, customExercises = null) {
  if (!exId || typeof exId !== "string") return null;
  const custom = findCustomExercise(exId, customExercises);
  if (custom) {
    return custom.pattern || GROUP_TO_PATTERN[custom.primaryGroup] || null;
  }
  return lookupExercise(exId)?.pattern || null;
}

/** Mapa id de ejercicio → pesos musculares ({ grupo: peso }); cae a PATTERN_MUSCLES solo si no hay mapa. */
export function exerciseMuscles(exId, customExercises = null) {
  if (!exId || typeof exId !== "string") return {};
  const custom = findCustomExercise(exId, customExercises);
  if (custom) {
    const map = customExerciseMuscles(custom);
    if (map) return map;
    const p = custom.pattern || GROUP_TO_PATTERN[custom.primaryGroup] || null;
    return (p && PATTERN_MUSCLES[p]) || {};
  }
  const meta = lookupExercise(exId);
  if (meta?.muscles) return meta.muscles;
  if (meta?.pattern && PATTERN_MUSCLES[meta.pattern]) return PATTERN_MUSCLES[meta.pattern];
  return {};
}

/** Indica si hay al menos una serie de trabajo válida registrada hoy en el entreno libre (`setLog[date].free`). */
export function hasFreeWorkout(setLog, dateKey) {
  const free = setLog && dateKey ? setLog[dateKey]?.free : null;
  if (!free || typeof free !== "object") return false;
  for (const series of Object.values(free)) {
    if (!Array.isArray(series)) continue;
    if (series.some((s) => s && !isWarmupSet(s) && (isNum(s.reps) ? s.reps > 0 : Boolean(String(s.reps || "").trim())))) {
      return true;
    }
  }
  return false;
}

const PLATEAU_HOURS = 12;
const NOVELTY_DAYS = 10;
const NOVELTY_FACTOR = 1.25;
const MANUAL_SORENESS_CAP = 65;
const MANUAL_SORENESS_HOURS = 24;

// Capacidad (series efectivas diarias de referencia) y horas de recuperación por tamaño de grupo.
// Nota: grupos chicos ajustados de 5 → 6 series efectivas para que el estímulo indirecto de
// dominadas negativas recupere a ≥ 80 % en 30 h, manteniendo ~40 % tras 4 series directas.
export const MUSCLE_PROFILE = Object.freeze({
  chest:      { size: "large",  capacity: 7, recoveryHours: 72 },
  lats:       { size: "large",  capacity: 7, recoveryHours: 72 },
  quads:      { size: "large",  capacity: 7, recoveryHours: 72 },
  glutes:     { size: "large",  capacity: 7, recoveryHours: 72 },
  hamstrings: { size: "large",  capacity: 7, recoveryHours: 72 },
  shoulders:  { size: "medium", capacity: 6, recoveryHours: 60 },
  upperBack:  { size: "medium", capacity: 6, recoveryHours: 60 },
  core:       { size: "medium", capacity: 6, recoveryHours: 60 },
  biceps:     { size: "small",  capacity: 6, recoveryHours: 48 },
  triceps:    { size: "small",  capacity: 6, recoveryHours: 48 },
  calves:     { size: "small",  capacity: 6, recoveryHours: 48 },
});
const DEFAULT_PROFILE = { size: "large", capacity: 7, recoveryHours: 72 };

export const parseRir = (v) => {
  if (v === "" || v == null || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Multiplicador por RIR (cercanía al fallo): ≤1 → 1,2 · 2 → 1,0 · ≥3 → 0,75. */
export function rirFactor(rir) {
  const n = parseRir(rir);
  if (n == null) return 1;
  if (n <= 1) return 1.2;
  if (n >= 3) return 0.75;
  return 1;
}

/** Multiplicador por excéntrica lenta (primer dígito del tempo ≥ 4 → 1,3). */
export function eccentricFactor(tempo) {
  const m = String(tempo || "").match(/^\s*(\d+)/);
  return m && Number(m[1]) >= 4 ? 1.3 : 1;
}

/**
 * Curva de recuperación no lineal: fatiga restante = 1 durante las primeras 12 h
 * y luego desciende suave con medio coseno hasta 0 en `totalHours`.
 */
export function recoveryDecay(hoursAgo, totalHours = 72) {
  if (!isNum(hoursAgo) || hoursAgo < 0) return 0;
  if (hoursAgo <= PLATEAU_HOURS) return 1;
  if (hoursAgo >= totalHours) return 0;
  const span = Math.max(1, totalHours - PLATEAU_HOURS);
  const t = (hoursAgo - PLATEAU_HOURS) / span;
  return 0.5 * (1 + Math.cos(Math.PI * t));
}

function isNovelGroupOnDay(group, day, trainedDaysByGroup) {
  const daysSet = trainedDaysByGroup[group];
  if (!daysSet) return true;
  for (const prev of daysSet) {
    const diff = dayDiff(day, prev);
    if (diff >= 1 && diff <= NOVELTY_DAYS) return false;
  }
  return true;
}

/** Marca o desmarca manualmente un grupo muscular como cargado en una fecha (inmutable, recorta a 90 días). */
export function toggleSoreness(soreness, { date, group, maxDays = 90 } = {}) {
  if (!date || !group || !MUSCLE_GROUPS[group]) return soreness && typeof soreness === "object" ? soreness : {};
  const base = soreness && typeof soreness === "object" ? { ...soreness } : {};
  const day = base[date] && typeof base[date] === "object" ? { ...base[date] } : {};
  if (day[group]) delete day[group];
  else day[group] = true;
  if (!Object.keys(day).length) delete base[date];
  else base[date] = day;
  return pruneDays(base, maxDays);
}

// Estado de un grupo según su frescura (mismos cortes que la tarjeta: 80 / 50).
export const FRESH_STATUS = Object.freeze({
  recovered: { label: "Recuperado", tone: "good" },
  fatigued: { label: "Fatigado", tone: "accent" },
  depleted: { label: "Agotado", tone: "warn" },
});
export const freshnessStatus = (pct) => (pct >= 80 ? "recovered" : pct >= 50 ? "fatigued" : "depleted");

const firstInt = (txt, fallback) => {
  const m = String(txt || "").match(/\d+/);
  return m ? Number(m[0]) : fallback;
};

const BASE_SPORT_SETS = 6;
const STRENGTH_LOG_IDS = new Set(["d1", "d2", "d4", "d5", "low"]);

const LOWER_SPORT_SOCCER = Object.freeze({
  muscles: Object.freeze({ calves: 1.0, quads: 0.9, hamstrings: 0.9, glutes: 0.7 }),
  lowerBodyStress: true,
  minStressMin: 1,
});
const LOWER_SPORT_COURT = Object.freeze({
  muscles: Object.freeze({ calves: 0.9, quads: 0.7, glutes: 0.6, hamstrings: 0.5, shoulders: 0.4 }),
  lowerBodyStress: true,
  minStressMin: 1,
});
const LOWER_SPORT_FIELD = Object.freeze({
  muscles: Object.freeze({ calves: 0.9, quads: 0.8, hamstrings: 0.7, glutes: 0.7 }),
  lowerBodyStress: true,
  minStressMin: 1,
});
const BIKE_LOAD = Object.freeze({
  muscles: Object.freeze({ quads: 0.9, glutes: 0.5, calves: 0.4 }),
  lowerBodyStress: false,
});
const SWIM_LOAD = Object.freeze({
  muscles: Object.freeze({ lats: 0.7, shoulders: 0.8, upperBack: 0.5, core: 0.4 }),
  lowerBodyStress: false,
});
const ROW_LOAD = Object.freeze({
  muscles: Object.freeze({ upperBack: 0.7, lats: 0.7, quads: 0.6, hamstrings: 0.5, biceps: 0.4, core: 0.4 }),
  lowerBodyStress: false,
});
const ELLIPTICAL_LOAD = Object.freeze({
  muscles: Object.freeze({ quads: 0.7, glutes: 0.6, calves: 0.5 }),
  lowerBodyStress: false,
});
const HIIT_LOAD = Object.freeze({
  muscles: Object.freeze({ quads: 0.6, glutes: 0.5, chest: 0.4, shoulders: 0.4, core: 0.5 }),
  lowerBodyStress: false,
});
const JUMP_ROPE_LOAD = Object.freeze({
  muscles: Object.freeze({ calves: 1.0, quads: 0.4 }),
  lowerBodyStress: true,
  minStressMin: 20,
});
const RUN_LOAD = Object.freeze({
  muscles: Object.freeze({ calves: 0.8, quads: 0.6, hamstrings: 0.4, glutes: 0.4 }),
  lowerBodyStress: true,
  minStressMin: 30,
});
const HIKE_LOAD = Object.freeze({
  muscles: Object.freeze({ quads: 0.5, glutes: 0.5, calves: 0.6 }),
  lowerBodyStress: false,
});
const MARTIAL_LOAD = Object.freeze({
  muscles: Object.freeze({ shoulders: 0.7, upperBack: 0.5, core: 0.6, quads: 0.4 }),
  lowerBodyStress: false,
});
const KICKBOX_LOAD = Object.freeze({
  muscles: Object.freeze({ calves: 0.7, quads: 0.6, shoulders: 0.6, core: 0.5 }),
  lowerBodyStress: true,
  minStressMin: 20,
});
const PADDLE_LOAD = Object.freeze({
  muscles: Object.freeze({ upperBack: 0.6, lats: 0.6, shoulders: 0.5, core: 0.5 }),
  lowerBodyStress: false,
});
const SKI_LOAD = Object.freeze({
  muscles: Object.freeze({ quads: 0.8, glutes: 0.6, core: 0.4 }),
  lowerBodyStress: false,
});
const DANCE_SKATE_LOAD = Object.freeze({
  muscles: Object.freeze({ calves: 0.6, quads: 0.5, glutes: 0.4 }),
  lowerBodyStress: false,
});
const STRENGTH_GEN_LOAD = Object.freeze({
  muscles: Object.freeze({ chest: 0.5, lats: 0.5, upperBack: 0.5, shoulders: 0.5, quads: 0.4, core: 0.4 }),
  lowerBodyStress: false,
});

export const SPORT_MUSCLE_LOAD = Object.freeze({
  SOCCER: LOWER_SPORT_SOCCER,
  BASKETBALL: LOWER_SPORT_COURT,
  VOLLEYBALL: LOWER_SPORT_COURT,
  TENNIS: LOWER_SPORT_COURT,
  BADMINTON: LOWER_SPORT_COURT,
  SQUASH: LOWER_SPORT_COURT,
  RACQUETBALL: LOWER_SPORT_COURT,
  FOOTBALL: LOWER_SPORT_FIELD,
  RUGBY: LOWER_SPORT_FIELD,
  HOCKEY: LOWER_SPORT_FIELD,
  BIKING: BIKE_LOAD,
  CYCLING: BIKE_LOAD,
  INDOOR_BIKING: BIKE_LOAD,
  SPINNING: BIKE_LOAD,
  MOUNTAIN_BIKING: BIKE_LOAD,
  SWIMMING: SWIM_LOAD,
  OPEN_WATER_SWIMMING: SWIM_LOAD,
  ROWING: ROW_LOAD,
  ROWING_MACHINE: ROW_LOAD,
  ELLIPTICAL: ELLIPTICAL_LOAD,
  STAIR_CLIMBING: ELLIPTICAL_LOAD,
  STAIR_STEPPER: ELLIPTICAL_LOAD,
  HIIT: HIIT_LOAD,
  INTERVAL_TRAINING: HIIT_LOAD,
  CIRCUIT_TRAINING: HIIT_LOAD,
  CROSSFIT: HIIT_LOAD,
  BOOTCAMP: HIIT_LOAD,
  JUMP_ROPE: JUMP_ROPE_LOAD,
  RUNNING: RUN_LOAD,
  TREADMILL_RUNNING: RUN_LOAD,
  TRAIL_RUNNING: RUN_LOAD,
  HIKING: HIKE_LOAD,
  MARTIAL_ARTS: MARTIAL_LOAD,
  BOXING: MARTIAL_LOAD,
  WRESTLING: MARTIAL_LOAD,
  KICKBOXING: KICKBOX_LOAD,
  KAYAKING: PADDLE_LOAD,
  PADDLEBOARDING: PADDLE_LOAD,
  CANOEING: PADDLE_LOAD,
  SKIING: SKI_LOAD,
  SNOWBOARDING: SKI_LOAD,
  CROSS_COUNTRY_SKIING: SKI_LOAD,
  SKATING: DANCE_SKATE_LOAD,
  ROLLER_SKATING: DANCE_SKATE_LOAD,
  DANCING: DANCE_SKATE_LOAD,
  AEROBICS: DANCE_SKATE_LOAD,
  WEIGHTLIFTING: STRENGTH_GEN_LOAD,
  STRENGTH_TRAINING: STRENGTH_GEN_LOAD,
  WEIGHTS: STRENGTH_GEN_LOAD,
  WEIGHT_MACHINES: STRENGTH_GEN_LOAD,
  CALISTHENICS: STRENGTH_GEN_LOAD,
  SPORT: LOWER_SPORT_COURT,
});

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Devuelve `{ muscles, lowerBodyStress, minStressMin? }` para un entreno de Fitbit o null si no carga grupos.
 */
export function workoutMuscleProfile(workout) {
  if (!workout || typeof workout !== "object") return null;
  const exType = typeof workout.exerciseType === "string" ? workout.exerciseType.trim().toUpperCase() : "";
  if (exType === "GOLF" || exType === "WALKING" || exType === "TREADMILL_WALKING" || exType === "YOGA" || exType === "STRETCHING" || exType === "FLEXIBILITY" || exType === "MOBILITY") {
    return null;
  }
  if (exType && SPORT_MUSCLE_LOAD[exType]) return SPORT_MUSCLE_LOAD[exType];

  const t = stripAccents(workout.type || "").replace(/_/g, " ").toLowerCase();
  if (/\bgolf\b|\byoga|\bstretch|\bestiram|\bflexib|\bmovilid|\bmobility/.test(t)) return null;
  if (/\bpilates/.test(t)) return { muscles: { core: 0.6, glutes: 0.3 }, lowerBodyStress: false };
  if (/\bfutbol americano|\bfootball|\brugby|\bhockey/.test(t)) return LOWER_SPORT_FIELD;
  if (/\bfutbol|\bsoccer/.test(t)) return LOWER_SPORT_SOCCER;
  if (/\bbasquet|\bbasket|\bbaloncesto|\bvoleib|\bvolley|\btenis|\btennis|\bpadel|\bbadminton|\bsquash|\bracquet|\braquet|\bracket/.test(t)) return LOWER_SPORT_COURT;
  if (/\bjump.?rope|\bsaltar cuerda|\bcomba/.test(t)) return JUMP_ROPE_LOAD;
  if (/\btrail|\bcorr|\brun|\btrote|\bcarrera|\bjog/.test(t)) return RUN_LOAD;
  if (/\bbici|\bbik|\bcycl|\bciclis|\bspinning|\bride\b/.test(t)) return BIKE_LOAD;
  if (/\bnatac|\bswim|\baguas abiertas/.test(t)) return SWIM_LOAD;
  if (/\bremo\b|\browing/.test(t)) return ROW_LOAD;
  if (/\belliptic|\beliptic|\bstair|\bescalador/.test(t)) return ELLIPTICAL_LOAD;
  if (/\bhiit\b|\binterval|\bcircuit|\bcrossfit|\bbootcamp/.test(t)) return HIIT_LOAD;
  if (/\bsenderis|\bhik/.test(t)) return HIKE_LOAD;
  if (/\bkickbox/.test(t)) return KICKBOX_LOAD;
  if (/\bmartial|\bartes marcial|\bbox(eo|ing)?\b|\bwrestl|\blucha\b/.test(t)) return MARTIAL_LOAD;
  if (/\bkayak|\bpaddleboard|\bcano[ea]/.test(t)) return PADDLE_LOAD;
  if (/\bski|\besqui|\bsnowboard/.test(t)) return SKI_LOAD;
  if (/\bskat|\bpatin|\bdanc|\bbail|\baerobic/.test(t)) return DANCE_SKATE_LOAD;
  if (/\bpesas|\bweight|\bstrength|\bfuerza|\bcalisten|\bmaquinas?\b/.test(t)) return STRENGTH_GEN_LOAD;

  const kind = resolveWorkoutKind(workout);
  if (kind === "run") return RUN_LOAD;
  if (kind === "bike") return BIKE_LOAD;
  if (kind === "sport") return LOWER_SPORT_COURT;
  if (kind === "cardio") return HIIT_LOAD;
  if (kind === "strength") return STRENGTH_GEN_LOAD;
  return null;
}

/**
 * Busca si ayer hubo un entreno externo de Fitbit que genere estrés de impacto en pierna/tobillo.
 */
export function findYesterdayLowerBodyStress(workouts, dateKey) {
  if (!dateKey || !Array.isArray(workouts) || !workouts.length) return null;
  const yesterday = shift(dateKey, -1);
  let best = null;
  for (const raw of workouts) {
    const w = normalizeWorkout(raw);
    if (!w || w.date !== yesterday || isExtraActivity(w) || !isNum(w.min) || w.min <= 0) continue;
    const profile = workoutMuscleProfile(w);
    if (!profile || !profile.lowerBodyStress) continue;
    const minReq = profile.minStressMin ?? 20;
    if (w.min < minReq) continue;
    if (!best || w.min > best.min) {
      best = {
        id: w.id,
        type: w.type,
        kind: w.kind,
        ...(w.exerciseType ? { exerciseType: w.exerciseType } : {}),
        min: Math.round(w.min),
      };
    }
  }
  return best;
}

/**
 * Series de trabajo por día y ejercicio: lo registrado en setLog, sesiones marcadas
 * con «Ya la hice» (log) sin series, y deportes/entrenos de Fitbit (con anti-doble-conteo
 * inteligente por tipo).
 * @returns {Array<{ day: string, exId: string|null, pattern: string|null, muscles: object|null, sets: number, effSets: number, reps: number, at?: number|null }>}
 */
function hasWorkingSetsInRoutine(routineLog) {
  if (!routineLog || typeof routineLog !== "object") return false;
  for (const series of Object.values(routineLog)) {
    if (!Array.isArray(series)) continue;
    if (series.some((x) => x && !isWarmupSet(x) && isNum(x.reps) && x.reps > 0)) {
      return true;
    }
  }
  return false;
}

function workEntries(setLog, { log = null, workouts = null, customExercises = null } = {}) {
  const out = [];
  const daysWithSets = new Set();
  for (const [day, routines] of Object.entries(setLog || {})) {
    for (const exs of Object.values(routines || {})) {
      for (const [exId, series] of Object.entries(exs || {})) {
        const ok = (Array.isArray(series) ? series : []).filter((x) => x && !isWarmupSet(x) && isNum(x.reps) && x.reps > 0);
        if (!ok.length) continue;
        daysWithSets.add(day);
        const custom = findCustomExercise(exId, customExercises);
        const meta = custom ? null : lookupExercise(exId);
        const muscles = exerciseMuscles(exId, customExercises);
        const effSets = ok.reduce((sum, s) => {
          const rir = parseRir(s.rir) ?? parseRir(meta?.rir);
          const tempo = typeof s.tempo === "string" ? s.tempo : meta?.tempo;
          return sum + rirFactor(rir) * eccentricFactor(tempo);
        }, 0);
        out.push({
          day,
          exId,
          pattern: exercisePattern(exId, customExercises),
          muscles: Object.keys(muscles).length ? muscles : null,
          sets: ok.length,
          effSets,
          reps: ok.reduce((a, x) => a + x.reps, 0),
        });
      }
    }
  }
  for (const [day, entry] of Object.entries(log || {})) {
    const rid = entry && entry.r;
    if (!rid || rid === "free" || hasWorkingSetsInRoutine(setLog?.[day]?.[rid])) continue;
    const routine = routineById(rid, 1, entry.v);
    for (const ex of routine?.exercises || []) {
      const muscles = ex.muscles || exerciseMuscles(ex.id);
      if (!ex.pattern && !Object.keys(muscles).length) continue;
      const sets = ex.sets || 0;
      const effSets = sets * rirFactor(parseRir(ex.rir)) * eccentricFactor(ex.tempo);
      out.push({
        day,
        exId: ex.id,
        pattern: ex.pattern || null,
        muscles: Object.keys(muscles).length ? muscles : null,
        sets,
        effSets,
        reps: sets * firstInt(ex.reps, 10),
        planned: true,
      });
    }
  }
  for (const raw of Array.isArray(workouts) ? workouts : []) {
    const w = normalizeWorkout(raw);
    if (!w || !isNum(w.min) || w.min <= 0 || isExtraActivity(w)) continue;
    const profile = workoutMuscleProfile(w);
    if (!profile || !profile.muscles) continue;
    const day = w.date;
    const dayLogRid = log?.[day]?.r || null;
    if (w.kind === "strength" && (STRENGTH_LOG_IDS.has(dayLogRid) || daysWithSets.has(day))) continue;
    if (w.kind === "run" && dayLogRid === "d3") continue;

    const durFactor = Math.min(2, w.min / 45);
    let effortFactor = 1;
    if (w.zones) {
      const hi = (w.zones.vigorous || 0) + (w.zones.peak || 0);
      effortFactor = clamp(0.85 + (hi / Math.max(1, w.min)) * 0.7, 0.85, 1.4);
    } else if (isNum(w.azm)) {
      effortFactor = clamp(0.85 + (w.azm / Math.max(1, w.min)) * 0.35, 0.85, 1.4);
    }
    const sets = Math.max(1, r1(BASE_SPORT_SETS * durFactor));
    const effSets = BASE_SPORT_SETS * durFactor * effortFactor;
    const startMs = w.start ? new Date(w.start).getTime() : NaN;
    out.push({
      day,
      exId: null,
      pattern: w.kind === "run" ? "run" : "sport",
      muscles: profile.muscles,
      sets,
      effSets,
      reps: Math.round(sets * 10),
      at: Number.isFinite(startMs) ? startMs : null,
    });
  }
  return out;
}

function resolveRefTime(dateKey, now) {
  if (now instanceof Date && !Number.isNaN(now.getTime())) return now;
  return dateKey === dkey()
    ? new Date()
    : new Date(fromKey(dateKey).getTime() + 23.99 * 3600e3);
}

/**
 * Grupos musculares a una fecha: frescura (0–100 %), estado, volumen (series ponderadas),
 * carga (repeticiones ponderadas) de los últimos `days` días y marca manual (`soreness`).
 * @param {object} setLog  fecha → rutina → ejercicio → series
 * @param {string} dateKey
 * @param {{ log?: object, workouts?: Array, customExercises?: Array|object, soreness?: object, now?: Date, sessionHour?: number, days?: number }} [opts]
 * @returns {{ groups: Array<{ group, label, pct, status, sets, reps, lastDate, trained, manual }>,
 *            counts: { recovered: number, fatigued: number, depleted: number } }}
 */
export function muscleGroups(setLog, dateKey, { log = null, workouts = null, customExercises = null, soreness = null, now = null, sessionHour = 7, days = 7 } = {}) {
  // Hoy se mide «ahora»; un día pasado, al final de ese día.
  const ref = resolveRefTime(dateKey, now);
  const entries = workEntries(setLog, { log, workouts, customExercises });
  // Hora real de la sesión: prioridad a la marca propia del entreno (p. ej. Fitbit por la tarde), luego `log.at`, luego `sessionHour`.
  const logStart = (day) => {
    const at = Number(log?.[day]?.at);
    if (Number.isFinite(at) && at > 0 && dkey(new Date(at)) === day) return at;
    return fromKey(day).getTime() + sessionHour * 3600e3;
  };
  const groupAtByDay = {};
  const trainedDaysByGroup = {};
  for (const e of entries) {
    if (!(e.sets > 0)) continue;
    const entryAt = isNum(e.at) && e.at > 0 && dkey(new Date(e.at)) === e.day ? e.at : null;
    for (const [g, w] of Object.entries(e.muscles || PATTERN_MUSCLES[e.pattern] || {})) {
      if (!(w > 0)) continue;
      if (!trainedDaysByGroup[g]) trainedDaysByGroup[g] = new Set();
      trainedDaysByGroup[g].add(e.day);
      if (entryAt) {
        if (!groupAtByDay[e.day]) groupAtByDay[e.day] = {};
        if (!groupAtByDay[e.day][g] || entryAt > groupAtByDay[e.day][g]) groupAtByDay[e.day][g] = entryAt;
      }
    }
  }
  const sessionStart = (day, group = null) => (group && groupAtByDay[day]?.[group]) || logStart(day);

  const dayEffLoad = {};
  const last = {};
  const sets = {};
  const reps = {};
  for (const e of entries) {
    const baseHoursAgo = (ref - sessionStart(e.day)) / 3600e3;
    if (baseHoursAgo < 0 && !groupAtByDay[e.day]) continue;
    if (!dayEffLoad[e.day]) dayEffLoad[e.day] = {};
    for (const [g, w] of Object.entries(e.muscles || PATTERN_MUSCLES[e.pattern] || {})) {
      if (!(w > 0)) continue;
      const hoursAgo = (ref - sessionStart(e.day, g)) / 3600e3;
      if (hoursAgo < 0) continue;
      const inWindow = hoursAgo <= days * 24;
      dayEffLoad[e.day][g] = (dayEffLoad[e.day][g] || 0) + e.effSets * w;
      if (inWindow) {
        sets[g] = (sets[g] || 0) + e.sets * w;
        reps[g] = (reps[g] || 0) + e.reps * w;
        if (!last[g] || e.day > last[g]) last[g] = e.day;
      }
    }
  }

  const fatigue = {};
  for (const [day, groupMap] of Object.entries(dayEffLoad)) {
    for (const [g, rawEff] of Object.entries(groupMap)) {
      const hoursAgo = (ref - sessionStart(day, g)) / 3600e3;
      if (hoursAgo < 0) continue;
      const profile = MUSCLE_PROFILE[g] || DEFAULT_PROFILE;
      const decay = recoveryDecay(hoursAgo, profile.recoveryHours);
      if (decay <= 0) continue;
      const nov = isNovelGroupOnDay(g, day, trainedDaysByGroup) ? NOVELTY_FACTOR : 1;
      const dayFatigue = 1 - Math.exp(-(rawEff * nov) / profile.capacity);
      fatigue[g] = (fatigue[g] || 0) + dayFatigue * decay;
    }
  }

  const isManualSore = (group) => {
    if (!soreness || typeof soreness !== "object") return false;
    if (soreness[dateKey]?.[group]) return true;
    if (!(now instanceof Date)) return false;
    for (const [d, map] of Object.entries(soreness)) {
      if (!map || !map[group]) continue;
      const hrs = (ref - (fromKey(d).getTime() + sessionHour * 3600e3)) / 3600e3;
      if (hrs >= 0 && hrs <= MANUAL_SORENESS_HOURS) return true;
    }
    return false;
  };

  const counts = { recovered: 0, fatigued: 0, depleted: 0 };
  const groups = Object.entries(MUSCLE_GROUPS).map(([group, label]) => {
    const manual = isManualSore(group);
    let pct = Math.round(clamp(100 * (1 - (fatigue[group] || 0)), 0, 100));
    if (manual) pct = Math.min(pct, MANUAL_SORENESS_CAP);
    const status = freshnessStatus(pct);
    counts[status] += 1;
    return {
      group, label, pct, status,
      sets: r1(sets[group] || 0),
      reps: Math.round(reps[group] || 0),
      lastDate: last[group] || null,
      trained: (sets[group] || 0) > 0,
      manual,
    };
  });
  return { groups, counts };
}

/**
 * Frescura por grupo muscular (0–100 %) a partir de las series registradas (setLog).
 * Atajo de muscleGroups() que conserva la forma de siempre.
 * @returns {Array<{ group: string, label: string, pct: number, lastDate: string|null, sets: number }>}
 */
export function muscleFreshness(setLog, dateKey, opts = {}) {
  return muscleGroups(setLog, dateKey, opts).groups.map(({ group, label, pct, lastDate, sets }) => ({ group, label, pct, lastDate, sets }));
}

/** Peso de cada grupo en una rutina (0–1, 1 = el grupo que más series recibe). */
export function routineMuscles(rid, variantId = null) {
  const routine = routineById(rid, 1, variantId);
  const acc = {};
  for (const ex of routine?.exercises || []) {
    const map = ex.muscles || exerciseMuscles(ex.id);
    const weights = Object.keys(map).length ? map : PATTERN_MUSCLES[ex.pattern] || {};
    for (const [g, w] of Object.entries(weights)) acc[g] = (acc[g] || 0) + (ex.sets || 1) * w;
  }
  const max = Math.max(0, ...Object.values(acc));
  return Object.fromEntries(Object.entries(acc).map(([g, v]) => [g, max ? r1(v / max) : 0]));
}

const RECOMMENDABLE = ["d1", "d5", "d2", "d4", "d3"];
const DEFAULT_WEEK_TARGETS_METRIC = Object.freeze({ d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 });

function routineReadiness(rid, byGroup, routineVariants = {}) {
  const weights = routineMuscles(rid, routineVariants?.[rid]);
  const main = Object.entries(weights).filter(([, w]) => w >= 0.4);
  const tot = main.reduce((a, [, w]) => a + w, 0);
  const readiness = tot
    ? Math.round(main.reduce((a, [g, w]) => a + w * (byGroup[g]?.pct ?? 100), 0) / tot)
    : 100;
  return {
    readiness,
    main: main.sort((a, b) => b[1] - a[1]).map(([g]) => g),
  };
}

/**
 * Convierte las rutinas hechas en la semana y las metas flexibles en la lista efectiva
 * de códigos cubiertos para `recommendTraining` (soporta metas 0× o 2×/3× por rutina).
 */
export function effectiveWeekDone({ doneCodes = [], targets = null } = {}) {
  const t = targets && typeof targets === "object" ? targets : DEFAULT_WEEK_TARGETS_METRIC;
  const counts = { d1: 0, d2: 0, d3: 0, d4: 0, d5: 0 };
  for (const code of Array.isArray(doneCodes) ? doneCodes : []) {
    if (counts[code] !== undefined) counts[code] += 1;
  }
  const out = [];
  for (const c of RECOMMENDABLE) {
    const raw = t[c];
    const num = raw !== null && raw !== "" && raw !== undefined && typeof raw !== "boolean" ? Number(raw) : NaN;
    const target = Number.isFinite(num) && num >= 0 ? num : DEFAULT_WEEK_TARGETS_METRIC[c];
    const done = counts[c] || 0;
    if (target === 0) out.push(c);
    else if (done >= target) {
      for (let n = 0; n < done - target + 1; n++) out.push(c);
    }
  }
  return out;
}

/**
 * Qué conviene entrenar hoy: ordena las rutinas por lo frescos que están sus músculos
 * principales, con un empujón a la del plan y a las que aún no hiciste esta semana.
 * Con recuperación baja propone la sesión suave.
 * @param {{ groups: Array, recovery?: number|null, plannedRid?: string|null, doneToday?: string|null,
 *           weekDone?: string[], routineVariants?: object }} input
 * @returns {{ rid: string|null, kind: "train"|"low"|"done", readiness: number|null, reason: string,
 *            fresh: Array, tired: Array, ranking: Array<{ rid, readiness, score }> }}
 */
export function recommendTraining({ groups, recovery = null, plannedRid = null, doneToday = null, weekDone = [], routineVariants = {}, setLog = null, today = null, workouts = null }) {
  const refDate = today || dkey();
  const stress = findYesterdayLowerBodyStress(workouts, refDate);
  const byGroup = Object.fromEntries((groups || []).map((g) => [g.group, g]));
  const ranking = RECOMMENDABLE.map((rid) => {
    const { readiness, main } = routineReadiness(rid, byGroup, routineVariants);
    const timesThisWeek = weekDone.filter((r) => r === rid).length;
    const avoided = Boolean(stress && (rid === "d2" || rid === "d3"));
    const score = readiness + (rid === plannedRid ? 6 : 0) + (timesThisWeek ? -10 * timesThisWeek : 6) - (avoided ? 100 : 0);
    return { rid, readiness, score, main, ...(avoided ? { avoided: true } : {}) };
  }).sort((a, b) => b.score - a.score);

  const verb = stress ? (stress.kind === "sport" ? "jugaste" : "hiciste") : null;
  const stressMessage = stress
    ? `Ayer ${verb} ${stress.type} (${stress.min} min): priorizamos descanso de rodilla y tobillo antes de cargar pierna.`
    : null;
  const lowerBodyProtection = stress
    ? { workout: stress, avoided: ["d2", "d3"], message: stressMessage }
    : null;

  const tired = (groups || []).filter((g) => g.status !== "recovered").sort((a, b) => a.pct - b.pct);
  const didToday = doneToday || (setLog && today && hasFreeWorkout(setLog, today) ? "free" : null);
  if (didToday) {
    return { rid: null, kind: "done", readiness: null, reason: "Ya entrenaste hoy: deja que los músculos recuperen.", fresh: [], tired, ranking, lowerBodyProtection };
  }
  const eligible = stress ? ranking.filter((r) => r.rid !== "d2" && r.rid !== "d3") : ranking;
  const top = eligible[0] || ranking[0];
  const fresh = top.main.map((g) => byGroup[g]).filter(Boolean).slice(0, 3);
  if (isNum(recovery) && (recovery < 34 || (recovery < 50 && top.readiness < 70))) {
    return {
      rid: "low", kind: "low", readiness: top.readiness,
      reason: stress
        ? `Recuperación ${Math.round(recovery)} % tras ${stress.type} (${stress.min} min): hoy rinde más una sesión suave para cuidar rodilla y tobillo.`
        : `Recuperación ${Math.round(recovery)} %: hoy rinde más una sesión suave que cargar músculos.`,
      fresh, tired, ranking, lowerBodyProtection,
    };
  }
  const avoid = tired.find((g) => !top.main.includes(g.group));
  const reason = stressMessage
    || ((top.readiness >= 80 ? "Los músculos de esta rutina están frescos." : "Es la rutina con los músculos más recuperados.")
      + (avoid ? ` Dejas descansar ${avoid.label.toLowerCase()} (${avoid.pct} %).` : ""));
  return { rid: top.rid, kind: "train", readiness: top.readiness, reason, fresh, tired, ranking, lowerBodyProtection };
}

function filterMapUpTo(map, maxDate) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    if (k <= maxDate) out[k] = v;
  }
  return out;
}

/**
 * Proyección teórica de frescura muscular (+`hoursAhead` h, por defecto 24 h = mañana),
 * reutilizando `muscleGroups` y `recommendTraining` sin duplicar fórmulas.
 * Opcionalmente simula el impacto de hacer hoy la rutina o deporte Fitbit planeado.
 */
export function projectMuscleFreshness(
  setLog,
  dateKey,
  {
    hoursAhead = 24,
    log = null,
    workouts = null,
    customExercises = null,
    soreness = null,
    now = null,
    sessionHour = 7,
    days = 7,
    assumePlannedToday = false,
    plannedTodayRid = null,
    plannedTodayFitbit = null,
    doneToday = null,
    plannedTomorrowRid = null,
    plannedTomorrowFitbit = null,
    tomorrowDoneCodes = null,
    tomorrowWeekDone = null,
    weekTargets = null,
    routineVariants = {},
    recovery = null,
  } = {},
) {
  const baseDate = dateKey || dkey();
  const safeHours = isNum(hoursAhead) && hoursAhead >= 0 ? hoursAhead : 24;
  const refToday = resolveRefTime(baseDate, now);
  const refTarget = new Date(refToday.getTime() + safeHours * 3600e3);
  const targetDate = safeHours === 24 ? shift(baseDate, 1) : dkey(refTarget);

  const baseSetLog = filterMapUpTo(setLog, baseDate);
  const baseLog = filterMapUpTo(log, baseDate);
  const baseSoreness = filterMapUpTo(soreness, baseDate);
  const baseWorkouts = Array.isArray(workouts)
    ? workouts.filter((w) => {
        const nw = normalizeWorkout(w);
        return nw && nw.date <= baseDate;
      })
    : [];

  const current = muscleGroups(baseSetLog, baseDate, {
    log: baseLog,
    workouts: baseWorkouts,
    customExercises,
    soreness: baseSoreness,
    now: refToday,
    sessionHour,
    days,
  });

  const alreadyDoneToday = doneToday || baseLog?.[baseDate]?.r || (hasFreeWorkout(baseSetLog, baseDate) ? "free" : null);
  let effectiveLog = baseLog;
  let effectiveWorkouts = baseWorkouts;
  let assumedToday = null;
  let simulatedWorkId = null;
  const simAt = dkey(refToday) === baseDate
    ? refToday.getTime()
    : fromKey(baseDate).getTime() + sessionHour * 3600e3;

  if (assumePlannedToday && !alreadyDoneToday) {
    if (plannedTodayRid && ["d1", "d2", "d3", "d4", "d5", "low"].includes(plannedTodayRid)) {
      const rMeta = routineById(plannedTodayRid, 1, routineVariants?.[plannedTodayRid]);
      effectiveLog = {
        ...baseLog,
        [baseDate]: {
          r: plannedTodayRid,
          ...(rMeta?.variantId ? { v: rMeta.variantId } : {}),
          at: simAt,
        },
      };
      assumedToday = {
        kind: "routine",
        rid: plannedTodayRid,
        short: rMeta.short,
        label: `${rMeta.short} · ${rMeta.name}`,
      };
    } else if (plannedTodayFitbit && (plannedTodayFitbit.exerciseType || plannedTodayFitbit.label)) {
      simulatedWorkId = `__sim_${baseDate}_${plannedTodayFitbit.exerciseType || "sport"}`;
      const simW = {
        id: simulatedWorkId,
        type: plannedTodayFitbit.label || "Deporte",
        kind: plannedTodayFitbit.kind || "sport",
        ...(plannedTodayFitbit.exerciseType ? { exerciseType: plannedTodayFitbit.exerciseType } : {}),
        min: isNum(plannedTodayFitbit.min) && plannedTodayFitbit.min > 0 ? plannedTodayFitbit.min : 45,
        start: new Date(simAt).toISOString(),
      };
      effectiveWorkouts = [...baseWorkouts, simW];
      assumedToday = {
        kind: "fitbit",
        exerciseType: simW.exerciseType || null,
        label: simW.type,
        countAs: plannedTodayFitbit.countAs || "none",
      };
    }
  }

  const projected = muscleGroups(baseSetLog, targetDate, {
    log: effectiveLog,
    workouts: effectiveWorkouts,
    customExercises,
    soreness: baseSoreness,
    now: refTarget,
    sessionHour,
    days,
  });

  const curByGroup = Object.fromEntries(current.groups.map((g) => [g.group, g]));
  const projectedGroups = projected.groups.map((g) => ({
    ...g,
    deltaPct: g.pct - (curByGroup[g.group]?.pct ?? 100),
  }));
  const avgFreshnessNow = Math.round(
    current.groups.length ? current.groups.reduce((a, g) => a + g.pct, 0) / current.groups.length : 100,
  );
  const avgFreshnessProjected = Math.round(
    projectedGroups.length ? projectedGroups.reduce((a, g) => a + g.pct, 0) / projectedGroups.length : 100,
  );
  const deltas = {
    recoveredGain: projected.counts.recovered - current.counts.recovered,
    avgFreshnessNow,
    avgFreshnessProjected,
    avgDeltaPct: avgFreshnessProjected - avgFreshnessNow,
  };

  const isNewWeekTomorrow = fromKey(targetDate).getDay() === 1;
  let resolvedWeekDone;
  if (Array.isArray(tomorrowWeekDone)) {
    resolvedWeekDone = tomorrowWeekDone;
  } else {
    const baseCodes = !isNewWeekTomorrow && Array.isArray(tomorrowDoneCodes) ? [...tomorrowDoneCodes] : [];
    if (!isNewWeekTomorrow && assumedToday) {
      const code = assumedToday.kind === "routine" ? assumedToday.rid : assumedToday.countAs;
      if (RECOMMENDABLE.includes(code)) baseCodes.push(code);
    }
    resolvedWeekDone = effectiveWeekDone({ doneCodes: baseCodes, targets: weekTargets });
  }

  const rec = recommendTraining({
    groups: projectedGroups,
    recovery,
    plannedRid: plannedTomorrowRid || null,
    doneToday: null,
    weekDone: resolvedWeekDone,
    routineVariants,
    setLog: null,
    today: targetDate,
    workouts: effectiveWorkouts,
  });

  let lowerBodyProtection = rec.lowerBodyProtection;
  let recReason = rec.reason;
  if (rec.lowerBodyProtection) {
    const w = rec.lowerBodyProtection.workout;
    const isSim = Boolean(simulatedWorkId && w.id === simulatedWorkId);
    const verb = isSim
      ? (w.kind === "sport" ? "juegas" : "haces")
      : (w.kind === "sport" ? "jugaste" : "hiciste");
    const msg = isSim
      ? `Si hoy ${verb} ${w.type}: mañana priorizamos descanso de rodilla y tobillo antes de cargar pierna.`
      : `Hoy ${verb} ${w.type} (${w.min} min): mañana priorizamos descanso de rodilla y tobillo antes de cargar pierna.`;
    lowerBodyProtection = {
      ...rec.lowerBodyProtection,
      message: msg,
      ...(isSim ? { simulated: true } : {}),
    };
    if (rec.reason === rec.lowerBodyProtection.message) {
      recReason = msg;
    }
  }

  const projByGroup = Object.fromEntries(projectedGroups.map((g) => [g.group, g]));
  const mainOptions = rec.ranking.map((entry) => {
    const r = routineById(entry.rid, 1, routineVariants?.[entry.rid]);
    return {
      rid: entry.rid,
      short: r.short,
      name: r.name,
      minutes: r.minutes,
      readiness: entry.readiness,
      status: freshnessStatus(entry.readiness),
      score: entry.score,
      main: entry.main,
      planned: entry.rid === plannedTomorrowRid,
      avoided: Boolean(entry.avoided),
      isLow: false,
    };
  });
  const { readiness: lowReadiness, main: lowMain } = routineReadiness("low", projByGroup, routineVariants);
  const lowMeta = routineById("low", 1, routineVariants?.low);
  const lowOption = {
    rid: "low",
    short: lowMeta.short,
    name: lowMeta.name,
    minutes: lowMeta.minutes,
    readiness: lowReadiness,
    status: freshnessStatus(lowReadiness),
    score: lowReadiness,
    main: lowMain,
    planned: plannedTomorrowRid === "low",
    avoided: false,
    isLow: true,
  };
  const allOptions = [...mainOptions, lowOption];

  const eligible = mainOptions.filter((o) => !o.avoided);
  let options;
  if (rec.kind === "low" || (eligible[0]?.readiness ?? 0) < 65) {
    options = [lowOption, ...eligible.slice(0, 2)];
  } else if (eligible.length <= 2 || (eligible[0]?.readiness ?? 100) < 75 || projected.counts.depleted >= 3) {
    options = [...eligible.slice(0, 2), lowOption];
  } else {
    options = eligible.slice(0, 3);
  }
  // Con 5 rutinas la de tu plan puede quedar fuera del top 3: siempre se muestra (reemplaza a la última no suave).
  const plannedOpt = eligible.find((o) => o.planned);
  if (plannedOpt && !options.includes(plannedOpt)) {
    const lastMainIdx = options.map((o) => o.isLow).lastIndexOf(false);
    if (lastMainIdx >= 0) options = options.map((o, i) => (i === lastMainIdx ? plannedOpt : o));
  }

  return {
    baseDate,
    targetDate,
    hoursAhead: safeHours,
    assumedToday,
    current: { groups: current.groups, counts: current.counts },
    groups: projectedGroups,
    counts: projected.counts,
    deltas,
    lowerBodyProtection,
    plannedTomorrow: {
      rid: plannedTomorrowRid || null,
      fitbit: plannedTomorrowFitbit || null,
    },
    recommendation: {
      rid: rec.rid,
      kind: rec.kind,
      readiness: rec.readiness,
      reason: recReason,
      fresh: rec.fresh,
      tired: rec.tired,
    },
    options,
    allOptions,
  };
}

// ───────────────────────── Cardio Focus y zonas ─────────────────────────

/**
 * Reparto de minutos de ejercicio por zona (Fitbit: light/moderate/vigorous/peak) en N días.
 * Devuelve null si ningún entreno trae zonas (la UI muestra «sin datos de pulso»).
 * @returns {{ minutes: {light:number,moderate:number,vigorous:number,peak:number},
 *            focus: { lowAerobic:number, highAerobic:number, anaerobic:number } } | null}
 */
export function cardioFocus(workouts, dateKey, { days = 30 } = {}) {
  const from = shift(dateKey, -(days - 1));
  const m = { light: 0, moderate: 0, vigorous: 0, peak: 0 };
  let any = false;
  for (const w of Array.isArray(workouts) ? workouts : []) {
    const z = w && w.zones;
    if (!z || !w.start) continue;
    const k = dkey(new Date(w.start));
    if (k < from || k > dateKey) continue;
    any = true;
    for (const f of Object.keys(m)) if (isNum(z[f])) m[f] += z[f];
  }
  if (!any) return null;
  const low = m.light + m.moderate;
  const total = low + m.vigorous + m.peak;
  const pct = (x) => (total > 0 ? Math.round((100 * x) / total) : 0);
  return { minutes: m, focus: { lowAerobic: pct(low), highAerobic: pct(m.vigorous), anaerobic: pct(m.peak) } };
}
