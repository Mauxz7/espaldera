import test from "node:test";
import assert from "node:assert/strict";
import {
  COACH_SYSTEM_RULES,
  unpackDataJson,
  summarizeWindow,
  comparePeriods,
  computeStrengthProgression,
  computeCorrelations,
  computeBodyReadiness,
  buildCoachDigest,
  getDayDetail,
  getLongTermHealth,
} from "../src/lib/insights.js";
import { dkey, fromKey, addDays, mondayOf } from "../src/lib/dates.js";

function shift(dateKey, delta) {
  return dkey(addDays(fromKey(dateKey), delta));
}

/**
 * Construye un fixture 100 % sintético y determinista de 60 días (hasta `today`)
 * con biomarcadores, sueño, hábitos, dopamina, entrenos, fuerza, weekPlan y diario.
 */
function buildSynthetic60dState(today = "2026-11-30") {
  const sleep = {};
  const vitals = {};
  const habits = {};
  const dopamine = {};
  const workouts = [];
  const setLog = {};
  const log = {};
  const weekPlan = {};
  const calBusy = { days: {} };
  const soreness = {};
  const freeSessions = {};

  const customExercises = [
    {
      id: "cus_band_pull",
      name: "Band pull-apart",
      primaryGroup: "upperBack",
      secondaryGroups: ["shoulders"],
      reps: "12–15",
    },
  ];

  // Semanas para weekPlan (oficina L/X/J/V, casa M/S/D)
  const officePattern = [true, false, true, true, true, false, false];
  const nightPattern = [true, false, false, true, false, false, false];

  for (let offset = 59; offset >= 0; offset--) {
    const d = shift(today, -offset);
    const dt = fromKey(d);
    const dow = (dt.getDay() + 6) % 7;
    const mk = dkey(mondayOf(dt));
    if (!weekPlan[mk]) {
      weekPlan[mk] = {
        office: officePattern.slice(),
        night: nightPattern.slice(),
        plan: ["d1", null, "d2", "d3", null, "d4", null],
      };
    }

    const isRecent30 = offset < 30;
    const isRecent7 = offset < 7;
    const isOffice = officePattern[dow];
    const screensOff = offset % 3 !== 0; // ~2/3 de días cumple o_screens en el día d
    const cheapOver = offset % 4 === 0; // 1/4 de días excede dopamina barata en el día d
    // El sueño y HRV registrados en la mañana de `d` reflejan lo ocurrido la tarde/noche de `d-1` (offset + 1).
    const prevScreensOff = (offset + 1) % 3 !== 0;
    const prevCheapOver = (offset + 1) % 4 === 0;

    // Señal sintética: mejores métricas en últimos 7/30 días, y mejor sueño/HRV tras noches sin pantallas ni exceso de dopamina
    const baseSleep = 425 + (isRecent30 ? 15 : 0) + (isRecent7 ? 10 : 0) + (prevScreensOff ? 22 : -18) + (prevCheapOver ? -15 : 8);
    const bedHour = prevScreensOff ? "22:35" : "23:55";
    sleep[d] = {
      min: baseSleep,
      bed: bedHour,
      wake: "06:30",
      inBedMin: baseSleep + 32,
      deepMin: Math.round(baseSleep * 0.19),
      remMin: Math.round(baseSleep * 0.22),
      lightMin: Math.round(baseSleep * 0.59),
      awakeMin: 18,
      awakenings: prevScreensOff ? 1 : 3,
      eff: prevScreensOff ? 0.93 : 0.87,
    };

    const hrv = Math.round(58 + (isRecent30 ? 5 : 0) + (isRecent7 ? 4 : 0) + (prevCheapOver ? -8 : 4) + (offset % 5));
    const rhr = Math.round(58 - (isRecent30 ? 2 : 0) - (isRecent7 ? 1 : 0) + (prevCheapOver ? 3 : 0));
    const steps = (isOffice ? 9200 : 6100) + (isRecent7 ? 900 : 0) + (offset % 7) * 120;
    vitals[d] = {
      hrv,
      rhr,
      resp: 14.5,
      spo2: 97.4,
      tempDev: 0.05,
      steps,
      sleepHr: rhr + 2,
      awakeHr: rhr + 16 + (prevCheapOver ? 6 : 0),
    };

    // Hábitos
    habits[d] = {
      o_creatine: offset % 10 !== 0,
      o_prep: offset % 7 !== 0,
      o_water: offset % 5 === 0 ? 1 : 2,
      o_pills: true,
      o_screens: screensOff,
      f_read: offset % 2 === 0,
      f_shake: dow === 0 || dow === 2 || dow === 5,
      f_fruit: offset % 3 !== 1,
      ...(offset % 9 === 0 ? { _mini: { o_prep: true } } : {}),
    };

    // Dopamina
    dopamine[d] = {
      d_social: cheapOver ? 3 : 1,
      d_shorts: cheapOver ? 2 : 0,
      d_walk: isOffice ? 1 : 0,
      d_read: offset % 2 === 0 ? 1 : 0,
    };

    // Entrenos y setLog (L=d1, X=d2, J=d3, S=d4)
    const weekNum = Math.floor((59 - offset) / 7); // 0..8
    if (dow === 0) {
      // Lunes: d1 (nocturno cuando office+nightFree)
      const loadBar = `${35 + Math.min(10, weekNum * 1.25)} kg`;
      log[d] = { r: "d1", at: new Date(`${d}T19:15:00`).getTime() };
      setLog[d] = {
        d1: {
          d1a1: [{ reps: 5, load: "" }, { reps: 5, load: "" }, { reps: 5, load: "" }], // estancado
          d1b1: [
            { reps: 9, load: loadBar },
            { reps: 9, load: loadBar },
            { reps: 9, load: loadBar },
          ], // progresando
          d1b2: [
            { reps: 8, load: "10 kg" },
            { reps: 8, load: "10 kg" },
            { reps: 8, load: "10 kg" },
          ], // estancado
        },
      };
      workouts.push({
        id: `w-${d}-str`,
        type: "Strength",
        kind: "strength",
        start: `${d}T19:15:00`,
        end: `${d}T20:00:00`,
        min: 45,
        avgHr: 126,
        zones: { light: 20, moderate: 18, vigorous: 7, peak: 0 },
      });
    } else if (dow === 2) {
      // Miércoles: d2 (mañana)
      const sqLoad = `${40 + Math.min(12, weekNum * 1.5)} kg`;
      log[d] = { r: "d2", at: new Date(`${d}T06:40:00`).getTime() };
      setLog[d] = {
        d2: {
          d2a: [
            { reps: 8, load: sqLoad },
            { reps: 8, load: sqLoad },
            { reps: 8, load: sqLoad },
          ],
          d2d: [
            { reps: 9, load: "40 kg" },
            { reps: 9, load: "40 kg" },
            { reps: 9, load: "40 kg" },
          ],
        },
      };
      workouts.push({
        id: `w-${d}-leg`,
        type: "Strength",
        kind: "strength",
        start: `${d}T06:40:00`,
        end: `${d}T07:30:00`,
        min: 50,
        avgHr: 132,
        zones: { light: 18, moderate: 22, vigorous: 10, peak: 0 },
      });
    } else if (dow === 3) {
      // Jueves: running
      log[d] = { r: "d3", at: new Date(`${d}T19:05:00`).getTime() };
      workouts.push({
        id: `w-${d}-run`,
        type: "Run",
        kind: "run",
        start: `${d}T19:05:00`,
        end: `${d}T19:40:00`,
        min: 35,
        km: 4.5,
        avgHr: 148,
        zones: { light: 6, moderate: 14, vigorous: 12, peak: 3 },
      });
    } else if (dow === 5) {
      // Sábado: entreno libre con ejercicio personalizado
      freeSessions[d] = { exIds: ["cus_band_pull"] };
      setLog[d] = {
        free: {
          cus_band_pull: [
            { reps: 12, load: "8 kg" },
            { reps: 12, load: "8 kg" },
          ],
        },
      };
      workouts.push({
        id: `w-${d}-bike`,
        type: "Bike",
        kind: "bike",
        start: `${d}T08:30:00`,
        end: `${d}T09:10:00`,
        min: 40,
        avgHr: 135,
        zones: { light: 12, moderate: 20, vigorous: 8, peak: 0 },
      });
    }
  }

  soreness[shift(today, -1)] = { quads: true };
  calBusy.days[today] = { nightBusy: false, exam: false };

  const wins = [
    { id: "win_1", date: shift(today, -2), text: "SECRETO_WIN_PRIVADO: completé la semana sin saltar descanso." },
  ];
  const reviews = {
    [dkey(mondayOf(fromKey(today)))]: {
      good: "SECRETO_REVIEW_PRIVADO: buena constancia matutina.",
      adjust: "Acostarme 15 min antes.",
      at: 1732900000000,
    },
  };

  return {
    sleep,
    vitals,
    habits,
    dopamine,
    workouts,
    setLog,
    log,
    weekPlan,
    calBusy,
    soreness,
    freeSessions,
    customExercises,
    wins,
    reviews,
    healthPrefs: { sleepBaseMin: 450, age: 30, maxHr: null, hrvKind: "rmssd" },
    block: { week: 2 },
  };
}

