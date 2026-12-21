// Reportes semanales de Shift (lunes–domingo): descubrimiento de semanas pasadas,
// auditoría día por día de sesiones y entrenos, y comparativa semana contra semana.
// Módulo puro sin interfaz; pruebas en tests/weekly-report.test.mjs.
import { dkey, fromKey, addDays, mondayOf, fmtShort, DAYS, DAYS_LONG } from "./dates.js";
import { MAIN, FIT_SESSION_MIN, weekState } from "./planner.js";
import { weekProgress } from "./home.js";
import { buildWeekReview, currentWeekMonday, weekKeys, resolveWeekTodayIdx } from "./review.js";
import { routineById } from "../data/program.js";
import { DEFAULT_HABIT_DEFS, isHabitDoneOrMini } from "../data/habits.js";
import { WORKOUT_KINDS, KIND_LABELS, normalizeWorkout, isExtraActivity, resolveFitbitSessionSlot } from "./workouts.js";
import { hasFreeWorkout } from "./metrics.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const DEFAULT_MIN_REPORT_WEEKS = 8;
export const DEFAULT_MAX_REPORT_WEEKS = 26;

function toMondayKey(dateKey) {
  if (typeof dateKey !== "string" || !DATE_RE.test(dateKey)) return null;
  const d = fromKey(dateKey);
  if (isNaN(d)) return null;
  return dkey(mondayOf(d));
}

function collectDateKeys(source, out) {
  if (!source || typeof source !== "object" || Array.isArray(source)) return;
  for (const k of Object.keys(source)) {
    if (DATE_RE.test(k)) out.push(k);
  }
}

/**
 * Descubre todas las semanas (lunes YYYY-MM-DD) disponibles para reportes y revisión,
 * generando una secuencia continua desde la semana más antigua con actividad (o al menos
 * `minWeeks` semanas hacia atrás) hasta `currentMondayKey`, con tope `maxWeeks`.
 */
export function discoverReportWeeks({
  currentMondayKey = currentWeekMonday(),
  log = null,
  setLog = null,
  workouts = null,
  habits = null,
  sleep = null,
  dopamine = null,
  wins = null,
  reviews = null,
  weekPlan = null,
  vitals = null,
  minWeeks = DEFAULT_MIN_REPORT_WEEKS,
  maxWeeks = DEFAULT_MAX_REPORT_WEEKS,
} = {}) {
  const curMk = toMondayKey(currentMondayKey) || currentWeekMonday();
  const minW = Math.max(1, Math.floor(Number(minWeeks) || DEFAULT_MIN_REPORT_WEEKS));
  const maxW = Math.max(minW, Math.floor(Number(maxWeeks) || DEFAULT_MAX_REPORT_WEEKS));

  const dates = [];
  collectDateKeys(log, dates);
  collectDateKeys(setLog, dates);
  collectDateKeys(habits, dates);
  collectDateKeys(sleep, dates);
  collectDateKeys(dopamine, dates);
  collectDateKeys(reviews, dates);
  collectDateKeys(weekPlan, dates);
  collectDateKeys(vitals, dates);

  if (Array.isArray(wins)) {
    for (const w of wins) {
      if (w && typeof w.date === "string" && DATE_RE.test(w.date)) dates.push(w.date);
    }
  }
  if (Array.isArray(workouts)) {
    for (const w of workouts) {
      const norm = normalizeWorkout(w);
      if (norm && norm.date && DATE_RE.test(norm.date)) dates.push(norm.date);
    }
  }

  let earliestMk = dkey(addDays(fromKey(curMk), -(minW - 1) * 7));
  const floorMk = dkey(addDays(fromKey(curMk), -(maxW - 1) * 7));

  for (const dk of dates) {
    const mk = toMondayKey(dk);
    if (!mk || mk > curMk) continue;
    if (mk < earliestMk) earliestMk = mk;
  }
  if (earliestMk < floorMk) earliestMk = floorMk;

  const weeks = [];
  let cursor = earliestMk;
  while (cursor <= curMk && weeks.length < maxW) {
    weeks.push(cursor);
    cursor = dkey(addDays(fromKey(cursor), 7));
  }
  if (!weeks.includes(curMk)) weeks.push(curMk);
  return weeks;
}

