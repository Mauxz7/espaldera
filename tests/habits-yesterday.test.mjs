import test from "node:test";
import assert from "node:assert/strict";
import {
  getYesterdayKey,
  isYesterdayInPreviousWeek,
  formatHabitDayShort,
  formatHabitDayMonthShort,
  cloneDayHabits,
  toggleHabitForDate,
  toggleHabitMiniForDate,
  adjustHabitCountForDate,
  markAllHabitsForDate,
  restoreHabitsDay,
  getDayHabitSummary,
  computeCompleteDaysStreak,
} from "../src/lib/habits.js";
import { computeHabitStats, isMissedYesterday } from "../src/lib/habitStats.js";
import { weekVotes } from "../src/lib/identity.js";
import { weekProgress } from "../src/lib/home.js";
import { DEFAULT_IDENTITIES } from "../src/data/identities.js";
import { DEFAULT_HABIT_DEFS } from "../src/data/habits.js";
import { dkey, addDays, mondayOf } from "../src/lib/dates.js";

const SAMPLE_DEFS = [
  { id: "o_creatine", label: "Creatina", group: "req", kind: "check", target: 1, identity: "atleta", mini: "Mezclarla" },
  { id: "o_water", label: "Agua", group: "req", kind: "count", target: 2, unit: "botellas", identity: "atleta", mini: "1 vaso" },
  { id: "o_screens", label: "Sin pantallas", group: "req", kind: "check", target: 1, identity: "descanso" },
  { id: "f_read", label: "Leer", group: "opt", kind: "check", target: 1, identity: "lector", mini: "1 página" },
  { id: "o_archived", label: "Archivado", group: "req", kind: "check", target: 1, identity: "atleta", archived: true },
];

function weekKeysFor(refKey) {
  const mon = mondayOf(new Date(Number(refKey.slice(0, 4)), Number(refKey.slice(5, 7)) - 1, Number(refKey.slice(8, 10))));
  return Array.from({ length: 7 }, (_, i) => dkey(addDays(mon, i)));
}

test("getYesterdayKey usa fecha local (sin desfase UTC) y maneja cambios de mes, año y bisiesto", () => {
  // 23:45 hora local del 30 nov 2026 (en UTC-6 ya sería 1 dic UTC, pero localmente sigue siendo 30 nov -> ayer 29 nov)
  const lateNightLocal = new Date(2026, 10, 30, 23, 45, 0);
  assert.equal(getYesterdayKey(lateNightLocal), "2026-11-29");

  // 00:05 hora local del 30 nov 2026 -> ayer 29 nov
  const earlyMorningLocal = new Date(2026, 10, 30, 0, 5, 0);
  assert.equal(getYesterdayKey(earlyMorningLocal), "2026-11-29");

  // Cambios de mes, año y bisiesto
  assert.equal(getYesterdayKey("2026-12-01"), "2026-11-30");
  assert.equal(getYesterdayKey("2026-01-01"), "2025-12-31");
  assert.equal(getYesterdayKey("2024-03-01"), "2024-02-29");
  assert.equal(getYesterdayKey("2026-03-01"), "2026-02-28");

  // Etiquetas cortas y detección de semana anterior
  assert.equal(formatHabitDayShort("2026-11-29"), "dom 29");
  assert.equal(formatHabitDayMonthShort("2026-11-29"), "dom 29 nov");
  assert.equal(isYesterdayInPreviousWeek("2026-11-30"), true);  // lunes -> ayer fue domingo
  assert.equal(isYesterdayInPreviousWeek("2026-12-01"), false); // martes -> ayer fue lunes
  assert.equal(isYesterdayInPreviousWeek("2026-11-29"), false); // domingo -> ayer fue sábado
});