// ───────────────────────── 1. COACH_SYSTEM_RULES ─────────────────────────

test("COACH_SYSTEM_RULES contiene reglas en español («tú»), bajo impacto, anti-alucinación y cero diagnóstico", () => {
  assert.equal(typeof COACH_SYSTEM_RULES, "string");
  assert.ok(COACH_SYSTEM_RULES.length > 150);
  assert.match(COACH_SYSTEM_RULES, /tú/i);
  assert.match(COACH_SYSTEM_RULES, /null|dataPending/i);
  assert.match(COACH_SYSTEM_RULES, /bajo impacto/i);
  assert.match(COACH_SYSTEM_RULES, /rodilla.*tobillo|tobillo.*rodilla/i);
  assert.match(COACH_SYSTEM_RULES, /sin saltos/i);
  assert.match(COACH_SYSTEM_RULES, /causalidad/i);
  assert.match(COACH_SYSTEM_RULES, /diagnóstic/i);
  assert.match(COACH_SYSTEM_RULES, /180 palabras/i);
});

// ───────────────────────── 2. unpackDataJson ─────────────────────────

test("unpackDataJson desempaqueta { v, at }, acepta objetos planos y filtra claves sensibles", () => {
  const wrapped = {
    sleep: { v: { "2026-11-30": { min: 440 } }, at: 1732900000000 },
    workouts: { v: [{ id: "w1", kind: "run", start: "2026-11-30T07:00:00", min: 30 }], at: 1732900000000 },
    block: { week: 2 }, // ya plano
    "@gh": { v: { token: "ghp_secret", repo: "user/private" }, at: 1732900000000 },
    "@gemini": { apiKey: "AIzaSecret" },
    "@at:habits": 1732900000000,
    "push/subs/device1": { endpoint: "https://push.example/secret" },
    token: "secret-token",
    email: "persona@ejemplo.com",
    unknownExtra: { foo: "bar" },
  };

  const out = unpackDataJson(wrapped);
  assert.deepEqual(out.sleep, { "2026-11-30": { min: 440 } });
  assert.equal(out.workouts.length, 1);
  assert.deepEqual(out.block, { week: 2 });

  assert.equal("@gh" in out, false);
  assert.equal("@gemini" in out, false);
  assert.equal("@at:habits" in out, false);
  assert.equal("push/subs/device1" in out, false);
  assert.equal("token" in out, false);
  assert.equal("email" in out, false);
  assert.equal("unknownExtra" in out, false);

  // Entradas vacías o inválidas no lanzan
  assert.deepEqual(unpackDataJson(null), {});
  assert.deepEqual(unpackDataJson(undefined), {});
  assert.deepEqual(unpackDataJson([]), {});
  assert.deepEqual(unpackDataJson("invalid"), {});
});

