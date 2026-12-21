import test from "node:test";
import assert from "node:assert/strict";
import { homeHeadline, trainHeadline, healthHeadline, fitnessHeadline } from "../src/lib/headlines.js";

function assertCleanHeadline(h) {
  assert.equal(typeof h.lead, "string");
  assert.equal(typeof h.accent, "string");
  assert.ok(Array.isArray(h.facts));
  assert.equal(typeof h.emptyNote, "string");
  const all = [h.lead, h.accent, h.emptyNote, ...h.facts.map((f) => `${f.prefix}${f.value}${f.suffix}`)].join(" ");
  assert.ok(!/undefined|NaN|null/i.test(all), `Texto inválido en titular: ${all}`);
}

test("homeHeadline: alta, media, baja y sin datos de recuperación", () => {
  const high = homeHeadline({
    bevelDay: { recovery: { score: 82, mode: "biometric" }, sleep: { min: 462 } },
    night: { min: 462 },
    vitalsDay: { hrv: 94.4 },
    plan: { state: "planned", rid: "d1" },
    routineShort: "Día 1",
    routineName: "Empuje · Pecho, hombro y tríceps",
  });
  assertCleanHeadline(high);
  assert.equal(high.lead, "Recuperación alta.");
  assert.equal(high.accent, "Tu cuerpo está listo para el Día 1.");
  assert.deepEqual(high.facts, [
    { prefix: "Recuperación ", value: "82%", suffix: "" },
    { prefix: "Sueño ", value: "7 h 42 min", suffix: "" },
    { prefix: "VFC ", value: "94 ms", suffix: "" },
  ]);

  const mid = homeHeadline({
    bevelDay: { recovery: { score: 50, mode: "estimated" } },
    plan: { state: "planned", rid: "d2" },
    routineShort: "Día 3",
  });
  assertCleanHeadline(mid);
  assert.equal(mid.lead, "Recuperación media.");
  assert.equal(mid.accent, "Hoy toca el Día 3.");
  assert.equal(mid.facts.length, 1);

  const low = homeHeadline({
    bevelDay: { recovery: { score: 22, mode: "biometric" } },
    plan: { state: "planned", rid: "d1" },
    routineShort: "Día 1",
  });
  assertCleanHeadline(low);
  assert.equal(low.lead, "Recuperación baja.");
  assert.equal(low.accent, "Hoy toca algo suave.");

  const missing = homeHeadline({});
  assertCleanHeadline(missing);
  assert.equal(missing.lead, "Sin datos de recuperación.");
  assert.equal(missing.accent, "Elige tu rutina cuando quieras empezar.");
  assert.deepEqual(missing.facts, []);
});

test("homeHeadline: ya entrenó hoy (done / fitbit), descanso y deporte Fitbit planeado", () => {
  const done = homeHeadline({
    bevelDay: { recovery: { score: 75, mode: "biometric" } },
    plan: { state: "done", rid: "d1" },
    routineShort: "Día 1",
  });
  assertCleanHeadline(done);
  assert.equal(done.accent, "Ya entrenaste hoy.");

  const fitbit = homeHeadline({
    bevelDay: { recovery: { score: 40, mode: "estimated" } },
    plan: { state: "fitbit", rid: "d3" },
    routineShort: "Run",
  });
  assertCleanHeadline(fitbit);
  assert.equal(fitbit.accent, "Ya entrenaste hoy.");

  const rest = homeHeadline({
    bevelDay: { recovery: { score: 68, mode: "biometric" } },
    plan: { state: "rest", rid: null },
  });
  assertCleanHeadline(rest);
  assert.equal(rest.accent, "Hoy toca descansar y recuperar.");

  const plannedFitbit = homeHeadline({
    bevelDay: { recovery: { score: 70, mode: "biometric" } },
    plan: { state: "planned_fitbit", plannedFitbit: { label: "Tenis" } },
  });
  assertCleanHeadline(plannedFitbit);
  assert.equal(plannedFitbit.accent, "Tu cuerpo está listo para Tenis.");
});

