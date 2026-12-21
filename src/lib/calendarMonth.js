// Calendario mensual: cruza lo planeado (weekState) con lo hecho (log, Fitbit y segundas sesiones).
// Lógica pura sin JSX ni DOM; pruebas en tests/calendarMonth.test.mjs.
import { weekState, MAIN, TAG, DEFAULT_WEEK_TARGETS, sumTargets } from "./planner.js";
import { validWorkouts, isTrainingWorkout, plannedFitbitShortLabel, dropDuplicateWorkouts } from "./workouts.js";
import { hasFreeWorkout } from "./metrics.js";
import { routineById, BLOCK_WEEKS } from "../data/program.js";
import { dkey, fromKey, mondayOf, addDays, fmtInt } from "./dates.js";

export const MONTHS_LONG_ES = Object.freeze([
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]);

export const MONTHS_SHORT_ES = Object.freeze([
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
]);

const pad2 = (n) => String(n).padStart(2, "0");

function routineTone(rid) {
  if (rid === "d2") return "accent";
  if (rid === "d3") return "run";
  if (rid === "low") return "cool";
  return "str";
}

function workoutTone(kind) {
  if (kind === "run") return "run";
  if (kind === "strength") return "str";
  if (kind === "bike") return "bike";
  if (kind === "sport") return "good";
  return "other";
}

/**
 * Desplaza (year, month) en `delta` meses (month base 0: 0=ene .. 11=dic).
 */
export function shiftMonth(year, month, delta) {
  const total = year * 12 + month + Math.trunc(delta || 0);
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, month: nextMonth };
}

/**
 * Construye la cuadrícula lunes–domingo del mes, el resumen y la tira del bloque actual.
 */