// ───────────────────────── 3. summarizeWindow ─────────────────────────

test("summarizeWindow agrega todas las secciones con datos completos", () => {
  const today = "2026-11-30";
  const st = buildSynthetic60dState(today);
  const res = summarizeWindow(st, { from: shift(today, -6), to: today });

  assert.deepEqual(res.range, { from: "2026-11-24", to: "2026-11-30", days: 7 });
  assert.equal(res.recovery.n, 7);
  assert.equal(typeof res.recovery.avg, "number");
  assert.ok(res.recovery.min <= res.recovery.avg && res.recovery.avg <= res.recovery.max);

  assert.equal(res.biometrics.n, 7);
  assert.equal(typeof res.biometrics.hrvMed, "number");
  assert.equal(typeof res.biometrics.rhrMed, "number");
  assert.equal(typeof res.biometrics.respMed, "number");
  assert.equal(typeof res.biometrics.spo2Med, "number");
  assert.equal(typeof res.biometrics.tempDevMed, "number");
  assert.equal(typeof res.biometrics.stressAvg, "number");
  assert.equal(typeof res.biometrics.stepsAvg, "number");

  assert.equal(res.sleep.n, 7);
  assert.ok(res.sleep.avgMin > 360);
  assert.equal(typeof res.sleep.medBedMin, "number");
  assert.equal(typeof res.sleep.avgScore, "number");
  assert.equal(typeof res.sleep.avgEff, "number");

  assert.ok(res.training.sessionsShift >= 2);
  assert.ok(res.training.sessionsFree >= 1);
  assert.ok(res.training.workoutsFitbit >= 3);
  assert.ok(res.training.totalMin > 0);
  assert.equal(typeof res.training.strainAvg, "number");
  assert.equal(typeof res.training.cardioLoadAvg, "number");
  assert.equal(typeof res.training.muscularLoadAvg, "number");
  assert.ok(res.training.activeDays >= 3);

  assert.equal(typeof res.habits.reqAllDaysPct, "number");
  assert.equal(typeof res.habits.avgReqRate, "number");
  assert.ok(Array.isArray(res.habits.byHabit) && res.habits.byHabit.length === 8);

  assert.equal(res.dopamine.daysWithData, 7);
  assert.ok(res.dopamine.cheapTotal > 0);
  assert.ok(Array.isArray(res.identityVotes) && res.identityVotes.length === 4);
  assert.ok(res.identityVotes.some((v) => v.votes > 0));
});