test("trainHeadline: ejemplo hombros/pecho, singular, todos en meta, vacío y mejor 1RM", () => {
  const h = trainHeadline({
    current: { hardSets: 42, tonnageKg: 3250 },
    groups: [
      { group: "shoulders", sets: 16, min: 15, max: 20, status: "ok" },
      { group: "chest", sets: 4, min: 15, max: 20, status: "low" },
      { group: "quads", sets: 6, min: 8, max: 12, status: "low" },
    ],
    lifts: [
      { id: "ps1", label: "Press pecho", last: 60, change: 2 },
      { id: "lg1", label: "Sentadilla", last: 85, change: 5.2 },
    ],
  });
  assertCleanHeadline(h);
  assert.equal(h.lead, "Hombros cargan más.");
  assert.equal(h.accent, "El pecho va por detrás.");
  assert.equal(h.facts[0].suffix, " series duras");
  assert.equal(h.facts[1].prefix, "Volumen ");
  assert.equal(h.facts[2].prefix, "Sentadilla ");
  assert.equal(h.facts[2].value, "+5 kg");
  assert.equal(h.facts[2].suffix, " e1RM");

  const singular = trainHeadline({
    current: { hardSets: 1, tonnageKg: 100 },
    groups: [
      { group: "chest", sets: 1, min: 15, max: 20, status: "low" },
      { group: "upperBack", sets: 0, min: 15, max: 20, status: "low" },
    ],
    lifts: [{ id: "ps1", label: "Press pecho", last: 60, change: null }],
  });
  assertCleanHeadline(singular);
  assert.equal(singular.lead, "El pecho carga más.");
  assert.equal(singular.accent, "La espalda alta va por detrás.");
  assert.equal(singular.facts[0].suffix, " serie dura");
  assert.deepEqual(singular.facts[2], { prefix: "Press pecho ", value: "60 kg", suffix: " e1RM" });

  const neg = trainHeadline({
    current: { hardSets: 20, tonnageKg: 1500 },
    groups: [{ group: "glutes", sets: 10, min: 8, max: 12, status: "ok" }],
    lifts: [{ id: "lg3", label: "RDL", last: 70, change: -0.6 }],
  });
  assertCleanHeadline(neg);
  assert.equal(neg.accent, "Todos los grupos están en meta.");
  assert.equal(neg.facts[2].value, "−0,6 kg");

  const empty = trainHeadline({ current: { hardSets: 0, tonnageKg: 0 }, groups: [], lifts: [] });
  assertCleanHeadline(empty);
  assert.equal(empty.lead, "Semana sin series todavía.");
  assert.equal(empty.accent, "Tu primera rutina marca el ritmo.");
  assert.deepEqual(empty.facts, []);
});

test("healthHeadline: sueño vs meta y VFC sobre/bajo/calibrando/sin lectura", () => {
  const sleepGood = {
    "2026-12-21": { min: 480 },
    "2026-12-20": { min: 460 },
    "2026-12-19": { min: 440 },
  };
  const hGood = healthHeadline({
    sleep: sleepGood,
    vitals: { "2026-12-21": { hrv: 98, rhr: 51 } },
    bevelHistory: { prefs: { sleepBaseMin: 450 } },
    selectedDate: "2026-12-21",
    hrvCard: { value: 98, range: { low: 80, high: 100 } },
    rhrCard: { value: 51 },
    stress: { score: 24 },
  });
  assertCleanHeadline(hGood);
  assert.equal(hGood.lead, "Duermes bien.");
  assert.equal(hGood.accent, "La VFC sigue sobre tu base.");
  assert.deepEqual(hGood.facts, [
    { prefix: "Promedio ", value: "7 h 40 min", suffix: "" },
    { prefix: "FC reposo ", value: "51 lpm", suffix: "" },
    { prefix: "Estrés ", value: "24", suffix: "" },
  ]);

  const sleepLow = { "2026-12-21": { min: 360 } };
  const hLow = healthHeadline({
    sleep: sleepLow,
    vitals: { "2026-12-21": { hrv: 70, rhr: 58 } },
    bevelHistory: { prefs: { sleepBaseMin: 450 } },
    selectedDate: "2026-12-21",
    hrvCard: { value: 70, range: { low: 80, high: 100 } },
    rhrCard: { value: 58 },
    stress: { score: 52 },
  });
  assertCleanHeadline(hLow);
  assert.equal(hLow.lead, "Te falta sueño.");
  assert.equal(hLow.accent, "La VFC está bajo tu base.");

  const hCal = healthHeadline({
    selectedDate: "2026-12-21",
    hrvCard: { value: 85, range: null },
  });
  assertCleanHeadline(hCal);
  assert.equal(hCal.lead, "Sin datos de sueño esta semana.");
  assert.equal(hCal.accent, "Tu VFC aún está calibrando su base.");

  const empty = healthHeadline({ selectedDate: "2026-12-21" });
  assertCleanHeadline(empty);
  assert.equal(empty.lead, "Sin datos de sueño esta semana.");
  assert.equal(empty.accent, "Sin lectura de VFC hoy.");
  assert.deepEqual(empty.facts, []);
});

