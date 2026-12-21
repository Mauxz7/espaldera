import test from "node:test";
import assert from "node:assert/strict";
import { computeYearStats, yearHeadline } from "../src/lib/yearStats.js";

function assertCleanHeadline(h) {
  const all = [h.lead, h.accent, h.emptyNote, ...(h.facts || []).map((f) => `${f.prefix}${f.value}${f.suffix}`)].join(" ");
  assert.ok(!/\b(undefined|NaN|null)\b/.test(all), `Texto inválido: ${all}`);
}

const at = (date, h = 7) => new Date(`${date}T${String(h).padStart(2, "0")}:00:00`).toISOString();

test("computeYearStats: vacío sin NaN ni undefined", () => {
  const stats = computeYearStats({ workouts: [], log: {}, today: "2026-12-21" });
  assert.equal(stats.days.length, 365);
  assert.equal(stats.months.length, 12);
  assert.equal(stats.activeDays, 0);
  assert.equal(stats.totalMinutes, 0);
  assert.equal(stats.recordWeek, null);
  assert.equal(stats.longestStreak.days, 0);
  assert.equal(stats.currentStreak, 0);
  assert.equal(stats.partialYear, false);
  const h = yearHeadline(stats);
  assertCleanHeadline(h);
  assert.equal(h.lead, "Sin entrenos registrados este año.");
});

test("computeYearStats: excluye caminatas cotidianas, conserva senderismo y no duplica log con Fitbit", () => {
  const workouts = [
    // Dic 2025 (dentro de ventana de 365 días desde 2026-12-21: inicio = 2025-12-22)
    { id: "w0", type: "Pesas", kind: "strength", start: at("2025-12-26"), min: 40 },
    // Caminata cotidiana: debe excluirse por isExtraActivity
    { id: "walk1", type: "Caminata", kind: "walk", exerciseType: "WALKING", start: at("2026-12-19"), min: 50 },
    // Senderismo: sí cuenta
    { id: "hike1", type: "Senderismo", kind: "walk", exerciseType: "HIKING", start: at("2026-12-18"), min: 60 },
    // Día 2026-12-15 tiene Fitbit + log Shift → no debe duplicar
    { id: "str1", type: "Pesas", kind: "strength", start: at("2026-12-15"), min: 45 },
    { id: "run1", type: "Correr", kind: "run", start: at("2026-12-20"), min: 35 },
    { id: "run2", type: "Correr", kind: "run", start: at("2026-12-21"), min: 40 },
  ];
  const log = {
    "2026-12-15": { r: "d1" },
    "2026-12-17": { r: "d2" }, // solo Shift → sí cuenta (~42 min)
  };
  const stats = computeYearStats({ workouts, log, today: "2026-12-21" });
  assert.equal(stats.days.length, 365);
  assert.equal(stats.months.length, 12);
  // Verifica que dic 2025 y dic 2026 no colisionan en el arreglo de 12 meses.
  assert.equal(stats.months[0].ym, "2026-01");
  assert.equal(stats.months[11].ym, "2026-12");

  // Días activos: 26 dic 2025, 15, 17, 18, 20, 21 dic 2026 = 6 días (sin walk1 del 19).
  assert.equal(stats.activeDays, 6);
  const d15 = stats.days.find((d) => d.date === "2026-12-15");
  assert.equal(d15.minutes, 45, "no duplica minutos entre Fitbit y log");
  assert.equal(d15.sessions, 1);

  const d19 = stats.days.find((d) => d.date === "2026-12-19");
  assert.equal(d19.minutes, 0, "caminata cotidiana excluida");

  const d18 = stats.days.find((d) => d.date === "2026-12-18");
  assert.equal(d18.minutes, 60, "senderismo incluido");

  // Racha más larga y actual: 17-18 (2) y 20-21 (2) → 2 días.
  assert.equal(stats.longestStreak.days, 2);
  assert.equal(stats.currentStreak, 2);

  // Semana récord: semana del 2026-12-14 (15:45 + 17:log + 18:60 + 20:35)
  assert.equal(stats.recordWeek.weekStart, "2026-12-14");
  assert.ok(stats.recordWeek.minutes >= 170);

  // Reparto por deporte contiene Fuerza, Correr y Otros (senderismo).
  const labels = stats.bySport.map((s) => s.label);
  assert.ok(labels.includes("Fuerza"));
  assert.ok(labels.includes("Correr"));
  assert.ok(labels.includes("Otros"));
  assert.equal(stats.partialYear, false, "hay datos desde dic 2025");
});