test("summarizeWindow devuelve null explícito (nunca 0 disfrazado) con estado vacío", () => {
  const res = summarizeWindow({}, { from: "2026-11-24", to: "2026-11-30" });
  assert.equal(res.range.days, 7);
  assert.deepEqual(res.recovery, { avg: null, min: null, max: null, lowDays: 0, highDays: 0, n: 0 });
  assert.equal(res.biometrics.n, 0);
  assert.equal(res.biometrics.hrvMed, null);
  assert.equal(res.biometrics.rhrMed, null);
  assert.equal(res.biometrics.stressAvg, null);
  assert.equal(res.biometrics.stepsAvg, null);
  assert.equal(res.sleep.n, 0);
  assert.equal(res.sleep.avgMin, null);
  assert.equal(res.sleep.medBedMin, null);
  assert.equal(res.sleep.avgScore, null);
  assert.equal(res.sleep.avgEff, null);
  assert.equal(res.training.strainAvg, null);
  assert.equal(res.training.cardioLoadAvg, null);
  assert.equal(res.training.muscularLoadAvg, null);
  assert.equal(res.habits.reqAllDaysPct, null);
  assert.equal(res.habits.avgReqRate, null);
  assert.equal(res.dopamine.daysWithData, 0);
});

// ───────────────────────── 4. comparePeriods ─────────────────────────

test("comparePeriods soporta todos los presets y rangos custom con highlights ordenados", () => {
  const today = "2026-11-30";
  const st = buildSynthetic60dState(today);

  const presets = [
    ["7d_vs_prev7d", 7, 7],
    ["14d_vs_prev14d", 14, 14],
    ["30d_vs_prev30d", 30, 30],
    ["week_vs_prev", 1, 1], // 2026-11-30 es lunes → 1 día vs 1 día
    ["month_vs_prev", 30, 30], // 1..30 nov vs 1..30 oct
  ];

  for (const [preset, curDays, prevDays] of presets) {
    const res = comparePeriods(st, { preset, today });
    assert.equal(res.preset, preset);
    assert.equal(res.current.range.days, curDays, `curDays para ${preset}`);
    assert.equal(res.previous.range.days, prevDays, `prevDays para ${preset}`);
    assert.ok(res.deltas && typeof res.deltas === "object");
    assert.ok(Array.isArray(res.highlights));
  }

  const monthComp = comparePeriods(st, { preset: "30d_vs_prev30d", today });
  assert.ok(monthComp.highlights.length >= 3 && monthComp.highlights.length <= 5);
  assert.ok(monthComp.deltas.hrvMed.diff > 0);
  assert.ok(monthComp.deltas.sleepAvgMin.diff > 0);

  const custom = comparePeriods(st, {
    rangeA: { from: "2026-11-20", to: "2026-11-24" },
    rangeB: { from: "2026-10-15", to: "2026-10-19" },
    today,
  });
  assert.equal(custom.preset, "custom");
  assert.equal(custom.current.range.from, "2026-11-20");
  assert.equal(custom.previous.range.from, "2026-10-15");

  const empty = comparePeriods({}, { preset: "7d_vs_prev7d", today });
  assert.equal(empty.deltas.recoveryAvg.diff, null);
  assert.deepEqual(empty.highlights, []);
});

// ───────────────────────── 5. computeStrengthProgression ─────────────────────────

test("computeStrengthProgression detecta progreso, estancamiento, customExercises y filtros", () => {
  const today = "2026-11-30";
  const st = {
    customExercises: [
      { id: "cus_curl", name: "Curl inclinado", primaryGroup: "biceps", secondaryGroups: [], reps: "8–12" },
    ],
    setLog: {
      "2026-11-01": {
        d1: {
          d1b1: [{ reps: 8, load: "40 kg" }, { reps: 8, load: "40 kg" }, { reps: 8, load: "40 kg" }],
          d1b2: [{ reps: 8, load: "10 kg" }, { reps: 8, load: "10 kg" }],
        },
        free: {
          cus_curl: [{ reps: 10, load: "10 kg" }, { reps: 10, load: "10 kg" }],
        },
      },
      "2026-11-10": {
        d1: {
          d1b1: [{ reps: 9, load: "42.5 kg" }, { reps: 9, load: "42.5 kg" }, { reps: 9, load: "42.5 kg" }],
          d1b2: [{ reps: 8, load: "10 kg" }, { reps: 8, load: "10 kg" }],
        },
        free: {
          cus_curl: [{ reps: 12, load: "10 kg" }, { reps: 12, load: "10 kg" }],
        },
      },
      "2026-11-20": {
        d1: {
          d1b1: [{ reps: 10, load: "45 kg" }, { reps: 10, load: "45 kg" }, { reps: 10, load: "45 kg" }],
          d1b2: [{ reps: 8, load: "10 kg" }, { reps: 8, load: "10 kg" }],
          dbrow: [{ reps: 12, load: "10 kg" }, { reps: 12, load: "10 kg" }], // sustituto en SUBS
        },
      },
    },
  };

  const all = computeStrengthProgression(st, { days: 90, today });
  assert.equal(all.length, 4);

  const subEx = all.find((e) => e.id === "dbrow");
  assert.equal(subEx.name, "Remo unilateral con mancuerna");
  assert.ok(subEx.groups.includes("lats"));

  const row = all.find((e) => e.id === "d1b1");
  assert.equal(row.name, "Remo inclinado con barra");
  assert.ok(row.groups.includes("upperBack"));
  assert.equal(row.sessionsCount, 3);
  assert.equal(row.firstTopKg, 40);
  assert.equal(row.lastTopKg, 45);
  assert.equal(row.maxKg, 45);
  assert.equal(row.deltaKg, 5);
  assert.equal(row.lastVolume, 1350);
  assert.equal(row.est1RM, 60); // Epley: 45 * (1 + 10/30) = 60
  assert.equal(row.stalled, false);
  assert.equal(row.nextTarget.type, "load"); // llegó al tope 10 de 8–10

  const press = all.find((e) => e.id === "d1b2");
  assert.equal(press.stalled, true); // 3 sesiones idénticas sin subir carga ni reps
  assert.equal(press.deltaKg, 0);

  const custom = all.find((e) => e.id === "cus_curl");
  assert.equal(custom.name, "Curl inclinado");
  assert.deepEqual(custom.groups, ["biceps"]);
  assert.equal(custom.stalled, false); // solo 2 sesiones y subió reps

  // Filtros
  assert.equal(computeStrengthProgression(st, { exerciseId: "d1b1", today }).length, 1);
  assert.equal(computeStrengthProgression(st, { muscleGroup: "biceps", today }).some((e) => e.id === "cus_curl"), true);
  const stalledOnly = computeStrengthProgression(st, { onlyStalled: true, today });
  assert.deepEqual(stalledOnly.map((e) => e.id), ["d1b2"]);
});

