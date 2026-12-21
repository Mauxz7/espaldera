import test from "node:test";
import assert from "node:assert/strict";
import {
  discoverReportWeeks,
  buildShiftWeeklyReport,
  compareWeeklyReports,
  pickDefaultReportWeek,
} from "../src/lib/weeklyReport.js";
import {
  HEALTH_METRIC_GUIDES,
  BIOMARKER_INLINE_HINTS,
  getTrendMetricGuide,
} from "../src/data/healthMetricsInfo.js";
import { DEFAULT_IDENTITIES } from "../src/data/identities.js";

test("discoverReportWeeks: devuelve al menos minWeeks semanas continuas y extiende hasta actividad previa", () => {
  const curMk = "2026-11-30"; // lunes

  // Sin datos: garantiza al menos 8 semanas hacia atrás (incluyendo la actual)
  const emptyWeeks = discoverReportWeeks({ currentMondayKey: curMk });
  assert.equal(emptyWeeks.length, 8);
  assert.equal(emptyWeeks[emptyWeeks.length - 1], "2026-11-30");
  assert.equal(emptyWeeks[0], "2026-10-12");

  // Con datos más antiguos (p. ej. entreno en septiembre), extiende hasta esa semana sin exigir reviews escritas
  const withOldData = discoverReportWeeks({
    currentMondayKey: curMk,
    workouts: [{ id: "w_old", type: "Correr", kind: "run", start: new Date(2026, 8, 23, 7, 0).toISOString(), min: 30 }],
    log: { "2026-12-10": { r: "d1" } }, // futura: debe ignorarse
  });
  assert.equal(withOldData[0], "2026-09-21");
  assert.equal(withOldData[withOldData.length - 1], "2026-11-30");
  assert.equal(withOldData.includes("2026-11-23"), true); // semana anterior accesible aunque no tenga review
});

test("buildShiftWeeklyReport: audita sesiones día por día explicando cuáles cuentan y cuáles no", () => {
  const mk = "2026-11-23"; // semana pasada completa (lun 23 .. dom 29 nov)
  const habitDefs = [
    { id: "o_creatine", label: "Creatina.", group: "req", kind: "check", target: 1, identity: "atleta" },
    { id: "o_screens", label: "Pantallas.", group: "req", kind: "check", target: 1, identity: "descanso" },
  ];
  const habits = {
    "2026-11-23": { o_creatine: true, o_screens: true },
    "2026-11-24": { o_creatine: true, o_screens: false },
    "2026-11-25": { o_creatine: true, o_screens: true },
  };
  const log = {
    "2026-11-23": { r: "d1" }, // Lun: rutina Shift -> cuenta
    "2026-11-28": { r: "low" }, // Sáb: sesión suave -> no cuenta para meta principal
  };
  const setLog = {
    "2026-11-26": { free: { lib_curl: [{ reps: 12, load: "10 kg" }] } }, // Jue: entreno libre -> cuenta
  };
  const workouts = [
    // Lun: mismo día que d1 en Shift (suma minutos, no doble sesión)
    { id: "w_mon", type: "Fuerza", kind: "strength", start: new Date(2026, 10, 23, 7, 30).toISOString(), min: 45, avgHr: 128 },
    // Mar: Caminata 40 min -> no es sesión principal (suma minutos)
    { id: "w_tue", type: "Caminata", kind: "walk", start: new Date(2026, 10, 24, 18, 0).toISOString(), min: 40 },
    // Mié: Running 32 min -> cuenta por Fitbit (cubre d3)
    { id: "w_wed", type: "Correr", kind: "run", start: new Date(2026, 10, 25, 6, 30).toISOString(), min: 32, avgHr: 152 },
    // Vie: Fuerza corta 15 min (< 20 min) -> no cuenta como sesión principal
    { id: "w_fri", type: "Fuerza", kind: "strength", start: new Date(2026, 10, 27, 17, 0).toISOString(), min: 15 },
  ];
  const sleep = {
    "2026-11-23": { min: 440, bed: "22:45", wake: "06:05" },
    "2026-11-24": { min: 390, bed: "23:30", wake: "06:00" },
  };

  const rep = buildShiftWeeklyReport({
    mondayKey: mk,
    today: "2026-11-30",
    log,
    setLog,
    workouts,
    habits,
    habitDefs,
    identities: DEFAULT_IDENTITIES,
    sleep,
  });

  assert.equal(rep.isCurrent, false);
  assert.equal(rep.sessions.value, 3); // Lun (Shift d1) + Mié (Fitbit run) + Jue (Libre)
  assert.equal(rep.sessions.goal, 6);
  assert.equal(rep.minutes.value, 92); // 45 + 32 + 15 (la caminata del martes es actividad extra)
  assert.equal(rep.workoutsCount, 3);
  assert.equal(rep.extraCount, 1);
  assert.equal(rep.extraMin, 40);
  assert.equal(rep.habits.value, 2);
  assert.equal(rep.habits.goal, 7);
  assert.equal(rep.perHabit.find((h) => h.id === "o_creatine").doneDays, 3);
  assert.equal(rep.perHabit.find((h) => h.id === "o_screens").doneDays, 2);
  assert.equal(rep.hasAnyActivity, true);

  // Verificar auditoría día por día
  const byDate = Object.fromEntries(rep.sessionAudit.map((d) => [d.date, d]));
  assert.equal(byDate["2026-11-23"].counted, true);
  assert.equal(byDate["2026-11-23"].source, "shift");
  assert.match(byDate["2026-11-23"].workouts[0].note, /Mismo día/);

  assert.equal(byDate["2026-11-24"].counted, false);
  assert.equal(byDate["2026-11-24"].hasActivity, true);
  assert.equal(byDate["2026-11-24"].workouts[0].extraActivity, true);
  assert.match(byDate["2026-11-24"].workouts[0].note, /Caminata/);

  assert.equal(byDate["2026-11-25"].counted, true);
  assert.equal(byDate["2026-11-25"].source, "fitbit");
  assert.equal(byDate["2026-11-25"].workouts[0].countedAsSession, true);

  assert.equal(byDate["2026-11-26"].counted, true);
  assert.equal(byDate["2026-11-26"].source, "free");

  assert.equal(byDate["2026-11-27"].counted, false);
  assert.match(byDate["2026-11-27"].workouts[0].note, /Menos de 20 min/);

  assert.equal(byDate["2026-11-28"].counted, false);
  assert.equal(byDate["2026-11-28"].source, "soft");
});