export function buildCalendarMonth({
  year = null,
  month = null,
  weekPlan = {},
  log = {},
  workouts = [],
  calBusy = null,
  workoutLinks = {},
  setLog = null,
  block = null,
  today = dkey(),
} = {}) {
  const todayDate = fromKey(today);
  const y = Number.isInteger(year) ? year : todayDate.getFullYear();
  const m = Number.isInteger(month) && month >= 0 && month <= 11 ? month : todayDate.getMonth();

  const firstDate = new Date(y, m, 1);
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const leadingBlank = (firstDate.getDay() + 6) % 7;
  const trailingBlank = (7 - ((leadingBlank + daysInMonth) % 7)) % 7;

  const workoutsByDate = new Map();
  for (const w of dropDuplicateWorkouts(validWorkouts(workouts)).filter(isTrainingWorkout)) {
    const arr = workoutsByDate.get(w.date);
    if (arr) arr.push(w);
    else workoutsByDate.set(w.date, [w]);
  }

  const weekCache = new Map();
  const getWeek = (mk) => {
    if (!weekCache.has(mk)) {
      weekCache.set(mk, weekState(weekPlan, log, mk, workouts, calBusy, { today, workoutLinks }));
    }
    return weekCache.get(mk);
  };

  const days = [];
  const cells = [];
  for (let i = 0; i < leadingBlank; i++) cells.push({ inMonth: false });

  let doneSessions = 0;
  let plannedFuture = 0;
  let missedCount = 0;
  let movedCount = 0;
  let totalMinutes = 0;
  let examDays = 0;
  const movedCodesByWeek = new Map();

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const date = `${y}-${pad2(m + 1)}-${pad2(dayNum)}`;
    const dObj = new Date(y, m, dayNum);
    const dow = (dObj.getDay() + 6) % 7;
    const mk = dkey(mondayOf(dObj));
    const ws = getWeek(mk);
    const stored = weekPlan && typeof weekPlan === "object" ? weekPlan[mk] : null;
    const hasStoredWeek = Boolean(stored && (Array.isArray(stored.plan) || (stored.plannedFitbit && Object.keys(stored.plannedFitbit).length > 0)));

    const isToday = date === today;
    const isPast = date < today;
    const isFuture = date > today;

    const logged = log && log[date] && log[date].r ? log[date] : null;
    const viaFitbit = !logged && ws.fromFitbit && ws.fromFitbit[dow] ? ws.fromFitbit[dow] : null;
    const extraDoneRid = ws.extraDone && ws.extraDone[dow] ? ws.extraDone[dow] : null;
    const dayWorkouts = workoutsByDate.get(date) || [];
    const freeDone = !logged && !viaFitbit && hasFreeWorkout(setLog, date);
    const plannedRid = ws.arr && ws.arr[dow] ? ws.arr[dow] : null;
    const plannedFitbit = !logged && !viaFitbit
      ? ((isPast ? ws.plannedFitbit?.[dow] : ws.activePlannedFitbit?.[dow]) || null)
      : null;

    const sessions = [];
    if (logged) {
      const rInfo = routineById(logged.r, undefined, logged.v);
      sessions.push({
        key: `${date}-shift-${logged.r}`,
        code: logged.r,
        short: TAG[logged.r] || logged.r.toUpperCase(),
        label: rInfo.short,
        tone: routineTone(logged.r),
        missed: false,
        done: true,
        isSecond: false,
        source: "shift",
        workoutId: null,
      });
    } else if (viaFitbit) {
      const rInfo = routineById(viaFitbit);
      sessions.push({
        key: `${date}-fit-${viaFitbit}`,
        code: viaFitbit,
        short: TAG[viaFitbit] || viaFitbit.toUpperCase(),
        label: rInfo.short,
        tone: routineTone(viaFitbit),
        missed: false,
        done: true,
        isSecond: false,
        source: "fitbit",
        workoutId: ws.fit?.[dow]?.session?.id || dayWorkouts[0]?.id || null,
      });
    }

    if (extraDoneRid) {
      const secondWorkout = ws.fit?.[dow]?.secondSession || null;
      sessions.push({
        key: `${date}-extra-${extraDoneRid}`,
        code: extraDoneRid,
        short: `+${TAG[extraDoneRid] || extraDoneRid.toUpperCase()}`,
        label: secondWorkout?.type || routineById(extraDoneRid).short,
        tone: extraDoneRid === "d3" ? "run" : "good",
        missed: false,
        done: true,
        isSecond: true,
        source: "fitbit",
        workoutId: secondWorkout?.id || null,
      });
    }

    if (sessions.length === 0 && dayWorkouts.length > 0) {
      const mainW = dayWorkouts[0];
      sessions.push({
        key: `${date}-w-${mainW.id}`,
        code: mainW.kind,
        short: plannedFitbitShortLabel(mainW),
        label: mainW.type,
        tone: workoutTone(mainW.kind),
        missed: false,
        done: true,
        isSecond: false,
        source: "fitbit",
        workoutId: mainW.id,
      });
    }

    if (sessions.length === 0 && freeDone) {
      sessions.push({
        key: `${date}-free`,
        code: "free",
        short: "LIB",
        label: "Libre",
        tone: "str",
        missed: false,
        done: true,
        isSecond: false,
        source: "shift",
        workoutId: null,
      });
    }

    if (sessions.length === 0) {
      if (plannedRid && (MAIN.includes(plannedRid) || plannedRid === "low")) {
        const allowPlanned = !isPast || hasStoredWeek;
        if (allowPlanned) {
          const rInfo = routineById(plannedRid);
          sessions.push({
            key: `${date}-plan-${plannedRid}`,
            code: plannedRid,
            short: TAG[plannedRid] || plannedRid.toUpperCase(),
            label: rInfo.short,
            tone: routineTone(plannedRid),
            missed: isPast,
            done: false,
            isSecond: false,
            source: "plan",
            workoutId: null,
          });
        }
      } else if (plannedFitbit && (!isPast || hasStoredWeek)) {
        sessions.push({
          key: `${date}-pf-${plannedFitbit.exerciseType}`,
          code: plannedFitbit.countAs || "none",
          short: plannedFitbitShortLabel(plannedFitbit),
          label: plannedFitbit.label,
          tone: "good",
          missed: isPast,
          done: false,
          isSecond: false,
          source: "plan_fitbit",
          workoutId: null,
        });
      }
    }

    const doneInDay = sessions.filter((s) => s.done).length;
    const hasMissed = sessions.some((s) => s.missed);
    const status = doneInDay > 0 ? "done" : hasMissed ? "missed" : sessions.length > 0 ? "planned" : "rest";

    let minutes = 0;
    let minutesEstimated = false;
    minutes = dayWorkouts.reduce((acc, w) => acc + (w.min || 0), 0);
    // Igual que en Tu año: lo registrado en Shift sin un entreno de Fitbit del mismo tipo suma su duración estimada.
    if (logged && !dayWorkouts.some((w) => w.kind === (logged.r === "d3" ? "run" : "strength"))) {
      const est = routineById(logged.r, undefined, logged.v).minutes || 0;
      minutes += est;
      minutesEstimated = est > 0;
    }

    const exam = Boolean(calBusy?.days?.[date]?.exam);
    if (exam) examDays += 1;

    doneSessions += doneInDay;
    if (status === "missed") missedCount += 1;
    if (status === "planned") plannedFuture += 1;
    totalMinutes += minutes;

    // Movida = estaba planeada ese día, no se hizo ahí y la semana ya la cubrió otro día. Fijar un día no cuenta.
    if (stored) {
      let movedSet = movedCodesByWeek.get(mk);
      if (!movedSet) {
        movedSet = new Set();
        movedCodesByWeek.set(mk, movedSet);
      }
      const storedPlanCode = Array.isArray(stored.plan) ? stored.plan[dow] : null;
      const resolvedCode = ws.arr ? ws.arr[dow] : null;
      const doneElsewhere = (code) => [...Object.values(ws.fixed || {}), ...Object.values(ws.extraDone || {})].includes(code);
      if (isPast && storedPlanCode && !(ws.fixed && ws.fixed[dow]) && resolvedCode !== storedPlanCode && doneElsewhere(storedPlanCode)) {
        const key = `${mk}:${storedPlanCode}:past`;
        if (!movedSet.has(key)) {
          movedSet.add(key);
          movedCount += 1;
        }
      }
    }

    const dayEntry = {
      inMonth: true,
      date,
      day: dayNum,
      dow,
      mk,
      isToday,
      isPast,
      isFuture,
      status,
      sessions,
      workouts: dayWorkouts,
      minutes,
      minutesEstimated,
      exam,
      extraDoneRid,
    };
    days.push(dayEntry);
    cells.push(dayEntry);
  }

  for (let i = 0; i < trailingBlank; i++) cells.push({ inMonth: false });

  const todayMk = dkey(mondayOf(todayDate));
  const currentWeekState = getWeek(todayMk);
  const weeklyTarget = currentWeekState?.totalTarget || sumTargets(DEFAULT_WEEK_TARGETS);

  // `block` solo guarda la semana actual (1–4): las semanas anteriores del bloque son las
  // semanas de calendario previas a esta, y su avance sale de lo hecho en cada una (weekState).
  const blockWeek = Math.min(4, Math.max(1, Number(block?.week) || 1));
  const currentWeekDone = currentWeekState?.doneCount ?? 0;
  const weekProgress = (n) => {
    if (n > blockWeek) return { done: 0, target: weeklyTarget, pct: 0 };
    const mk = dkey(addDays(fromKey(todayMk), -7 * (blockWeek - n)));
    const ws = getWeek(mk);
    const done = ws?.doneCount ?? 0;
    const target = ws?.totalTarget || weeklyTarget;
    return { done, target, pct: Math.min(100, Math.round((done / Math.max(1, target)) * 100)) };
  };
  const stripWeeks = BLOCK_WEEKS.map((bw) => ({
    n: bw.n,
    label: bw.label,
    status: bw.n < blockWeek ? "past" : bw.n === blockWeek ? "current" : "future",
    ...weekProgress(bw.n),
  }));
  const blockStrip = {
    week: blockWeek,
    completedCount: stripWeeks.filter((w) => w.status === "past" && w.target > 0 && w.done >= w.target).length,
    pastCount: blockWeek - 1,
    currentWeekDone,
    currentWeekTarget: weeklyTarget,
    weeks: stripWeeks,
  };

  const todayYear = todayDate.getFullYear();
  const todayMonth = todayDate.getMonth();
  const isCurrentMonth = y === todayYear && m === todayMonth;
  const isFutureMonth = y > todayYear || (y === todayYear && m > todayMonth);

  return {
    year: y,
    month: m,
    monthName: MONTHS_LONG_ES[m],
    title: `${MONTHS_LONG_ES[m]} ${y}`,
    cells,
    days,
    summary: {
      doneSessions,
      plannedFuture,
      missedCount,
      movedCount,
      totalMinutes,
      examDays,
      weeklyTarget,
      isFutureMonth,
      isCurrentMonth,
    },
    blockStrip,
  };
}