test("computeYearStats: pesas en Shift y fútbol en Fitbit el mismo día cuentan como dos sesiones", () => {
  const workouts = [
    { id: "f1", type: "Fútbol", kind: "sport", start: at("2026-12-14", 20), min: 65 },
    { id: "r1", type: "Correr", kind: "run", start: at("2026-12-16", 7), min: 30 },
  ];
  const log = {
    "2026-12-14": { r: "d1" }, // pesas sin entreno de fuerza en Fitbit → se suma estimado
    "2026-12-16": { r: "d3" }, // carrera ya registrada por Fitbit → no se duplica
  };
  const stats = computeYearStats({ workouts, log, today: "2026-12-21" });
  const d14 = stats.days.find((d) => d.date === "2026-12-14");
  assert.equal(d14.sessions, 2);
  assert.ok(d14.minutes > 65, "suma la duración de la rutina de pesas");
  assert.equal(d14.minutesEstimated, true);
  const d16 = stats.days.find((d) => d.date === "2026-12-16");
  assert.equal(d16.sessions, 1);
  assert.equal(d16.minutes, 30);
  assert.equal(d16.minutesEstimated, false);
  for (const d of stats.days) assert.ok(Number.isFinite(d.minutes), `${d.date} sin NaN`);
});

test("computeYearStats: datos desde septiembre marcan partialYear y titular 'Datos desde sep'", () => {
  const workouts = [
    { id: "s1", type: "Pesas", kind: "strength", start: at("2026-09-05"), min: 45 },
    { id: "s2", type: "Correr", kind: "run", start: at("2026-09-06"), min: 35 },
    { id: "s3", type: "Fútbol", kind: "sport", start: at("2026-09-07"), min: 60 },
    { id: "s4", type: "Pesas", kind: "strength", start: at("2026-10-10"), min: 50 },
    { id: "s5", type: "Correr", kind: "run", start: at("2026-12-20"), min: 40 },
  ];
  const stats = computeYearStats({ workouts, log: {}, today: "2026-12-21" });
  assert.equal(stats.partialYear, true);
  assert.equal(stats.dataSinceMonth, "sep");
  assert.equal(stats.dataSinceLabel, "Datos desde sep");
  assert.equal(stats.longestStreak.days, 3);
  assert.equal(stats.currentStreak, 1, "hoy vacío, ayer activo → racha actual 1");

  const h = yearHeadline(stats);
  assertCleanHeadline(h);
  assert.equal(h.lead, "5 días entrenando.");
  assert.equal(h.facts.some((f) => f.prefix === "Datos desde " && f.value === "sep"), true);
});

test("computeYearStats: dos copias solapadas de la misma carrera cuentan una vez; dos carreras distintas, dos", () => {
  const at = (h, m) => new Date(2026, 10, 25, h, m).toISOString();
  const dup = [
    { id: "a", type: "Correr", kind: "run", start: at(16, 33), min: 25, zones: { light: 0, moderate: 5, vigorous: 11, peak: 9 } },
    { id: "b", type: "Correr", kind: "run", start: at(16, 38), min: 25 },
  ];
  const one = computeYearStats({ workouts: dup, today: "2026-12-21" });
  assert.equal(one.totalMinutes, 25);
  assert.equal(one.days.find((d) => d.date === "2026-11-25").workouts[0].id, "a", "queda la que trae zonas");
  const two = computeYearStats({ workouts: [dup[0], { ...dup[1], start: at(19, 0) }], today: "2026-12-21" });
  assert.equal(two.totalMinutes, 50);
});
