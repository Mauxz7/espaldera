import test from "node:test";
import assert from "node:assert/strict";
import { weekProgress, todayPlan, buildTodayBevelBanner, MINUTES_GOAL } from "../src/lib/home.js";

const keys = Array.from({ length: 7 }, (_, i) => `2026-11-${String(9 + i).padStart(2, "0")}`);
const defs = [
  { id: "a", group: "req", kind: "check", target: 1 },
  { id: "b", group: "req", kind: "count", target: 2 },
  { id: "x", group: "opt", kind: "check", target: 1 },
];
const at = (day, min) => ({ start: new Date(2026, 10, day, 8, 0).toISOString(), min, kind: "strength" });

test("weekProgress cuenta sesiones distintas, días de hábitos y minutos hasta hoy", () => {
  const p = weekProgress({
    keys,
    todayIdx: 3, // jueves
    fixed: { 0: "d1", 1: "low", 2: "d1", 3: "d3" },
    habits: { "2026-11-09": { a: true, b: 2 }, "2026-11-10": { a: true, b: 1 }, "2026-11-12": { a: true, b: 2, x: true }, "2026-11-14": { a: true, b: 2 } },
    habitDefs: defs,
    workouts: [at(9, 45), at(11, 30), at(14, 60), at(2, 99)],
  });
  assert.deepEqual(p.sessions, { value: 2, goal: 6 }); // d1 y d3; «low» no es sesión principal; el programa 2027 pide 6
  assert.deepEqual(p.habits, { value: 2, goal: 4 }); // lunes y jueves; el sábado aún no llega
  assert.deepEqual(p.minutes, { value: 75, goal: MINUTES_GOAL });
});

test("weekProgress tolera datos vacíos", () => {
  const p = weekProgress({ keys, todayIdx: 0, fixed: {}, habits: undefined, habitDefs: undefined, workouts: null });
  assert.deepEqual([p.sessions.value, p.habits.value, p.habits.goal, p.minutes.value], [0, 0, 1, 0]);
});

test("weekProgress cuenta días con entreno libre sin duplicar si ya hay rutina principal", () => {
  const setLog = {
    [keys[1]]: { free: { lib_trx_curl: [{ reps: 12, load: "10 kg" }] } }, // martes: solo libre
    [keys[0]]: { free: { lib_trx_curl: [{ reps: 10, load: "10 kg" }] } }, // lunes: ya tiene d1
  };
  const p = weekProgress({ keys, todayIdx: 2, fixed: { 0: "d1" }, habits: {}, habitDefs: defs, workouts: [], setLog });
  assert.equal(p.sessions.value, 2);
});

test("weekProgress soporta metas flexibles (3, 4 con repetición y 5 sesiones)", () => {
  // 2 Full (d4) + 2 Run (d3): 1.ª y 2.ª del mismo tipo cuentan ambas
  const pRep1 = weekProgress({
    keys,
    todayIdx: 3,
    fixed: { 0: "d3", 2: "d3", 3: "d4" },
    habits: {},
    habitDefs: defs,
    workouts: [],
    targets: { d1: 0, d2: 0, d3: 2, d4: 2 },
  });
  assert.deepEqual(pRep1.sessions, { value: 3, goal: 4 });

  // Semana de 3 sesiones
  const p3 = weekProgress({
    keys,
    todayIdx: 4,
    fixed: { 0: "d1", 2: "d3" },
    habits: {},
    habitDefs: defs,
    workouts: [],
    targets: { d1: 1, d2: 0, d3: 1, d4: 1 },
  });
  assert.deepEqual(p3.sessions, { value: 2, goal: 3 });

  // Semana de 5 sesiones (2× d3 + d1 + d2 + d4)
  const p5 = weekProgress({
    keys,
    todayIdx: 6,
    fixed: { 0: "d1", 1: "d3", 3: "d2", 4: "d4", 6: "d3" },
    habits: {},
    habitDefs: defs,
    workouts: [],
    targets: { d1: 1, d2: 1, d3: 2, d4: 1 },
  });
  assert.deepEqual(p5.sessions, { value: 5, goal: 5 });
});