/**
 * Titular de dos partes y datos clave para la vista Calendario.
 */
export function calendarHeadline(monthData) {
  const monthName = monthData?.monthName || MONTHS_LONG_ES[new Date().getMonth()];
  const s = monthData?.summary || {};
  const done = s.doneSessions || 0;
  const planned = s.plannedFuture || 0;
  const missed = s.missedCount || 0;
  const moved = s.movedCount || 0;
  const totalMin = s.totalMinutes || 0;
  const examDays = s.examDays || 0;
  const weeklyTarget = s.weeklyTarget || sumTargets(DEFAULT_WEEK_TARGETS);

  let lead;
  let accent;

  if (s.isFutureMonth) {
    lead = `${monthName} está planeado.`;
    accent = planned > 0
      ? `${planned} ${planned === 1 ? "sesión" : "sesiones"} por delante.`
      : "Sin sesiones fijadas todavía.";
  } else if (done === 0 && missed === 0) {
    lead = `${monthName} sin registros.`;
    accent = planned > 0
      ? `${planned} ${planned === 1 ? "sesión" : "sesiones"} por delante.`
      : "No hay sesiones guardadas ese mes.";
  } else if (missed === 0 && moved > 0) {
    lead = `${monthName} va al día.`;
    accent = moved === 1
      ? "Una sesión movida, ninguna perdida."
      : `${moved} sesiones movidas, ninguna perdida.`;
  } else if (missed === 0) {
    lead = `${monthName} va al día.`;
    accent = `${done} ${done === 1 ? "sesión hecha" : "sesiones hechas"}, ninguna perdida.`;
  } else if (missed === 1) {
    lead = `${monthName} lleva buen ritmo.`;
    accent = moved > 0
      ? `${moved === 1 ? "Una movida" : `${moved} movidas`}, una perdida.`
      : "Una sesión perdida.";
  } else {
    lead = `${monthName} tuvo algunos huecos.`;
    accent = `${missed} sesiones perdidas.`;
  }

  const facts = [];
  if (s.isFutureMonth && planned > 0) {
    facts.push({ prefix: "", value: `${planned}`, suffix: planned === 1 ? " sesión planeada" : " sesiones planeadas" });
  } else if (done > 0) {
    facts.push({ prefix: "", value: `${done}`, suffix: done === 1 ? " sesión hecha" : " sesiones hechas" });
  }
  if (totalMin > 0) {
    facts.push({ prefix: "", value: fmtInt(totalMin), suffix: " min" });
  }
  facts.push({ prefix: "Meta ", value: `${weeklyTarget}/sem`, suffix: "" });
  if (examDays > 0) {
    facts.push({ prefix: "Exámenes ", value: `${examDays}`, suffix: "" });
  }

  return {
    lead,
    accent,
    facts,
    emptyNote: "Marca tus entrenos o sincroniza Fitbit para llenar el calendario.",
  };
}
