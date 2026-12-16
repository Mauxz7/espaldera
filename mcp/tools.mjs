// Registro único y compartido de herramientas (9), recursos (3) y prompts (2) de solo lectura de Shift.
// 100 % compatible con Cloudflare Workers y Node 22: cero React, DOM, lucide-react ni APIs node:*.
import {
  COACH_SYSTEM_RULES,
  unpackDataJson,
  summarizeWindow,
  comparePeriods,
  computeStrengthProgression,
  computeCorrelations,
  buildCoachDigest,
  getDayDetail,
  getLongTermHealth,
} from "../src/lib/insights.js";
import { dkey, fromKey, addDays, mondayOf, dayDiff } from "../src/lib/dates.js";
import { computeBevelHistory, normalizeHealthPrefs } from "../src/lib/bevel.js";
import {
  trendCard,
  seriesOf,
  dailyStress,
  trainingLoads,
  muscleGroups,
  recommendTraining,
  cardioFocus,
  MUSCLE_GROUPS,
  STRESS_LEVELS,
  hasFreeWorkout,
} from "../src/lib/metrics.js";
import { validWorkouts, WORKOUT_KINDS, KIND_LABELS, resolveFitbitWeek } from "../src/lib/workouts.js";
import {
  normalizeDopamineDefs,
  dopamineDayCount,
  isOverLimit,
  isGoalMet,
} from "../src/lib/dopamine.js";
import { SLEEP_GOAL_MIN, POOR_SLEEP_MIN, BED_GOAL } from "../src/lib/sleep.js";
import { buildExerciseCatalog } from "../src/lib/freeWorkout.js";
import { ROUTINES, EQ, BLOCK_WEEKS } from "../src/data/program.js";
import { SUBS, PATTERNS } from "../src/data/subs.js";
import { HEALTH_METRIC_GUIDES, BIOMARKER_INLINE_HINTS } from "../src/data/healthMetricsInfo.js";

// ───────────────────────── Constantes y errores ─────────────────────────

export class ToolInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "ToolInputError";
  }
}

export const READ_ONLY_ANNOTATIONS = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BEVEL_DAYS = Object.freeze([7, 14, 30, 60, 90]);
const COMPARE_PRESETS = Object.freeze([
  "7d_vs_prev7d",
  "14d_vs_prev14d",
  "30d_vs_prev30d",
  "week_vs_prev",
  "month_vs_prev",
]);
const MUSCLE_GROUP_KEYS = Object.freeze(Object.keys(MUSCLE_GROUPS));
const MAIN_ROUTINES = new Set(["d1", "d2", "d3", "d4"]);

// Equivalente puro de DEFAULT_HABIT_DEFS (sin iconos de lucide-react).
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

// ───────────────────────── Helpers puros de validación y cálculo ─────────────────────────

const isPlainObject = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;
const shiftDate = (k, n) => dkey(addDays(fromKey(k), n));

function isValidDateKey(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const parsed = fromKey(value);
  return !Number.isNaN(parsed.getTime()) && dkey(parsed) === value;
}

function assertAllowedKeys(args, allowed) {
  if (args == null) return {};
  if (!isPlainObject(args)) {
    throw new ToolInputError("Los argumentos deben ser un objeto JSON.");
  }
  const allowedSet = new Set(allowed);
  for (const k of Object.keys(args)) {
    if (!allowedSet.has(k)) {
      throw new ToolInputError(`Parámetro no reconocido: "${k}".`);
    }
  }
  return args;
}

function parseOptionalDate(value, fieldName) {
  if (value === undefined || value === null) return null;
  if (!isValidDateKey(value)) {
    throw new ToolInputError(`"${fieldName}" debe ser una fecha válida en formato YYYY-MM-DD.`);
  }
  return value;
}

function parseRequiredDate(value, fieldName) {
  if (!isValidDateKey(value)) {
    throw new ToolInputError(`"${fieldName}" es obligatorio y debe tener formato YYYY-MM-DD válido.`);
  }
  return value;
}

function parseOptionalBool(value, fieldName, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") {
    throw new ToolInputError(`"${fieldName}" debe ser booleano (true o false).`);
  }
  return value;
}

function parseOptionalInt(value, fieldName, { min, max, fallback }) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new ToolInputError(`"${fieldName}" debe ser un entero entre ${min} y ${max}.`);
  }
  return value;
}

function parseOptionalEnum(value, fieldName, allowed, fallback) {
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value)) {
    throw new ToolInputError(`"${fieldName}" debe ser uno de: ${allowed.join(", ")}.`);
  }
  return value;
}

function parseDateRange(range, fieldName) {
  if (!isPlainObject(range)) {
    throw new ToolInputError(`"${fieldName}" debe ser un objeto con { from, to }.`);
  }
  assertAllowedKeys(range, ["from", "to"]);
  return {
    from: parseRequiredDate(range.from, `${fieldName}.from`),
    to: parseRequiredDate(range.to, `${fieldName}.to`),
  };
}

function extractCleanWorkouts(state) {
  const rawList = Array.isArray(state.workouts) ? state.workouts : [];
  return validWorkouts(rawList).map((w) => {
    if (w.noHr === true) {
      const copy = { ...w, noHr: true };
      delete copy.zones;
      delete copy.avgHr;
      return copy;
    }
    return w;
  });
}

function sanitizeCalBusyDay(calBusy, dateKey) {
  const day = calBusy?.days?.[dateKey];
  const next = calBusy?.days?.[shiftDate(dateKey, 1)];
  if (!day && !next) return null;
  return {
    nightBusy: day ? Boolean(day.nightBusy) : null,
    examToday: day ? Boolean(day.exam) : false,
    examTomorrow: next ? Boolean(next.exam) : false,
  };
}

