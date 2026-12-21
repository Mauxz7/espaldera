import test from "node:test";
import assert from "node:assert/strict";
import { buildCalendarMonth, calendarHeadline, shiftMonth } from "../src/lib/calendarMonth.js";

function assertCleanHeadline(h) {
  const all = [h.lead, h.accent, h.emptyNote, ...(h.facts || []).map((f) => `${f.prefix}${f.value}${f.suffix}`)].join(" ");
  assert.ok(!/\b(undefined|NaN|null)\b/.test(all), `Texto inválido: ${all}`);
}

const at = (date, h) => new Date(`${date}T${String(h).padStart(2, "0")}:00:00`).toISOString();

test("shiftMonth: cruza años correctamente hacia atrás y adelante", () => {
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth(2026, 11, -13), { year: 2025, month: 10 });
});

test("buildCalendarMonth: alinea lunes–domingo en distintos meses", () => {
  // Diciembre 2026 empieza en martes → 1 hueco inicial.
  const dec = buildCalendarMonth({ year: 2026, month: 11, today: "2026-12-21" });
  assert.equal(dec.cells[0].inMonth, false);
  assert.equal(dec.cells[1].inMonth, true);
  assert.equal(dec.cells[1].day, 1);
  assert.equal(dec.cells[1].dow, 1);
  assert.equal(dec.days.length, 31);
  assert.equal(dec.cells.length % 7, 0);

  // Febrero 2026 empieza en domingo → 6 huecos iniciales.
  const feb = buildCalendarMonth({ year: 2026, month: 1, today: "2026-02-10" });
  assert.equal(feb.cells.slice(0, 6).every((c) => !c.inMonth), true);
  assert.equal(feb.cells[6].day, 1);
  assert.equal(feb.cells[6].dow, 6);
  assert.equal(feb.days.length, 28);
});

test("buildCalendarMonth: cruza log, Fitbit, segunda sesión extraDone, entreno libre, hoy y pasados sin hacer", () => {
  const today = "2026-12-21"; // lunes
  const mkPrev = "2026-12-14"; // lunes semana anterior
  const weekPlan = {
    [mkPrev]: {
      office: [false, false, false, false, false, false, false],
      night: [true, true, true, true, true, true, true],
      plan: ["d1", "d3", "d5", "d2", "d4", "d3", null],
      targets: { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 },
    },
  };
  const log = {
    "2026-12-14": { r: "d1" },
    "2026-12-16": { r: "d5" },
  };
  const workouts = [
    // Lunes 14: pesas Fitbit (no duplica minutos con estimado Shift) + fútbol (segunda sesión extraDone d3)
    { id: "w-pesas", type: "Pesas", kind: "strength", start: at("2026-12-14", 7), min: 48 },
    { id: "w-futbol", type: "Fútbol", kind: "sport", start: at("2026-12-14", 20), min: 65, avgHr: 148 },
    // Martes 15: entreno Fitbit que cubre d3 sin log en Shift
    { id: "w-run", type: "Correr", kind: "run", start: at("2026-12-15", 6), min: 35, km: 5.2, avgHr: 141 },
  ];
  const setLog = {
    // Domingo 20: entreno libre
    "2026-12-20": { free: { lib_curl: [{ reps: 10, load: "7 kg" }] } },
  };
  const calBusy = {
    days: {
      "2026-12-22": { nightBusy: false, exam: true },
    },
  };

  const cal = buildCalendarMonth({
    year: 2026,
    month: 11,
    weekPlan,
    log,
    workouts,
    calBusy,
    setLog,
    block: { week: 3 },
    today,
  });

  const d14 = cal.days.find((d) => d.date === "2026-12-14");
  assert.equal(d14.status, "done");
  assert.equal(d14.extraDoneRid, "d3");
  assert.equal(d14.sessions.length, 2);
  assert.equal(d14.sessions[1].isSecond, true);
  assert.equal(d14.minutes, 113, "Fitbit gana sobre estimado de Shift sin duplicar");
  assert.equal(d14.minutesEstimated, false);

  const d15 = cal.days.find((d) => d.date === "2026-12-15");
  assert.equal(d15.status, "done");
  assert.equal(d15.sessions[0].source, "fitbit");

  const d16 = cal.days.find((d) => d.date === "2026-12-16");
  assert.equal(d16.status, "done");
  assert.equal(d16.minutesEstimated, true);
  assert.ok(d16.minutes > 0);

  // Jueves 17 (d2) y viernes 18 (d4) planeados en semana guardada y sin hacer → missed.
  const d17 = cal.days.find((d) => d.date === "2026-12-17");
  assert.equal(d17.status, "missed");
  assert.equal(d17.sessions[0].missed, true);

  const d20 = cal.days.find((d) => d.date === "2026-12-20");
  assert.equal(d20.status, "done");
  assert.equal(d20.sessions[0].code, "free");

  const d21 = cal.days.find((d) => d.date === today);
  assert.equal(d21.isToday, true);

  const d22 = cal.days.find((d) => d.date === "2026-12-22");
  assert.equal(d22.exam, true);
  assert.equal(cal.summary.examDays, 1);

  // Mes pasado viejo sin weekPlan: no genera falsos días perdidos.
  const nov = buildCalendarMonth({ year: 2026, month: 10, weekPlan: {}, log: {}, workouts: [], today });
  assert.equal(nov.summary.missedCount, 0);

  // Tira del bloque actual (semana 3 de 4 → 2 completas).
  assert.equal(cal.blockStrip.week, 3);
  assert.equal(cal.blockStrip.completedCount, 2);
  assert.equal(cal.blockStrip.weeks.length, 4);
  assert.equal(cal.blockStrip.weeks[0].pct, 100);
  assert.equal(cal.blockStrip.weeks[1].pct, 100);
  assert.equal(cal.blockStrip.weeks[3].pct, 0);
});

