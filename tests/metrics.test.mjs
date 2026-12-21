import { test } from "node:test";
import assert from "node:assert/strict";
import { trendCard, seriesOf, dailyStress, stressLevel, loadStatus, trainingLoad, muscleFreshness, muscleGroups, routineMuscles, recommendTraining, projectMuscleFreshness, effectiveWeekDone, exercisePattern, exerciseMuscles, rirFactor, eccentricFactor, recoveryDecay, toggleSoreness, cardioFocus, hasFreeWorkout, SPORT_MUSCLE_LOAD, workoutMuscleProfile, findYesterdayLowerBodyStress } from "../src/lib/metrics.js";
import { dkey, fromKey, addDays } from "../src/lib/dates.js";

const day = (base, n) => dkey(addDays(fromKey(base), n));
const D = "2026-11-21";

test("trendCard: calibrando con <7 días previos, luego below/normal/above contra mediana ± MAD", () => {
  const s = {};
  for (let i = 1; i <= 5; i++) s[day(D, -i)] = 100;
  s[D] = 100;
  assert.equal(trendCard(s, D).status, "calibrating");
  for (let i = 6; i <= 20; i++) s[day(D, -i)] = 100 + (i % 3);
  assert.equal(trendCard(s, D).status, "normal");
  assert.equal(trendCard({ ...s, [D]: 80 }, D).status, "below");
  assert.equal(trendCard({ ...s, [D]: 130 }, D).status, "above");
  assert.equal(trendCard(s, day(D, 1)).status, "missing");
  const t = trendCard(s, D);
  assert.equal(t.spark.length, 30);
  assert.equal(t.spark.at(-1).date, D);
  assert.ok("d7" in t.changes && "d90" in t.changes);
});

test("seriesOf extrae un campo numérico por día", () => {
  assert.deepEqual(seriesOf({ a: { hrv: 1 }, b: { rhr: 2 }, c: { hrv: "x" } }, "hrv"), { a: 1 });
});

test("dailyStress sube con el pulso despierto y baja con HRV alta", () => {
  const base = { rhr: 50, awakeHr: 70 };
  const calm = dailyStress(base, { age: 22 });
  const tense = dailyStress({ ...base, awakeHr: 110 }, { age: 22 });
  assert.ok(tense.score > calm.score);
  const goodHrv = dailyStress({ ...base, hrv: 140 }, { age: 22, hrvRange: { low: 100, high: 120 } });
  assert.ok(goodHrv.score < calm.score);
  assert.deepEqual(dailyStress({ rhr: 50 }), { score: null, level: null, sleepScore: null });
  assert.equal(stressLevel(10), "low");
  assert.equal(stressLevel(45), "medium");
  assert.equal(stressLevel(75), "high");
});

test("loadStatus sigue la razón aguda/crónica y exige 14 días", () => {
  assert.equal(loadStatus(1.0, 5), "calibrating");
  assert.equal(loadStatus(0.5, 30), "detraining");
  assert.equal(loadStatus(0.9, 30), "maintaining");
  assert.equal(loadStatus(1.1, 30), "productive");
  assert.equal(loadStatus(1.2, 30), "peaking");
  assert.equal(loadStatus(1.4, 30), "fatigued");
  assert.equal(loadStatus(2, 30), "overtraining");
});

test("trainingLoad: carga estable = mantener; los días antes del primer registro no cuentan", () => {
  const s = {};
  for (let i = 0; i < 60; i++) s[day(D, -i)] = 10;
  const steady = trainingLoad(s, D);
  assert.equal(steady.value, 10);
  assert.equal(steady.status, "productive"); // razón 1.0
  assert.deepEqual(steady.optimal, { min: 8, max: 13 });
  assert.equal(Object.values(steady.breakdown).reduce((a, b) => a + b, 0), 30);

  const recent = { [day(D, -100)]: 0 };
  for (let i = 0; i < 20; i++) recent[day(D, -i)] = 10;
  assert.equal(trainingLoad(recent, D).status, "productive");
});

test("muscleFreshness: series de ayer bajan el grupo y se recupera en ~72 h", () => {
  const setLog = { [day(D, -1)]: { d1: { d1a1: Array(4).fill({ reps: 5, load: "" }) } } };
  assert.equal(exercisePattern("d1a1"), "pull_v");
  const now = muscleFreshness(setLog, D);
  const lats = now.find((g) => g.group === "lats");
  assert.ok(lats.pct < 100 && lats.pct > 50);
  assert.equal(lats.lastDate, day(D, -1));
  assert.equal(now.find((g) => g.group === "quads").pct, 100);
  const later = muscleFreshness(setLog, day(D, 3)).find((g) => g.group === "lats");
  assert.equal(later.pct, 100);
});

