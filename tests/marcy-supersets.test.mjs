import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EQ, ROUTINES, routineById, variantsFor } from "../src/data/program.js";
import { EXERCISE_LIBRARY, SUBS } from "../src/data/subs.js";
import { resolveVariantId, getActiveRoutine, exerciseAliasIds } from "../src/lib/routines.js";
import { getLastExerciseLog, parseLoad, parsePlateCount } from "../src/lib/setLog.js";
import { suggestProgression } from "../src/lib/progression.js";
import {
  supersetGroupKey,
  groupExercisesBySuperset,
  nextSupersetStep,
  seriesVolume,
  buildWorkoutSummary,
} from "../src/lib/workout.js";
import {
  buildExerciseCatalog,
  filterExerciseCatalog,
  normalizeFreeSupersets,
  toggleFreeSuperset,
  removeExerciseFromFreeSession,
  moveExerciseInFreeSession,
} from "../src/lib/freeWorkout.js";
import { muscleGroups, routineMuscles } from "../src/lib/metrics.js";
import { computeStrengthProgression } from "../src/lib/insights.js";
import { computeStrain } from "../src/lib/bevel.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("programa 2027 activo en d1, d2, d4; Torre Marcy sigue en low; d3 y variantes previas intactas para el historial", () => {
  for (const rid of ["d1", "d2", "d4"]) {
    assert.equal(resolveVariantId(rid, {}), "p27");
    assert.equal(resolveVariantId(rid, { [rid]: "marcy" }), "p27", "la variante anterior guardada ya no se elige");
    assert.equal(getActiveRoutine(rid, {}).variantId, "p27");
  }
  assert.equal(resolveVariantId("low", {}), "marcy");
  assert.equal(resolveVariantId("d3", {}), null);
  assert.equal(routineById("d3").exercises.length, 6);

  assert.deepEqual(variantsFor("d1").map((v) => v.id), ["p27"]);
  assert.deepEqual(variantsFor("d2").map((v) => v.id), ["p27"]);
  assert.deepEqual(variantsFor("d4").map((v) => v.id), ["p27"]);
  assert.deepEqual(variantsFor("low").map((v) => v.id), ["marcy", "base", "trx_upper"]);

  // Cero colisión de IDs entre D4 Torre Marcy (d4mc*) y D4 Express (d4m*)
  const d4MarcyIds = new Set(routineById("d4", 1, "marcy").exercises.map((e) => e.id));
  const d4ExpressIds = new Set(routineById("d4", 1, "express").exercises.map((e) => e.id));
  for (const id of d4MarcyIds) {
    assert.ok(id.startsWith("d4mc"), `ID inesperado en d4 marcy: ${id}`);
    assert.ok(!d4ExpressIds.has(id), `colisión de ID ${id}`);
  }
});

test("catálogo de Torre Marcy y SUBS cumplen restricciones de hardware y 0 saltos", () => {
  const forbidden = new RegExp(["pre", "dic", "ador"].join(""), "i");
  for (const rel of ["src/data/program.js", "src/data/subs.js"]) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(forbidden.test(content), false, `${rel} no debe mencionar accesorio inexistente`);
  }

  const mcLib = EXERCISE_LIBRARY.filter((x) => x.id.startsWith("lib_mc_"));
  assert.equal(mcLib.length, 17);
  for (const ex of mcLib) {
    assert.equal(ex.loadUnit, "lb");
    assert.equal(ex.maxLoadKg, 68.04);
    assert.equal(ex.stepLb, 10);
    assert.equal(ex.plateLb, 10);
  }

  for (const key of ["marcy_press", "marcy_high", "marcy_ab", "marcy_low", "marcy_leg"]) {
    assert.ok(EQ[key]);
  }

  // Todos los ejercicios Torre Marcy de las 4 rutinas tienen alternativas en SUBS
  for (const rid of ["d1", "d2", "d4", "low"]) {
    const r = routineById(rid, 1, "marcy");
    for (const ex of r.exercises) {
      assert.ok(Array.isArray(SUBS[ex.id]) && SUBS[ex.id].length >= 2, `faltan SUBS para ${ex.id}`);
    }
  }
  assert.equal(SUBS.d2mc4[0].id, "lib_wallsit");
  assert.ok(SUBS.d2mc7.some((s) => s.id === "lib_mc_glute_kick"));
  assert.ok(SUBS.d4mc7.some((s) => s.id === "lib_mc_ab_crunch"));
  assert.ok(SUBS.d1a1.some((s) => s.id === "lib_mc_lat_pulldown"));
});

