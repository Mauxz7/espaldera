import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classify, parseDuration, parseLine, parseInbox, mergeWorkouts, applyWorkouts, main } from "../scripts/entrenos.mjs";

test("classify reconoce los tipos en español, inglés y por exerciseType en las 8 categorías", () => {
  assert.equal(classify("Correr"), "run");
  assert.equal(classify("Running"), "run");
  assert.equal(classify("Ciclismo en interiores"), "bike");
  assert.equal(classify("Caminar"), "walk");
  assert.equal(classify("Senderismo"), "walk");
  assert.equal(classify("Entrenamiento de fuerza tradicional"), "strength");
  assert.equal(classify("HIIT"), "cardio");
  assert.equal(classify("Intervalos"), "cardio");
  assert.equal(classify("Fútbol"), "sport");
  assert.equal(classify("Pádel", "OTHER"), "sport");
  assert.equal(classify("Natación", "SWIMMING"), "cardio");
  assert.equal(classify("Remo", "ROWING_MACHINE"), "cardio");
  assert.equal(classify("Elíptica", "ELLIPTICAL"), "cardio");
  assert.equal(classify("Yoga", "YOGA"), "mobility");
  assert.equal(classify("Pilates", "PILATES"), "mobility");
  assert.equal(classify("Estiramientos", "STRETCHING"), "mobility");
  assert.equal(classify("Cross country skiing", "CROSS_COUNTRY_SKIING"), "cardio");
  assert.equal(classify("Crossfit", "CROSSFIT"), "strength");
  assert.equal(classify("Circuito", "CIRCUIT_TRAINING"), "strength");
  assert.equal(classify("Bootcamp", "BOOTCAMP"), "strength");
  assert.equal(classify("Máquinas", "WEIGHT_MACHINES"), "strength");
  assert.equal(classify("Actividad general", "WORKOUT"), "other");
});

test("parseDuration entiende minutos, horas, h:mm:ss, segundos y cae a fin − inicio", () => {
  assert.equal(parseDuration("32 min"), 32);
  assert.equal(parseDuration("1 h 5 min"), 65);
  assert.equal(parseDuration("0:45:30"), 46);
  assert.equal(parseDuration("2700"), 45);
  assert.equal(parseDuration("40"), 40);
  assert.equal(parseDuration("", "2026-11-12T06:40:00-06:00", "2026-11-12T07:12:00-06:00"), 32);
});

test("parseLine arma el entreno y descarta líneas inválidas", () => {
  const w = parseLine("Correr | 2026-11-12T06:40:00-06:00 | 2026-11-12T07:12:00-06:00 | 32 min");
  assert.deepEqual(w, {
    id: "2026-11-12T12:40-run",
    type: "Correr",
    kind: "run",
    start: "2026-11-12T12:40:00.000Z",
    end: "2026-11-12T13:12:00.000Z",
    min: 32,
  });
  assert.equal(parseLine("espaldera-entrenos v1"), null);
  assert.equal(parseLine("Correr | ayer"), null);
  assert.equal(parseInbox("encabezado\n\nCorrer | 2026-11-12T06:40:00-06:00 | | 30 min\r\nCaminar | 2026-11-11T18:00:00-06:00 | 2026-11-11T18:40:00-06:00 |").length, 2);
});

test("mergeWorkouts no duplica, ordena del más reciente y descarta lo muy viejo", () => {
  const a = parseLine("Correr | 2026-11-12T06:40:00-06:00 | | 32 min");
  const b = parseLine("Caminar | 2026-11-10T18:00:00-06:00 | | 40 min");
  const old = parseLine("Caminar | 2024-01-01T18:00:00-06:00 | | 40 min");
  const first = mergeWorkouts([], [b, a, old], new Date("2026-11-12T20:00:00Z"));
  assert.equal(first.added, 3);
  assert.deepEqual(first.list.map((w) => w.kind), ["run", "walk"]);
  const again = mergeWorkouts(first.list, [a], new Date("2026-11-12T20:00:00Z"));
  assert.equal(again.added, 0);
  assert.equal(again.list.length, 2);
});