test("cardioFocus: null sin zonas; porcentajes cuando hay zonas", () => {
  assert.equal(cardioFocus([{ start: `${D}T12:00:00Z` }], D), null);
  const f = cardioFocus([{ start: `${D}T12:00:00Z`, zones: { light: 10, moderate: 10, vigorous: 15, peak: 5 } }], D);
  assert.deepEqual(f.focus, { lowAerobic: 50, highAerobic: 38, anaerobic: 13 });
});

test("muscleGroups: estado, volumen y carga; «Ya la hice» cuenta las series planeadas", () => {
  const setLog = { [day(D, -1)]: { d2: { d2a: Array(4).fill({ reps: 8, load: "40" }), d2b: Array(3).fill({ reps: 6, load: "" }), d2c1: Array(3).fill({ reps: 8, load: "" }) } } };
  const { groups, counts } = muscleGroups(setLog, D);
  const quads = groups.find((g) => g.group === "quads");
  assert.equal(quads.sets, 10);
  assert.equal(quads.reps, 32 + 18 + 24);
  assert.equal(quads.trained, true);
  assert.equal(quads.status, quads.pct >= 80 ? "recovered" : quads.pct >= 50 ? "fatigued" : "depleted");
  assert.ok(quads.pct < 80);
  assert.equal(groups.find((g) => g.group === "chest").trained, false);
  assert.equal(counts.recovered + counts.fatigued + counts.depleted, groups.length);

  // Sesión marcada sin series → usa la rutina planeada.
  const viaLog = muscleGroups({}, D, { log: { [day(D, -1)]: { r: "d1" } } }).groups;
  assert.ok(viaLog.find((g) => g.group === "lats").pct < 100);
  assert.equal(viaLog.find((g) => g.group === "quads").trained, false);
  // Si el día ya tiene series de esa rutina, no se duplica.
  const both = muscleGroups(setLog, D, { log: { [day(D, -1)]: { r: "d2" } } }).groups.find((g) => g.group === "quads");
  assert.equal(both.sets, 10);
  // Fuera de la ventana de 7 días no suma volumen.
  assert.equal(muscleGroups(setLog, day(D, 8)).groups.find((g) => g.group === "quads").sets, 0);
});

test("routineMuscles: pierna pesa en cuádriceps/glúteos; torso en dorsales/pecho", () => {
  assert.equal(routineMuscles("d2", "base").quads, 1);
  assert.equal(routineMuscles("d2").glutes, 1);
  assert.ok(routineMuscles("d2").quads >= 0.8);
  assert.ok(!routineMuscles("d2").chest);
  assert.ok(routineMuscles("d1").chest > 0.4 && !routineMuscles("d1").lats, "Empuje: pecho sin dorsal");
  assert.ok(routineMuscles("d5").lats > 0.4 && !routineMuscles("d5").chest, "Tracción: dorsal sin pecho");
  assert.ok(routineMuscles("d4").lats > 0.4 && routineMuscles("d4").chest > 0.4 && !routineMuscles("d4").quads, "Torso: los dos, sin pierna");
});

test("recommendTraining: evita lo fatigado, sesión suave con recuperación baja, nada si ya entrenaste", () => {
  const legsYesterday = { [day(D, -1)]: { d2: { d2a: Array(4).fill({ reps: 8 }), d2b: Array(3).fill({ reps: 6 }), d2c1: Array(3).fill({ reps: 8 }), d2d: Array(3).fill({ reps: 8 }) } } };
  const { groups } = muscleGroups(legsYesterday, D);
  const rec = recommendTraining({ groups, recovery: 70 });
  assert.equal(rec.kind, "train");
  assert.equal(rec.rid, "d1");
  assert.match(rec.reason, /Dejas descansar/);
  assert.equal(recommendTraining({ groups, recovery: 25 }).kind, "low");
  assert.equal(recommendTraining({ groups, doneToday: "d1" }).kind, "done");
  // Ya hiciste torso esta semana → baja en el ranking.
  const fresh = muscleGroups({}, D).groups;
  assert.notEqual(recommendTraining({ groups: fresh, weekDone: ["d1", "d1"] }).rid, "d1");
});

