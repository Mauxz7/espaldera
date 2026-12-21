// Estadísticas del último año (365 días): mapa de calor, horas por mes, deportes, semana récord y rachas.
// Lógica pura sin JSX ni DOM; pruebas en tests/yearStats.test.mjs.
import { validWorkouts, isExtraActivity, dropDuplicateWorkouts } from "./workouts.js";
import { routineById } from "../data/program.js";
import { dkey, fromKey, addDays, mondayOf, dayDiff, fmtShort } from "./dates.js";
import { MONTHS_ES } from "./health.js";

const SPORT_META = Object.freeze({
  strength: { key: "strength", label: "Fuerza", color: "var(--str)" },
  run: { key: "run", label: "Correr", color: "var(--run)" },
  sport: { key: "sport", label: "Deportes", color: "var(--accent)" },
  bike: { key: "bike", label: "Bici", color: "var(--bike)" },
  cardio: { key: "cardio", label: "Cardio", color: "var(--hr)" },
  mobility: { key: "mobility", label: "Movilidad", color: "var(--sleep)" },
  other: { key: "other", label: "Otros", color: "var(--other)" },
});

function sportMetaForKind(kind) {
  return SPORT_META[kind] || SPORT_META.other;
}

function intensityLevel(minutes) {
  if (!(minutes > 0)) return 0;
  if (minutes <= 25) return 1;
  if (minutes <= 45) return 2;
  if (minutes <= 65) return 3;
  return 4;
}

/**
 * Calcula las estadísticas de los últimos 365 días terminando en `today`.
 * Excluye caminatas cotidianas (`isExtraActivity`) y evita doble conteo entre Fitbit y `log`.
 */