// ───────────────────────── 6. computeCorrelations ─────────────────────────

test("computeCorrelations calcula reliable: true con muestra suficiente y reliable: false con grupos chicos", () => {
  const today = "2026-11-30";
  const st = buildSynthetic60dState(today);

  const corr = computeCorrelations(st, { days: 60, minGroupN: 5, today });
  assert.ok(corr.length >= 10);

  // Pantallas vs duración de sueño (plantamos +40 min cuando screensOff)
  const screensSleep = corr.find((c) => c.id === "screens_sleep_min");
  assert.ok(screensSleep);
  assert.equal(screensSleep.reliable, true);
  assert.ok(screensSleep.whenTrue.n >= 5 && screensSleep.whenFalse.n >= 5);
  assert.ok(screensSleep.diff > 0);
  assert.equal(screensSleep.direction, "positive");

  // Oficina vs pasos (plantamos ~9200 vs ~6100)
  const officeSteps = corr.find((c) => c.id === "office_steps");
  assert.ok(officeSteps);
  assert.equal(officeSteps.reliable, true);
  assert.ok(officeSteps.diff > 2000);

  // Verificar que los 5 dominios fisiológicos están evaluados
  for (const id of [
    "screens_sleep_min",
    "dopa_sleep_min",
    "strain_recovery",
    "evening_bedtime",
    "office_steps",
  ]) {
    assert.ok(corr.some((c) => c.id === id), `Falta correlación ${id}`);
  }

  // Con muestra muy pequeña (< minGroupN) → reliable: false
  const smallState = {
    habits: {
      "2026-11-27": { o_screens: true },
      "2026-11-28": { o_screens: false },
    },
    sleep: {
      "2026-11-28": { min: 450, bed: "22:30", wake: "06:00" },
      "2026-11-29": { min: 380, bed: "23:55", wake: "06:15" },
    },
  };
  const smallCorr = computeCorrelations(smallState, { days: 14, minGroupN: 5, today: "2026-11-30" });
  const sc = smallCorr.find((c) => c.id === "screens_sleep_min");
  assert.equal(sc.whenTrue.n, 1);
  assert.equal(sc.whenFalse.n, 1);
  assert.equal(sc.diff, 70);
  assert.equal(sc.reliable, false);
});

// ───────────────────────── 7. buildCoachDigest ─────────────────────────

test("buildCoachDigest es compacto (< 8192 B, objetivo 3.5–5.5 KB) y excluye journal por defecto", () => {
  const today = "2026-11-30";
  const st = buildSynthetic60dState(today);

  const digest = buildCoachDigest(st, { today });
  const serialized = JSON.stringify(digest);
  const bytes = Buffer.byteLength(serialized, "utf8");

  assert.ok(bytes < 8192, `Digest demasiado grande: ${bytes} bytes`);
  assert.ok(bytes >= 2500 && bytes <= 6200, `Tamaño esperado ~3.5–5.5 KB, obtenido: ${bytes} bytes`);

  // Privacidad: sin journal por defecto
  assert.equal(digest.meta.journalIncluded, false);
  assert.equal("journal" in digest, false);
  assert.equal(serialized.includes("SECRETO_WIN_PRIVADO"), false);
  assert.equal(serialized.includes("SECRETO_REVIEW_PRIVADO"), false);

  // Estructura requerida
  assert.equal(digest.today.dataPending, false);
  assert.ok(digest.today.recovery && digest.today.recovery.score != null);
  assert.ok(digest.trends.hrv && digest.trends.trainingLoads && digest.trends.cardioFocus);
  assert.ok(digest.comparisons.week && digest.comparisons.month);
  assert.ok(digest.strength.topProgressing.length <= 5);
  assert.ok(digest.strength.stalled.length <= 5);
  assert.ok(digest.strength.recentRecords.length <= 5);
  assert.ok(digest.correlations.length <= 5);

  // Con includeJournal: true incluye journal controlado
  const withJournal = buildCoachDigest(st, { today, includeJournal: true });
  assert.equal(withJournal.meta.journalIncluded, true);
  assert.ok(withJournal.journal);
  assert.equal(withJournal.journal.wins.length, 1);
  assert.equal(withJournal.journal.reviews.length, 1);
});

