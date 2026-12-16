import test from "node:test";
import assert from "node:assert/strict";
import { ROUTINES, effSets, routineById } from "../src/data/program.js";
import {
  isWarmupSet,
  workingSeries,
  splitSeries,
  joinSeries,
  suggestWarmupLoad,
  getPreviousSet,
  getLastExerciseLog,
  recordSet,
  recordWarmupSet,
  removeSet,
  removeWarmupSet,
  updateExerciseLoad,
} from "../src/lib/setLog.js";
import {
  computeRoutineProgress,
  exerciseAliasIds,
  getRoutineExtrasForDay,
  getExtraSetsCount,
  effectiveExerciseSets,
  addExercisesToRoutineDay,
  removeExerciseFromRoutineDay,
  addExtraSetToExercise,
  removeExtraSetFromExercise,
  resolveRoutineExtraExercise,
  resolveRoutineExercises,
  noteAliasGroup,
  canonicalNoteKey,
  getExerciseNote,
  setExerciseNote,
} from "../src/lib/routines.js";
import {
  seriesVolume,
  exerciseRecord,
  buildWorkoutSummary,
} from "../src/lib/workout.js";
import { suggestProgression } from "../src/lib/progression.js";
import { muscleGroups, hasFreeWorkout } from "../src/lib/metrics.js";
import { computeStrain } from "../src/lib/bevel.js";
import { weekProgress } from "../src/lib/home.js";
import { weekVotes } from "../src/lib/identity.js";
import { computeStreak } from "../src/lib/planner.js";
import { buildFreeWorkoutSummary, getLastFreeExerciseLog, setFreeExerciseSeries } from "../src/lib/freeWorkout.js";
import { unpackDataJson, computeStrengthProgression, buildCoachDigest, getDayDetail } from "../src/lib/insights.js";
import { createShiftRegistry } from "../mcp/tools.mjs";

test("añadir y quitar ejercicios del día en d1, d2, d3, d4 y low sin mutar la plantilla", () => {
  const beforeCounts = Object.fromEntries(ROUTINES.map((r) => [r.id, r.exercises.length]));
  const date = "2026-12-16";
  const custom = [
    { id: "cus_curl_z", name: "Curl con barra Z", primaryGroup: "biceps", secondaryGroups: [] },
  ];

  let extras = {};
  for (const rid of ["d1", "d2", "d3", "d4", "low"]) {
    const base = routineById(rid, 1, "marcy").exercises;
    const baseIds = base.map((e) => e.id);
    extras = addExercisesToRoutineDay(extras, {
      date,
      rid,
      exIds: ["lib_db_hammer", "cus_curl_z", "lib_db_hammer"],
      excludeIds: baseIds,
    });
    const resolved = resolveRoutineExercises(base, { routineExtras: extras, date, rid, customExercises: custom });
    assert.equal(resolved.length, base.length + 2);
    const addedHammer = resolved[base.length];
    const addedCustom = resolved[base.length + 1];
    assert.equal(addedHammer.addedToday, true);
    assert.equal(addedHammer.block, "+1");
    assert.equal(addedHammer.sets, 3);
    assert.equal(addedCustom.name, "Curl con barra Z");
    assert.equal(addedCustom.block, "+2");
    assert.equal(addedCustom.custom, true);

    // Otro día no altera la plantilla ni arrastra el ejercicio añadido
    const otherDay = resolveRoutineExercises(base, { routineExtras: extras, date: "2026-12-17", rid, customExercises: custom });
    assert.equal(otherDay.length, base.length);
  }

  // No mutó ROUTINES
  for (const r of ROUTINES) {
    assert.equal(r.exercises.length, beforeCounts[r.id]);
  }

  // Quitar un ejercicio añadido limpia el día y sus series extra
  extras = addExtraSetToExercise(extras, { date, rid: "d1", exId: "lib_db_hammer" });
  assert.equal(getExtraSetsCount(extras, date, "d1", "lib_db_hammer"), 1);
  extras = removeExerciseFromRoutineDay(extras, { date, rid: "d1", exId: "lib_db_hammer" });
  assert.deepEqual(getRoutineExtrasForDay(extras, date, "d1").added, ["cus_curl_z"]);
  assert.equal(getExtraSetsCount(extras, date, "d1", "lib_db_hammer"), 0);

  // Poda a 90 días
  let many = {};
  for (let i = 1; i <= 95; i++) {
    many = addExercisesToRoutineDay(many, { date: `2026-01-${String(i).padStart(2, "0")}`, rid: "d1", exIds: ["lib_db_hammer"] });
  }
  assert.equal(Object.keys(many).length, 90);
});