test("entreno libre: muscleGroups baja con solo setLog.free, exercisePattern resuelve cus_* y recommendTraining da done", () => {
  const freeOnly = {
    [D]: {
      free: {
        lib_trx_curl: [
          { reps: 12, load: "10 kg" },
          { reps: 12, load: "10 kg" },
          { reps: 10, load: "10 kg" },
          { reps: 10, load: "10 kg" },
        ],
      },
    },
  };
  assert.equal(hasFreeWorkout(freeOnly, D), true);
  assert.equal(hasFreeWorkout({ [D]: { free: { lib_trx_curl: [{ reps: 0, load: "" }] } } }, D), false);

  const resFree = muscleGroups(freeOnly, D);
  const biceps = resFree.groups.find((g) => g.group === "biceps");
  assert.ok(biceps.pct < 100);
  assert.equal(biceps.sets, 4);
  assert.equal(biceps.trained, true);
  assert.equal(resFree.groups.find((g) => g.group === "quads").pct, 100);

  // exercisePattern y muscleGroups resuelven ejercicios personalizados cus_*
  const customList = [
    { id: "cus_1700000001", name: "Curl concentrado", primaryGroup: "biceps", secondaryGroups: [] },
  ];
  assert.equal(exercisePattern("cus_1700000001", customList), "arms");
  assert.equal(exercisePattern("cus_1700000001", { cus_1700000001: customList[0] }), "arms");

  const customSetLog = {
    [D]: {
      free: {
        cus_1700000001: Array(4).fill({ reps: 12, load: "10 kg" }),
      },
    },
  };
  const resCus = muscleGroups(customSetLog, D, { customExercises: customList });
  assert.ok(resCus.groups.find((g) => g.group === "biceps").pct < 100);
  assert.equal(resCus.groups.find((g) => g.group === "triceps").pct, 100);

  // recommendTraining da kind: "done" con un entreno libre hoy
  assert.equal(recommendTraining({ groups: resFree.groups, doneToday: "free" }).kind, "done");
  assert.equal(recommendTraining({ groups: resFree.groups, setLog: freeOnly, today: D }).kind, "done");
  assert.notEqual(recommendTraining({ groups: resFree.groups, setLog: { [D]: { free: {} } }, today: D }).kind, "done");
});

test("exerciseMuscles respeta mapa explícito y cae en PATTERN_MUSCLES solo si falta", () => {
  assert.deepEqual(exerciseMuscles("d4a"), { quads: 1, shoulders: 1, glutes: 0.6, triceps: 0.5, core: 0.4 });
  assert.deepEqual(exerciseMuscles("d4c1"), { lats: 1, biceps: 0.6, upperBack: 0.5 });
  assert.deepEqual(exerciseMuscles("lib_trx_curl"), { biceps: 1, upperBack: 0.2 });

  const withMap = [{ id: "cus_1", name: "Press especial", muscles: { chest: 1, shoulders: 0.4 } }];
  assert.deepEqual(exerciseMuscles("cus_1", withMap), { chest: 1, shoulders: 0.4 });

  const withGroups = [{ id: "cus_2", name: "Remo propio", primaryGroup: "upperBack", secondaryGroups: ["biceps"] }];
  assert.deepEqual(exerciseMuscles("cus_2", withGroups), { upperBack: 1, biceps: 0.5 });

  const onlyPattern = [{ id: "cus_3", name: "Empuje sin mapa", pattern: "push_v" }];
  assert.deepEqual(exerciseMuscles("cus_3", onlyPattern), { shoulders: 1, triceps: 0.5 });

  // El Full Body anterior (variante base de d4) sigue resolviendo sus músculos para el historial.
  const d4Weights = routineMuscles("d4", "base");
  for (const g of ["chest", "lats", "quads", "shoulders", "glutes", "hamstrings", "upperBack", "core", "triceps", "biceps"]) {
    assert.ok(d4Weights[g] > 0, `routineMuscles("d4", "base") debe incluir ${g}`);
  }
});

