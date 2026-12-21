import test from "node:test";
import assert from "node:assert/strict";
import { ROUTINES, routineById, EQ } from "../src/data/program.js";
import { SUBS } from "../src/data/subs.js";
import { exerciseMuscles } from "../src/lib/metrics.js";
import { getAlternativesForExercise } from "../src/lib/routines.js";
import { suggestProgression } from "../src/lib/progression.js";
import { weeklyStrengthProgress, normalizeE1rmSeries, setLoadKg, epley, WEEKLY_SET_TARGETS } from "../src/lib/weeklyProgress.js";

const PROGRAM = ["d1", "d5", "d2", "d4"];
const UPPER = ["chest", "lats", "upperBack", "shoulders", "biceps", "triceps"];

function plannedWeeklySets() {
  const acc = {};
  for (const rid of PROGRAM) {
    for (const ex of routineById(rid).exercises) {
      for (const [g, w] of Object.entries(ex.muscles || {})) acc[g] = (acc[g] || 0) + ex.sets * w;
    }
  }
  return acc;
}

test("programa 2027: Empuje, Tracción, Pierna y Torso suman 15–20 series semanales por músculo de torso", () => {
  const sets = plannedWeeklySets();
  for (const g of UPPER) {
    assert.ok(sets[g] >= 15 && sets[g] <= 21, `${g}: ${sets[g]}`);
  }
  // La pierna queda moderada porque las 2 carreras también la cargan.
  for (const g of ["quads", "hamstrings", "glutes"]) {
    assert.ok(sets[g] >= 6 && sets[g] <= 13, `${g}: ${sets[g]}`);
  }
});

test("programa 2027: cada sesión cabe en 35–45 min (22–26 series) y usa solo el equipo de casa", () => {
  for (const rid of PROGRAM) {
    const r = routineById(rid);
    const total = r.exercises.reduce((a, ex) => a + ex.sets, 0);
    assert.ok(total >= 22 && total <= 26, `${rid}: ${total} series`);
    assert.ok(r.minutes >= 35 && r.minutes <= 45);
    for (const ex of r.exercises) {
      for (const e of ex.eq) assert.ok(EQ[e], `${ex.id} usa equipo desconocido ${e}`);
      assert.ok(ex.rest <= 30, `${ex.id}: descanso ${ex.rest} s (máx. 30 s)`);
    }
  }
  assert.equal(EQ.db, "Mancuernas 7 kg");
});

test("programa 2027: cada ejercicio tiene 2+ sustituciones sin repetirse a sí mismo y conserva su historial vía aliasId", () => {
  for (const rid of PROGRAM) {
    for (const ex of routineById(rid).exercises) {
      const { suggested } = getAlternativesForExercise(ex);
      assert.ok(suggested.length >= 2, `${ex.id} tiene ${suggested.length} sustituciones`);
      assert.ok(!suggested.some((a) => a.name === ex.name), `${ex.id} se sugiere a sí mismo`);
      assert.ok(Array.isArray(SUBS[ex.id]));
      assert.ok(Object.keys(exerciseMuscles(ex.id)).length > 0);
    }
  }
  assert.equal(routineById("d5").exercises.find((e) => e.id === "pl1").aliasId, "d1a1");
  assert.equal(routineById("d1").exercises.find((e) => e.id === "ps3").aliasId, "d1a2");
  // Las rutinas anteriores siguen en ROUTINES para resolver el historial.
  assert.ok(ROUTINES.find((r) => r.id === "d4").variants.some((v) => v.id === "express" && v.legacy));
});

test("progresión: mancuernas de 7 kg y barra de 40 kg usan la escalera de tope; la barra sube de 2,5 en 2,5", () => {
  const h = (reps, load) => ({ series: Array(3).fill({ reps, load }) });
  const db = { loadUnit: "kg", maxLoadKg: 7 };
  assert.match(suggestProgression(h(12, "7 kg"), "8–12", 3, db).text, /Tope de 7 kg/);
  assert.match(suggestProgression(h(12, ""), "8–12", 3, db).text, /Tope de 7 kg/, "sin carga anotada asume la mancuerna fija");
  assert.equal(suggestProgression(h(15, "7"), "8–12", 3, db).type, "tempo");

  const bar = { loadUnit: "kg", maxLoadKg: 40, stepKg: 2.5 };
  const up = suggestProgression(h(12, "30 kg"), "8–12", 3, bar);
  assert.equal(up.type, "load");
  assert.equal(up.nextLoad, "32.5 kg");
  assert.equal(suggestProgression(h(12, "39"), "8–12", 3, bar).nextLoad, "40 kg");
  assert.match(suggestProgression(h(12, "40"), "8–12", 3, bar).text, /Tope de 40 kg/);
});

test("progresión: dominadas y fondos piden lastre en el cinturón y luego suben de 2,5 kg", () => {
  const h = (reps, load) => ({ series: Array(4).fill({ reps, load }) });
  const belt = { loadUnit: "kg", belt: true };
  const first = suggestProgression(h(8, ""), "5–8", 4, belt);
  assert.equal(first.nextLoad, "2.5 kg");
  assert.match(first.text, /cinturón/);
  assert.equal(suggestProgression(h(8, "6.8"), "5–8", 4, belt).nextLoad, "9.3 kg");
  assert.equal(suggestProgression(h(6, "5 kg"), "5–8", 4, belt).type, "reps");
});