test("series extra actualizan effectiveExerciseSets, computeRoutineProgress y buildWorkoutSummary sin romper effSets", () => {
  const date = "2026-12-16";
  const d1 = routineById("d1", 1, "marcy");
  const pulldown = d1.exercises[0]; // sets: 4
  const added = resolveRoutineExtraExercise("lib_db_hammer", [], 0); // sets: 3

  // Semana de descarga (week 4) reduce plantilla pero effSets sigue intacto y fixedSets mantiene 3 en añadidos
  assert.equal(effSets(pulldown, 1), 4);
  assert.equal(effSets(pulldown, 4), 3);
  assert.equal(effSets(added, 4), 3);

  let extras = addExercisesToRoutineDay({}, { date, rid: "d1", exIds: ["lib_db_hammer"] });
  extras = addExtraSetToExercise(extras, { date, rid: "d1", exId: pulldown.id });
  extras = addExtraSetToExercise(extras, { date, rid: "d1", exId: added.id });

  const dayExtraSets = getRoutineExtrasForDay(extras, date, "d1").extraSets;
  assert.equal(effectiveExerciseSets(pulldown, 1, dayExtraSets), 5);
  assert.equal(effectiveExerciseSets(added, 1, dayExtraSets), 4);

  const exercises = [pulldown, added];
  let setLog = {};
  for (let i = 0; i < 5; i++) {
    setLog = recordSet({ setLog, date, routineId: "d1", exerciseId: pulldown.id, setIndex: i, reps: 10, load: "90 lb" });
  }
  for (let i = 0; i < 4; i++) {
    setLog = recordSet({ setLog, date, routineId: "d1", exerciseId: added.id, setIndex: i, reps: 12, load: "10 kg" });
  }

  const prog = computeRoutineProgress(exercises, {
    daySetLog: setLog[date].d1,
    dayExtraSets,
    week: 1,
  });
  assert.equal(prog.done, 9);
  assert.equal(prog.total, 9);
  assert.equal(prog.progress, 1);

  const summary = buildWorkoutSummary({
    exercises: exercises.map((ex) => ({
      id: ex.id,
      name: ex.name,
      reps: ex.reps,
      sets: effectiveExerciseSets(ex, 1, dayExtraSets),
      loadUnit: ex.loadUnit,
      plateLb: ex.plateLb,
    })),
    setLog,
    date,
    routineId: "d1",
  });
  assert.equal(summary.setsDone, 9);
  assert.equal(summary.setsTotal, 9);
  assert.equal(summary.complete, true);
  assert.ok(summary.volume > 2000);

  // Quitar serie extra decrece y elimina clave al llegar a 0
  extras = removeExtraSetFromExercise(extras, { date, rid: "d1", exId: pulldown.id });
  assert.equal(getExtraSetsCount(extras, date, "d1", pulldown.id), 0);
  assert.equal(extras[date].d1.extraSets.pulldown, undefined);
});

