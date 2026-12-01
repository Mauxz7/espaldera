import { dkey, fromKey, addDays, pruneDays, DAYS } from "./dates.js";
import { DEFAULT_HABIT_DEFS, isHabitDone, isHabitDoneOrMini, reqDone, optDone } from "../data/habits.js";

export const DEFAULT_HABIT_RETENTION_DAYS = 60;

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Normaliza una fecha (Date o cadena YYYY-MM-DD) a clave local YYYY-MM-DD.
 * Nunca usa toISOString() para evitar desfases UTC cerca de medianoche.
 */
export function normalizeDateKey(ref = new Date()) {
  if (typeof ref === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ref)) {
    return ref;
  }
  if (ref instanceof Date && !Number.isNaN(ref.getTime())) {
    return dkey(ref);
  }
  return dkey(new Date());
}

/**
 * Devuelve la clave YYYY-MM-DD del día anterior en horario local.
 */
export function getYesterdayKey(ref = new Date()) {
  const todayKey = normalizeDateKey(ref);
  return dkey(addDays(fromKey(todayKey), -1));
}

/**
 * Indica si ayer pertenece a la semana lun–dom anterior (cuando hoy es lunes).
 */
export function isYesterdayInPreviousWeek(ref = new Date()) {
  const todayKey = normalizeDateKey(ref);
  return fromKey(todayKey).getDay() === 1;
}

/**
 * Formato compacto de fecha para el selector: p. ej. «dom 29».
 */
export function formatHabitDayShort(dateKey) {
  const d = fromKey(normalizeDateKey(dateKey));
  const wd = DAYS[(d.getDay() + 6) % 7].toLowerCase();
  return `${wd} ${d.getDate()}`;
}

/**
 * Formato corto con mes para el banner: p. ej. «dom 29 nov».
 */