test("marcar, desmarcar, ajustar contador y alternar 2 min en ayer no modifica hoy", () => {
  const todayKey = "2026-11-25";
  const yesterdayKey = getYesterdayKey(todayKey);
  assert.equal(yesterdayKey, "2026-11-24");

  let habits = {
    [todayKey]: { o_creatine: true },
  };

  // Marcar check en ayer
  habits = toggleHabitForDate(habits, yesterdayKey, SAMPLE_DEFS[0]);
  assert.equal(habits[yesterdayKey].o_creatine, true);
  assert.equal(habits[todayKey].o_creatine, true);

  // Desmarcar check en ayer
  habits = toggleHabitForDate(habits, yesterdayKey, SAMPLE_DEFS[0]);
  assert.equal(habits[yesterdayKey].o_creatine, false);

  // Versión de 2 min en ayer
  habits = toggleHabitMiniForDate(habits, yesterdayKey, SAMPLE_DEFS[0]);
  assert.equal(habits[yesterdayKey]._mini.o_creatine, true);
  assert.equal(habits[yesterdayKey].o_creatine, false);
  assert.equal(getDayHabitSummary(habits, yesterdayKey, SAMPLE_DEFS).doneTotal, 1);

  // Al marcar completo, limpia _mini
  habits = toggleHabitForDate(habits, yesterdayKey, SAMPLE_DEFS[0]);
  assert.equal(habits[yesterdayKey].o_creatine, true);
  assert.equal(habits[yesterdayKey]._mini, undefined);

  // Contador (+1 / +1 / -1) en ayer
  habits = adjustHabitCountForDate(habits, yesterdayKey, SAMPLE_DEFS[1], 1);
  assert.equal(habits[yesterdayKey].o_water, 1);
  assert.equal(getDayHabitSummary(habits, yesterdayKey, SAMPLE_DEFS).reqDone, 1);

  habits = adjustHabitCountForDate(habits, yesterdayKey, SAMPLE_DEFS[1], 1);
  assert.equal(habits[yesterdayKey].o_water, 2);
  assert.equal(getDayHabitSummary(habits, yesterdayKey, SAMPLE_DEFS).reqDone, 2);

  habits = adjustHabitCountForDate(habits, yesterdayKey, SAMPLE_DEFS[1], -5);
  assert.equal(habits[yesterdayKey].o_water, 0);
});

test("«Marcar todos de ayer» marca los pendientes, respeta ya cumplidos/archivados y permite deshacer", () => {
  const yesterdayKey = "2026-11-24";
  const todayKey = "2026-11-25";
  const initial = {
    [todayKey]: { o_creatine: true },
    [yesterdayKey]: {
      o_water: 3, // ya superó el objetivo de 2 -> debe conservarse en 3
      _mini: { f_read: true }, // ya cumplido en versión 2 min -> debe conservarse
    },
  };

  const beforeSummary = getDayHabitSummary(initial, yesterdayKey, SAMPLE_DEFS);
  assert.equal(beforeSummary.doneTotal, 2);
  assert.equal(beforeSummary.total, 4);
  assert.equal(beforeSummary.pendingTotal, 2);
  assert.equal(beforeSummary.reqPending, 2);

  const snapshot = cloneDayHabits(initial[yesterdayKey]);
  const marked = markAllHabitsForDate(initial, yesterdayKey, SAMPLE_DEFS);

  assert.equal(marked[yesterdayKey].o_creatine, true);
  assert.equal(marked[yesterdayKey].o_screens, true);
  assert.equal(marked[yesterdayKey].o_water, 3);
  assert.equal(marked[yesterdayKey]._mini.f_read, true);
  assert.equal("o_archived" in marked[yesterdayKey], false);
  assert.deepEqual(marked[todayKey], { o_creatine: true });

  const afterSummary = getDayHabitSummary(marked, yesterdayKey, SAMPLE_DEFS);
  assert.equal(afterSummary.doneTotal, 4);
  assert.equal(afterSummary.pendingTotal, 0);
  assert.equal(afterSummary.pctReq, 100);

  // Deshacer restaura exactamente el snapshot previo
  const undone = restoreHabitsDay(marked, yesterdayKey, snapshot);
  assert.deepEqual(undone[yesterdayKey], initial[yesterdayKey]);

  // Si ayer no tenía registro previo, deshacer borra la clave vacía
  const fromEmpty = markAllHabitsForDate({ [todayKey]: { o_creatine: true } }, yesterdayKey, SAMPLE_DEFS);
  assert.ok(yesterdayKey in fromEmpty);
  const restoredEmpty = restoreHabitsDay(fromEmpty, yesterdayKey, undefined);
  assert.equal(yesterdayKey in restoredEmpty, false);
});