export function computeYearStats({ workouts = [], log = {}, today = dkey() } = {}) {
  const endDate = fromKey(today);
  const startDate = addDays(endDate, -364);
  const windowStart = dkey(startDate);

  const byDate = new Map();
  for (const w of dropDuplicateWorkouts(validWorkouts(workouts))) {
    if (isExtraActivity(w)) continue;
    if (w.date < windowStart || w.date > today) continue;
    const list = byDate.get(w.date);
    if (list) list.push(w);
    else byDate.set(w.date, [w]);
  }

  // 12 meses calendario terminando en el mes de `today` (sin colisión dic año anterior vs. actual).
  const monthBuckets = [];
  const monthMap = new Map();
  for (let i = 11; i >= 0; i--) {
    const dt = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
    const yr = dt.getFullYear();
    const mo = dt.getMonth();
    const ym = `${yr}-${String(mo + 1).padStart(2, "0")}`;
    const bucket = {
      ym,
      year: yr,
      month: mo,
      label: MONTHS_ES[mo],
      shortLetter: MONTHS_ES[mo][0],
      minutes: 0,
      hours: 0,
      sessions: 0,
    };
    monthBuckets.push(bucket);
    monthMap.set(ym, bucket);
  }

  const sportTotals = new Map();
  const addSport = (kind, min, sessionsCount) => {
    const meta = sportMetaForKind(kind);
    const cur = sportTotals.get(meta.key) || { ...meta, minutes: 0, sessions: 0 };
    cur.minutes += min;
    cur.sessions += sessionsCount;
    sportTotals.set(meta.key, cur);
  };

  const weekMap = new Map();
  const days = [];

  let activeDays = 0;
  let totalMinutes = 0;
  let totalSessions = 0;
  let firstActiveDate = null;

  let bestRun = 0;
  let bestStart = null;
  let bestEnd = null;
  let curRun = 0;
  let curStart = null;

  for (let i = 0; i < 365; i++) {
    const dObj = addDays(startDate, i);
    const date = dkey(dObj);
    const dayWorkouts = byDate.get(date) || [];
    let minutes = 0;
    let sessions = 0;

    let minutesEstimated = false;
    for (const w of dayWorkouts) {
      const wm = w.min != null && w.min > 0 ? Math.round(w.min) : 0;
      sessions += 1;
      minutes += wm;
      addSport(w.kind, wm, 1);
    }
    // Sesión de Shift sin entreno de Fitbit del mismo tipo ese día (p. ej. pesas registradas a mano
    // y fútbol en Fitbit): cuenta con la duración que define la rutina, marcada como estimada.
    const logged = log && log[date] && log[date].r ? log[date] : null;
    if (logged) {
      const loggedKind = logged.r === "d3" ? "run" : "strength";
      if (!dayWorkouts.some((w) => w.kind === loggedKind)) {
        const rInfo = routineById(logged.r, undefined, logged.v);
        const est = rInfo && rInfo.minutes > 0 ? Math.round(rInfo.minutes) : 0;
        sessions += 1;
        minutes += est;
        minutesEstimated = est > 0;
        addSport(loggedKind, est, 1);
      }
    }

    const isActive = minutes > 0 || sessions > 0;
    if (isActive) {
      activeDays += 1;
      totalMinutes += minutes;
      totalSessions += sessions;
      if (!firstActiveDate) firstActiveDate = date;

      curRun = curRun > 0 ? curRun + 1 : 1;
      if (curRun === 1) curStart = date;
      if (curRun > bestRun) {
        bestRun = curRun;
        bestStart = curStart;
        bestEnd = date;
      }
    } else {
      curRun = 0;
      curStart = null;
    }

    const ym = date.slice(0, 7);
    const mb = monthMap.get(ym);
    if (mb && isActive) {
      mb.minutes += minutes;
      mb.sessions += sessions;
    }

    if (isActive) {
      const mk = dkey(mondayOf(dObj));
      const wb = weekMap.get(mk) || { weekStart: mk, minutes: 0, sessions: 0, activeDays: 0 };
      wb.minutes += minutes;
      wb.sessions += sessions;
      wb.activeDays += 1;
      weekMap.set(mk, wb);
    }

    days.push({
      date,
      minutes,
      sessions,
      minutesEstimated,
      intensity: intensityLevel(minutes),
      workouts: dayWorkouts,
    });
  }

  // Racha actual terminando hoy (o ayer si hoy todavía no hay registro).
  let currentStreak = 0;
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].minutes === 0 && days[idx].sessions === 0) idx -= 1;
  while (idx >= 0 && (days[idx].minutes > 0 || days[idx].sessions > 0)) {
    currentStreak += 1;
    idx -= 1;
  }

  const months = monthBuckets.map((b) => ({
    ...b,
    hours: Math.round((b.minutes / 60) * 10) / 10,
  }));

  let bestMonth = null;
  for (const b of months) {
    if (b.minutes > 0 && (!bestMonth || b.minutes > bestMonth.minutes)) bestMonth = b;
  }

  const sportDenominator = [...sportTotals.values()].reduce((s, x) => s + x.minutes, 0) || 1;
  const bySport = [...sportTotals.values()]
    .filter((s) => s.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .map((s) => ({
      ...s,
      hours: Math.round((s.minutes / 60) * 10) / 10,
      pct: Math.round((s.minutes / sportDenominator) * 100),
    }));

  let recordWeek = null;
  for (const wb of weekMap.values()) {
    if (wb.minutes <= 0) continue;
    const better = !recordWeek
      || wb.minutes > recordWeek.minutes
      || (wb.minutes === recordWeek.minutes && wb.sessions > recordWeek.sessions)
      || (wb.minutes === recordWeek.minutes && wb.sessions === recordWeek.sessions && wb.weekStart > recordWeek.weekStart);
    if (better) recordWeek = wb;
  }
  if (recordWeek) {
    recordWeek = {
      ...recordWeek,
      weekLabel: fmtShort(recordWeek.weekStart),
      hours: Math.round((recordWeek.minutes / 60) * 10) / 10,
      summary: `${recordWeek.sessions} ${recordWeek.sessions === 1 ? "sesión" : "sesiones"} · ${recordWeek.activeDays} ${recordWeek.activeDays === 1 ? "día activo" : "días activos"}`,
    };
  }

  const partialYear = Boolean(firstActiveDate && dayDiff(firstActiveDate, windowStart) >= 45);
  const dataSinceMonth = firstActiveDate ? MONTHS_ES[fromKey(firstActiveDate).getMonth()] : null;
  const dataSinceLabel = partialYear && dataSinceMonth ? `Datos desde ${dataSinceMonth}` : null;

  return {
    windowStart,
    today,
    activeDays,
    totalMinutes,
    totalHours: Math.round(totalMinutes / 60),
    totalSessions,
    days,
    months,
    bestMonth,
    bySport,
    recordWeek,
    longestStreak: {
      days: bestRun,
      startDate: bestStart,
      endDate: bestEnd,
    },
    currentStreak,
    firstActiveDate,
    partialYear,
    dataSinceMonth,
    dataSinceLabel,
  };
}

/**
 * Titular de dos partes y datos clave para la vista Tu año.
 */
export function yearHeadline(stats) {
  const activeDays = stats?.activeDays || 0;
  const totalHours = stats?.totalHours || 0;
  const totalMinutes = stats?.totalMinutes || 0;
  const longest = stats?.longestStreak?.days || 0;
  const bestMonth = stats?.bestMonth || null;

  if (activeDays === 0) {
    return {
      lead: "Sin entrenos registrados este año.",
      accent: "Tu primera sesión inicia el mapa.",
      facts: [],
      emptyNote: "Sincroniza Fitbit o registra tus sesiones en Shift para ver tu resumen anual.",
    };
  }

  const lead = `${activeDays} ${activeDays === 1 ? "día" : "días"} entrenando.`;
  const accent = totalHours > 0
    ? `${totalHours} ${totalHours === 1 ? "hora" : "horas"} en el año.`
    : `${totalMinutes} min en el año.`;

  const facts = [];
  if (longest > 0) {
    facts.push({
      prefix: "Racha más larga ",
      value: `${longest} ${longest === 1 ? "día" : "días"}`,
      suffix: "",
    });
  }
  if (bestMonth) {
    facts.push({
      prefix: "Mejor mes ",
      value: bestMonth.label,
      suffix: "",
    });
  }
  if (stats?.partialYear && stats?.dataSinceMonth) {
    facts.push({
      prefix: "Datos desde ",
      value: stats.dataSinceMonth,
      suffix: "",
    });
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Sincroniza Fitbit o registra tus sesiones en Shift para ver tu resumen anual.",
  };
}