function resolveWeekPlanDay(state, dateKey) {
  const weekPlan = isPlainObject(state.weekPlan) ? state.weekPlan : null;
  const d = fromKey(dateKey);
  const mk = dkey(mondayOf(d));
  const dow = (d.getDay() + 6) % 7;
  let plannedRid = null;
  let pinned = false;
  let plannedFitbit = null;
  const stored = weekPlan && isPlainObject(weekPlan[mk]) ? weekPlan[mk] : null;
  if (stored && Array.isArray(stored.plan)) {
    plannedRid = stored.plan[dow] || null;
  }
  if (stored && isPlainObject(stored.pinned) && Object.prototype.hasOwnProperty.call(stored.pinned, dow)) {
    pinned = true;
    plannedRid = stored.pinned[dow] || null;
  }
  const rawPf = stored && isPlainObject(stored.plannedFitbit) ? stored.plannedFitbit[dow] : null;
  if (rawPf && isPlainObject(rawPf) && (rawPf.exerciseType || rawPf.label)) {
    plannedFitbit = {
      exerciseType: rawPf.exerciseType || "SPORT",
      label: rawPf.label || "Deporte",
      kind: rawPf.kind || "sport",
      countAs: rawPf.countAs || "none",
    };
    plannedRid = null;
  }
  return { mondayKey: mk, plannedRid, pinned, plannedFitbit };
}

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
  if (!def || !isPlainObject(dayMap)) return false;
  if (isHabitDonePure(def, dayMap[def.id])) return true;
  return Boolean(dayMap._mini && dayMap._mini[def.id]);
}

function hasAnyKeys(obj) {
  return isPlainObject(obj) && Object.keys(obj).length > 0;
}