test("Día 4 completo a las 7:00 evaluado 30 h después y 80 h después", () => {
  const sessionDay = "2026-11-20";
  const d4Log = {
    [sessionDay]: {
      d4: {
        d4a: Array(4).fill({ reps: 7, load: "40 kg" }),
        d4b: Array(4).fill({ reps: 1, load: "2x8 kg" }),
        d4c1: Array(3).fill({ reps: 5, load: "BW" }),
        d4c2p: Array(3).fill({ reps: 10, load: "TRX" }),
        d4d1: Array(4).fill({ reps: 15, load: "BW" }),
        d4d2s: Array(4).fill({ reps: 15, load: "8 kg" }),
      },
    },
  };
  const at30h = new Date(fromKey(sessionDay).getTime() + (7 + 30) * 3600e3);
  const res30 = muscleGroups(d4Log, dkey(at30h), { now: at30h, sessionHour: 7 }).groups;
  const pct = (g) => res30.find((x) => x.group === g).pct;

  for (const tired of ["chest", "lats", "quads", "shoulders"]) {
    assert.ok(pct(tired) < 80, `${tired} a las 30 h debe quedar < 80 % (fue ${pct(tired)} %)`);
  }
  assert.ok(pct("biceps") >= 80, `biceps a las 30 h debe quedar >= 80 % (fue ${pct("biceps")} %)`);
  assert.ok(pct("calves") >= 80, `calves a las 30 h debe quedar >= 80 % (fue ${pct("calves")} %)`);

  // También sin novedad (si ya entrenó esos grupos hace 5 días)
  const priorDay = day(sessionDay, -5);
  const withPrior = {
    ...d4Log,
    [priorDay]: {
      d1: { d1a1: Array(2).fill({ reps: 5 }), d1a2: Array(2).fill({ reps: 6 }) },
      d2: { d2a: Array(2).fill({ reps: 8 }) },
      d4: { d4b: Array(1).fill({ reps: 1 }) },
    },
  };
  const res30Reg = muscleGroups(withPrior, dkey(at30h), { now: at30h, sessionHour: 7 }).groups;
  const pctReg = (g) => res30Reg.find((x) => x.group === g).pct;
  for (const tired of ["chest", "lats", "quads", "shoulders"]) {
    assert.ok(pctReg(tired) < 80, `${tired} sin novedad a las 30 h debe quedar < 80 % (fue ${pctReg(tired)} %)`);
  }
  assert.ok(pctReg("biceps") >= 80 && pctReg("calves") >= 80);

  // A las 80 h todos los grupos están recuperados (>= 80 %)
  const at80h = new Date(fromKey(sessionDay).getTime() + (7 + 80) * 3600e3);
  const res80 = muscleGroups(d4Log, dkey(at80h), { now: at80h, sessionHour: 7 }).groups;
  for (const g of res80) {
    assert.ok(g.pct >= 80, `${g.group} a las 80 h debe quedar >= 80 % (fue ${g.pct} %)`);
  }
});

test("RIR, excéntrica lenta, novedad 10 d y curva no lineal", () => {
  assert.equal(rirFactor(0), 1.2);
  assert.equal(rirFactor(1), 1.2);
  assert.equal(rirFactor(2), 1);
  assert.equal(rirFactor(3), 0.75);
  assert.equal(eccentricFactor("5-0-X-0"), 1.3);
  assert.equal(eccentricFactor("3-1-1-0"), 1);

  assert.equal(recoveryDecay(0, 72), 1);
  assert.equal(recoveryDecay(12, 72), 1);
  assert.ok(recoveryDecay(30, 72) > 0.75);
  assert.equal(recoveryDecay(48, 48), 0);
  assert.equal(recoveryDecay(60, 60), 0);
  assert.equal(recoveryDecay(72, 72), 0);

  const sessionDay = "2026-11-20";
  const eval24 = new Date(fromKey(sessionDay).getTime() + (7 + 24) * 3600e3);
  const rir0Log = { [sessionDay]: { free: { lib_trx_press: Array(3).fill({ reps: 10, rir: 0 }) } } };
  const rir3Log = { [sessionDay]: { free: { lib_trx_press: Array(3).fill({ reps: 10, rir: 3 }) } } };
  const pRir0 = muscleGroups(rir0Log, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "chest").pct;
  const pRir3 = muscleGroups(rir3Log, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "chest").pct;
  assert.ok(pRir0 < pRir3, `RIR 0 (${pRir0} %) debe fatigar más que RIR 3 (${pRir3} %)`);

  const slowLog = { [sessionDay]: { free: { lib_pullup_neg: Array(3).fill({ reps: 4, tempo: "5-0-X-0" }) } } };
  const normalLog = { [sessionDay]: { free: { lib_pullup_prona: Array(3).fill({ reps: 4, tempo: "3-1-1-0" }) } } };
  const pSlow = muscleGroups(slowLog, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "lats").pct;
  const pNormal = muscleGroups(normalLog, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "lats").pct;
  assert.ok(pSlow < pNormal, `excéntrica 5 s (${pSlow} %) debe fatigar más que 3 s (${pNormal} %)`);

  const withRecent = {
    [day(sessionDay, -5)]: { free: { lib_trx_press: Array(2).fill({ reps: 10 }) } },
    [sessionDay]: { free: { lib_trx_press: Array(3).fill({ reps: 10 }) } },
  };
  const pWithRecent = muscleGroups(withRecent, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "chest").pct;
  const onlyToday = { [sessionDay]: { free: { lib_trx_press: Array(3).fill({ reps: 10 }) } } };
  const pNovel = muscleGroups(onlyToday, dkey(eval24), { now: eval24 }).groups.find((g) => g.group === "chest").pct;
  assert.ok(pNovel < pWithRecent, `grupo sin entrenar en 10 d (${pNovel} %) debe tener mayor fatiga por novedad que uno repetido (${pWithRecent} %)`);
});