test("weekProgress excluye caminatas cotidianas del anillo de minutos y las separa como actividad extra", () => {
  const workouts = [
    { start: new Date(2026, 10, 9, 18, 0).toISOString(), min: 60, kind: "sport", type: "Fútbol", exerciseType: "SOCCER" },
    { start: new Date(2026, 10, 10, 7, 0).toISOString(), min: 30, kind: "cardio", type: "HIIT", exerciseType: "HIIT" },
    { start: new Date(2026, 10, 10, 17, 0).toISOString(), min: 28, kind: "walk", type: "Caminata", exerciseType: "WALKING" },
    { start: new Date(2026, 10, 11, 7, 0).toISOString(), min: 35, kind: "mobility", type: "Yoga", exerciseType: "YOGA" },
    { start: new Date(2026, 10, 11, 19, 0).toISOString(), min: 20, kind: "walk", type: "Caminata en cinta", exerciseType: "TREADMILL_WALKING" },
    { start: new Date(2026, 10, 12, 8, 0).toISOString(), min: 45, kind: "walk", type: "Senderismo", exerciseType: "HIKING" },
  ];
  const p = weekProgress({ keys, todayIdx: 3, fixed: {}, habits: {}, habitDefs: defs, workouts });
  assert.deepEqual(p.minutes, { value: 170, goal: MINUTES_GOAL }); // 60 + 30 + 35 + 45 (senderismo sí cuenta)
  assert.equal(p.trainingCount, 4);
  assert.equal(p.extraCount, 2);
  assert.equal(p.extraMin, 48); // 28 + 20
});

test("todayPlan prioriza lo registrado, luego Fitbit, luego deporte planeado y plan", () => {
  const soccer = { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" };
  assert.deepEqual(todayPlan({ info: { rid: "d2", plannedFitbit: soccer }, logged: { r: "d4" } }), { state: "done", rid: "d4" });
  assert.deepEqual(todayPlan({ info: { rid: "d2", plannedFitbit: soccer }, fromFitbit: "d1" }), { state: "fitbit", rid: "d1" });
  assert.deepEqual(todayPlan({ info: { rid: null, plannedFitbit: soccer, office: false } }), { state: "planned_fitbit", rid: null, plannedFitbit: soccer, office: false });
  assert.deepEqual(todayPlan({ info: { rid: "d2", evening: true, office: true } }), { state: "planned", rid: "d2", evening: true, office: true });
  assert.deepEqual(todayPlan({ info: { rid: null, office: true } }), { state: "rest", rid: null, office: true });
});

test("buildTodayBevelBanner unifica ajuste Bevel y sueño < 6 h sin duplicar avisos", () => {
  const swapped = buildTodayBevelBanner({
    plan: { state: "planned", rid: "low" },
    night: { min: 300 },
    bevelAdjustment: {
      applied: true,
      action: "swap_low",
      reason: "Recuperación baja (28%). Adaptamos hoy a Modo Baja Energía.",
    },
  });
  assert.equal(swapped.tone, "warn");
  assert.equal(swapped.offerLow, false);
  assert.match(swapped.text, /Modo Baja Energía/);

  const midWithPoorSleep = buildTodayBevelBanner({
    plan: { state: "planned", rid: "d2" },
    night: { min: 320 },
    bevelAdjustment: {
      applied: false,
      action: "control_effort",
      guidance: "Controla el RIR y mantén tu Strain entre 35 y 60%.",
      reason: "Recuperación media (48%).",
    },
  });
  assert.equal(midWithPoorSleep.tone, "warn");
  assert.equal(midWithPoorSleep.offerLow, true);
  assert.match(midWithPoorSleep.title, /5 h 20 min/);
  assert.match(midWithPoorSleep.text, /35 y 60%/);

  const midNormalSleep = buildTodayBevelBanner({
    plan: { state: "planned", rid: "d1" },
    night: { min: 450 },
    bevelAdjustment: {
      applied: false,
      action: "control_effort",
      guidance: "Controla el RIR y mantén tu Strain entre 35 y 60%.",
      reason: "Recuperación media (55%). Mantén Día 1 cuidando la intensidad.",
    },
  });
  assert.equal(midNormalSleep.tone, "cool");
  assert.equal(midNormalSleep.offerLow, false);

  const highPrio = buildTodayBevelBanner({
    plan: { state: "planned", rid: "d2" },
    night: { min: 480 },
    bevelAdjustment: {
      applied: true,
      action: "prioritize",
      reason: "Recuperación alta (84%). Aprovechamos tu buen estado hoy.",
    },
  });
  assert.equal(highPrio.tone, "good");
  assert.equal(highPrio.offerLow, false);

  const noSignalGoodSleep = buildTodayBevelBanner({
    plan: { state: "planned", rid: "d1" },
    night: { min: 460 },
    bevelAdjustment: null,
  });
  assert.equal(noSignalGoodSleep, null);
});

test("weekProgress resuelve asociaciones de Fútbol y workoutLinks cuando no se pasa fixed", () => {
  const workouts = [
    { id: "w-soc", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: new Date(2026, 10, 9, 19, 0).toISOString(), min: 60 },
  ];
  const auto = weekProgress({ keys, todayIdx: 1, habits: {}, habitDefs: defs, workouts });
  assert.equal(auto.sessions.value, 1);

  const manualNone = weekProgress({ keys, todayIdx: 1, habits: {}, habitDefs: defs, workouts, workoutLinks: { "w-soc": "none" } });
  assert.equal(manualNone.sessions.value, 0);
});
