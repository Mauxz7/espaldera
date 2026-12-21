import test from "node:test";
import assert from "node:assert/strict";
import { computeRunCoach, judgeRun, runPrescription, RUN_STEPS, MAX_RUN_STEP, electrolyteTips } from "../src/lib/runCoach.js";
import { routineById } from "../src/data/program.js";

// Hora local al mediodía para que la fecha no cambie por zona horaria.
const run = (date, min, avgHr, peak, km = null) => ({
  type: "Correr", kind: "run", start: new Date(`${date}T12:00:00`).toISOString(), min, avgHr,
  ...(peak != null ? { zones: { light: 0, moderate: 0, vigorous: 0, peak } } : {}), ...(km ? { km } : {}),
});
const OPTS = { start: "2027-01-01" };

test("escalones: la larga sube 5 min hasta 85 continuos; las pausas de 1 min cuadran con el tiempo", () => {
  assert.equal(RUN_STEPS[0].longMin, 30);
  assert.equal(RUN_STEPS[MAX_RUN_STEP - 1].longMin, 85);
  for (let i = 1; i < RUN_STEPS.length; i++) {
    assert.equal(RUN_STEPS[i].longMin - RUN_STEPS[i - 1].longMin, 5);
    assert.ok(RUN_STEPS[i].baseMin >= RUN_STEPS[i - 1].baseMin);
  }
  const rx = runPrescription(1, "long");
  assert.deepEqual([rx.totalMin, rx.runBlock, rx.blocks, rx.walkMin], [30, 4, 6, 1]);
  const last = runPrescription(MAX_RUN_STEP, "long");
  assert.deepEqual([last.runBlock, last.blocks, last.walkMin], [0, 1, 0]);
});

test("judgeRun: verde con pulso controlado; amarillo si se pasa de 150 o no completa; rojo sobre 160, mucho pico o síntomas", () => {
  assert.equal(judgeRun({ min: 32, avgHr: 142, zones: { peak: 2 } }, 30).verdict, "green");
  assert.equal(judgeRun({ min: 32, avgHr: 155, zones: { peak: 2 } }, 30).verdict, "yellow");
  assert.equal(judgeRun({ min: 32, avgHr: 145, zones: { peak: 8 } }, 30).verdict, "yellow");
  assert.equal(judgeRun({ min: 20, avgHr: 140, zones: { peak: 0 } }, 30).verdict, "yellow");
  assert.equal(judgeRun({ min: 33, avgHr: 175, zones: { peak: 24 } }, 30).verdict, "red");
  assert.equal(judgeRun({ min: 57, avgHr: 132, zones: { peak: 13 } }, 30).verdict, "red");
  assert.equal(judgeRun({ min: 32, avgHr: 140 }, 30, { symptoms: true }).verdict, "red");
  assert.equal(judgeRun({ min: 32 }, 30).verdict, "nohr");
});

test("computeRunCoach: dos verdes seguidas suben un escalón; la roja baja; primera de la semana = larga", () => {
  const w = [
    run("2027-01-05", 32, 142, 1), // mar: larga, verde
    run("2027-01-09", 27, 145, 2), // sáb: base, verde → sube a 2
    run("2027-01-12", 37, 148, 3), // mar: larga escalón 2, verde
    run("2027-01-16", 27, 170, 15), // sáb: base, roja → baja a 1
  ];
  const c = computeRunCoach(w, { ...OPTS, today: "2027-01-18" });
  assert.deepEqual(c.history.map((h) => [h.kind, h.step, h.verdict]), [
    ["long", 1, "green"], ["base", 1, "green"], ["long", 2, "green"], ["base", 2, "red"],
  ]);
  assert.equal(c.step, 1);
  assert.equal(c.next.kind, "long", "lunes 18: aún no corre esta semana");
  const sat = computeRunCoach(w.slice(0, 3), { ...OPTS, today: "2027-01-16" });
  assert.equal(sat.next.kind, "base");
  assert.equal(sat.next.step, 2);
});

test("computeRunCoach: amarilla corta la racha; síntomas marcados bajan; 14 días sin correr bajan", () => {
  const w = [run("2027-01-05", 32, 142, 1), run("2027-01-09", 27, 155, 2), run("2027-01-12", 32, 142, 1)];
  assert.equal(computeRunCoach(w, { ...OPTS, today: "2027-01-13" }).step, 1, "verde-amarilla-verde no sube");
  const up = [run("2027-01-05", 32, 142, 1), run("2027-01-09", 27, 145, 1)];
  assert.equal(computeRunCoach(up, { ...OPTS, today: "2027-01-10" }).step, 2);
  assert.equal(computeRunCoach(up, { ...OPTS, today: "2027-01-10", symptoms: { "2027-01-09": true } }).step, 1);
  assert.equal(computeRunCoach(up, { ...OPTS, today: "2027-01-25" }).step, 1, "16 días sin correr");
  assert.equal(computeRunCoach(up, { ...OPTS, today: "2027-01-25" }).idle, true);
});

test("computeRunCoach: ignora lo previo al programa, deduplica el mismo día y registra el mejor km", () => {
  const w = [
    run("2026-12-01", 33, 175, 24, 5.07),
    run("2027-01-05", 25, 161, null, 3.7),
    run("2027-01-05", 32, 142, 1, 4.1),
    { type: "Fútbol", kind: "sport", start: new Date("2027-01-06T20:00:00").toISOString(), min: 60, avgHr: 150 },
  ];
  const c = computeRunCoach(w, { ...OPTS, today: "2027-01-06" });
  assert.equal(c.history.length, 1);
  assert.equal(c.history[0].verdict, "green");
  assert.equal(c.bestKm, 4.1);
  assert.equal(c.reached10k, false);
  assert.equal(computeRunCoach([run("2027-01-05", 84, 147, 3, 10.2)], { ...OPTS, today: "2027-01-06" }).reached10k, true);
  const today = computeRunCoach(w, { ...OPTS, today: "2027-01-05" });
  assert.equal(today.doneToday.date, "2027-01-05");
  assert.equal(today.next.kind, "long", "el día de la carrera se sigue mostrando la que se corrió");
});

test("electrolitos: siempre antes y después; durante en carreras de 45+ min; aviso extra tras mucho tiempo en pico", () => {
  const short = electrolyteTips(runPrescription(1, "long"), null);
  assert.equal(short.length, 3);
  assert.match(electrolyteTips(runPrescription(4, "long"), null)[1], /cada 15–20 min/);
  assert.match(electrolyteTips(runPrescription(1, "long"), { peak: 20, avgHr: 170 })[2], /20 min en zona pico/);
});

test("routineById(d3) con prescripción: larga sin tobillo, base con tobillo; ids d3a–d3f intactos", () => {
  const long = routineById("d3", runPrescription(1, "long"));
  assert.equal(long.name, "Run largo · Plan 10K");
  assert.deepEqual(long.exercises.map((e) => e.id), ["d3a", "d3b", "d3c", "d3d"]);
  assert.equal(long.exercises[2].sets, 6);
  assert.equal(long.exercises[2].rest, 60);
  const base = routineById("d3", runPrescription(3, "base"));
  assert.deepEqual(base.exercises.map((e) => e.id), ["d3a", "d3b", "d3c", "d3d", "d3e", "d3f"]);
  assert.equal(routineById("d3", 4).runPlan.level, 4, "el nivel numérico anterior sigue funcionando");
});