test("calentamiento (warmup: true) es retrocompatible y queda excluido de volumen, progresión, récords, fatiga, Strain y cobertura", () => {
  // Series viejas sin flag warmup = series de trabajo
  const legacySeries = [{ reps: 8, load: "40 kg" }, { reps: 8, load: "40 kg" }];
  assert.equal(isWarmupSet(legacySeries[0]), false);
  assert.equal(workingSeries(legacySeries).length, 2);
  assert.deepEqual(splitSeries(legacySeries), { working: legacySeries, warmups: [] });
  assert.ok(suggestWarmupLoad("90 lb", { loadUnit: "lb", stepLb: 10 }) === "40 lb" || suggestWarmupLoad("90 lb", { loadUnit: "lb", stepLb: 10 }) === "50 lb");
  assert.equal(suggestWarmupLoad("P8", { loadUnit: "lb" }), "P4");
  assert.equal(suggestWarmupLoad("40 kg"), "20 kg");

  const dPrev = "2026-12-01";
  const dToday = "2026-12-08";

  let setLog = {};
  // Sesión previa: 2 warmups pesados a propósito + 2 series de trabajo reales de 8 reps con 40 kg
  setLog = recordSet({ setLog, date: dPrev, routineId: "d1", exerciseId: "d1b1", setIndex: 0, reps: 8, load: "40 kg" });
  setLog = recordSet({ setLog, date: dPrev, routineId: "d1", exerciseId: "d1b1", setIndex: 1, reps: 8, load: "40 kg" });
  setLog = recordWarmupSet({ setLog, date: dPrev, routineId: "d1", exerciseId: "d1b1", reps: 10, load: "20 kg" });
  setLog = recordWarmupSet({ setLog, date: dPrev, routineId: "d1", exerciseId: "d1b1", reps: 3, load: "80 kg" }); // warmup anómalo que NO debe contar como récord ni carga

  // Hoy: 1 warmup + 2 series de trabajo de 9 reps con 40 kg (debe ser récord de reps: 8 -> 9, NO inferior a 80 kg del warmup previo)
  setLog = recordWarmupSet({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", reps: 12, load: "20 kg" });
  setLog = recordSet({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", setIndex: 0, reps: 9, load: "40 kg" });
  setLog = recordSet({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", setIndex: 1, reps: 9, load: "40 kg" });

  // updateExerciseLoad no pisa la carga del calentamiento
  setLog = updateExerciseLoad({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", load: "42.5 kg" });
  const { working: todayWork, warmups: todayWarmups } = splitSeries(setLog[dToday].d1.d1b1);
  assert.equal(todayWarmups.length, 1);
  assert.equal(todayWarmups[0].load, "20 kg");
  assert.equal(todayWork[0].load, "42.5 kg");

  // Revertimos a 40 kg para probar récord de reps
  setLog = updateExerciseLoad({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", load: "40 kg" });
  const rawToday = setLog[dToday].d1.d1b1;
  const rawPrev = setLog[dPrev].d1.d1b1;

  // 1. Volumen excluye warmup (solo 2×9×40 = 720, no +240 del warmup)
  assert.equal(seriesVolume(rawToday), 720);

  // 2. getLastExerciseLog y getPreviousSet ignoran warmups
  assert.equal(getPreviousSet([{ reps: 10, load: "20 kg", warmup: true }], 1), null);
  const lastLog = getLastExerciseLog(setLog, "d1b1", dToday, "d1");
  assert.equal(lastLog.load, "40 kg");
  assert.equal(lastLog.repsSummary, "8, 8 reps");

  // 3. exerciseRecord ignora warmup (no toma 80 kg del warmup previo ni el warmup de hoy)
  const rec = exerciseRecord(rawToday, rawPrev);
  assert.equal(rec.type, "reps");
  assert.equal(rec.from, 8);
  assert.equal(rec.to, 9);

  // 4. suggestProgression ignora warmups
  const d1b1 = routineById("d1", 1, "base").exercises.find((e) => e.id === "d1b1");
  const prog = suggestProgression(rawPrev, "8–10", 2, d1b1);
  assert.equal(prog.type, "reps");
  assert.equal(prog.targetReps, 9);
  assert.equal(prog.load, "40 kg");

  // Si solo hubo warmups en una fecha previa, getLastExerciseLog y suggestProgression no la usan como sesión de trabajo
  const onlyWarmupSetLog = {
    "2026-12-01": { d1: { d1b1: [{ reps: 10, load: "20 kg", warmup: true }] } },
  };
  assert.equal(getLastExerciseLog(onlyWarmupSetLog, "d1b1", "2026-12-08", "d1"), null);
  assert.equal(suggestProgression([{ reps: 10, load: "20 kg", warmup: true }], "8–10", 3), null);

  // 5. computeRoutineProgress y buildWorkoutSummary excluyen warmups
  const rProg = computeRoutineProgress([{ id: "d1b1", sets: 3 }], { daySetLog: setLog[dToday].d1, week: 1 });
  assert.equal(rProg.done, 2);
  assert.equal(rProg.total, 3);

  const wSum = buildWorkoutSummary({
    exercises: [{ id: "d1b1", name: "Remo inclinado con barra", reps: "8–10", sets: 3 }],
    setLog,
    date: dToday,
    routineId: "d1",
  });
  assert.equal(wSum.setsDone, 2);
  assert.equal(wSum.volume, 720);
  assert.equal(wSum.records.length, 1);

  // 6. Fatiga muscular (metrics.js) y Strain (bevel.js) excluyen warmups
  const { groups: withWarmup } = muscleGroups(onlyWarmupSetLog, "2026-12-02");
  assert.equal(withWarmup.every((g) => g.pct === 100 && g.sets === 0 && !g.trained), true);

  const strainOnlyWarmup = computeStrain({ setLogDay: onlyWarmupSetLog["2026-12-01"], blockWeek: 1 });
  assert.equal(strainOnlyWarmup.setsCount, 0);
  assert.equal(strainOnlyWarmup.muscularLoad, 0);

  // 7. Cobertura semanal (hasFreeWorkout, weekProgress, weekVotes, computeStreak) excluye días con solo calentamiento libre
  const freeWarmupOnly = {
    "2026-12-16": { free: { lib_db_hammer: [{ reps: 12, load: "5 kg", warmup: true }] } },
  };
  assert.equal(hasFreeWorkout(freeWarmupOnly, "2026-12-16"), false);
  const wp = weekProgress({
    keys: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"],
    todayIdx: 2,
    habits: {},
    workouts: [],
    setLog: freeWarmupOnly,
  });
  assert.equal(wp.sessions.value, 0);
  const votes = weekVotes({
    keys: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"],
    todayIdx: 2,
    habits: {},
    log: {},
    setLog: freeWarmupOnly,
  });
  assert.equal(votes.find((v) => v.id === "atleta").votes, 0);
  assert.equal(computeStreak({}, freeWarmupOnly), 0);

  // 8. freeWorkout: conserva warmup: true pero excluye de historial/resumen y insights
  const freeSaved = setFreeExerciseSeries({
    setLog: {},
    date: "2026-12-16",
    exerciseId: "lib_db_hammer",
    series: [{ reps: 12, load: "5 kg", warmup: true }, { reps: 10, load: "10 kg" }],
  });
  assert.equal(freeSaved["2026-12-16"].free.lib_db_hammer[0].warmup, true);
  assert.equal(getLastFreeExerciseLog(freeSaved, "lib_db_hammer", "2026-12-17").series.length, 1);
  const freeSum = buildFreeWorkoutSummary({ exIds: ["lib_db_hammer"], setLog: freeSaved, date: "2026-12-16" });
  assert.equal(freeSum.setsDone, 1);
  assert.equal(freeSum.volume, 100);

  // 9. computeStrengthProgression excluye warmups
  const strengthProg = computeStrengthProgression({ setLog }, { days: 90, exerciseId: "d1b1", today: dToday });
  assert.equal(strengthProg.length, 1);
  assert.equal(strengthProg[0].maxKg, 40);
  assert.equal(strengthProg[0].lastVolume, 720);

  // 10. removeWarmupSet y joinSeries funcionan limpio
  const afterRemove = removeWarmupSet({ setLog, date: dToday, routineId: "d1", exerciseId: "d1b1", warmupIndex: 0 });
  assert.equal(afterRemove[dToday].d1.d1b1.length, 2);
  assert.equal(joinSeries([null, { reps: 8, load: "40 kg" }], [{ reps: 10, load: "20 kg", warmup: true }]).length, 3);
  const cleanedWork = removeSet({ setLog: onlyWarmupSetLog, date: "2026-12-01", routineId: "d1", exerciseId: "d1b1", setIndex: 0, warmup: true });
  assert.equal(cleanedWork["2026-12-01"], undefined);
});

test("notas por ejercicio se comparten por alias bilateral, respetan unilaterales y migran de alias secundario", () => {
  const d1Pull = routineById("d1", 1, "marcy").exercises.find((e) => e.id === "d1mc1");
  const d4Pull = routineById("d4", 1, "marcy").exercises.find((e) => e.id === "d4mc3");
  const lowPull = routineById("low", 1, "marcy").exercises.find((e) => e.id === "lowmc1");

  const group = noteAliasGroup(d1Pull);
  assert.ok(group.includes("d1mc1"));
  assert.ok(group.includes("d4mc3"));
  assert.ok(group.includes("lowmc1"));
  assert.ok(group.includes("lib_mc_lat_pulldown"));
  assert.ok(!group.includes("lib_mc_pulldown_1arm"), "unilateralId no debe compartir nota con bilateral");
  assert.equal(canonicalNoteKey(d1Pull), "lib_mc_lat_pulldown");
  assert.equal(canonicalNoteKey(d4Pull), "lib_mc_lat_pulldown");
  assert.equal(canonicalNoteKey(lowPull), "lib_mc_lat_pulldown");

  let notes = setExerciseNote({}, d1Pull, "Asiento en posición 3, rodillos firmes.", exerciseAliasIds(d1Pull));
  assert.equal(notes.lib_mc_lat_pulldown, "Asiento en posición 3, rodillos firmes.");
  assert.equal(getExerciseNote(notes, d4Pull), "Asiento en posición 3, rodillos firmes.");
  assert.equal(getExerciseNote(notes, lowPull), "Asiento en posición 3, rodillos firmes.");
  assert.equal(getExerciseNote(notes, "lib_mc_pulldown_1arm"), "");

  // Retrocompatibilidad: si existía una nota bajo un alias secundario, la lee y al editar la consolida en clave canónica
  const legacyNotes = { d4mc3: "Nota previa en d4" };
  assert.equal(getExerciseNote(legacyNotes, d1Pull), "Nota previa en d4");
  const migrated = setExerciseNote(legacyNotes, d1Pull, "Nota actualizada");
  assert.equal(migrated.d4mc3, undefined);
  assert.equal(migrated.lib_mc_lat_pulldown, "Nota actualizada");

  // Vaciar borra la clave
  notes = setExerciseNote(notes, d4Pull, "   ");
  assert.deepEqual(notes, {});
});

test("privacidad: exerciseNotes nunca sale por unpackDataJson, insights ni herramientas/recursos MCP", async () => {
  const SECRET = "SECRETO_NOTA_EJERCICIO_PRIVADA_XYZ";
  const today = "2026-12-16";
  const state = {
    exerciseNotes: { lib_mc_lat_pulldown: SECRET },
    routineExtras: { [today]: { d1: { added: ["lib_db_hammer"], extraSets: { d1mc1: 1 } } } },
    setLog: {
      [today]: {
        d1: {
          d1mc1: [{ reps: 10, load: "90 lb" }],
        },
      },
    },
    log: { [today]: { r: "d1", at: new Date(`${today}T07:00:00`).getTime() } },
  };

  const unpacked = unpackDataJson(state);
  assert.equal("exerciseNotes" in unpacked, false);

  const digest = buildCoachDigest(state, { today, includeJournal: true });
  assert.equal(JSON.stringify(digest).includes(SECRET), false);

  const detail = getDayDetail(state, { from: today, to: today, includeJournal: true });
  assert.equal(JSON.stringify(detail).includes(SECRET), false);

  const registry = createShiftRegistry({ loadState: async () => state });
  const snap = await registry.callTool("get_today_snapshot", { date: today });
  const raw = await registry.callTool("get_raw_day_detail", { from: today, to: today, includeJournal: true });
  const digestRes = await registry.readResource("shift://digest/latest");
  const catalogRes = await registry.readResource("shift://catalog/exercises");
  const schemaRes = await registry.readResource("shift://schema/metrics");

  for (const payload of [snap, raw, digestRes.text, catalogRes.text]) {
    const serialized = typeof payload === "string" ? payload : JSON.stringify(payload);
    assert.equal(serialized.includes(SECRET), false);
  }
  assert.equal(JSON.parse(schemaRes.text).privacyDefaults.exerciseNotesExcluded, true);
});

test("calentamiento no altera projectMuscleFreshness (frescura de mañana)", async () => {
  const { projectMuscleFreshness } = await import("../src/lib/metrics.js");
  const now = new Date(2026, 11, 16, 9, 0);
  const work = [{ reps: 8, load: "40 kg" }, { reps: 8, load: "40 kg" }];
  const heavyWarmups = [{ reps: 10, load: "100 kg", warmup: true }, { reps: 10, load: "100 kg", warmup: true }];
  const base = { "2026-12-15": { d1: { d1b1: work } } };
  const withWarmups = { "2026-12-15": { d1: { d1b1: [...heavyWarmups, ...work] } } };
  assert.deepEqual(
    projectMuscleFreshness(withWarmups, "2026-12-16", { now }).groups,
    projectMuscleFreshness(base, "2026-12-16", { now }).groups,
  );
  // Un día con solo calentamiento no cuenta como entreno en la proyección
  const onlyWarm = { "2026-12-15": { d1: { d1b1: heavyWarmups } } };
  assert.deepEqual(
    projectMuscleFreshness(onlyWarm, "2026-12-16", { now }).groups,
    projectMuscleFreshness({}, "2026-12-16", { now }).groups,
  );
});