function computeHabitStatsPure(def, habits, todayKey, windowDays = 30) {
  const safeHabits = isPlainObject(habits) ? habits : {};
  const todayDate = fromKey(todayKey);
  const totalWindow = Math.max(1, Number(windowDays) || 30);

  const daysWindow = Array.from({ length: totalWindow }, (_, i) => {
    const date = dkey(addDays(todayDate, i - (totalWindow - 1)));
    return { date, done: isHabitDoneOrMiniPure(def, safeHabits[date]) };
  });

  const doneWindow = daysWindow.filter((d) => d.done).length;
  const hasAnyInWindow = daysWindow.some((d) => hasAnyKeys(safeHabits[d.date]));
  const rate30 = hasAnyInWindow ? Math.round((doneWindow / totalWindow) * 100) : null;

  const windowStartKey = daysWindow[0].date;
  const earlierKeys = Object.keys(safeHabits)
    .filter((k) => DATE_RE.test(k) && k < windowStartKey)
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
  const hasPriorHistory = Object.keys(safeHabits).some((k) => DATE_RE.test(k) && k < todayKey);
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

function buildMetricsSchemaDocument() {
  return {
    units: {
      hrv: "ms",
      rhr: "lpm",
      resp: "rpm",
      spo2: "%",
      tempDev: "°C",
      sleep: "min",
      steps: "pasos",
      load: "kg",
      strain: "%",
      recovery: "%",
      energyBank: "%",
      stress: "0-100",
      muscleFreshness: "%",
    },
    thresholds: {
      recovery: {
        low: "< 34 %",
        mid: "34–66 %",
        high: ">= 67 %",
        note: "Cuando dataPending es true o mode es 'missing', faltan datos de sueño/biomarcadores de hoy y no se estima el valor.",
      },
      sleep: {
        goalMin: SLEEP_GOAL_MIN,
        poorMin: POOR_SLEEP_MIN,
        bedGoal: BED_GOAL,
      },
      stress: STRESS_LEVELS,
      trainingLoadRatio: {
        calibrating: "< 14 días de historial",
        detraining: "< 0.8",
        maintaining: "0.8–0.99",
        productive: "1.0–1.14",
        peaking: "1.15–1.29",
        fatigued: "1.3–1.49",
        overtraining: ">= 1.5",
      },
      muscleFreshness: {
        depleted: "< 50 %",
        fatigued: "50–79 %",
        recovered: ">= 80 %",
      },
      correlations: {
        defaultMinGroupN: 5,
        interpretation: "Tendencias observadas en datos personales; nunca causalidad clínica. Citar siempre el tamaño de muestra n.",
      },
      cardioFocus: {
        missingRule: "Si ningún entreno de la ventana tiene zonas de pulso (o todos tienen noHr: true), cardioFocus es null explícitamente y nunca debe estimarse.",
      },
      extraActivityRule: {
        walkRule: "Las caminatas cotidianas (WALKING / TREADMILL_WALKING) cuentan aparte como «actividad extra» y no figuran como entrenamiento; Senderismo (HIKING) sí cuenta como entrenamiento.",
      },
    },
    workoutKinds: WORKOUT_KINDS,
    workoutKindLabels: KIND_LABELS,
    lowImpactRules: {
      constraints: ["lowImpact", "kneeAnkleStability", "alwaysOfferNoJumpAlt"],
      guidance: "Prioriza estabilidad de rodilla y tobillo y ofrece siempre una alternativa sin saltos (p. ej. bici estática, caminata rápida, split squat estático, wall sit o swings con KB).",
    },
    privacyDefaults: {
      readOnly: true,
      notesAndWinsExcludedByDefault: true,
      exerciseNotesExcluded: true,
      calendarTitlesExcluded: true,
    },
    muscleGroups: MUSCLE_GROUPS,
    guides: HEALTH_METRIC_GUIDES,
    biomarkerHints: BIOMARKER_INLINE_HINTS,
    coachRules: COACH_SYSTEM_RULES,
  };
}

function buildExercisesCatalogDocument(state) {
  const customExercises = Array.isArray(state.customExercises) ? state.customExercises : [];
  const exercises = buildExerciseCatalog(customExercises);
  const routines = ROUTINES.map((r) => ({
    id: r.id,
    short: r.short,
    name: r.name,
    minutes: r.minutes,
    focus: r.focus,
    variants: Array.isArray(r.variants)
      ? r.variants.map((v) => ({
          id: v.id,
          label: v.label,
          name: v.name,
          minutes: v.minutes,
          focus: v.focus,
          exerciseIds: (v.exercises || []).map((ex) => ex.id),
        }))
      : [],
  }));

  return {
    totalExercises: exercises.length,
    customCount: customExercises.length,
    muscleGroups: MUSCLE_GROUPS,
    patterns: PATTERNS,
    equipment: EQ,
    blockWeeks: BLOCK_WEEKS,
    routines,
    substitutions: SUBS,
    exercises,
  };
}

// ───────────────────────── Registro principal ─────────────────────────

/**
 * Crea el registro compartido de 9 herramientas, 3 recursos y 2 prompts de Shift.
 * @param {{ loadState: (opts?: { refresh?: boolean }) => Promise<object> }} deps
 */
export function createShiftRegistry({ loadState }) {
  if (typeof loadState !== "function") {
    throw new TypeError("createShiftRegistry requiere una función loadState({ refresh }).");
  }

  async function readNormalizedState(refresh = false) {
    const raw = await loadState({ refresh: Boolean(refresh) });
    return unpackDataJson(raw);
  }

  // ── 9 Herramientas de solo lectura ──

  const tools = [
    {
      name: "get_today_snapshot",
      description:
        "Devuelve la foto completa de hoy en Shift: recuperación, sueño, energy bank, strain, estrés, frescura muscular, recomendación de rutina, hábitos pendientes o en riesgo y disponibilidad de calendario sin títulos. Excluye notas y logros por defecto.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Fecha objetivo en formato YYYY-MM-DD (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, omite caché local y recarga los datos desde origen.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["date", "refresh"]);
        const dateKey = parseOptionalDate(args.date, "date") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);
        const state = await readNormalizedState(refresh);
        const digest = buildCoachDigest(state, { today: dateKey, includeJournal: false });

        return {
          date: digest.meta.generatedFor,
          units: digest.meta.units,
          constraints: digest.meta.constraints,
          dataPending: digest.today.dataPending,
          recovery: digest.today.recovery,
          sleep: digest.today.sleep,
          energyBank: digest.today.energyBank,
          strain: digest.today.strain,
          stress: digest.today.stress,
          bevelAdjustment: digest.today.bevelAdjustment,
          calendar: digest.today.calendar,
          calBusy: sanitizeCalBusyDay(state.calBusy, digest.meta.generatedFor),
          muscleReadiness: digest.today.muscleReadiness,
          habitsPending: digest.today.habitsPending,
          habitsMissedYesterday: digest.today.habitsMissedYesterday,
          habitsAtRisk: digest.habitsAndDopamine.topRisk,
        };
      },
    },

    {
      name: "get_bevel_summary",
      description:
        "Resume tendencias biométricas (HRV, RHR, respiración, SpO2, temperatura, sueño, pasos), estrés diario, cargas de entrenamiento cardio/muscular y Cardio Focus en una ventana de 7, 14, 30, 60 o 90 días. Devuelve cardioFocus: null cuando faltan zonas de pulso.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          days: {
            type: "integer",
            enum: [7, 14, 30, 60, 90],
            description: "Tamaño de ventana en días (7, 14, 30, 60 o 90; por defecto 30).",
          },
          endDate: {
            type: "string",
            description: "Fecha final inclusiva en formato YYYY-MM-DD (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["days", "endDate", "refresh"]);
        const days = parseOptionalEnum(args.days, "days", BEVEL_DAYS, 30);
        const endDate = parseOptionalDate(args.endDate, "endDate") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);
        const state = await readNormalizedState(refresh);

        const fromDate = shiftDate(endDate, -(days - 1));
        const cleanWorkouts = extractCleanWorkouts(state);
        const hrWorkouts = cleanWorkouts.filter((w) => !w.noHr);
        const bevel = computeBevelHistory({
          sleep: state.sleep || {},
          workouts: cleanWorkouts,
          vitals: state.vitals || {},
          healthPrefs: state.healthPrefs || null,
          setLog: state.setLog || {},
          sets: state.sets || {},
          loads: state.loads || {},
          log: state.log || {},
          block: state.block || null,
          today: endDate,
          maxDays: Math.max(180, days + 65),
        });
        const prefs = normalizeHealthPrefs(state.healthPrefs);
        const winSummary = summarizeWindow(state, { from: fromDate, to: endDate, bevelHistory: bevel });

        const hrvSeries = seriesOf(state.vitals || {}, "hrv");
        const rhrSeries = seriesOf(state.vitals || {}, "rhr");
        const respSeries = seriesOf(state.vitals || {}, "resp");
        const spo2Series = seriesOf(state.vitals || {}, "spo2");
        const tempSeries = seriesOf(state.vitals || {}, "tempDev");
        const sleepSeries = seriesOf(state.sleep || {}, "min");
        const stepsSeries = seriesOf(state.vitals || {}, "steps");

        const pickTrend = (tc) => ({
          value: tc.value,
          status: tc.status,
          range: tc.range,
          changes: tc.changes,
        });

        const hrvTrend = trendCard(hrvSeries, endDate, { sparkDays: days });
        const rhrTrend = trendCard(rhrSeries, endDate, { sparkDays: days });
        const respTrend = trendCard(respSeries, endDate, { sparkDays: days });
        const spo2Trend = trendCard(spo2Series, endDate, { sparkDays: days });
        const tempTrend = trendCard(tempSeries, endDate, { sparkDays: days });
        const sleepTrend = trendCard(sleepSeries, endDate, { sparkDays: days });
        const stepsTrend = trendCard(stepsSeries, endDate, { sparkDays: days });

        const stressScores = [];
        for (let i = days - 1; i >= 0; i--) {
          const dk = shiftDate(endDate, -i);
          const v = state.vitals?.[dk];
          if (!v) continue;
          const hrvRange = trendCard(hrvSeries, dk, { sparkDays: 1 }).range;
          const s = dailyStress(v, { age: prefs.age, maxHr: prefs.maxHr, hrvRange });
          if (isNum(s.score)) stressScores.push(s.score);
        }
        const latestStress = dailyStress(state.vitals?.[endDate], {
          age: prefs.age,
          maxHr: prefs.maxHr,
          hrvRange: hrvTrend.range,
        });

        const loadsRaw = trainingLoads(bevel, endDate);
        const focus = cardioFocus(hrWorkouts, endDate, { days });

        const windowWorkouts = cleanWorkouts.filter((w) => w.date >= fromDate && w.date <= endDate);
        const withZones = windowWorkouts.filter((w) => !w.noHr && Boolean(w.zones)).length;
        const withoutHr = windowWorkouts.filter((w) => w.noHr === true || !w.zones).length;

        return {
          range: { from: fromDate, to: endDate, days },
          recovery: winSummary.recovery,
          biometrics: winSummary.biometrics,
          sleep: winSummary.sleep,
          training: winSummary.training,
          trends: {
            hrv: pickTrend(hrvTrend),
            rhr: pickTrend(rhrTrend),
            resp: pickTrend(respTrend),
            spo2: pickTrend(spo2Trend),
            tempDev: pickTrend(tempTrend),
            sleepMin: pickTrend(sleepTrend),
            steps: pickTrend(stepsTrend),
          },
          stress: {
            latest: latestStress,
            avg: stressScores.length ? r1(stressScores.reduce((a, b) => a + b, 0) / stressScores.length) : null,
            min: stressScores.length ? Math.min(...stressScores) : null,
            max: stressScores.length ? Math.max(...stressScores) : null,
            n: stressScores.length,
          },
          trainingLoads: {
            cardio: {
              value: loadsRaw.cardio.value,
              optimal: loadsRaw.cardio.optimal,
              ratio: loadsRaw.cardio.ratio,
              status: loadsRaw.cardio.status,
              breakdown: loadsRaw.cardio.breakdown,
            },
            muscular: {
              value: loadsRaw.muscular.value,
              optimal: loadsRaw.muscular.optimal,
              ratio: loadsRaw.muscular.ratio,
              status: loadsRaw.muscular.status,
              breakdown: loadsRaw.muscular.breakdown,
            },
          },
          cardioFocus: focus,
          hrZoneCoverage: {
            totalWorkoutsInWindow: windowWorkouts.length,
            withZones,
            withoutHr,
          },
        };
      },
    },

    {
      name: "compare_periods",
      description:
        "Compara dos ventanas temporales (preset o rangos personalizados rangeA vs rangeB) con deltas absolutos, porcentuales y hallazgos destacados en recuperación, sueño, biomarcadores, entreno, hábitos y dopamina.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          preset: {
            type: "string",
            enum: ["7d_vs_prev7d", "14d_vs_prev14d", "30d_vs_prev30d", "week_vs_prev", "month_vs_prev"],
            description: "Comparación predefinida (por defecto 7d_vs_prev7d).",
          },
          rangeA: {
            type: "object",
            description: "Rango actual personalizado { from, to } (requiere rangeB).",
            properties: {
              from: { type: "string", description: "Inicio YYYY-MM-DD." },
              to: { type: "string", description: "Fin YYYY-MM-DD." },
            },
            required: ["from", "to"],
            additionalProperties: false,
          },
          rangeB: {
            type: "object",
            description: "Rango previo personalizado { from, to } (requiere rangeA).",
            properties: {
              from: { type: "string", description: "Inicio YYYY-MM-DD." },
              to: { type: "string", description: "Fin YYYY-MM-DD." },
            },
            required: ["from", "to"],
            additionalProperties: false,
          },
          today: {
            type: "string",
            description: "Fecha de referencia YYYY-MM-DD para presets (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["preset", "rangeA", "rangeB", "today", "refresh"]);
        const preset = parseOptionalEnum(args.preset, "preset", COMPARE_PRESETS, "7d_vs_prev7d");
        const today = parseOptionalDate(args.today, "today") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        let rangeA = null;
        let rangeB = null;
        if (args.rangeA !== undefined || args.rangeB !== undefined) {
          if (args.rangeA == null || args.rangeB == null) {
            throw new ToolInputError("Si usas rangos personalizados debes proporcionar tanto rangeA como rangeB.");
          }
          rangeA = parseDateRange(args.rangeA, "rangeA");
          rangeB = parseDateRange(args.rangeB, "rangeB");
        }

        const state = await readNormalizedState(refresh);
        return comparePeriods(state, { preset, rangeA, rangeB, today });
      },
    },

    {
      name: "get_strength_progression",
      description:
        "Analiza la progresión de fuerza por ejercicio (cargas, delta en kg, volumen, 1RM estimado Epley, estancamiento y próxima meta sugerida), con filtros por ventana de días, ejercicio, grupo muscular o solo estancados.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          days: {
            type: "integer",
            minimum: 1,
            maximum: 365,
            description: "Ventana de análisis en días (por defecto 90).",
          },
          exerciseId: {
            type: "string",
            description: "Filtra por un ID de ejercicio específico.",
          },
          muscleGroup: {
            type: "string",
            enum: MUSCLE_GROUP_KEYS,
            description: "Filtra por uno de los 11 grupos musculares.",
          },
          onlyStalled: {
            type: "boolean",
            description: "Si es true, devuelve únicamente ejercicios estancados.",
          },
          today: {
            type: "string",
            description: "Fecha de referencia YYYY-MM-DD (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["days", "exerciseId", "muscleGroup", "onlyStalled", "today", "refresh"]);
        const days = parseOptionalInt(args.days, "days", { min: 1, max: 365, fallback: 90 });
        const exerciseId = args.exerciseId === undefined || args.exerciseId === null
          ? null
          : typeof args.exerciseId === "string" && args.exerciseId.trim()
            ? args.exerciseId.trim()
            : (() => { throw new ToolInputError('"exerciseId" debe ser una cadena no vacía.'); })();
        const muscleGroup = parseOptionalEnum(args.muscleGroup, "muscleGroup", MUSCLE_GROUP_KEYS, null);
        const onlyStalled = parseOptionalBool(args.onlyStalled, "onlyStalled", false);
        const today = parseOptionalDate(args.today, "today") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        const exercises = computeStrengthProgression(state, {
          days,
          exerciseId,
          muscleGroup,
          onlyStalled,
          today,
        });

        return {
          today,
          days,
          filters: { exerciseId, muscleGroup, onlyStalled },
          count: exercises.length,
          exercises,
        };
      },
    },

    {
      name: "get_muscle_readiness",
      description:
        "Calcula la frescura (0–100 %) y volumen reciente de los 11 grupos musculares junto con el ranking y recomendación de rutinas d1–d4 según recuperación y carga semanal.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          date: {
            type: "string",
            description: "Fecha a evaluar en formato YYYY-MM-DD (por defecto hoy).",
          },
          days: {
            type: "integer",
            minimum: 1,
            maximum: 30,
            description: "Ventana de volumen/reps recientes en días (por defecto 7).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["date", "days", "refresh"]);
        const dateKey = parseOptionalDate(args.date, "date") || dkey();
        const days = parseOptionalInt(args.days, "days", { min: 1, max: 30, fallback: 7 });
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        const cleanWorkouts = extractCleanWorkouts(state);
        const bevel = computeBevelHistory({
          sleep: state.sleep || {},
          workouts: cleanWorkouts,
          vitals: state.vitals || {},
          healthPrefs: state.healthPrefs || null,
          setLog: state.setLog || {},
          sets: state.sets || {},
          loads: state.loads || {},
          log: state.log || {},
          block: state.block || null,
          today: dateKey,
          maxDays: 90,
        });

        const rec = bevel.byDate[dateKey]?.recovery || null;
        const recoveryScore = rec && isNum(rec.score) ? rec.score : null;
        const wp = resolveWeekPlanDay(state, dateKey);
        const mkDate = fromKey(wp.mondayKey);
        const weekKeys = Array.from({ length: 7 }, (_, i) => dkey(addDays(mkDate, i)));
        const weekEntry = isPlainObject(state.weekPlan) ? state.weekPlan[wp.mondayKey] : null;
        const targets = weekEntry?.targets || state.weekPlan?.defaultTargets || null;
        const planned = Array.isArray(weekEntry?.plan) ? weekEntry.plan : null;
        const fit = resolveFitbitWeek(cleanWorkouts, weekKeys, {
          workoutLinks: isPlainObject(state.workoutLinks) ? state.workoutLinks : {},
          targets,
          planned,
          log: isPlainObject(state.log) ? state.log : {},
        });

        const weekDone = [];
        const span = Math.max(0, dayDiff(dateKey, wp.mondayKey));
        for (let i = 0; i <= span; i++) {
          const dk = shiftDate(wp.mondayKey, i);
          const rid = (state.log?.[dk]?.r && MAIN_ROUTINES.has(state.log[dk].r))
            ? state.log[dk].r
            : (fit[i]?.sessionSlot && MAIN_ROUTINES.has(fit[i].sessionSlot) ? fit[i].sessionSlot : null);
          if (rid) weekDone.push(rid);
        }
        const doneToday = state.log?.[dateKey]?.r
          || fit[span]?.sessionSlot
          || (hasFreeWorkout(state.setLog, dateKey) ? "free" : null);

        const mg = muscleGroups(state.setLog || {}, dateKey, {
          log: state.log || null,
          workouts: cleanWorkouts,
          customExercises: state.customExercises || null,
          soreness: state.soreness || null,
          days,
        });

        const recTrain = recommendTraining({
          groups: mg.groups,
          recovery: recoveryScore,
          plannedRid: wp.plannedRid,
          doneToday,
          weekDone,
          routineVariants: state.routineVariants || {},
          setLog: state.setLog || null,
          today: dateKey,
          workouts: cleanWorkouts,
        });

        const routineMetaById = Object.fromEntries(ROUTINES.map((r) => [r.id, r]));
        const ranking = recTrain.ranking.map((entry) => ({
          ...entry,
          short: routineMetaById[entry.rid]?.short || entry.rid,
          name: routineMetaById[entry.rid]?.name || entry.rid,
        }));

        return {
          date: dateKey,
          windowDays: days,
          recoveryScore,
          plannedRid: wp.plannedRid,
          ...(wp.pinned ? { pinned: true } : {}),
          ...(wp.plannedFitbit && !doneToday ? { plannedFitbit: wp.plannedFitbit } : {}),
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
          ranking,
        };
      },
    },

    {
      name: "get_habit_correlations",
      description:
        "Devuelve rachas y tasas 30 d de hábitos, hábitos perdidos ayer (missedYesterday), balance de dopamina buena/barata y correlaciones fisiológicas con tamaño de muestra n y bandera reliable.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          days: {
            type: "integer",
            minimum: 7,
            maximum: 365,
            description: "Ventana de análisis en días (por defecto 60).",
          },
          minGroupN: {
            type: "integer",
            minimum: 1,
            maximum: 60,
            description: "Tamaño mínimo de muestra por grupo para marcar reliable: true (por defecto 5).",
          },
          today: {
            type: "string",
            description: "Fecha de referencia YYYY-MM-DD (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["days", "minGroupN", "today", "refresh"]);
        const days = parseOptionalInt(args.days, "days", { min: 7, max: 365, fallback: 60 });
        const minGroupN = parseOptionalInt(args.minGroupN, "minGroupN", { min: 1, max: 60, fallback: 5 });
        const today = parseOptionalDate(args.today, "today") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        const activeDefs = resolveHabitDefs(state.habitDefs);
        const habitStats = activeDefs.map((def) => computeHabitStatsPure(def, state.habits || {}, today, 30));
        const missedYesterday = habitStats.filter((h) => h.missedYesterday).map((h) => ({ id: h.id, label: h.label }));

        const fromDate = shiftDate(today, -(days - 1));
        const winSummary = summarizeWindow(state, { from: fromDate, to: today });
        const weekSummary = summarizeWindow(state, { from: shiftDate(today, -6), to: today });

        const dopaDefs = normalizeDopamineDefs(state.dopamineDefs);
        const dopaByItem = dopaDefs.map((def) => {
          let total = 0;
          let activeDays = 0;
          let overLimitDays = 0;
          let goalMetDays = 0;
          for (let i = 0; i < days; i++) {
            const dk = shiftDate(fromDate, i);
            const c = dopamineDayCount(state.dopamine, dk, def.id);
            total += c;
            if (c > 0) activeDays += 1;
            if (def.kind === "cheap" && isOverLimit(def, c)) overLimitDays += 1;
            if (def.kind === "good" && isGoalMet(def, c)) goalMetDays += 1;
          }
          return {
            id: def.id,
            label: def.label,
            kind: def.kind,
            total,
            activeDays,
            ...(def.kind === "cheap"
              ? { limit: def.limit, overLimitDays }
              : { goal: def.goal, goalMetDays }),
          };
        });

        const correlations = computeCorrelations(state, { days, minGroupN, today });

        return {
          today,
          days,
          minGroupN,
          habits: {
            activeCount: habitStats.length,
            missedYesterday,
            items: habitStats,
          },
          dopamine: {
            windowDays: days,
            summary: winSummary.dopamine,
            last7d: weekSummary.dopamine,
            byItem: dopaByItem,
          },
          correlations,
        };
      },
    },

    {
      name: "get_weekly_review",
      description:
        "Genera el resumen semanal determinista (lunes a domingo) con votos por identidad, cumplimiento de hábitos, sesiones, sueño, recuperación y dopamina. Por privacidad, omite notas de revisión (reviews) y logros (wins) salvo que includeNotes sea true.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          mondayKey: {
            type: "string",
            description: "Lunes de la semana final (YYYY-MM-DD). Si pasas otro día, se normaliza a su lunes; por defecto la semana actual.",
          },
          weeks: {
            type: "integer",
            minimum: 1,
            maximum: 12,
            description: "Número de semanas consecutivas hacia atrás (1–12; por defecto 1).",
          },
          includeNotes: {
            type: "boolean",
            description: "Por privacidad es false por defecto (omite reviews y wins). Pon true solo si el usuario pide ver sus notas personales.",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["mondayKey", "weeks", "includeNotes", "refresh"]);
        const refDate = parseOptionalDate(args.mondayKey, "mondayKey") || dkey();
        const weeksCount = parseOptionalInt(args.weeks, "weeks", { min: 1, max: 12, fallback: 1 });
        const includeNotes = parseOptionalBool(args.includeNotes, "includeNotes", false);
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        const endMonday = dkey(mondayOf(fromKey(refDate)));
        const firstMonday = shiftDate(endMonday, -7 * (weeksCount - 1));
        const endSunday = shiftDate(endMonday, 6);

        const cleanWorkouts = extractCleanWorkouts(state);
        const bevel = computeBevelHistory({
          sleep: state.sleep || {},
          workouts: cleanWorkouts,
          vitals: state.vitals || {},
          healthPrefs: state.healthPrefs || null,
          setLog: state.setLog || {},
          sets: state.sets || {},
          loads: state.loads || {},
          log: state.log || {},
          block: state.block || null,
          today: endSunday,
          maxDays: Math.max(180, weeksCount * 7 + 65),
        });

        const weeks = [];
        for (let i = 0; i < weeksCount; i++) {
          const mk = shiftDate(firstMonday, i * 7);
          const sun = shiftDate(mk, 6);
          const summary = summarizeWindow(state, { from: mk, to: sun, bevelHistory: bevel });
          const topIdentity = summary.identityVotes
            .slice()
            .sort((a, b) => b.votes - a.votes || b.days - a.days || a.id.localeCompare(b.id))[0] || null;

          const entry = {
            mondayKey: mk,
            sundayKey: sun,
            recovery: summary.recovery,
            biometrics: summary.biometrics,
            sleep: summary.sleep,
            training: summary.training,
            habits: summary.habits,
            dopamine: summary.dopamine,
            identityVotes: summary.identityVotes,
            topIdentity: topIdentity && topIdentity.votes > 0 ? topIdentity : null,
            compliance: {
              sessionsShift: summary.training.sessionsShift,
              sessionsFree: summary.training.sessionsFree,
              workoutsFitbit: summary.training.workoutsFitbit,
              totalTrainingMin: summary.training.totalMin,
              extraActivities: summary.training.extraActivity.count,
              extraActivityMin: summary.training.extraActivity.min,
              activeDays: summary.training.activeDays,
              habitsReqAllDaysPct: summary.habits.reqAllDaysPct,
              habitsAvgReqRate: summary.habits.avgReqRate,
              sleepNights7h: summary.sleep.nights7h,
              dopamineOverLimitDays: summary.dopamine.overLimitDays,
            },
          };

          if (includeNotes) {
            const rawReview = state.reviews?.[mk];
            entry.review = isPlainObject(rawReview)
              ? {
                  weekStart: mk,
                  good: typeof rawReview.good === "string" ? rawReview.good.trim() : "",
                  adjust: typeof rawReview.adjust === "string" ? rawReview.adjust.trim() : "",
                }
              : null;
            entry.wins = (Array.isArray(state.wins) ? state.wins : [])
              .filter((w) => w && isValidDateKey(w.date) && w.date >= mk && w.date <= sun && typeof w.text === "string" && w.text.trim())
              .map((w) => ({ id: w.id || null, date: w.date, text: w.text.trim() }));
          }

          weeks.push(entry);
        }

        return {
          mondayKey: endMonday,
          weeksRequested: weeksCount,
          notesIncluded: includeNotes,
          weeks,
        };
      },
    },

    {
      name: "get_long_term_health",
      description:
        "Devuelve el histórico largo semanal (hasta 156 semanas) combinando reportes de Google Health y entrenos de Fitbit con agregados de pasos, sueño, pulso en reposo y peso.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          weeks: {
            type: "integer",
            minimum: 1,
            maximum: 156,
            description: "Cantidad de semanas hacia atrás (1–156; por defecto 26).",
          },
          today: {
            type: "string",
            description: "Fecha de referencia YYYY-MM-DD (por defecto hoy).",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["weeks", "today", "refresh"]);
        const weeks = parseOptionalInt(args.weeks, "weeks", { min: 1, max: 156, fallback: 26 });
        const today = parseOptionalDate(args.today, "today") || dkey();
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        return getLongTermHealth(state, { weeks, today });
      },
    },

    {
      name: "get_raw_day_detail",
      description:
        "Devuelve el detalle día por día (sueño, vitales, entrenos, setLog, hábitos, dopamina, agujetas y métricas Bevel) para un rango máximo de 14 días. Por privacidad, excluye reviews y wins salvo que includeJournal sea true.",
      annotations: READ_ONLY_ANNOTATIONS,
      inputSchema: {
        type: "object",
        properties: {
          from: {
            type: "string",
            description: "Fecha inicial inclusiva en formato YYYY-MM-DD (obligatoria).",
          },
          to: {
            type: "string",
            description: "Fecha final inclusiva en formato YYYY-MM-DD (por defecto igual a from; rango máximo 14 días).",
          },
          includeJournal: {
            type: "boolean",
            description: "Por privacidad es false por defecto (omite reviews y wins). Pon true solo si el usuario pide explícitamente su diario.",
          },
          refresh: {
            type: "boolean",
            description: "Si es true, recarga los datos omitiendo caché.",
          },
        },
        required: ["from"],
        additionalProperties: false,
      },
      async handler(rawArgs) {
        const args = assertAllowedKeys(rawArgs, ["from", "to", "includeJournal", "refresh"]);
        const from = parseRequiredDate(args.from, "from");
        const to = parseOptionalDate(args.to, "to") || from;
        const includeJournal = parseOptionalBool(args.includeJournal, "includeJournal", false);
        const refresh = parseOptionalBool(args.refresh, "refresh", false);

        const state = await readNormalizedState(refresh);
        const days = getDayDetail(state, { from, to, includeJournal });
        const fromNorm = from <= to ? from : to;
        const toNorm = from <= to ? to : from;

        return {
          from: fromNorm,
          to: toNorm,
          daysCount: days.length,
          journalIncluded: includeJournal,
          days,
        };
      },
    },
  ];

  // ── 3 Recursos de solo lectura ──

  const resources = [
    {
      uri: "shift://digest/latest",
      name: "Shift Coach Digest (último)",
      description: "Digest compacto de Shift para el Coach IA con estado de hoy, tendencias, comparaciones, fuerza, hábitos y correlaciones (sin notas ni logros).",
      mimeType: "application/json",
      async read() {
        const state = await readNormalizedState(false);
        return buildCoachDigest(state, { includeJournal: false });
      },
    },
    {
      uri: "shift://schema/metrics",
      name: "Esquema de métricas y reglas de Shift",
      description: "Diccionario de unidades, umbrales, guías de salud, reglas de bajo impacto y política de privacidad de Shift.",
      mimeType: "application/json",
      async read() {
        return buildMetricsSchemaDocument();
      },
    },
    {
      uri: "shift://catalog/exercises",
      name: "Catálogo unificado de ejercicios",
      description: "Catálogo completo de ejercicios de rutinas, variantes, biblioteca, sustituciones y ejercicios personalizados de Shift.",
      mimeType: "application/json",
      async read() {
        const state = await readNormalizedState(false);
        return buildExercisesCatalogDocument(state);
      },
    },
  ];

  // ── 2 Prompts ──

  const prompts = [
    {
      name: "weekly_coaching_review",
      description: "Revisión semanal de entrenamiento, sueño, recuperación y hábitos con enfoque de bajo impacto.",
      arguments: [
        {
          name: "mondayKey",
          description: "Lunes de la semana a revisar en formato YYYY-MM-DD (opcional; por defecto semana actual).",
          required: false,
        },
      ],
      get(rawArgs) {
        const args = rawArgs && isPlainObject(rawArgs) ? rawArgs : {};
        const mondayKey = args.mondayKey ? parseOptionalDate(args.mondayKey, "mondayKey") : null;
        const weekLine = mondayKey
          ? `Semana objetivo (lunes): ${mondayKey}.`
          : "Semana objetivo: la semana actual (o la última completada si es lunes por la mañana).";

        const text = [
          COACH_SYSTEM_RULES,
          "",
          "Tarea: Realiza mi revisión semanal de entrenamiento, recuperación, sueño y hábitos.",
          weekLine,
          "",
          "Pasos sugeridos con las herramientas de Shift (solo lectura):",
          `1. Llama a get_weekly_review(${mondayKey ? `mondayKey: "${mondayKey}", ` : ""}weeks: 2, includeNotes: false).`,
          '2. Llama a compare_periods(preset: "7d_vs_prev7d") y get_muscle_readiness().',
          "3. Si hay cambios relevantes en fuerza, consulta get_strength_progression(days: 30).",
          "",
          "Qué incluir en tu respuesta:",
          "- Resumen en viñetas de qué salió bien (sueño, recuperación, sesiones, hábitos e identidades).",
          "- Señales de fatiga o datos faltantes (si algún valor es null o dataPending es true, dilo explícitamente).",
          "- 2 o 3 ajustes concretos para la próxima semana, cuidando estabilidad de rodilla y tobillo y ofreciendo siempre alternativa sin saltos.",
        ].join("\n");

        return {
          description: "Revisión semanal de Shift con enfoque de bajo impacto.",
          messages: [
            {
              role: "user",
              content: { type: "text", text },
            },
          ],
        };
      },
    },
    {
      name: "monthly_deep_dive",
      description: "Análisis profundo de 30–60 días sobre tendencias biométricas, progresión de fuerza, correlaciones de hábitos e histórico largo.",
      arguments: [],
      get() {
        const text = [
          COACH_SYSTEM_RULES,
          "",
          "Tarea: Haz un análisis profundo mensual (últimos 30 a 60 días) de mi entrenamiento, biomarcadores y hábitos en Shift.",
          "",
          "Pasos sugeridos con las herramientas de Shift (solo lectura):",
          "1. Llama a get_bevel_summary(days: 30) y compare_periods(preset: \"30d_vs_prev30d\").",
          "2. Llama a get_strength_progression(days: 90) para ver ejercicios en progreso y estancados.",
          "3. Llama a get_habit_correlations(days: 60, minGroupN: 5) citando siempre n y aclarando si reliable es false.",
          "4. Llama a get_long_term_health(weeks: 26) para contexto de tendencia de mediano plazo.",
          "",
          "Qué incluir en tu respuesta:",
          "- Tendencias clave de recuperación, HRV, RHR, sueño y carga cardio/muscular (menciona explícitamente si cardioFocus es null por falta de zonas de pulso).",
          "- Diagnóstico de fuerza: qué está subiendo, qué está estancado y sugerencias de progresión o sustitución sin impacto.",
          "- Principales patrones de hábitos/dopamina con su tamaño de muestra n (sin afirmar causalidad clínica).",
          "- Plan accionable de 3 prioridades para el próximo bloque de 4 semanas respetando bajo impacto en rodilla y tobillo.",
        ].join("\n");

        return {
          description: "Análisis profundo mensual (30–60 días) de Shift.",
          messages: [
            {
              role: "user",
              content: { type: "text", text },
            },
          ],
        };
      },
    },
  ];

  const toolsByName = new Map(tools.map((t) => [t.name, t]));
  const resourcesByUri = new Map(resources.map((r) => [r.uri, r]));
  const promptsByName = new Map(prompts.map((p) => [p.name, p]));

  return {
    instructions: COACH_SYSTEM_RULES,

    listTools() {
      return tools.map(({ name, description, inputSchema, annotations }) => ({
        name,
        description,
        inputSchema,
        annotations,
      }));
    },

    hasTool(name) {
      return toolsByName.has(name);
    },

    async callTool(name, args = {}) {
      const tool = toolsByName.get(name);
      if (!tool) {
        throw new Error(`Herramienta desconocida: ${name}`);
      }
      return tool.handler(args);
    },

    listResources() {
      return resources.map(({ uri, name, description, mimeType }) => ({
        uri,
        name,
        description,
        mimeType,
      }));
    },

    hasResource(uri) {
      return resourcesByUri.has(uri);
    },

    async readResource(uri) {
      const res = resourcesByUri.get(uri);
      if (!res) {
        throw new Error(`Recurso desconocido: ${uri}`);
      }
      const data = await res.read();
      return {
        uri: res.uri,
        mimeType: res.mimeType,
        text: JSON.stringify(data, null, 2),
      };
    },

    listPrompts() {
      return prompts.map(({ name, description, arguments: promptArgs }) => ({
        name,
        description,
        arguments: promptArgs,
      }));
    },

    hasPrompt(name) {
      return promptsByName.has(name);
    },

    getPrompt(name, args = {}) {
      const prompt = promptsByName.get(name);
      if (!prompt) {
        throw new Error(`Prompt desconocido: ${name}`);
      }
      return prompt.get(args);
    },
  };
}