test("buildCoachDigest marca dataPending: true en mañanas sin sincronizar, respeta zones: null / noHr: true y tolera estado vacío", () => {
  const today = "2026-11-30";

  // Mañana sin sueño ni HRV/RHR para hoy, pero con entrenos sin pulso/zonas
  const morningState = {
    sleep: { "2026-11-29": { min: 430, bed: "22:50", wake: "06:00" } },
    vitals: {
      "2026-11-29": { hrv: 62, rhr: 56, steps: 8000 },
      "2026-11-30": { steps: 450 }, // sin hrv ni rhr todavía
    },
    workouts: [
      { id: "w_nohr", type: "Strength", kind: "strength", start: "2026-11-28T07:00:00", min: 40, zones: { light: 10, moderate: 10, vigorous: 0, peak: 0 }, noHr: true },
      { id: "w_nullz", type: "Walk", kind: "walk", start: "2026-11-29T17:00:00", min: 30, zones: null },
    ],
  };

  const dMorning = buildCoachDigest(morningState, { today });
  assert.equal(dMorning.today.dataPending, true);
  assert.equal(dMorning.today.recovery.mode, "missing");
  assert.equal(dMorning.today.recovery.score, null);
  assert.equal(dMorning.today.bevelAdjustment, null);
  assert.equal(dMorning.trends.cardioFocus, null);

  // En getDayDetail un entreno con noHr: true siempre reporta zones: null
  const det = getDayDetail(morningState, { from: "2026-11-28", to: "2026-11-28" });
  assert.equal(det[0].workouts[0].zones, null);

  // Estado completamente vacío sin excepciones
  const dEmpty = buildCoachDigest({}, { today });
  assert.equal(dEmpty.today.dataPending, true);
  assert.equal(dEmpty.today.sleep, null);
  assert.equal(dEmpty.trends.cardioFocus, null);
  assert.equal("journal" in dEmpty, false);
});

// ───────────────────────── 8. getDayDetail ─────────────────────────

test("getDayDetail respeta tope de 14 días y excluye journal por defecto", () => {
  const today = "2026-11-30";
  const st = buildSynthetic60dState(today);

  // Exactamente 14 días funciona
  const rows14 = getDayDetail(st, { from: "2026-11-17", to: "2026-11-30" });
  assert.equal(rows14.length, 14);
  assert.equal(rows14[0].date, "2026-11-17");
  assert.equal(rows14[13].date, "2026-11-30");
  assert.equal("wins" in rows14[13], false);
  assert.equal("review" in rows14[13], false);
  assert.ok(rows14[13].bevel && rows14[13].vitals && rows14[13].sleep);

  // 15 días lanza RangeError claro
  assert.throws(
    () => getDayDetail(st, { from: "2026-11-16", to: "2026-11-30" }),
    (err) => err instanceof RangeError && /14/.test(err.message),
  );

  // Con includeJournal: true expone wins y review
  const rowsJournal = getDayDetail(st, { from: "2026-11-28", to: "2026-11-30", includeJournal: true });
  assert.equal(rowsJournal[0].wins.length, 1);
  assert.ok(rowsJournal[2].review && rowsJournal[2].review.good.includes("SECRETO_REVIEW_PRIVADO"));
});

// ───────────────────────── 9. getLongTermHealth ─────────────────────────