test("mergeWorkouts deduplica entrenos de Google por start.slice(0, 16) cuando cambia kind y limpia noHr si llega pulso", () => {
  const now = new Date("2026-11-12T20:00:00Z");
  const current = [
    {
      id: "2026-11-10T18:00-other",
      type: "Fútbol",
      kind: "other",
      start: "2026-11-10T18:00:15.000Z",
      min: 60,
      source: "google",
      noHr: true,
    },
    {
      id: "2026-11-11T07:00-strength",
      type: "HIIT",
      kind: "strength",
      start: "2026-11-11T07:00:00.000Z",
      min: 30,
      source: "google",
    },
  ];
  const incoming = [
    {
      id: "2026-11-10T18:00-sport",
      type: "Fútbol",
      kind: "sport",
      exerciseType: "SOCCER",
      start: "2026-11-10T18:00:15.000Z",
      min: 60,
      source: "google",
      avgHr: 152,
      zones: { light: 10, moderate: 20, vigorous: 25, peak: 5 },
    },
    {
      id: "2026-11-11T07:00-cardio",
      type: "HIIT",
      kind: "cardio",
      exerciseType: "HIIT",
      start: "2026-11-11T07:00:00.000Z",
      min: 30,
      source: "google",
      noHr: true,
    },
  ];

  const merged = mergeWorkouts(current, incoming, now);
  assert.equal(merged.added, 0);
  assert.equal(merged.list.length, 2);
  const hiit = merged.list.find((w) => w.exerciseType === "HIIT");
  const soccer = merged.list.find((w) => w.exerciseType === "SOCCER");
  assert.equal(hiit.id, "2026-11-11T07:00-cardio");
  assert.equal(hiit.kind, "cardio");
  assert.equal(soccer.id, "2026-11-10T18:00-sport");
  assert.equal(soccer.kind, "sport");
  assert.equal(soccer.avgHr, 152);
  assert.equal("noHr" in soccer, false);
});

test("main fusiona la bandeja en data.json sin tocar otras claves y la vacía", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "espaldera-salud-"));
  fs.mkdirSync(path.join(root, "health", "inbox"), { recursive: true });
  fs.writeFileSync(path.join(root, "data.json"), JSON.stringify({ habits: { v: { x: 1 }, at: 5 } }));
  fs.writeFileSync(path.join(root, "health", "inbox", "a.txt"), "Correr | 2026-11-12T06:40:00-06:00 | | 32 min\n");
  fs.writeFileSync(path.join(root, "health", "inbox", "b.txt"), "Correr | 2026-11-12T06:40:00-06:00 | | 32 min\nCaminar | 2026-11-11T18:00:00-06:00 | | 40 min\n");
  const now = new Date("2026-11-12T20:00:00Z");
  const res = main({ root, now });
  assert.deepEqual([res.files, res.added, res.total], [2, 2, 2]);
  const data = JSON.parse(fs.readFileSync(path.join(root, "data.json"), "utf8"));
  assert.deepEqual(data.habits, { v: { x: 1 }, at: 5 });
  assert.equal(data.workouts.at, now.getTime());
  assert.equal(data.workouts.v.length, 2);
  assert.deepEqual(fs.readdirSync(path.join(root, "health", "inbox")), []);
});

test("main repone la clave workouts si un dispositivo viejo la borró de data.json", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "espaldera-salud-"));
  fs.mkdirSync(path.join(root, "health", "inbox"), { recursive: true });
  const w = parseLine("Correr | 2026-11-12T06:40:00-06:00 | | 32 min");
  fs.writeFileSync(path.join(root, "health", "workouts.json"), JSON.stringify([w]));
  fs.writeFileSync(path.join(root, "data.json"), JSON.stringify({ habits: { v: {}, at: 1 } }));
  const res = main({ root, now: new Date("2026-11-13T20:00:00Z") });
  assert.equal(res.repaired, true);
  const data = JSON.parse(fs.readFileSync(path.join(root, "data.json"), "utf8"));
  assert.equal(data.workouts.v.length, 1);
  // Sin cambios: no se reescribe data.json.
  const before = fs.statSync(path.join(root, "data.json")).mtimeMs;
  assert.equal(main({ root, now: new Date("2026-11-13T21:00:00Z") }).repaired, false);
  assert.equal(fs.statSync(path.join(root, "data.json")).mtimeMs, before);
});

test("applyWorkouts escribe data.json cuando un entreno ya conocido llega con pulso y zonas", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "espaldera-salud-"));
  const now = new Date("2026-11-22T12:00:00Z");
  const base = { id: "2026-11-21T19:05-strength", type: "Pesas", kind: "strength", start: "2026-11-21T19:05:27.000Z", end: null, min: 42, source: "google" };
  fs.writeFileSync(path.join(root, "data.json"), JSON.stringify({ workouts: { v: [base], at: 1 } }));
  const r = applyWorkouts({ root, incoming: [{ ...base, avgHr: 142, zones: { light: 4, moderate: 9, vigorous: 29, peak: 0 } }], now });
  assert.equal(r.added, 0);
  const data = JSON.parse(fs.readFileSync(path.join(root, "data.json"), "utf8"));
  assert.equal(data.workouts.v[0].avgHr, 142);
  assert.equal(data.workouts.v[0].zones.vigorous, 29);
  assert.equal(data.workouts.at, now.getTime());
});
