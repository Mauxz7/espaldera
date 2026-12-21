import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSession, formatPace, HR_CURVE_NOTE } from "../src/lib/sessionAnalysis.js";

const at = (date, h = 6) => new Date(`${date}T${String(h).padStart(2, "0")}:30:00`).toISOString();

test("formatPace: formatea min/km y evita 6:60 al redondear", () => {
  assert.equal(formatPace(6), "6:00 min/km");
  assert.equal(formatPace(5.5), "5:30 min/km");
  assert.equal(formatPace(6.999), "7:00 min/km");
  assert.equal(formatPace(0), null);
  assert.equal(formatPace(null), null);
});

test("analyzeSession: entreno completo con zonas, ritmo medio y veredicto verde del Plan 10K", () => {
  const run = {
    id: "run-2026-12-22",
    type: "Correr",
    kind: "run",
    start: at("2026-12-22"),
    min: 32,
    km: 5.0,
    avgHr: 141,
    kcal: 365,
    zones: { light: 4, moderate: 11, vigorous: 14, peak: 3 },
  };
  const a = analyzeSession(run, { workouts: [run], today: "2026-12-22" });
  assert.equal(a.durationMin, 32);
  assert.equal(a.km, 5);
  assert.equal(a.paceLabel, "6:24 min/km");
  assert.equal(a.avgHr, 141);
  assert.equal(a.kcal, 365);
  assert.equal(a.hasZones, true);
  assert.equal(a.zonesTotalMin, 32);
  assert.equal(a.zoneRows.length, 4);
  assert.equal(a.zoneRows[0].key, "light");
  assert.equal(a.zoneRows[3].key, "peak");
  assert.equal(a.honestNote, HR_CURVE_NOTE);
  assert.ok(a.runCoachVerdict);
  assert.equal(a.runCoachVerdict.verdict, "green");
  assert.equal(a.runCoachVerdict.label, "Sube");
  assert.match(a.runCoachVerdict.reason, /141/);
});

test("analyzeSession: síntomas en carrera 10K cambian veredicto a red", () => {
  const run = {
    id: "run-2026-12-23",
    type: "Correr",
    kind: "run",
    start: at("2026-12-23"),
    min: 30,
    avgHr: 138,
    zones: { light: 5, moderate: 20, vigorous: 5, peak: 0 },
  };
  const a = analyzeSession(run, {
    workouts: [run],
    runSymptoms: { "2026-12-23": true },
    today: "2026-12-23",
  });
  assert.equal(a.runCoachVerdict.verdict, "red");
  assert.equal(a.runCoachVerdict.label, "Baja");
  assert.match(a.runCoachVerdict.reason, /mareo/i);
});

test("analyzeSession: entreno de fuerza sin km ni zonas ni veredicto 10K", () => {
  const str = {
    id: "str-1",
    type: "Pesas",
    kind: "strength",
    start: at("2026-12-20"),
    min: 44,
    avgHr: 122,
    kcal: 280,
  };
  const a = analyzeSession(str, { workouts: [str], today: "2026-12-21" });
  assert.equal(a.paceLabel, null);
  assert.equal(a.hasZones, false);
  assert.equal(a.runCoachVerdict, null);
  assert.equal(a.honestNote, HR_CURVE_NOTE);
});

test("analyzeSession: carrera anterior al inicio del Plan 10K no inventa veredicto", () => {
  const oldRun = {
    id: "run-old",
    type: "Correr",
    kind: "run",
    start: at("2026-12-10"),
    min: 30,
    avgHr: 145,
  };
  const a = analyzeSession(oldRun, { workouts: [oldRun], today: "2026-12-21" });
  assert.equal(a.runCoachVerdict, null);
});