/**
 * Construye el reporte semanal completo de Shift para una semana lunes–domingo,
 * incluyendo auditoría día por día de sesiones/entrenos (por qué contó o no contó cada uno),
 * minutos por tipo, desglose de hábitos obligatorios, sueño, dopamina, identidad y cierre.
 */
export function buildShiftWeeklyReport({
  mondayKey,
  today = dkey(),
  log = {},
  setLog = null,
  workouts = [],
  habits = {},
  habitDefs = null,
  identities = null,
  dopamine = {},
  dopamineDefs = null,
  sleep = {},
  wins = [],
  reviews = {},
  weekPlan = {},
  workoutLinks = {},
} = {}) {
  const curMk = currentWeekMonday(fromKey(today));
  const mk = toMondayKey(mondayKey) || curMk;
  const keys = weekKeys(mk);
  const isCurrent = mk === curMk;
  const todayIdx = isCurrent ? resolveWeekTodayIdx(keys, today) : 6;

  // Estado semanal (incluye sesiones registradas, cubiertas por Fitbit y metas dinámicas)
  const ws = weekState(weekPlan, log, mk, workouts, null, { noTail: true, workoutLinks });
  const reviewData = buildWeekReview({
    mondayKey: mk,
    today,
    todayIdx,
    fixed: ws.fixed,
    fromFitbit: ws.fromFitbit,
    habits,
    habitDefs,
    identities,
    log,
    setLog,
    workouts,
    workoutLinks,
    weekPlan,
    targets: ws.targets,
    dopamine,
    dopamineDefs,
    sleep,
    wins,
    reviews,
  });

  const progress = weekProgress({
    keys,
    todayIdx,
    fixed: ws.fixed,
    habits,
    habitDefs,
    workouts,
    setLog,
    targets: ws.targets,
  });

  // Agrupar entrenos de Fitbit normalizados por fecha dentro de la semana (hasta todayIdx).
  // Las caminatas cotidianas cuentan aparte como «actividad extra».
  const workoutsByDate = Object.fromEntries(keys.map((k) => [k, []]));
  const workoutsByKind = Object.fromEntries(WORKOUT_KINDS.map((k) => [k, { count: 0, min: 0 }]));
  let workoutsCount = 0;
  let extraCount = 0;
  let extraMin = 0;

  for (const raw of Array.isArray(workouts) ? workouts : []) {
    const w = normalizeWorkout(raw);
    if (!w) continue;
    const idx = keys.indexOf(w.date);
    if (idx < 0 || idx > todayIdx) continue;
    workoutsByDate[w.date].push(w);
    const m = w.min != null ? Math.round(w.min) : 0;
    if (isExtraActivity(w)) {
      extraCount += 1;
      extraMin += m;
      continue;
    }
    workoutsCount += 1;
    const bucket = workoutsByKind[w.kind] || workoutsByKind.other;
    bucket.count += 1;
    bucket.min += m;
  }

  // Auditoría día por día (lunes..domingo) para explicar exactamente el conteo de sesiones X/meta
  const sessionAudit = keys.map((date, i) => {
    const future = i > todayIdx;
    const logged = log && log[date] && log[date].r ? log[date] : null;
    const loggedRoutine = logged ? routineById(logged.r, undefined, logged.v) : null;
    const fitCode = ws.fromFitbit?.[i] || null;
    const fitRoutine = fitCode ? routineById(fitCode) : null;
    const free = hasFreeWorkout(setLog, date);
    const dayWorkouts = workoutsByDate[date] || [];
    const dayFit = ws.fit?.[i] || null;
    const dayLinksById = new Map((dayFit?.links || []).map((l) => [l.workout.id, l]));
    const primaryFitWorkout = dayFit?.session || null;

    let counted = false;
    let source = null;
    let label = null;
    let reason = null;

    if (!future) {
      if (logged && MAIN.includes(logged.r)) {
        counted = true;
        source = "shift";
        label = loggedRoutine ? loggedRoutine.short : logged.r.toUpperCase();
        reason = "Rutina registrada en Shift";
      } else if (fitCode && MAIN.includes(fitCode)) {
        counted = true;
        source = "fitbit";
        label = fitRoutine ? fitRoutine.short : fitCode.toUpperCase();
        const winLink = primaryFitWorkout ? dayLinksById.get(primaryFitWorkout.id) : null;
        reason = winLink?.linkSource === "manual"
          ? "Asociada manualmente desde Fitbit"
          : "Cubierta automáticamente por Fitbit (≥ 20 min)";
      } else if (free) {
        counted = true;
        source = "free";
        label = "Entreno libre";
        reason = "Sesión libre registrada en Shift";
      } else if (logged && logged.r === "low") {
        counted = false;
        source = "soft";
        label = loggedRoutine ? loggedRoutine.short : "Sesión suave";
        reason = "Sesión suave (recuperación; no suma a la meta principal)";
      }
    }

    const auditedWorkouts = dayWorkouts.map((w) => {
      const extra = isExtraActivity(w);
      const linkInfo = dayLinksById.get(w.id) || null;
      const min = w.min != null ? Math.round(w.min) : 0;
      const eligibleByDefault = !extra && Boolean(resolveFitbitSessionSlot(w, null, [], { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 }, null));
      let workoutNote = "";
      let countedAsSession = false;

      if (extra) {
        workoutNote = "Caminata · actividad extra (no cuenta como entrenamiento)";
      } else if (source === "fitbit" && primaryFitWorkout && w.id === primaryFitWorkout.id) {
        countedAsSession = true;
        workoutNote = linkInfo?.linkSource === "manual" ? "Asociada manualmente como sesión principal" : "Contó como sesión principal";
      } else if (linkInfo?.manualLink === "none") {
        workoutNote = "Marcada solo como actividad extra";
      } else if (source === "shift" || source === "free") {
        workoutNote = "Mismo día que tu sesión en Shift (suma minutos)";
      } else if (source === "fitbit") {
        workoutNote = "Otro entreno del mismo día (suma minutos)";
      } else if (!eligibleByDefault && min >= FIT_SESSION_MIN) {
        workoutNote = `${KIND_LABELS[w.kind] || "Actividad"}: suma minutos, no sesión principal`;
      } else if (min < FIT_SESSION_MIN) {
        workoutNote = `Menos de ${FIT_SESSION_MIN} min (suma minutos)`;
      } else {
        workoutNote = "Cupo semanal de ese tipo ya cubierto (suma minutos)";
      }

      return {
        id: w.id,
        type: w.type,
        kind: w.kind,
        kindLabel: KIND_LABELS[w.kind] || "Otro",
        exerciseType: w.exerciseType || null,
        extraActivity: extra,
        min,
        avgHr: w.avgHr ?? null,
        linkedTo: linkInfo?.resolvedSlot || null,
        linkSource: linkInfo?.linkSource || "none",
        countedAsSession,
        note: workoutNote,
      };
    });

    return {
      date,
      dayShort: DAYS[i],
      dayLong: DAYS_LONG[i],
      future,
      counted,
      source,
      label,
      reason,
      workouts: auditedWorkouts,
      hasActivity: counted || source === "soft" || auditedWorkouts.length > 0,
    };
  });

  // Desglose por hábito obligatorio
  const activeReqDefs = (habitDefs && habitDefs.length ? habitDefs : DEFAULT_HABIT_DEFS)
    .filter((d) => d && d.id && !d.archived && (!d.group || d.group === "req"));
  const elapsedDays = Math.max(1, Math.min(7, todayIdx + 1));
  const perHabit = activeReqDefs.map((def) => {
    let doneDays = 0;
    for (let i = 0; i < elapsedDays; i++) {
      if (isHabitDoneOrMini(def, habits?.[keys[i]])) doneDays++;
    }
    return {
      id: def.id,
      label: String(def.label || def.id).replace(/\.+$/, ""),
      doneDays,
      totalDays: elapsedDays,
      pct: Math.round((doneDays / elapsedDays) * 100),
    };
  });

  const habitPct = progress.habits.goal > 0
    ? Math.round((progress.habits.value / progress.habits.goal) * 100)
    : 0;

  const hasAnyActivity = (
    progress.sessions.value > 0
    || workoutsCount > 0
    || extraCount > 0
    || progress.habits.value > 0
    || perHabit.some((h) => h.doneDays > 0)
    || reviewData.sleep.nights > 0
    || reviewData.dopamine.good > 0
    || reviewData.dopamine.cheap > 0
    || reviewData.wins.length > 0
    || reviewData.hasReview
  );

  return {
    mondayKey: mk,
    keys,
    endDate: keys[6],
    rangeLabel: `${fmtShort(keys[0])} – ${fmtShort(keys[6])}`,
    shortLabel: fmtShort(keys[0]),
    isCurrent,
    todayIdx,
    elapsedDays,
    sessions: progress.sessions,
    minutes: progress.minutes,
    workoutsCount,
    extraCount,
    extraMin,
    workoutsByKind,
    sessionAudit,
    habits: { ...progress.habits, pct: habitPct },
    perHabit,
    sleep: reviewData.sleep,
    dopamine: reviewData.dopamine,
    votes: reviewData.votes,
    topIdentity: reviewData.topIdentity,
    votesPhrase: reviewData.votesPhrase,
    wins: reviewData.wins,
    review: reviewData.review,
    hasReview: reviewData.hasReview,
    hasAnyActivity,
  };
}