test("weeklyStrengthProgress: series por músculo, volumen, sesiones y 1RM con alias y lastre", () => {
  const setLog = {
    // Semana pasada (lun 2026-12-14): Empuje viejo (d1a2 = fondos) con 5 kg de lastre.
    "2026-12-15": { d1: { d1a2: [{ reps: 8, load: "5" }, { reps: 8, load: "5" }, { reps: 6, load: "5" }] } },
    // Esta semana: Empuje nuevo y Tracción.
    "2026-12-21": {
      d1: {
        ps1: Array(4).fill({ reps: 10, load: "7" }), // 7 placas = 70 lb
        ps3: [{ reps: 9, load: "7 kg" }, { reps: 8, load: "7 kg" }, { reps: 8, load: "7 kg" }, { reps: 5, load: "", warmup: true }],
      },
    },
    "2026-12-23": { d5: { pl1: Array(4).fill({ reps: 6, load: "" }) } },
  };
  const p = weeklyStrengthProgress(setLog, { today: "2026-12-23", weeks: 2, bodyKg: 75 });
  assert.deepEqual(p.weeks.map((w) => w.mk), ["2026-12-14", "2026-12-21"]);
  assert.equal(p.current.hardSets, 11, "el calentamiento no cuenta");
  assert.equal(p.current.sessions, 2);
  assert.equal(p.current.sets.chest, 7);
  assert.equal(p.current.sets.lats, 4);
  assert.equal(p.current.sets.biceps, 2.5, "dominadas: 4 × 0,6");
  // 4 × 10 × 31,8 kg (70 lb) + 25 reps × 7 kg de lastre; las dominadas sin lastre no suman volumen externo.
  assert.equal(p.current.tonnageKg, Math.round(4 * 10 * 31.8 + 25 * 7));
  const chest = p.groups.find((g) => g.group === "chest");
  assert.equal(chest.status, "low");
  assert.equal(chest.delta, 4, "3 series de fondos la semana pasada → 7 esta");
  assert.deepEqual(Object.keys(WEEKLY_SET_TARGETS).length, p.groups.length);

  const dips = p.lifts.find((l) => l.id === "ps3");
  assert.equal(dips.points[0], Math.round(epley(75 + 5, 8) * 10) / 10, "historial de d1a2 vía aliasId + peso corporal");
  assert.equal(dips.points[1], Math.round(epley(75 + 7, 9) * 10) / 10);
  assert.ok(dips.change > 0);
  const pullups = p.lifts.find((l) => l.id === "pl1");
  assert.equal(pullups.points[1], Math.round(epley(75, 6) * 10) / 10);
  assert.equal(weeklyStrengthProgress(setLog, { today: "2026-12-23", weeks: 2 }).lifts.find((l) => l.id === "pl1").last, null, "sin peso corporal no se estima el 1RM con lastre");
});

test("setLoadKg: en la Torre Marcy un número suelto ≤ 15 son placas; con unidad explícita se respeta", () => {
  const marcy = { loadUnit: "lb", plateLb: 10 };
  assert.equal(setLoadKg("7", marcy), 31.8);
  assert.equal(setLoadKg("90", marcy), 40.8);
  assert.equal(setLoadKg("P9", marcy), 40.8);
  assert.equal(setLoadKg("20 kg", { loadUnit: "kg" }), 20);
  assert.equal(setLoadKg("", marcy), null);
  assert.equal(epley(40, 20), null, "más de 15 reps no estima 1RM");
});

test("normalizeE1rmSeries: 8 semanas normalizadas al primer valor conservando kg reales y mejor %", () => {
  const setLog = {
    "2026-11-02": { d1: { ps1: [{ reps: 8, load: "5" }] }, d2: { lg1: [{ reps: 8, load: "40 kg" }] } },
    "2026-11-16": { d1: { ps1: [{ reps: 9, load: "5" }] }, d2: { lg1: [{ reps: 8, load: "45 kg" }] } },
    "2026-12-07": { d1: { ps1: [{ reps: 10, load: "6" }] }, d2: { lg1: [{ reps: 8, load: "47.5 kg" }] } },
    "2026-12-21": { d1: { ps1: [{ reps: 10, load: "6" }] }, d2: { lg1: [{ reps: 10, load: "50 kg" }] } },
  };
  const prog = weeklyStrengthProgress(setLog, { today: "2026-12-21", weeks: 8 });
  assert.equal(prog.weeks.length, 8);
  const norm = normalizeE1rmSeries(prog);
  assert.equal(norm.weekCount, 8);
  assert.equal(norm.rows.length, 8);
  // Primera semana con datos (2026-11-02) está en 100 %.
  const wStart = norm.rows.find((r) => r.mk === "2026-11-02");
  assert.equal(wStart.ps1, 100);
  assert.equal(wStart.lg1, 100);
  assert.ok(wStart.lg1_kg > 40, "conserva el 1RM real en kg");
  // Última semana: sentadilla subió más en porcentaje.
  const wEnd = norm.rows[norm.rows.length - 1];
  assert.ok(wEnd.lg1 > 120);
  assert.ok(wEnd.lg1_kg > wStart.lg1_kg);
  assert.equal(norm.bestLift.id, "lg1");
  assert.ok(norm.bestLift.pctChange > 20);
});