test("registrar ayer recalcula al instante rachas continuas, nunca fallar dos veces, 30 días y días completos", () => {
  const todayKey = "2026-11-26";
  const yesterdayKey = getYesterdayKey(todayKey); // 2026-11-25
  const reqDefs = SAMPLE_DEFS.filter((d) => !d.archived && d.group === "req");

  // 2026-11-23 y 2026-11-24 cumplidos, ayer (25) olvidado, hoy (26) cumplido
  const before = {
    "2026-11-23": { o_creatine: true, o_water: 2, o_screens: true },
    "2026-11-24": { o_creatine: true, o_water: 2, o_screens: true },
    "2026-11-26": { o_creatine: true, o_water: 2, o_screens: true },
  };

  const statBefore = computeHabitStats(SAMPLE_DEFS[0], before, todayKey);
  assert.equal(statBefore.currentStreak, 1);
  assert.equal(statBefore.noTwoMissesStreak, 3); // 26, (salto 25), 24, 23
  assert.equal(statBefore.done30, 3);
  assert.equal(statBefore.days30[28].done, false);
  assert.equal(computeCompleteDaysStreak(before, reqDefs, todayKey), 1);

  // Al marcar todos de ayer -> racha continua sube de 1 a 4 días
  const after = markAllHabitsForDate(before, yesterdayKey, SAMPLE_DEFS);
  const statAfter = computeHabitStats(SAMPLE_DEFS[0], after, todayKey);
  assert.equal(statAfter.currentStreak, 4);
  assert.equal(statAfter.noTwoMissesStreak, 4);
  assert.equal(statAfter.done30, 4);
  assert.equal(statAfter.rate30, Math.round((4 / 30) * 100));
  assert.equal(statAfter.days30[28].done, true);
  assert.equal(computeCompleteDaysStreak(after, reqDefs, todayKey), 4);

  // Escenario «nunca fallar dos veces» + aviso de ayer fallado
  const twoMissGap = {
    "2026-11-23": { o_creatine: true },
    // 24 fallado, 25 (ayer) olvidado, 26 (hoy) aún pendiente
  };
  assert.equal(isMissedYesterday(SAMPLE_DEFS[0], twoMissGap, todayKey), true);
  assert.equal(computeHabitStats(SAMPLE_DEFS[0], twoMissGap, todayKey).noTwoMissesStreak, 0);

  // Al registrar la versión de 2 min de ayer, desaparece el aviso y se reconecta la racha sin 2 fallos
  const recovered = toggleHabitMiniForDate(twoMissGap, yesterdayKey, SAMPLE_DEFS[0]);
  assert.equal(isMissedYesterday(SAMPLE_DEFS[0], recovered, todayKey), false);
  const recoveredStats = computeHabitStats(SAMPLE_DEFS[0], recovered, todayKey);
  assert.equal(recoveredStats.currentStreak, 1);
  assert.equal(recoveredStats.noTwoMissesStreak, 2); // 25 (_mini) + 23 (1 fallo en 24)
  assert.equal(recoveredStats.days30[28].mini, true);
});

test("registrar ayer dentro de la semana actual actualiza votos de identidad y el anillo semanal de Inicio", () => {
  // Miércoles 2026-11-25 (todayIdx = 2), ayer = martes 2026-11-24
  const todayKey = "2026-11-25";
  const yesterdayKey = getYesterdayKey(todayKey);
  const keys = weekKeysFor(todayKey);
  const todayIdx = keys.indexOf(todayKey);
  assert.equal(todayIdx, 2);

  const before = {
    "2026-11-23": { o_creatine: true, o_water: 2, o_screens: true }, // lunes completo
  };

  const progBefore = weekProgress({ keys, todayIdx, fixed: {}, habits: before, habitDefs: SAMPLE_DEFS, workouts: [] });
  assert.deepEqual(progBefore.habits, { value: 1, goal: 3 });

  const votesBefore = Object.fromEntries(
    weekVotes({ keys, todayIdx, habits: before, habitDefs: SAMPLE_DEFS, identities: DEFAULT_IDENTITIES }).map((r) => [r.id, r.votes]),
  );
  assert.deepEqual(votesBefore, { atleta: 2, estudiante: 0, lector: 0, descanso: 1 });

  // Marcamos todos los hábitos de ayer (martes)
  const after = markAllHabitsForDate(before, yesterdayKey, SAMPLE_DEFS);

  const progAfter = weekProgress({ keys, todayIdx, fixed: {}, habits: after, habitDefs: SAMPLE_DEFS, workouts: [] });
  assert.deepEqual(progAfter.habits, { value: 2, goal: 3 });

  const votesAfter = Object.fromEntries(
    weekVotes({ keys, todayIdx, habits: after, habitDefs: SAMPLE_DEFS, identities: DEFAULT_IDENTITIES }).map((r) => [r.id, r.votes]),
  );
  assert.deepEqual(votesAfter, { atleta: 4, estudiante: 0, lector: 1, descanso: 2 });

  // Al desmarcar un obligatorio de ayer (o_screens), el anillo vuelve a 1 y descanso pierde 1 voto
  const partial = toggleHabitForDate(after, yesterdayKey, SAMPLE_DEFS[2]);
  const progPartial = weekProgress({ keys, todayIdx, fixed: {}, habits: partial, habitDefs: SAMPLE_DEFS, workouts: [] });
  assert.deepEqual(progPartial.habits, { value: 1, goal: 3 });
  const votesPartial = Object.fromEntries(
    weekVotes({ keys, todayIdx, habits: partial, habitDefs: SAMPLE_DEFS, identities: DEFAULT_IDENTITIES }).map((r) => [r.id, r.votes]),
  );
  assert.equal(votesPartial.descanso, 1);
});