test("fitnessHeadline: forma en subida, estable, a la baja, sin datos y sin doble conteo", () => {
  const mkHist = (arr) => arr.map((c) => ({ low: c * 0.8, high: c * 1.3 }));
  const up = fitnessHeadline({
    loads: {
      cardio: { value: 42, status: "productive", history: mkHist([20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 24, 26, 28, 30, 32]) },
      muscular: { value: 18, status: "productive", history: mkHist([10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 12, 13, 14, 15, 16]) },
    },
    workouts: [
      { id: "w1", type: "Correr", kind: "run", start: "2026-12-20T07:00:00", min: 40 },
      { id: "w2", type: "Pesas", kind: "strength", start: "2026-12-18T07:00:00", min: 50 },
      // Caminata cotidiana: no cuenta como entrenamiento
      { id: "w3", type: "Caminata", kind: "walk", exerciseType: "WALKING", start: "2026-12-19T12:00:00", min: 35 },
    ],
    // El 2026-12-18 ya tiene entreno Fitbit (no se duplica), el 2026-12-15 suma +1 sesión.
    log: {
      "2026-12-18": { r: "d1" },
      "2026-12-15": { r: "d2" },
    },
    selectedDate: "2026-12-21",
  });
  assertCleanHeadline(up);
  assert.equal(up.lead, "Forma en subida.");
  assert.equal(up.accent, "3 sesiones en dos semanas.");
  assert.deepEqual(up.facts, [
    { prefix: "", value: "90", suffix: " min" },
    { prefix: "Forma ", value: "48", suffix: "" },
    { prefix: "Fatiga ", value: "60", suffix: "" },
  ]);

  const stable = fitnessHeadline({
    loads: {
      cardio: { value: 25, status: "maintaining", history: mkHist(Array(20).fill(25)) },
      muscular: { value: 15, status: "maintaining", history: mkHist(Array(20).fill(15)) },
    },
    workouts: [{ id: "w1", type: "Correr", kind: "run", start: "2026-12-21T07:00:00", min: 30 }],
    selectedDate: "2026-12-21",
  });
  assertCleanHeadline(stable);
  assert.equal(stable.lead, "Forma estable.");
  assert.equal(stable.accent, "1 sesión en dos semanas.");

  const down = fitnessHeadline({
    loads: {
      cardio: { value: 10, status: "detraining", history: mkHist([30, 30, 30, 30, 30, 25, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10]) },
      muscular: { value: 5, status: "detraining", history: mkHist([10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 6, 6, 5, 5, 5, 5]) },
    },
    selectedDate: "2026-12-21",
  });
  assertCleanHeadline(down);
  assert.equal(down.lead, "Forma a la baja.");
  assert.equal(down.accent, "Sin sesiones en las últimas dos semanas.");

  const empty = fitnessHeadline({ selectedDate: "2026-12-21" });
  assertCleanHeadline(empty);
  assert.equal(empty.lead, "Sin tendencia de forma todavía.");
  assert.equal(empty.accent, "Sin sesiones en las últimas dos semanas.");
  assert.deepEqual(empty.facts, []);
});