/**
 * Calcula diferencias simples frente a la semana anterior para mostrar contexto en los KPI.
 */
export function compareWeeklyReports(cur, prev) {
  if (!cur || !prev) return null;
  const diff = (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : null);
  return {
    sessionsDiff: diff(cur.sessions?.value, prev.sessions?.value),
    minutesDiff: diff(cur.minutes?.value, prev.minutes?.value),
    habitsPctDiff: diff(cur.habits?.pct, prev.habits?.pct),
    sleepAvgDiffMin: (cur.sleep?.avgMin != null && prev.sleep?.avgMin != null)
      ? cur.sleep.avgMin - prev.sleep.avgMin
      : null,
  };
}

/**
 * Elige qué semana abrir por defecto en Reportes semanales:
 * si la semana actual ya tiene sesiones/entrenos (o ya lleva ≥ 3 días transcurridos con actividad),
 * abre la actual; si es inicio de semana sin sesiones aún (p. ej. lunes con solo sueño de anoche),
 * abre la última semana cerrada con actividad para revisarla al instante.
 */
export function pickDefaultReportWeek(reports = []) {
  if (!Array.isArray(reports) || reports.length === 0) return null;
  const last = reports[reports.length - 1];
  const hasCurrentTraining = (last.sessions?.value || 0) > 0 || (last.workoutsCount || 0) > 0;
  const isMidWeekWithActivity = (last.elapsedDays || 1) >= 3 && last.hasAnyActivity;
  if (hasCurrentTraining || isMidWeekWithActivity) return last.mondayKey;
  for (let i = reports.length - 2; i >= 0; i--) {
    if (reports[i].hasAnyActivity) return reports[i].mondayKey;
  }
  return last.mondayKey;
}