test("caso borde lunes→domingo: guarda en domingo (semana anterior) y mantiene continua la racha hacia lunes", () => {
  // Hoy = lunes 2026-11-30; ayer = domingo 2026-11-29 (último día de la semana 23–29 nov)
  const mondayKey = "2026-11-30";
  const sundayKey = getYesterdayKey(mondayKey);
  assert.equal(sundayKey, "2026-11-29");
  assert.equal(isYesterdayInPreviousWeek(mondayKey), true);

  const currentWeekKeys = weekKeysFor(mondayKey); // 2026-11-30 .. 2026-12-06
  const prevWeekKeys = weekKeysFor(sundayKey);    // 2026-11-23 .. 2026-11-29
  assert.equal(currentWeekKeys[0], mondayKey);
  assert.equal(prevWeekKeys[6], sundayKey);

  // Sábado 28 y lunes 30 cumplidos, domingo 29 aún olvidado
  const before = {
    "2026-11-28": { o_creatine: true, o_water: 2, o_screens: true },
    "2026-11-30": { o_creatine: true, o_water: 2, o_screens: true },
  };

  assert.equal(computeHabitStats(SAMPLE_DEFS[0], before, mondayKey).currentStreak, 1);
  assert.equal(computeCompleteDaysStreak(before, SAMPLE_DEFS, mondayKey), 1);

  // Registramos ayer (domingo 2026-11-29)
  const after = markAllHabitsForDate(before, sundayKey, SAMPLE_DEFS);
  assert.equal(after[sundayKey].o_creatine, true);
  assert.equal(after[sundayKey].o_water, 2);
  assert.equal(after[sundayKey].o_screens, true);

  // 1) Racha continua a través del cambio de semana: sáb 28 + dom 29 + lun 30 = 3 días
  assert.equal(computeHabitStats(SAMPLE_DEFS[0], after, mondayKey).currentStreak, 3);
  assert.equal(computeCompleteDaysStreak(after, SAMPLE_DEFS, mondayKey), 3);

  // 2) Conteo de la semana NUEVA (lun 30, todayIdx = 0): solo cuenta lunes (1/1), no mete domingo ahí
  const currProg = weekProgress({ keys: currentWeekKeys, todayIdx: 0, fixed: {}, habits: after, habitDefs: SAMPLE_DEFS, workouts: [] });
  assert.deepEqual(currProg.habits, { value: 1, goal: 1 });
  const currVotes = Object.fromEntries(
    weekVotes({ keys: currentWeekKeys, todayIdx: 0, habits: after, habitDefs: SAMPLE_DEFS, identities: DEFAULT_IDENTITIES }).map((r) => [r.id, r.votes]),
  );
  assert.deepEqual(currVotes, { atleta: 2, estudiante: 0, lector: 0, descanso: 1 });

  // 3) Conteo de la semana ANTERIOR (23–29 nov, todayIdx = 6): sí incluye sábado + domingo (2/7) y sus votos
  const prevProg = weekProgress({ keys: prevWeekKeys, todayIdx: 6, fixed: {}, habits: after, habitDefs: SAMPLE_DEFS, workouts: [] });
  assert.deepEqual(prevProg.habits, { value: 2, goal: 7 });
  const prevVotes = Object.fromEntries(
    weekVotes({ keys: prevWeekKeys, todayIdx: 6, habits: after, habitDefs: SAMPLE_DEFS, identities: DEFAULT_IDENTITIES }).map((r) => [r.id, r.votes]),
  );
  assert.deepEqual(prevVotes, { atleta: 4, estudiante: 0, lector: 1, descanso: 2 });
});

test("DEFAULT_HABIT_DEFS funciona por defecto con getDayHabitSummary y markAllHabitsForDate", () => {
  const y = "2026-11-29";
  const s0 = getDayHabitSummary({}, y, DEFAULT_HABIT_DEFS);
  assert.equal(s0.reqTotal, 5);
  assert.equal(s0.optTotal, 3);
  assert.equal(s0.total, 8);
  assert.equal(s0.pendingTotal, 8);

  const allMarked = markAllHabitsForDate({}, y, DEFAULT_HABIT_DEFS);
  const s1 = getDayHabitSummary(allMarked, y, DEFAULT_HABIT_DEFS);
  assert.equal(s1.reqDone, 5);
  assert.equal(s1.optDone, 3);
  assert.equal(s1.pendingTotal, 0);
  assert.equal(s1.pctReq, 100);
});
