import test from "node:test";
import assert from "node:assert/strict";
import { weekState, swapWeekDays, resolveDefaultTargets, DEFAULT_WEEK_TARGETS, WEEK_PLAN_PROGRAM } from "../src/lib/planner.js";
import { resolveFitbitWeek } from "../src/lib/workouts.js";
import { weekProgress } from "../src/lib/home.js";

const MK = "2027-01-04"; // lunes
const at = (date, h) => new Date(`${date}T${String(h).padStart(2, "0")}:00:00`).toISOString();
const futbol = (date) => ({ id: `${date}-futbol`, type: "Fútbol", kind: "sport", start: at(date, 20), min: 70, avgHr: 150 });
const pesas = (date) => ({ id: `${date}-pesas`, type: "Pesas", kind: "strength", start: at(date, 8), min: 45 });
const KEYS = Array.from({ length: 7 }, (_, i) => `2027-01-${String(4 + i).padStart(2, "0")}`);

test("resolveFitbitWeek: pesas en Shift + fútbol en la noche = segunda sesión que cuenta como run", () => {
  const log = { "2027-01-04": { r: "d1" } };
  const fit = resolveFitbitWeek([pesas("2027-01-04"), futbol("2027-01-04")], KEYS, { log, targets: DEFAULT_WEEK_TARGETS });
  assert.equal(fit[0].sessionSlot, null, "el día ya tiene registro de Shift");
  assert.equal(fit[0].secondSlot, "d3");
  assert.equal(fit[0].secondSession.id, "2027-01-04-futbol");
  assert.ok(fit[0].links.find((l) => l.workout.id === "2027-01-04-futbol").second);
});

test("resolveFitbitWeek: dos de fuerza o dos carreras el mismo día no cuentan doble", () => {
  const log = { "2027-01-04": { r: "d1" } };
  const fit = resolveFitbitWeek([pesas("2027-01-04")], KEYS, { log, targets: DEFAULT_WEEK_TARGETS });
  assert.equal(fit[0].secondSlot, null);
  const runs = [
    { id: "r1", type: "Correr", kind: "run", start: at("2027-01-05", 7), min: 35 },
    { id: "r2", type: "Correr", kind: "run", start: at("2027-01-05", 18), min: 30 },
  ];
  const f2 = resolveFitbitWeek(runs, KEYS, { log: {}, targets: DEFAULT_WEEK_TARGETS });
  assert.equal(f2[1].sessionSlot, "d3");
  assert.equal(f2[1].secondSlot, null);
});

test("weekState: el fútbol del lunes cubre un run; la semana planifica solo una carrera más", () => {
  const log = { "2027-01-04": { r: "d1" } };
  const ws = weekState({}, log, MK, [futbol("2027-01-04")], null, { today: "2027-01-05" });
  assert.deepEqual(ws.extraDone, { 0: "d3" });
  assert.equal(ws.doneCount, 2);
  assert.equal(ws.arr.filter((r) => r === "d3").length, 1, "una sola carrera pendiente en el plan");
  for (const c of ["d5", "d2", "d4"]) assert.ok(ws.arr.includes(c), `${c} sigue en la semana`);
  const prog = weekProgress({ keys: ws.keys, todayIdx: 1, fixed: ws.fixed, extraDone: ws.extraDone, habits: {}, workouts: [], targets: ws.targets });
  assert.equal(prog.sessions.value, 2);
  const derived = weekProgress({ keys: ws.keys, todayIdx: 1, habits: {}, workouts: [futbol("2027-01-04")], targets: ws.targets, log });
  assert.equal(derived.sessions.value, 2, "sin fixed también se calcula la segunda sesión");
});

test("swapWeekDays: mover una sesión a un día vacío no fija el día que queda vacío", () => {
  const plan = ["d1", "d3", "d5", "d2", "d4", "d3", null];
  const out = swapWeekDays({ plan }, 5, 6, plan, {});
  assert.deepEqual(out.pinned, { 6: "d3" });
  assert.equal(out.plan[5], null);
  // Un descanso fijado a propósito sí viaja con el arrastre.
  const rest = swapWeekDays({ plan, pinned: { 6: null } }, 5, 6, plan, {});
  assert.deepEqual(rest.pinned, { 5: null, 6: "d3" });
});

test("weekState: una semana fijada entera por el error de arrastre libera los días vacíos y coloca el 2.º run", () => {
  const stored = {
    [MK]: {
      office: [false, false, false, false, false, false, false],
      night: [true, true, true, true, true, true, true],
      plan: ["d1", "d3", "d5", "d2", "d4", null, null],
      targets: { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 },
      pinned: { 0: "d1", 1: "d3", 2: "d5", 3: "d2", 4: "d4", 5: null, 6: null },
    },
  };
  const ws = weekState(stored, {}, MK, [], null, { today: MK });
  assert.equal(ws.arr.filter((r) => r === "d3").length, 2);
  assert.deepEqual(ws.arr.slice(0, 5), ["d1", "d3", "d5", "d2", "d4"]);
});

test("resolveDefaultTargets: la meta por defecto vieja (guardada con d5: 0) no sobrevive sin la marca del programa 2027", () => {
  const old = { defaultTargets: { d1: 1, d2: 0, d3: 2, d4: 1, d5: 0 } };
  assert.deepEqual(resolveDefaultTargets(old), DEFAULT_WEEK_TARGETS);
  const chosen = { defaultTargets: { d1: 1, d2: 0, d3: 2, d4: 1, d5: 1 }, program: WEEK_PLAN_PROGRAM };
  assert.deepEqual(resolveDefaultTargets(chosen), chosen.defaultTargets);
});