test("getLastExerciseLog con aliasIds y exerciseAliasIds comparten cargas entre rutinas y biblioteca sin mezclar unilaterales", () => {
  const d1 = routineById("d1", 1, "marcy");
  const pulldownD1 = d1.exercises.find((e) => e.id === "d1mc1");
  const aliases = exerciseAliasIds(pulldownD1);
  assert.ok(aliases.includes("lib_mc_lat_pulldown"));
  assert.ok(aliases.includes("d4mc3"));
  assert.ok(aliases.includes("lowmc1"));
  assert.ok(!aliases.includes("lib_mc_pulldown_1arm"), "unilateralId no debe mezclarse en aliases bilaterales");

  const setLog = {
    "2026-12-01": {
      d1: {
        d1mc1: [
          { reps: 10, load: "90 lb" },
          { reps: 10, load: "90 lb" },
        ],
      },
    },
  };

  // Desde d4mc3 o lowmc1 o libre (lib_mc_lat_pulldown) recupera inmediatamente los 90 lb del d1
  const fromD4 = getLastExerciseLog(setLog, "d4mc3", "2026-12-08", "d4", exerciseAliasIds("d4mc3"));
  assert.ok(fromD4);
  assert.equal(fromD4.date, "2026-12-01");
  assert.equal(fromD4.load, "90 lb");

  const fromLow = getLastExerciseLog(setLog, "lowmc1", "2026-12-08", "low", exerciseAliasIds("lowmc1"));
  assert.equal(fromLow.load, "90 lb");

  const fromFree = getLastExerciseLog(setLog, "lib_mc_lat_pulldown", "2026-12-08", "free", exerciseAliasIds("lib_mc_lat_pulldown"));
  assert.equal(fromFree.load, "90 lb");

  // Sin aliasIds conserva el comportamiento posicional previo
  assert.equal(getLastExerciseLog(setLog, "d4mc3", "2026-12-08", "d4"), null);
});

test("parseLoad soporta lb, placas P8/p10/8 placas, defaultUnit lb y kilos explícitos", () => {
  assert.equal(parsePlateCount("P8"), 8);
  assert.equal(parsePlateCount("p10"), 10);
  assert.equal(parsePlateCount("P 15"), 15);
  assert.equal(parsePlateCount("8 placas"), 8);
  assert.equal(parsePlateCount("40 kg"), null);

  assert.equal(parseLoad("90 lb"), 40.8);
  assert.equal(parseLoad("P8"), 36.3);
  assert.equal(parseLoad("p10"), 45.4);
  assert.equal(parseLoad("8 placas"), 36.3);
  assert.equal(parseLoad("40 kg"), 40);
  assert.equal(parseLoad("90", { defaultUnit: "lb" }), 40.8);
  assert.equal(parseLoad(90, { defaultUnit: "lb" }), 40.8);
  assert.equal(parseLoad("40 kg", { defaultUnit: "lb" }), 40);

  assert.equal(
    seriesVolume([{ reps: 10, load: "P8" }, { reps: 10, load: "80" }], { defaultUnit: "lb", plateLb: 10 }),
    726,
  );
});