export function formatHabitDayMonthShort(dateKey) {
  const d = fromKey(normalizeDateKey(dateKey));
  const wd = DAYS[(d.getDay() + 6) % 7].toLowerCase();
  return `${wd} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/**
 * Clona de forma segura el objeto de hábitos de un día (incluyendo _mini).
 */
export function cloneDayHabits(day) {
  if (!day || typeof day !== "object") return undefined;
  const copy = { ...day };
  if (day._mini && typeof day._mini === "object") {
    copy._mini = { ...day._mini };
  }
  return copy;
}

/**
 * Limpia la marca de versión de 2 minutos (_mini) para un hábito concreto.
 */
export function clearHabitMini(day, id) {
  if (!day || !day._mini || !(id in day._mini)) return day || {};
  const nextMini = { ...day._mini };
  delete nextMini[id];
  const nextDay = { ...day };
  if (Object.keys(nextMini).length > 0) nextDay._mini = nextMini;
  else delete nextDay._mini;
  return nextDay;
}

/**
 * Marca o desmarca un hábito en una fecha explícita (YYYY-MM-DD).
 */
export function toggleHabitForDate(habits, dateKey, hb, { maxDays = DEFAULT_HABIT_RETENTION_DAYS } = {}) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  if (!hb || !hb.id) return safeHabits;
  const curDay = cloneDayHabits(safeHabits[key]) || {};
  const nextDone = !isHabitDone(hb, curDay[hb.id]);
  const target = hb.target != null ? Number(hb.target) : 1;
  const val = hb.kind === "count" ? (nextDone ? target : 0) : nextDone;
  const base = nextDone ? clearHabitMini(curDay, hb.id) : curDay;
  const nextDay = { ...base, [hb.id]: val };
  return pruneDays({ ...safeHabits, [key]: nextDay }, maxDays);
}

/**
 * Marca o desmarca la versión de 2 minutos (_mini) de un hábito en una fecha explícita.
 */
export function toggleHabitMiniForDate(habits, dateKey, hb, { maxDays = DEFAULT_HABIT_RETENTION_DAYS } = {}) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  if (!hb || !hb.id) return safeHabits;
  const curDay = cloneDayHabits(safeHabits[key]) || {};
  const isMini = Boolean(curDay._mini && curDay._mini[hb.id]);
  const nextDay = isMini
    ? clearHabitMini(curDay, hb.id)
    : {
        ...curDay,
        [hb.id]: hb.kind === "count" ? 0 : false,
        _mini: { ...(curDay._mini || {}), [hb.id]: true },
      };
  return pruneDays({ ...safeHabits, [key]: nextDay }, maxDays);
}

/**
 * Ajusta el contador (+1 / -1) de un hábito medible en una fecha explícita.
 */
export function adjustHabitCountForDate(habits, dateKey, hb, delta, { maxDays = DEFAULT_HABIT_RETENTION_DAYS } = {}) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  if (!hb || !hb.id) return safeHabits;
  const curDay = cloneDayHabits(safeHabits[key]) || {};
  const target = hb.target != null ? Number(hb.target) : 1;
  const cur = curDay[hb.id];
  const count = cur === true ? target : (typeof cur === "number" ? cur : 0);
  const nextVal = Math.max(0, count + (Number(delta) || 0));
  const base = nextVal >= target ? clearHabitMini(curDay, hb.id) : curDay;
  const nextDay = { ...base, [hb.id]: nextVal };
  return pruneDays({ ...safeHabits, [key]: nextDay }, maxDays);
}

/**
 * Marca como cumplidos todos los hábitos activos que aún falten en una fecha dada.
 * Conserva sin cambios los hábitos ya cumplidos (incluida su versión de 2 min o conteos mayores al objetivo).
 */
export function markAllHabitsForDate(habits, dateKey, defs = DEFAULT_HABIT_DEFS, { maxDays = DEFAULT_HABIT_RETENTION_DAYS } = {}) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  const activeDefs = (Array.isArray(defs) ? defs : DEFAULT_HABIT_DEFS).filter((d) => d && d.id && !d.archived);
  let nextDay = cloneDayHabits(safeHabits[key]) || {};
  for (const hb of activeDefs) {
    if (isHabitDoneOrMini(hb, nextDay)) continue;
    nextDay = clearHabitMini(nextDay, hb.id);
    const target = hb.target != null ? Number(hb.target) : 1;
    nextDay[hb.id] = hb.kind === "count" ? target : true;
  }
  return pruneDays({ ...safeHabits, [key]: nextDay }, maxDays);
}

/**
 * Restaura el estado previo de un día concreto (p. ej. al pulsar «Deshacer»).
 */
export function restoreHabitsDay(habits, dateKey, prevDay, { maxDays = DEFAULT_HABIT_RETENTION_DAYS } = {}) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  if (prevDay === undefined || prevDay === null) {
    const next = { ...safeHabits };
    delete next[key];
    return next;
  }
  return pruneDays({ ...safeHabits, [key]: cloneDayHabits(prevDay) }, maxDays);
}

/**
 * Resumen de hábitos cumplidos y pendientes para una fecha concreta.
 */
export function getDayHabitSummary(habits, dateKey, defs = DEFAULT_HABIT_DEFS) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const key = normalizeDateKey(dateKey);
  const list = Array.isArray(defs) ? defs : DEFAULT_HABIT_DEFS;
  const reqDefs = list.filter((d) => d && !d.archived && (!d.group || d.group === "req"));
  const optDefs = list.filter((d) => d && !d.archived && d.group === "opt");
  const day = safeHabits[key] || {};
  const rDone = reqDone(day, reqDefs);
  const oDone = optDone(day, optDefs);
  const reqTotal = reqDefs.length;
  const optTotal = optDefs.length;
  const total = reqTotal + optTotal;
  const doneTotal = rDone + oDone;
  return {
    reqDone: rDone,
    reqTotal,
    reqPending: Math.max(0, reqTotal - rDone),
    optDone: oDone,
    optTotal,
    optPending: Math.max(0, optTotal - oDone),
    doneTotal,
    total,
    pendingTotal: Math.max(0, total - doneTotal),
    pctReq: reqTotal ? Math.round((rDone / reqTotal) * 100) : 0,
  };
}

/**
 * Calcula la racha actual de días completos (todos los hábitos obligatorios cumplidos).
 * Si hoy aún está pendiente, mantiene viva la racha que llega hasta ayer.
 */
export function computeCompleteDaysStreak(habits, defs = DEFAULT_HABIT_DEFS, today = new Date()) {
  const safeHabits = habits && typeof habits === "object" ? habits : {};
  const list = Array.isArray(defs) ? defs : DEFAULT_HABIT_DEFS;
  const reqDefs = list.filter((d) => d && !d.archived && (!d.group || d.group === "req"));
  if (reqDefs.length === 0) return 0;

  const todayKey = normalizeDateKey(today);
  const todayDate = fromKey(todayKey);
  const validKeys = Object.keys(safeHabits)
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= todayKey)
    .sort();
  if (validKeys.length === 0) return 0;

  const earliestDate = fromKey(validKeys[0]);
  const maxSpan = Math.min(3650, Math.max(0, Math.round((todayDate - earliestDate) / 86400000)));

  let streak = 0;
  for (let offset = 0; offset <= maxSpan; offset++) {
    const k = dkey(addDays(todayDate, -offset));
    const h = safeHabits[k] || {};
    const all = reqDone(h, reqDefs) === reqDefs.length;
    if (all) streak++;
    else if (offset !== 0) break;
  }
  return streak;
}