test("buildShiftWeeklyReport soporta las 8 categorías y distingue senderismo de caminata extra", () => {
  const mk = "2026-11-23";
  const rep = buildShiftWeeklyReport({
    mondayKey: mk,
    today: "2026-11-30",
    workouts: [
      { id: "w-soc", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: new Date(2026, 10, 23, 18, 0).toISOString(), min: 60 },
      { id: "w-hiit", type: "HIIT", kind: "cardio", exerciseType: "HIIT", start: new Date(2026, 10, 24, 7, 0).toISOString(), min: 30 },
      { id: "w-yoga", type: "Yoga", kind: "mobility", exerciseType: "YOGA", start: new Date(2026, 10, 25, 7, 0).toISOString(), min: 25 },
      { id: "w-hike", type: "Senderismo", kind: "walk", exerciseType: "HIKING", start: new Date(2026, 10, 26, 8, 0).toISOString(), min: 50 },
      { id: "w-walk", type: "Caminata", kind: "walk", exerciseType: "WALKING", start: new Date(2026, 10, 27, 17, 0).toISOString(), min: 35 },
    ],
  });
  assert.equal(rep.workoutsCount, 4);
  assert.equal(rep.minutes.value, 165);
  assert.equal(rep.extraCount, 1);
  assert.equal(rep.extraMin, 35);
  assert.deepEqual(rep.workoutsByKind.sport, { count: 1, min: 60 });
  assert.deepEqual(rep.workoutsByKind.cardio, { count: 1, min: 30 });
  assert.deepEqual(rep.workoutsByKind.mobility, { count: 1, min: 25 });
  assert.deepEqual(rep.workoutsByKind.walk, { count: 1, min: 50 });
  // Fútbol y HIIT cubren las 2 carreras (d3) automáticamente; con workoutLinks 'none', el fútbol deja de contar
  assert.equal(rep.sessions.value, 2);
  const byDate = Object.fromEntries(rep.sessionAudit.map((d) => [d.date, d]));
  assert.equal(byDate["2026-11-23"].workouts[0].linkedTo, "d3");

  const unlinkedRep = buildShiftWeeklyReport({
    mondayKey: mk,
    today: "2026-11-30",
    workouts: [
      { id: "w-soc", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: new Date(2026, 10, 23, 18, 0).toISOString(), min: 60 },
    ],
    workoutLinks: { "w-soc": "none" },
  });
  assert.equal(unlinkedRep.sessions.value, 0);
});

test("compareWeeklyReports y pickDefaultReportWeek eligen correctamente semana y deltas", () => {
  const prev = {
    mondayKey: "2026-11-23",
    sessions: { value: 3, goal: 4 },
    minutes: { value: 140, goal: 150 },
    habits: { pct: 71 },
    sleep: { avgMin: 430 },
    hasAnyActivity: true,
  };
  const mondaySleepOnlyCur = {
    mondayKey: "2026-11-30",
    elapsedDays: 1,
    sessions: { value: 0, goal: 4 },
    workoutsCount: 0,
    minutes: { value: 0, goal: 150 },
    habits: { pct: 0 },
    sleep: { avgMin: 430 },
    hasAnyActivity: true,
  };
  const activeCur = { ...mondaySleepOnlyCur, sessions: { value: 4, goal: 4 }, workoutsCount: 3, minutes: { value: 180, goal: 150 }, habits: { pct: 86 }, sleep: { avgMin: 450 } };

  // Si es lunes con solo sueño y 0 sesiones aún, abre la última semana cerrada con actividad
  assert.equal(pickDefaultReportWeek([prev, mondaySleepOnlyCur]), "2026-11-23");
  // Si la semana actual ya tiene sesiones/entrenos, abre la actual
  assert.equal(pickDefaultReportWeek([prev, activeCur]), "2026-11-30");

  const cmp = compareWeeklyReports(activeCur, prev);
  assert.deepEqual(cmp, {
    sessionsDiff: 1,
    minutesDiff: 40,
    habitsPctDiff: 15,
    sleepAvgDiffMin: 20,
  });
});

test("healthMetricsInfo: todas las métricas de las hojas emergentes de Salud tienen guía clara", () => {
  for (const key of ["recovery", "sleep", "strain", "loadCardio", "loadMuscular", "muscleGroups"]) {
    const g = HEALTH_METRIC_GUIDES[key];
    assert.ok(g && g.what.length > 20 && g.why.length > 20, `Guía incompleta para ${key}`);
  }
  for (const id of ["resp", "rhr", "hrv", "spo2", "tempDev", "sleep", "stress", "hrv90", "rhr90"]) {
    const g = getTrendMetricGuide(id);
    assert.ok(g && g.what.length > 20 && g.why.length > 20, `Guía de tendencia faltante para ${id}`);
  }
  for (const id of ["hrv", "rhr", "sleep", "resp", "spo2", "tempDev"]) {
    assert.ok(typeof BIOMARKER_INLINE_HINTS[id] === "string" && BIOMARKER_INLINE_HINTS[id].length > 15);
  }
});