test("suggestProgression en Torre Marcy (150 lb) sube de 10 en 10 lb / placas y aplica escalera 3 niveles en el tope", () => {
  const pulldownMeta = routineById("d1", 1, "marcy").exercises.find((e) => e.id === "d1mc1");
  const pressMeta = routineById("d1", 1, "marcy").exercises.find((e) => e.id === "d1mc2"); // sin unilateralId

  // Bajo el tope con lb -> +10 lb
  const underLb = suggestProgression(
    Array(4).fill({ reps: 10, load: "90 lb" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(underLb.type, "load");
  assert.match(underLb.text, /100 lb/);
  assert.match(underLb.text, /\+10 lb/);

  // Cerca del tope (140 lb) -> sube a 150 lb sin pasar jamás de 150
  const nearTop = suggestProgression(
    Array(4).fill({ reps: 10, load: "145 lb" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(nearTop.type, "load");
  assert.equal(nearTop.nextLoad, "150 lb");

  // Bajo el tope con placas (P8) -> P9 (+1 placa)
  const underPlate = suggestProgression(
    Array(4).fill({ reps: 10, load: "P8" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(underPlate.type, "load");
  assert.equal(underPlate.nextLoad, "P9");
  assert.match(underPlate.text, /\+1 placa/);

  // Tope 150 lb Nivel 1 (minRepsDone < 15) -> apunta hasta 15 reps limpias
  const level1 = suggestProgression(
    Array(4).fill({ reps: 10, load: "150 lb" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(level1.type, "reps");
  assert.equal(level1.targetReps, 11);
  assert.match(level1.text, /Tope de 150 lb/);
  assert.doesNotMatch(level1.text, /160 lb/);

  // Tope 150 lb Nivel 2 (minRepsDone === 15) -> tempo 3 s / pausa 1 s
  const level2 = suggestProgression(
    Array(4).fill({ reps: 15, load: "P15" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(level2.type, "tempo");
  assert.equal(level2.action, "tempo");
  assert.match(level2.text, /3 s.*1 s/);

  // Tope 150 lb Nivel 3 (minRepsDone >= 16 con unilateralId) -> swap a unilateral
  const level3 = suggestProgression(
    Array(4).fill({ reps: 16, load: "150 lb" }),
    "8–10",
    4,
    pulldownMeta,
  );
  assert.equal(level3.type, "swap");
  assert.equal(level3.action, "swap");
  assert.equal(level3.swapId, "lib_mc_pulldown_1arm");

  // Sin unilateralId, con ≥ 16 reps permanece en Nivel 2 (tempo)
  const noUniAt16 = suggestProgression(
    Array(4).fill({ reps: 16, load: "150 lb" }),
    "8–10",
    4,
    pressMeta,
  );
  assert.equal(noUniAt16.type, "tempo");
});

test("supersetGroupKey, groupExercisesBySuperset y nextSupersetStep alternan A1 ↔ A2 por rondas", () => {
  assert.equal(supersetGroupKey("A1"), "A");
  assert.equal(supersetGroupKey("B2"), "B");
  assert.equal(supersetGroupKey("A"), null);
  assert.equal(supersetGroupKey("D"), null);
  assert.equal(supersetGroupKey(null), null);
  assert.equal(supersetGroupKey(""), null);

  const items = [
    { ex: { id: "a1", block: "A1" }, n: 3, done: [true, false, false], skipped: false },
    { ex: { id: "a2", block: "A2" }, n: 3, done: [false, false, false], skipped: false },
    { ex: { id: "d", block: "D" }, n: 2, done: [false, false], skipped: false },
  ];

  const grouped = groupExercisesBySuperset(items);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, "superset");
  assert.equal(grouped[0].key, "A");
  assert.equal(grouped[0].roundDone, 0);
  assert.equal(grouped[0].roundTotal, 3);
  assert.equal(grouped[1].kind, "single");

  // Al completar A1 serie 0 -> pasa a A2 serie 0
  assert.deepEqual(nextSupersetStep(items, 0, 0), { index: 1, setIndex: 0 });

  // Al completar A2 serie 0 -> pasa a A1 ronda 2 (índice 0, serie 1)
  const afterA2R1 = [
    items[0],
    { ...items[1], done: [true, false, false] },
    items[2],
  ];
  assert.deepEqual(nextSupersetStep(afterA2R1, 1, 0), { index: 0, setIndex: 1 });

  // Al terminar todo el superset A -> pasa al siguiente bloque D (índice 2)
  const afterSuperset = [
    { ...items[0], done: [true, true, true] },
    { ...items[1], done: [true, true, true] },
    items[2],
  ];
  assert.deepEqual(nextSupersetStep(afterSuperset, 1, 2), { index: 2, setIndex: 0 });

  // Si su pareja está saltada, groupExercisesBySuperset no pinta cabecera de superset
  const withSkip = [items[0], { ...items[1], skipped: true }, items[2]];
  const groupedSkip = groupExercisesBySuperset(withSkip);
  assert.ok(groupedSkip.every((g) => g.kind === "single"));
});

test("freeWorkout supersets: normalizeFreeSupersets, toggleFreeSuperset, limpieza al borrar y filtro por Marcy", () => {
  const date = "2026-12-14";
  let fs = { [date]: { exIds: ["lib_mc_lat_pulldown", "lib_db_ohp_1", "lib_mc_ab_crunch"] } };

  fs = toggleFreeSuperset(fs, { date, exIdA: "lib_mc_lat_pulldown", exIdB: "lib_db_ohp_1" });
  assert.deepEqual(fs[date].supersets, [["lib_mc_lat_pulldown", "lib_db_ohp_1"]]);

  // Al mover un ejercicio, conserva y normaliza el orden del par
  fs = moveExerciseInFreeSession(fs, { date, exId: "lib_db_ohp_1", direction: "up" });
  assert.deepEqual(fs[date].exIds, ["lib_db_ohp_1", "lib_mc_lat_pulldown", "lib_mc_ab_crunch"]);
  assert.deepEqual(fs[date].supersets, [["lib_db_ohp_1", "lib_mc_lat_pulldown"]]);

  // Al quitar uno de los dos del superset, limpia automáticamente el par
  fs = removeExerciseFromFreeSession(fs, { date, exId: "lib_db_ohp_1" });
  assert.equal(fs[date].supersets, undefined);
  assert.deepEqual(normalizeFreeSupersets([["x", "y"], ["lib_mc_lat_pulldown", "lib_mc_lat_pulldown"]], fs[date].exIds), []);

  // Búsqueda en picker encuentra equipos Marcy
  const catalog = buildExerciseCatalog([]);
  const marcyResults = filterExerciseCatalog(catalog, { query: "marcy" });
  assert.ok(marcyResults.length >= 15);
  assert.ok(filterExerciseCatalog(catalog, { query: "jalon" }).some((e) => e.id === "lib_mc_lat_pulldown"));
  assert.ok(filterExerciseCatalog(catalog, { query: "extension" }).some((e) => e.id === "lib_mc_leg_ext"));
});

test("coherencia transversal: metrics, bevel, workoutSummary e insights soportan d*mc*, lib_mc_* y cargas lb/placas", () => {
  const d = "2026-12-10";
  const setLog = {
    [d]: {
      d1: {
        d1mc1: Array(4).fill({ reps: 10, load: "P8" }),
        d1mc2: Array(4).fill({ reps: 10, load: "90 lb" }),
      },
    },
  };
  const { groups } = muscleGroups(setLog, d);
  assert.ok(groups.find((g) => g.group === "lats").trained);
  assert.ok(groups.find((g) => g.group === "chest").trained);
  assert.ok(routineMuscles("d1", "marcy").chest > 0.5);

  const summary = buildWorkoutSummary({
    exercises: [
      { id: "d1mc1", name: "Jalón", reps: "8–10", sets: 4, loadUnit: "lb", plateLb: 10 },
      { id: "d1mc2", name: "Press", reps: "8–10", sets: 4, loadUnit: "lb", plateLb: 10 },
    ],
    setLog,
    date: d,
    routineId: "d1",
  });
  assert.ok(summary.volume > 3000);

  const prog = computeStrengthProgression({ setLog }, { today: d, exerciseId: "d1mc1" });
  assert.equal(prog.length, 1);
  assert.equal(prog[0].maxKg, 36.3);
  assert.equal(prog[0].nextTarget.type, "load");

  const strain = computeStrain({ setLogDay: setLog[d], blockWeek: 1 });
  assert.ok(strain.muscularLoad > 0);
});