test("getLongTermHealth combina health y workouts por semana y tipo, y maneja estado vacío", () => {
  const today = "2026-11-30";
  const st = {
    health: [
      { weekStart: "2026-11-09", totalSteps: 56000, avgSteps: 8000, sleepAvgMin: 430, restingHr: 57, weightKg: 73.2 },
      { weekStart: "2026-11-14", totalSteps: 63000, avgSteps: 9000, sleepAvgMin: 450, restingHr: 55, weightKg: 72.6 }, // sábado -> alinea a lunes 2026-11-16
      { weekStart: "2026-11-23", hidden: true, totalSteps: 99999 }, // oculta -> se ignora
    ],
    workouts: [
      { id: "lt1", kind: "strength", start: "2026-11-10T07:00:00", min: 45 },
      { id: "lt2", kind: "run", start: "2026-11-12T07:00:00", min: 30 },
      { id: "lt3", kind: "bike", start: "2026-11-18T07:00:00", min: 40 },
    ],
  };

  const lt = getLongTermHealth(st, { weeks: 12, today });
  assert.equal(lt.range.weeks, 12);
  assert.equal(lt.weeks.length, 2);

  const w1 = lt.weeks.find((w) => w.weekStart === "2026-11-09");
  assert.ok(w1 && w1.health);
  assert.equal(w1.health.avgSteps, 8000);
  assert.equal(w1.workouts.count, 2);
  assert.equal(w1.workouts.totalMin, 75);
  assert.equal(w1.workouts.byKind.strength.min, 45);
  assert.equal(w1.workouts.byKind.run.min, 30);

  const w2 = lt.weeks.find((w) => w.weekStart === "2026-11-16");
  assert.ok(w2 && w2.health);
  assert.equal(w2.health.avgSteps, 9000);
  assert.equal(w2.workouts.byKind.bike.min, 40);

  assert.equal(lt.summary.weeksWithHealth, 2);
  assert.equal(lt.summary.totalWorkouts, 3);
  assert.equal(lt.summary.totalWorkoutMin, 115);
  assert.equal(lt.summary.avgSteps.value, 8500);
  assert.equal(lt.summary.avgSteps.n, 2);
  assert.equal(lt.summary.weightKg.delta, -0.6);

  // Estado vacío
  const empty = getLongTermHealth({}, { weeks: 200, today });
  assert.equal(empty.range.weeks, 156); // tope 156 semanas
  assert.equal(empty.weeks.length, 0);
  assert.equal(empty.summary.avgWeeklyWorkoutMin, null);
  assert.equal(empty.summary.avgSteps.value, null);
  assert.equal(empty.summary.weightKg.delta, null);
});

test("insights soporta las 8 categorías y separa caminatas cotidianas como actividad extra", () => {
  const st = {
    workouts: [
      { id: "i1", type: "Fútbol", kind: "other", exerciseType: "SOCCER", start: "2026-11-24T19:00:00", min: 60 },
      { id: "i2", type: "HIIT", kind: "strength", exerciseType: "HIIT", start: "2026-11-25T07:00:00", min: 30 },
      { id: "i3", type: "Yoga", kind: "other", start: "2026-11-26T07:00:00", min: 25 },
      { id: "i4", type: "Senderismo", kind: "walk", exerciseType: "HIKING", start: "2026-11-27T08:00:00", min: 50 },
      { id: "i5", type: "Caminata", kind: "walk", exerciseType: "WALKING", start: "2026-11-28T18:00:00", min: 40 },
    ],
  };

  const sum = summarizeWindow(st, { from: "2026-11-23", to: "2026-11-29" });
  assert.equal(sum.training.workoutsFitbit, 4);
  assert.equal(sum.training.totalMin, 165);
  assert.equal(sum.training.activeDays, 4); // caminata extra no suma día de entreno
  assert.deepEqual(sum.training.extraActivity, { count: 1, min: 40 });
  assert.deepEqual(sum.training.byKind.sport, { count: 1, min: 60 });
  assert.deepEqual(sum.training.byKind.cardio, { count: 1, min: 30 });
  assert.deepEqual(sum.training.byKind.mobility, { count: 1, min: 25 });
  assert.deepEqual(sum.training.byKind.walk, { count: 1, min: 50 });

  const detail = getDayDetail(st, { from: "2026-11-24", to: "2026-11-28" });
  const daySoccer = detail.find((d) => d.date === "2026-11-24");
  const dayWalk = detail.find((d) => d.date === "2026-11-28");
  assert.equal(daySoccer.workouts[0].kind, "sport");
  assert.equal(daySoccer.workouts[0].kindLabel, "Deporte");
  assert.equal(daySoccer.workouts[0].extraActivity, false);
  assert.equal(dayWalk.workouts[0].extraActivity, true);

  const lt = getLongTermHealth(st, { weeks: 4, today: "2026-11-30" });
  assert.equal(lt.summary.totalWorkouts, 4);
  assert.equal(lt.summary.totalWorkoutMin, 165);
  assert.equal(lt.summary.totalExtraActivities, 1);
  assert.equal(lt.summary.totalExtraMin, 40);
});