test("soreness manual: toggleSoreness fuerza <= 65 % por 24 h y marca manual", () => {
  let s = toggleSoreness({}, { date: D, group: "calves" });
  assert.deepEqual(s, { [D]: { calves: true } });

  const marked = muscleGroups({}, D, { soreness: s }).groups.find((g) => g.group === "calves");
  assert.equal(marked.pct, 65);
  assert.equal(marked.status, "fatigued");
  assert.equal(marked.manual, true);

  // Si ya está más fatigado (< 65 %), no lo sube
  const heavy = { [D]: { free: { lib_trx_press: Array(6).fill({ reps: 10, rir: 0 }) } } };
  const sChest = toggleSoreness({}, { date: D, group: "chest" });
  const chestMarked = muscleGroups(heavy, D, { soreness: sChest }).groups.find((g) => g.group === "chest");
  assert.ok(chestMarked.pct < 65);
  assert.equal(chestMarked.manual, true);

  // Expira después de 24 h cuando se pasa `now`
  const at20h = new Date(fromKey(D).getTime() + (7 + 20) * 3600e3);
  const at26h = new Date(fromKey(D).getTime() + (7 + 26) * 3600e3);
  assert.equal(muscleGroups({}, dkey(at20h), { soreness: s, now: at20h }).groups.find((g) => g.group === "calves").pct, 65);
  assert.equal(muscleGroups({}, dkey(at26h), { soreness: s, now: at26h }).groups.find((g) => g.group === "calves").pct, 100);

  s = toggleSoreness(s, { date: D, group: "calves" });
  assert.deepEqual(s, {});
});

test("muscleGroups usa la hora real de la sesión (log.at) en vez de sessionHour", () => {
  const day = "2026-03-10";
  const setLog = { [day]: { free: { lib_pullup_prona: [{ reps: 8 }, { reps: 8 }, { reps: 8 }, { reps: 8 }] } } };
  const now = new Date(2026, 2, 11, 14, 0);
  const at = new Date(2026, 2, 10, 13, 0).getTime();
  const early = muscleGroups(setLog, "2026-03-11", { now }).groups.find((g) => g.group === "lats").pct;
  const real = muscleGroups(setLog, "2026-03-11", { now, log: { [day]: { r: "free", at } } }).groups.find((g) => g.group === "lats").pct;
  assert.ok(real < early, `sesión a la 1 p. m. debe dejar más fatiga (${real}) que asumir las 7 a. m. (${early})`);
});