test("calendarHeadline: movida sin perdidas, al día, 1 perdida, varias perdidas, futuro y vacío", () => {
  const movedOk = calendarHeadline({
    monthName: "Diciembre",
    summary: { doneSessions: 8, plannedFuture: 4, missedCount: 0, movedCount: 1, totalMinutes: 340, examDays: 1, weeklyTarget: 6, isFutureMonth: false },
  });
  assertCleanHeadline(movedOk);
  assert.equal(movedOk.lead, "Diciembre va al día.");
  assert.equal(movedOk.accent, "Una sesión movida, ninguna perdida.");

  const allOk = calendarHeadline({
    monthName: "Diciembre",
    summary: { doneSessions: 5, plannedFuture: 2, missedCount: 0, movedCount: 0, totalMinutes: 200, examDays: 0, weeklyTarget: 6, isFutureMonth: false },
  });
  assertCleanHeadline(allOk);
  assert.equal(allOk.lead, "Diciembre va al día.");
  assert.equal(allOk.accent, "5 sesiones hechas, ninguna perdida.");

  const oneMissed = calendarHeadline({
    monthName: "Noviembre",
    summary: { doneSessions: 12, plannedFuture: 0, missedCount: 1, movedCount: 1, totalMinutes: 480, examDays: 0, weeklyTarget: 6, isFutureMonth: false },
  });
  assertCleanHeadline(oneMissed);
  assert.equal(oneMissed.accent, "Una movida, una perdida.");

  const manyMissed = calendarHeadline({
    monthName: "Octubre",
    summary: { doneSessions: 4, plannedFuture: 0, missedCount: 3, movedCount: 0, totalMinutes: 160, examDays: 0, weeklyTarget: 6, isFutureMonth: false },
  });
  assertCleanHeadline(manyMissed);
  assert.equal(manyMissed.lead, "Octubre tuvo algunos huecos.");
  assert.equal(manyMissed.accent, "3 sesiones perdidas.");

  const future = calendarHeadline({
    monthName: "Enero",
    summary: { doneSessions: 0, plannedFuture: 10, missedCount: 0, movedCount: 0, totalMinutes: 0, examDays: 0, weeklyTarget: 6, isFutureMonth: true },
  });
  assertCleanHeadline(future);
  assert.equal(future.lead, "Enero está planeado.");

  const empty = calendarHeadline({
    monthName: "Septiembre",
    summary: { doneSessions: 0, plannedFuture: 0, missedCount: 0, movedCount: 0, totalMinutes: 0, examDays: 0, weeklyTarget: 6, isFutureMonth: false },
  });
  assertCleanHeadline(empty);
  assert.equal(empty.lead, "Septiembre sin registros.");
});

test("buildCalendarMonth: cuenta una sesión movida dentro del mismo mes sin perderla", () => {
  const mk = "2026-12-14";
  const weekPlan = {
    [mk]: {
      office: [false, false, false, false, false, false, false],
      night: [true, true, true, true, true, true, true],
      plan: ["d1", "d3", "d5", "d2", "d4", "d3", null],
      pinned: { 2: "d1" },
      targets: { d1: 1, d2: 0, d3: 0, d4: 0, d5: 0 },
    },
  };
  const log = {
    "2026-12-16": { r: "d1" },
  };
  const cal = buildCalendarMonth({ year: 2026, month: 11, weekPlan, log, workouts: [], today: "2026-12-21" });
  assert.equal(cal.summary.missedCount, 0);
  assert.ok(cal.summary.movedCount >= 1);
  const h = calendarHeadline(cal);
  assertCleanHeadline(h);
  assert.equal(h.lead, "Diciembre va al día.");
});