test("insights maneja workoutLinks, linkedTo en getDayDetail y protección de rodilla tras Fútbol", () => {
  const st = {
    workouts: [
      { id: "2026-11-24T19:00-sport", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: "2026-11-24T19:00:00", min: 60 },
      { id: "2026-11-25T07:00-cardio", type: "HIIT", kind: "cardio", exerciseType: "HIIT", start: "2026-11-25T07:00:00", min: 30 },
    ],
    workoutLinks: {
      "2026-11-25T07:00-cardio": "d4",
    },
  };

  const unpacked = unpackDataJson(st);
  assert.deepEqual(unpacked.workoutLinks, { "2026-11-25T07:00-cardio": "d4" });

  const det = getDayDetail(st, { from: "2026-11-24", to: "2026-11-25" });
  assert.equal(det[0].workouts[0].linkedTo, "d3");
  assert.equal(det[0].workouts[0].linkSource, "auto");
  assert.equal(det[1].workouts[0].linkedTo, "d4");
  assert.equal(det[1].workouts[0].linkSource, "manual");

  const sum = summarizeWindow(st, { from: "2026-11-23", to: "2026-11-29" });
  assert.equal(sum.training.sessionsFitbit, 2);

  // Al día siguiente de fútbol (2026-11-25), buildCoachDigest no recomienda d2 ni d3
  const digest = buildCoachDigest({
    workouts: [{ id: "2026-11-24T19:00-sport", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: "2026-11-24T19:00:00", min: 60 }],
    weekPlan: { "2026-11-23": { office: Array(7).fill(false), night: Array(7).fill(false), plan: ["d1", "d2", "d3", null, "d4", null, null] } },
  }, { today: "2026-11-25" });
  const rec = digest.today.muscleReadiness.recommendation;
  assert.notEqual(rec.rid, "d2");
  assert.notEqual(rec.rid, "d3");
  assert.match(rec.reason, /Fútbol/i);
});

test("PR 3: insights buildCoachDigest contempla weekPlan.pinned y weekPlan.plannedFitbit sin errores", () => {
  const digestPinned = buildCoachDigest({
    weekPlan: {
      "2026-11-23": {
        office: Array(7).fill(false),
        night: Array(7).fill(false),
        pinned: { 0: "d3" },
        plan: ["d1", null, "d2", "d3", null, "d4", null],
      },
    },
  }, { today: "2026-11-23" });
  assert.equal(digestPinned.today.calendar.plannedRid, "d3");
  assert.equal(digestPinned.today.calendar.pinned, true);

  const digestSport = buildCoachDigest({
    weekPlan: {
      "2026-11-23": {
        office: Array(7).fill(false),
        night: Array(7).fill(false),
        plannedFitbit: {
          1: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" },
        },
        plan: ["d1", "d2", null, null, "d4", null, null],
      },
    },
  }, { today: "2026-11-24" });
  assert.equal(digestSport.today.calendar.plannedRid, null);
  assert.equal(digestSport.today.calendar.plannedFitbit.exerciseType, "SOCCER");
});

test("PR 7: computeBodyReadiness integra hoy y mañana, assumePlannedToday, domingo→lunes y privacidad", () => {
  const today = "2026-11-29"; // domingo
  const state = {
    weekPlan: {
      "2026-11-23": {
        office: Array(7).fill(false),
        night: Array(7).fill(false),
        targets: { d1: 1, d2: 1, d3: 1, d4: 1 },
        plan: ["d1", null, "d2", "d3", null, "d4", "d1"],
      },
      "2026-11-30": {
        office: Array(7).fill(false),
        night: Array(7).fill(false),
        plan: ["d2", null, null, null, null, null, null],
      },
    },
    log: {
      "2026-11-23": { r: "d1" },
      "2026-11-25": { r: "d2" },
    },
    workouts: [
      { id: "soc-today", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", min: 55, start: `${today}T17:00:00` },
    ],
    reviews: { "2026-11-23": { good: "SECRETO_REVIEW", adjust: "SECRETO" } },
    wins: [{ id: "w1", date: today, text: "SECRETO_WIN" }],
  };

  const res = computeBodyReadiness(state, { today });
  const serialized = JSON.stringify(res);
  assert.equal(serialized.includes("SECRETO_REVIEW"), false);
  assert.equal(serialized.includes("SECRETO_WIN"), false);
  assert.equal(res.date, today);
  assert.equal(res.tomorrowDate, "2026-11-30");
  assert.equal(res.today.groups.length, 11);
  assert.equal(res.tomorrow.groups.length, 11);
  assert.ok(res.tomorrow.lowerBodyProtection);
  assert.ok(!res.tomorrow.options.some((o) => o.rid === "d2" || o.rid === "d3"));
  assert.equal(res.tomorrow.plannedRid, "d2");

  // Con deporte planeado hoy y assumePlannedToday: true
  const simState = {
    weekPlan: {
      "2026-11-23": {
        office: Array(7).fill(false),
        night: Array(7).fill(false),
        plannedFitbit: { 0: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" } },
        plan: [null, "d2", null, null, null, null, null],
      },
    },
  };
  const sim = computeBodyReadiness(simState, { today: "2026-11-23", assumePlannedToday: true });
  assert.equal(sim.tomorrow.assumedToday?.kind, "fitbit");
  assert.ok(sim.tomorrow.lowerBodyProtection?.simulated);
  assert.ok(!sim.tomorrow.options.some((o) => o.rid === "d2" || o.rid === "d3"));

  // buildCoachDigest incluye muscleReadiness.tomorrow compacto
  const digest = buildCoachDigest(state, { today });
  assert.ok(digest.today.muscleReadiness.tomorrow);
  assert.ok(Array.isArray(digest.today.muscleReadiness.tomorrow.options));
  assert.equal(digest.today.muscleReadiness.tomorrow.lowerBodyProtection, true);
});