test("PR 2: Fútbol fatiga piernas y recommendTraining protege rodilla/tobillo al día siguiente", () => {
  const yesterday = day(D, -1);
  const soccer = [
    { id: "soc-1", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", min: 60, azm: 45, start: `${yesterday}T18:00:00` },
  ];
  assert.equal(SPORT_MUSCLE_LOAD.SOCCER.lowerBodyStress, true);
  assert.equal(findYesterdayLowerBodyStress(soccer, D)?.type, "Fútbol");

  const { groups } = muscleGroups({}, D, { workouts: soccer });
  const byG = Object.fromEntries(groups.map((g) => [g.group, g]));
  for (const leg of ["calves", "quads", "hamstrings", "glutes"]) {
    assert.ok(byG[leg].pct < 80, `${leg} tras fútbol debe bajar de 80 % (fue ${byG[leg].pct} %)`);
    assert.ok(byG[leg].trained);
  }
  assert.equal(byG.chest.pct, 100);

  const rec = recommendTraining({ groups, recovery: 85, plannedRid: "d2", workouts: soccer, today: D });
  assert.equal(rec.kind, "train");
  assert.ok(rec.rid === "d1" || rec.rid === "d4", `no debe recomendar pierna ni running tras fútbol (fue ${rec.rid})`);
  assert.notEqual(rec.rid, "d2");
  assert.notEqual(rec.rid, "d3");
  assert.match(rec.reason, /Fútbol/i);
  assert.match(rec.reason, /rodilla y tobillo/i);
  assert.ok(rec.lowerBodyProtection);
});

test("PR 2: d1 Torso en Shift + Fútbol en Fitbit el mismo día suma ambos en muscleGroups y evita doble conteo por tipo", () => {
  const yesterday = day(D, -1);
  const setLog = {
    [yesterday]: {
      d1: {
        d1a1: Array(4).fill({ reps: 6 }),
        d1a2: Array(4).fill({ reps: 8 }),
      },
    },
  };
  const log = { [yesterday]: { r: "d1", at: new Date(`${yesterday}T07:00:00`).getTime() } };
  const workouts = [
    { id: "soc-same", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", min: 60, start: `${yesterday}T19:00:00` },
    { id: "str-dup", type: "Pesas", kind: "strength", exerciseType: "WEIGHTLIFTING", min: 45, start: `${yesterday}T07:00:00` },
  ];

  const { groups } = muscleGroups(setLog, D, { log, workouts });
  const byG = Object.fromEntries(groups.map((g) => [g.group, g]));
  // Torso (d1) + Fútbol sumados sin doble contar la entrada strength de Fitbit
  assert.ok(byG.chest.pct < 85 && byG.chest.sets === 4, `chest sets=${byG.chest.sets}`);
  assert.ok(byG.lats.pct < 85 && byG.lats.sets === 4, `lats sets=${byG.lats.sets}`);
  assert.ok(byG.quads.pct < 80, `quads pct=${byG.quads.pct}`);
  assert.ok(byG.calves.pct < 80, `calves pct=${byG.calves.pct}`);

  // Running de Shift (d3) + Running de Fitbit mismo día no duplica
  const runDay = day(D, -2);
  const runDedup = muscleGroups({}, D, {
    log: { [runDay]: { r: "d3" } },
    workouts: [{ id: "run-dup", type: "Correr", kind: "run", exerciseType: "RUNNING", min: 40, start: `${runDay}T07:00:00` }],
  }).groups.find((g) => g.group === "calves");
  const runShiftOnly = muscleGroups({}, D, { log: { [runDay]: { r: "d3" } } }).groups.find((g) => g.group === "calves");
  assert.equal(runDedup.sets, runShiftOnly.sets);
});

test("PR 2: duración/esfuerzo ponderan fatiga y solo deportes de impacto bloquean pierna/running", () => {
  const yesterday = day(D, -1);
  const lightBike = [{ id: "b-25", type: "Bici", kind: "bike", exerciseType: "BIKING", min: 25, azm: 8, start: `${yesterday}T07:00:00` }];
  const hardSoccer = [{ id: "s-75", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", min: 75, azm: 65, start: `${yesterday}T18:00:00` }];

  const bikeQuads = muscleGroups({}, D, { workouts: lightBike }).groups.find((g) => g.group === "quads").pct;
  const soccerQuads = muscleGroups({}, D, { workouts: hardSoccer }).groups.find((g) => g.group === "quads").pct;
  assert.ok(soccerQuads < bikeQuads, `75 min fútbol (${soccerQuads}%) debe fatigar más que 25 min bici (${bikeQuads}%)`);

  // Bici 60 min y Natación 45 min NO bloquean d2/d3
  assert.equal(findYesterdayLowerBodyStress([{ id: "b", kind: "bike", exerciseType: "BIKING", min: 60, start: `${yesterday}T07:00:00` }], D), null);
  assert.equal(findYesterdayLowerBodyStress([{ id: "sw", kind: "cardio", exerciseType: "SWIMMING", min: 45, start: `${yesterday}T07:00:00` }], D), null);

  // Running < 30 min no bloquea; >= 30 min sí; Jump rope >= 20 min sí
  assert.equal(findYesterdayLowerBodyStress([{ id: "r20", kind: "run", exerciseType: "RUNNING", min: 20, start: `${yesterday}T07:00:00` }], D), null);
  assert.ok(findYesterdayLowerBodyStress([{ id: "r35", type: "Correr", kind: "run", exerciseType: "RUNNING", min: 35, start: `${yesterday}T07:00:00` }], D));
  assert.ok(findYesterdayLowerBodyStress([{ id: "jr20", type: "Saltar cuerda", kind: "cardio", exerciseType: "JUMP_ROPE", min: 20, start: `${yesterday}T07:00:00` }], D));
  assert.ok(workoutMuscleProfile({ type: "Natación", kind: "cardio", exerciseType: "SWIMMING" }).muscles.lats > 0);
});

test("PR 7: effectiveWeekDone soporta metas estándar y flexibles (0× / 2×)", () => {
  assert.deepEqual(effectiveWeekDone({ doneCodes: ["d1", "d3"] }), ["d1"], "el programa pide 2 carreras");
  assert.deepEqual(effectiveWeekDone({ doneCodes: ["d1", "d3", "d3", "d5"] }), ["d1", "d5", "d3"]);
  // Meta 2× d1: 1 hecha todavía no marca d1 como cubierta; 2 hechas sí
  assert.deepEqual(
    effectiveWeekDone({ doneCodes: ["d1"], targets: { d1: 2, d2: 1, d3: 0, d4: 1 } }),
    ["d3"],
  );
  assert.deepEqual(
    effectiveWeekDone({ doneCodes: ["d1", "d1"], targets: { d1: 2, d2: 1, d3: 0, d4: 1 } }),
    ["d1", "d3"],
  );
});

test("PR 7: projectMuscleFreshness reutiliza muscleGroups (+24 h), no filtra futuro y expira soreness", () => {
  const refDate = "2026-11-21"; // sábado
  const now = new Date(2026, 10, 21, 9, 0); // 9:00 a. m. local
  const setLog = {
    [day(refDate, -1)]: {
      d1: {
        d1a1: Array(4).fill({ reps: 6 }),
        d1a2: Array(4).fill({ reps: 8 }),
      },
    },
    // Datos futuros que NO deben contaminar la proyección desde refDate
    [day(refDate, 1)]: {
      d2: { d2a: Array(4).fill({ reps: 10 }) },
    },
  };
  const soreness = {
    [refDate]: { calves: true },
    [day(refDate, 1)]: { quads: true },
  };
  const log = {
    [refDate]: { r: "d1", at: new Date(2026, 10, 20, 7, 0).getTime() }, // fecha mismatch: refDate solo si <=
  };

  const proj = projectMuscleFreshness(setLog, refDate, { now, soreness });
  assert.equal(proj.baseDate, refDate);
  assert.equal(proj.targetDate, day(refDate, 1));
  assert.equal(proj.hoursAhead, 24);

  // Coincide exactamente con muscleGroups evaluado en now + 24 h (sin datos futuros)
  const expectedTomorrow = muscleGroups(
    { [day(refDate, -1)]: setLog[day(refDate, -1)] },
    day(refDate, 1),
    { now: new Date(now.getTime() + 24 * 3600e3), soreness: { [refDate]: { calves: true } } },
  );
  for (const g of proj.groups) {
    const exp = expectedTomorrow.groups.find((x) => x.group === g.group);
    assert.equal(g.pct, exp.pct, `${g.group} debe coincidir exactamente con muscleGroups(+24h)`);
  }

  // En 24 h los dorsales/pecho suben de frescura respecto a hoy
  const chestNow = proj.current.groups.find((g) => g.group === "chest").pct;
  const chestProj = proj.groups.find((g) => g.group === "chest");
  assert.ok(chestProj.pct > chestNow, `pecho mañana (${chestProj.pct}%) debe recuperar frente a hoy (${chestNow}%)`);
  assert.equal(chestProj.deltaPct, chestProj.pct - chestNow);

  // Marca manual de hoy (07:00) expira a las 09:00 de mañana (26 h > 24 h), y soreness futuro de mañana no entra
  const calvesProj = proj.groups.find((g) => g.group === "calves");
  assert.equal(calvesProj.pct, 100);
  assert.equal(calvesProj.manual, false);
  assert.equal(proj.groups.find((g) => g.group === "quads").pct, 100);
  assert.equal(log[refDate].r, "d1"); // sin mutar entrada
});

test("PR 7: projectMuscleFreshness simula «si hago lo planeado hoy» (rutina y deporte Fitbit) sin mutar ni duplicar", () => {
  const refDate = "2026-11-20"; // viernes
  const now = new Date(2026, 10, 20, 8, 0);
  const log = {};
  const workouts = [];

  // 1. Simular rutina planeada d1 hoy
  const simRoutine = projectMuscleFreshness({}, refDate, {
    now,
    log,
    workouts,
    assumePlannedToday: true,
    plannedTodayRid: "d1",
    plannedTomorrowRid: "d2",
  });
  assert.deepEqual(log, {});
  assert.equal(simRoutine.assumedToday?.kind, "routine");
  assert.equal(simRoutine.assumedToday?.rid, "d1");
  const chestSim = simRoutine.groups.find((g) => g.group === "chest");
  assert.ok(chestSim.pct < 85 && chestSim.deltaPct < 0);
  assert.equal(simRoutine.groups.find((g) => g.group === "quads").pct, 100);
  const d2Opt = simRoutine.options.find((o) => o.rid === "d2");
  assert.ok(d2Opt && d2Opt.planned === true && d2Opt.readiness >= 90);

  // Si ya hay entreno hecho hoy, assumePlannedToday no vuelve a simular ni duplicar
  const alreadyDone = projectMuscleFreshness({}, refDate, {
    now,
    log: { [refDate]: { r: "d1", at: now.getTime() } },
    doneToday: "d1",
    assumePlannedToday: true,
    plannedTodayRid: "d2",
  });
  assert.equal(alreadyDone.assumedToday, null);
  assert.equal(alreadyDone.groups.find((g) => g.group === "quads").pct, 100);

  // 2. Simular deporte de impacto planeado en Fitbit hoy (Fútbol) -> activa lowerBodyProtection mañana
  const simSoccer = projectMuscleFreshness({}, refDate, {
    now,
    log: {},
    workouts: [],
    assumePlannedToday: true,
    plannedTodayFitbit: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" },
    plannedTomorrowRid: "d2",
  });
  assert.equal(workouts.length, 0);
  assert.equal(simSoccer.assumedToday?.kind, "fitbit");
  assert.ok(simSoccer.lowerBodyProtection);
  assert.equal(simSoccer.lowerBodyProtection.simulated, true);
  assert.match(simSoccer.lowerBodyProtection.message, /Si hoy juegas Fútbol/);
  assert.ok(!simSoccer.options.some((o) => o.rid === "d2" || o.rid === "d3"));
  assert.ok(simSoccer.options.some((o) => o.rid === "low"));
});

test("PR 7: protección de rodilla/tobillo tras deporte real hoy, cambio domingo→lunes y opciones suaves", () => {
  // Domingo 2026-11-22: hoy jugó fútbol real; mañana lunes 2026-11-23 es nueva semana
  const sunday = "2026-11-22";
  const now = new Date(2026, 10, 22, 19, 0);
  const workouts = [
    { id: "soc-sun", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", min: 60, start: `${sunday}T17:00:00` },
  ];
  const projSun = projectMuscleFreshness({}, sunday, {
    now,
    workouts,
    tomorrowDoneCodes: ["d1", "d2", "d3", "d4"], // aunque se pasen códigos de esta semana, lunes resetea
    plannedTomorrowRid: "d1",
  });
  assert.equal(projSun.targetDate, "2026-11-23");
  assert.ok(projSun.lowerBodyProtection);
  assert.match(projSun.lowerBodyProtection.message, /Hoy jugaste Fútbol \(60 min\)/);
  assert.ok(!projSun.options.some((o) => o.rid === "d2" || o.rid === "d3"));
  assert.equal(projSun.options[0].rid, "d1");
  assert.equal(projSun.options[0].planned, true);
  assert.ok(projSun.options.some((o) => o.rid === "low"));

  // Bici hoy NO activa lowerBodyProtection mañana
  const bikeProj = projectMuscleFreshness({}, sunday, {
    now,
    workouts: [{ id: "bike-sun", type: "Bici", kind: "bike", exerciseType: "BIKING", min: 50, start: `${sunday}T10:00:00` }],
  });
  assert.equal(bikeProj.lowerBodyProtection, null);

  // Con fatiga alta global (<65 % en rutinas principales) o recuperación baja, «Rescate» (low) sube al primer lugar
  const heavySetLog = {
    [sunday]: {
      d4: {
        d4a: Array(5).fill({ reps: 8, rir: 0 }),
        d4b: Array(5).fill({ reps: 1, rir: 0 }),
        d4c1: Array(4).fill({ reps: 5, rir: 0, tempo: "5-0-X-0" }),
        d4c2p: Array(4).fill({ reps: 12, rir: 0 }),
      },
      d3: {
        d3c: Array(6).fill({ reps: 5, rir: 0 }),
        d3e: Array(8).fill({ reps: 12, rir: 0, tempo: "5-0-X-0" }),
      },
    },
  };
  const fatiguedProj = projectMuscleFreshness(heavySetLog, sunday, {
    now,
    log: { [sunday]: { r: "d4", at: now.getTime() } },
  });
  assert.equal(fatiguedProj.options[0].rid, "low");
  assert.equal(fatiguedProj.options[0].isLow, true);
  assert.equal(projectMuscleFreshness({}, sunday, { now, recovery: 25 }).options[0].rid, "low");
});
