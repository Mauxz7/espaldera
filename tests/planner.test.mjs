import test from "node:test";
import assert from "node:assert/strict";
import { rankPlans, scorePlan, MAIN, computeStreak } from "../src/lib/planner.js";

const OFFICE = [true, false, true, true, true, false, false]; // Lun…Dom
const NONE = Array(7).fill(false);
const valid = (plans) => plans.filter((p) => p.score < 900);
// Semana de 4 sesiones anterior al programa 2027: varios tests prueban la mecánica del planificador con ella.
const LEGACY = { d1: 1, d2: 1, d3: 1, d4: 1, d5: 0 };

test("coloca las cuatro sesiones", () => {
  const best = rankPlans(OFFICE, {}, 0, NONE)[0].arr;
  for (const m of MAIN) assert.ok(best.includes(m), `falta ${m}`);
});

test("running nunca va el día después de pierna", () => {
  for (const office of [OFFICE, NONE, Array(7).fill(true)]) {
    for (const p of valid(rankPlans(office, {}, 0, NONE))) {
      p.arr.forEach((r, i) => assert.ok(!(r === "d3" && p.arr[i - 1] === "d2"), p.arr.join()));
    }
  }
});

test("una noche libre en día de oficina se aprovecha", () => {
  const night = [true, false, false, false, false, false, false];
  assert.ok(rankPlans(OFFICE, {}, 0, night)[0].arr[0], "el lunes debería tener sesión");
});

test("respeta lo ya registrado y solo planifica de hoy en adelante", () => {
  const best = rankPlans(OFFICE, { 1: "d2" }, 2, NONE)[0].arr;
  assert.equal(best[1], "d2");
  assert.equal(best[0], null);
  assert.equal(best.filter((r) => r === "d2").length, 1);
});

test("entrenar en día de oficina penaliza", () => {
  const home = scorePlan(["d1", null, null, null, null, null, null], NONE, NONE);
  const office = scorePlan(["d1", null, null, null, null, null, null], [true, false, false, false, false, false, false], NONE);
  assert.ok(office > home);
});

// N2 · entrenos de Fitbit en el plan semanal
import { weekState, buildWeekState, fitbitWeek, fitbitSession, FIT_SESSION_MIN, pruneWorkoutLinks } from "../src/lib/planner.js";

const MK = "2026-11-09"; // lunes
const at = (day, h, kind, min, type = "Entreno") => ({ id: `${day}-${kind}`, kind, min, type, start: new Date(2026, 10, day, h, 0).toISOString() });

test("fitbitWeek agrupa por día local y distingue sesión de esfuerzo", () => {
  const keys = Array.from({ length: 7 }, (_, i) => `2026-11-${String(9 + i).padStart(2, "0")}`);
  const fit = fitbitWeek([
    at(9, 7, "strength", 45, "Fuerza"),
    at(10, 18, "other", 60, "Racket sports"),
    at(11, 7, "walk", 15),
    { id: "golf-1", kind: "sport", type: "Golf", exerciseType: "GOLF", min: 90, start: new Date(2026, 10, 12, 8, 0).toISOString() },
    { id: "yoga-1", kind: "mobility", type: "Yoga", exerciseType: "YOGA", min: 35, start: new Date(2026, 10, 13, 7, 0).toISOString() },
    at(20, 7, "run", 30),
  ], keys);
  assert.equal(fit[0].session.kind, "strength");
  assert.equal(fit[0].sessionSlot, "d1");
  assert.equal(fit[1].session.kind, "sport");
  assert.equal(fit[1].sessionSlot, "d3");
  assert.equal(fit[1].effort, true);
  assert.equal(fit[2].effort, false);
  assert.equal(fit[3].session, null, "Golf no sustituye rutina por defecto");
  assert.equal(fit[3].effort, true);
  assert.equal(fit[4].session, null, "Yoga no sustituye rutina por defecto");
  assert.equal(fit[4].effort, true);
  assert.ok(fit.slice(5).every((f) => f === null), "un entreno de otra semana no cuenta");
  assert.equal(fitbitWeek([at(9, 7, "strength", FIT_SESSION_MIN - 1)], keys)[0].session, null);
});

test("fitbitWeek separa caminatas cotidianas como actividad extra sin esfuerzo ni sesión; senderismo/deportes sí cuentan", () => {
  const keys = Array.from({ length: 7 }, (_, i) => `2026-11-${String(9 + i).padStart(2, "0")}`);
  const fit = fitbitWeek([
    { id: "walk-long", kind: "walk", type: "Caminata", exerciseType: "WALKING", min: 50, start: new Date(2026, 10, 9, 17, 0).toISOString() },
    { id: "hike", kind: "walk", type: "Senderismo", exerciseType: "HIKING", min: 45, start: new Date(2026, 10, 10, 8, 0).toISOString() },
    { id: "soccer", kind: "sport", type: "Fútbol", exerciseType: "SOCCER", min: 60, start: new Date(2026, 10, 11, 19, 0).toISOString() },
    { id: "hiit", kind: "cardio", type: "HIIT", exerciseType: "HIIT", min: 35, start: new Date(2026, 10, 12, 7, 0).toISOString() },
  ], keys);

  // Lunes: solo caminata de 50 min -> extra, cero training, cero effort, cero session
  assert.equal(fit[0].count, 0);
  assert.equal(fit[0].total, 0);
  assert.equal(fit[0].extraCount, 1);
  assert.equal(fit[0].extraMin, 50);
  assert.equal(fit[0].effort, false);
  assert.equal(fit[0].session, null);

  // Martes: senderismo 45 min -> entrenamiento, dispara effort
  assert.equal(fit[1].count, 1);
  assert.equal(fit[1].total, 45);
  assert.equal(fit[1].extraCount, 0);
  assert.equal(fit[1].effort, true);

  // Miércoles y jueves: fútbol y HIIT -> entrenamiento y effort
  assert.equal(fit[2].training[0].kind, "sport");
  assert.equal(fit[2].effort, true);
  assert.equal(fit[3].training[0].kind, "cardio");
  assert.equal(fit[3].effort, true);
});

test("fitbitSession usa la sesión planeada del mismo tipo o la siguiente pendiente", () => {
  assert.equal(fitbitSession("strength", "d2", []), "d2");
  assert.equal(fitbitSession("strength", "d3", []), "d1");
  assert.equal(fitbitSession("strength", null, ["d1"]), "d5", "tras Empuje sigue Tracción");
  assert.equal(fitbitSession("run", "d1", []), "d3");
  assert.equal(fitbitSession("run", null, ["d3"]), "d3", "el programa tiene 2 carreras");
  assert.equal(fitbitSession("run", null, ["d3", "d3"]), null);
  assert.equal(fitbitSession("other", "d1", []), null);
  assert.equal(fitbitSession("strength", null, ["d1", "d2", "d4"]), "d5");
  assert.equal(fitbitSession("strength", null, ["d1", "d2", "d4", "d5"]), null);
});

test("un entreno de fuerza en Fitbit cuenta como la sesión planeada y no se vuelve a planear", () => {
  const weekPlan = { [MK]: { office: NONE, night: NONE, plan: ["d1", null, "d3", null, "d2", "d4", null] } };
  const ws = weekState(weekPlan, {}, MK, [at(9, 7, "strength", 40, "Fuerza")]);
  assert.equal(ws.fixed[0], "d1");
  assert.equal(ws.fromFitbit[0], "d1");
  assert.equal(ws.arr.filter((r) => r === "d1").length, 1);
});

test("lo marcado en Espaldera tiene prioridad sobre Fitbit", () => {
  const ws = weekState({}, { "2026-11-09": { r: "d4" } }, MK, [at(9, 7, "strength", 40)]);
  assert.equal(ws.fixed[0], "d4");
  assert.equal(ws.fromFitbit[0], undefined);
});

test("después de raqueta o fútbol no se pone pierna al día siguiente", () => {
  const sport = [at(13, 18, "other", 60, "Racket sports")]; // viernes
  const ws = weekState({}, {}, MK, sport);
  assert.equal(ws.effort[4], true);
  const fixed = { 0: "d1", 2: "d3", 3: "d4" };
  assert.equal(rankPlans(NONE, fixed, 5, NONE, null, null, null, null, LEGACY)[0].arr[5], "d2", "sin Fitbit, pierna caería el sábado");
  const best = rankPlans(NONE, fixed, 5, NONE, ws.effort, null, null, null, LEGACY)[0].arr;
  assert.notEqual(best[5], "d2", best.join());
  assert.equal(best[6], "d2", "la pierna se mueve al domingo");
});

// Continuidad entre semanas: el lunes se planea sabiendo lo del sábado y el domingo.
import { weekTail } from "../src/lib/planner.js";

const HOME = Array(7).fill(false);
const mon = (r) => [r, null, null, null, null, null, null];

test("scorePlan con la cola: nunca correr el lunes después de pierna el domingo", () => {
  assert.ok(scorePlan(mon("d3"), HOME, HOME, null, null, { r1: "d2" }) >= 1000);
  assert.ok(scorePlan(mon("d3"), HOME, HOME, null, null, null) < 1000);
});

test("scorePlan con la cola: deporte fuerte el domingo pesa sobre pierna el lunes; sábado+domingo+lunes = tres seguidos", () => {
  const base = scorePlan(mon("d2"), HOME, HOME, null, null, null);
  assert.equal(scorePlan(mon("d2"), HOME, HOME, null, null, { effort1: true }) - base, 10);
  // d5 (Tracción) no tiene el lunes como día habitual: cuenta como días seguidos.
  const two = scorePlan(mon("d5"), HOME, HOME, null, null, { r1: "d4" });
  const three = scorePlan(mon("d5"), HOME, HOME, null, null, { r1: "d4", r2: "d2" });
  assert.equal(three - two, 8);
});

test("weekTail: lo registrado manda; lo planeado solo cuenta si ese día aún no pasa", () => {
  const plan = { "2026-11-09": { office: HOME, night: HOME, plan: [null, null, null, null, null, "d1", "d2"] } };
  assert.equal(weekTail(plan, {}, "2026-11-16", [], null, "2026-11-15").r1, "d2"); // domingo: vista previa con lo planeado
  assert.equal(weekTail(plan, {}, "2026-11-16", [], null, "2026-11-16").r1, null); // lunes: el domingo pasó sin entreno
  assert.equal(weekTail(plan, { "2026-11-15": { r: "d4" } }, "2026-11-16", [], null, "2026-11-16").r1, "d4");
});

test("weekState: el lunes que sigue a pierna del domingo no es running", () => {
  const ws = weekState({}, { "2026-11-15": { r: "d2" } }, "2026-11-16", [], null, { today: "2026-11-15" });
  assert.equal(ws.tail.r1, "d2");
  assert.notEqual(ws.arr[0], "d3");
});

// Integración Bevel en planner.js (100% retrocompatible + ajustes por recuperación)
import { applyBevelAdjustment, normalizeBevelSignal } from "../src/lib/planner.js";

test("retrocompatibilidad: sin datos Bevel, scorePlan, rankPlans y weekState devuelven exactamente lo mismo", () => {
  const plan = { [MK]: { office: OFFICE, night: NONE, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const a = weekState(plan, {}, MK, [], null, { today: "2026-11-10" });
  const b = weekState(plan, {}, MK, [], null, { today: "2026-11-10", bevel: null });
  assert.deepEqual(a.arr, b.arr);
  assert.equal(a.bevelAdjustment, null);
  assert.equal(normalizeBevelSignal(null), null);
});

test("Bevel recuperación baja (<=33%): cambia sesión exigente de hoy a 'low' y reacomoda la sesión pendiente", () => {
  // Semana del lunes 2026-11-09; hoy es martes 2026-11-10 con d2 planeada y lunes d1 ya completado.
  const weekPlan = { [MK]: { office: HOME, night: HOME, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const log = { "2026-11-09": { r: "d1" } };
  const bevelDay = {
    date: "2026-11-10",
    recovery: { score: 25, zone: "low", alert: null },
    strain: { score: 10, target: { min: 15, max: 35, label: "Suave" } },
  };
  const ws = weekState(weekPlan, log, MK, [], null, { today: "2026-11-10", bevelDay });
  assert.equal(ws.arr[0], "d1", "la sesión completada del lunes no se toca");
  assert.equal(ws.arr[1], "low", "hoy pasa a Modo Baja Energía");
  assert.ok(ws.arr.slice(2).includes("d2"), "d2 se reacomoda en el resto de la semana");
  assert.ok(ws.arr.slice(2).includes("d3"), "d3 sigue en la semana");
  assert.ok(ws.arr.slice(2).includes("d4"), "d4 sigue en la semana");
  // Nunca running el día después de pierna
  ws.arr.forEach((r, i) => assert.ok(!(r === "d3" && ws.arr[i - 1] === "d2"), ws.arr.join()));
  assert.equal(ws.bevelAdjustment.applied, true);
  assert.equal(ws.bevelAdjustment.originalCode, "d2");
  assert.equal(ws.bevelAdjustment.recommendedCode, "low");
  assert.equal(ws.bevelAdjustment.zone, "low");
  assert.equal(ws.bevelAdjustment.recoveryScore, 25);
  assert.ok(ws.bevelAdjustment.movedToDate > "2026-11-10");
  assert.match(ws.bevelAdjustment.reason, /Baja Energía/i);
});

test("Bevel biometrics_off: cambia sesión exigente a descanso activo (null) y reacomoda la sesión", () => {
  const weekPlan = { [MK]: { office: HOME, night: HOME, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const bevelDay = {
    date: "2026-11-10",
    recovery: { score: 48, zone: "mid", alert: "biometrics_off" },
    strain: { score: 0, target: { min: 15, max: 35, label: "Suave" } },
  };
  const ws = weekState(weekPlan, { "2026-11-09": { r: "d1" } }, MK, [], null, { today: "2026-11-10", bevelDay });
  assert.equal(ws.arr[1], null);
  assert.equal(ws.bevelAdjustment.applied, true);
  assert.equal(ws.bevelAdjustment.action, "rest");
  assert.equal(ws.bevelAdjustment.originalCode, "d2");
  assert.ok(ws.arr.slice(2).includes("d2"));
});

test("Bevel nunca sobrescribe una sesión ya completada en log o Fitbit", () => {
  const weekPlan = { [MK]: { office: HOME, night: HOME, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const lowBevel = { recovery: { score: 20, zone: "low", alert: null }, strain: { target: { min: 15, max: 35, label: "Suave" } } };

  // Completada en log
  const wsLog = weekState(weekPlan, { "2026-11-10": { r: "d2" } }, MK, [], null, { today: "2026-11-10", bevelDay: lowBevel });
  assert.equal(wsLog.arr[1], "d2");
  assert.equal(wsLog.bevelAdjustment.applied, false);

  // Completada en Fitbit
  const wsFit = weekState(weekPlan, {}, MK, [at(10, 7, "strength", 40, "Fuerza")], null, { today: "2026-11-10", bevelDay: lowBevel });
  assert.equal(wsFit.arr[1], "d2");
  assert.equal(wsFit.fromFitbit[1], "d2");
  assert.equal(wsFit.bevelAdjustment.applied, false);
});

test("Bevel recuperación media (34–66%): separa días exigentes seguidos si hay margen o sugiere controlar RIR", () => {
  // Lunes d1 ya hecho; martes (hoy) tiene d2 pegado a lunes, con miércoles..domingo libres para separar
  const weekPlan = { [MK]: { office: HOME, night: HOME, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const midBevel = {
    recovery: { score: 52, zone: "mid", alert: null },
    strain: { score: 15, target: { min: 35, max: 60, label: "Moderado" } },
  };
  const ws = weekState(weekPlan, { "2026-11-09": { r: "d1" } }, MK, [], null, { today: "2026-11-10", bevelDay: midBevel });
  assert.equal(ws.arr[0], "d1");
  assert.equal(ws.arr[1], null, "separa martes del lunes ya hecho cuando hay margen");
  assert.equal(ws.bevelAdjustment.applied, true);
  assert.equal(ws.bevelAdjustment.action, "unstack");
  for (const m of MAIN) assert.ok(ws.arr.includes(m), `no pierde ${m}`);

  // Cuando no está apilado (lunes libre, martes d2, miércoles libre): mantiene sesión y da guía de RIR/Target Strain
  const spacedPlan = { [MK]: { office: HOME, night: HOME, plan: [null, "d2", null, "d3", null, "d4", "d1"] } };
  const wsKeep = weekState(spacedPlan, {}, MK, [], null, { today: "2026-11-10", bevelDay: midBevel });
  assert.equal(wsKeep.arr[1], "d2");
  assert.equal(wsKeep.bevelAdjustment.applied, false);
  assert.equal(wsKeep.bevelAdjustment.action, "control_effort");
  assert.match(wsKeep.bevelAdjustment.reason, /RIR/i);
});

test("Bevel recuperación alta (67–100%): favorece sesión diferida o de mayor carga respetando exámenes de calendario", () => {
  // Lunes d2 se saltó/quedó atrás (!fixed[0]) y martes (hoy) era descanso; con recuperación alta adelanta d2 a hoy
  const weekPlan = { [MK]: { office: HOME, night: HOME, plan: ["d2", null, null, "d3", null, "d4", "d1"] } };
  const highBevel = {
    recovery: { score: 86, zone: "high", alert: null },
    strain: { score: 5, target: { min: 60, max: 85, label: "Óptimo" } },
  };
  const ws = weekState(weekPlan, {}, MK, [], null, { today: "2026-11-10", bevelDay: highBevel });
  assert.ok(MAIN.includes(ws.arr[1]), "aprovecha recuperación alta para recuperar sesión diferida");
  assert.equal(ws.bevelAdjustment.applied, true);
  assert.equal(ws.bevelAdjustment.action, "prioritize");

  // Con examen hoy en calBusy, NO mete una sesión exigente en un día de descanso por recuperación alta
  const calBusy = { days: { "2026-11-10": { exam: "Parcial", nightBusy: true } } };
  const wsExam = weekState(weekPlan, {}, MK, [], calBusy, { today: "2026-11-10", bevelDay: highBevel });
  assert.equal(wsExam.arr[1], null);
  assert.equal(wsExam.bevelAdjustment.applied, false);
});

test("applyBevelAdjustment ignora semanas que no contienen today", () => {
  const res = applyBevelAdjustment({
    arr: ["d1", null, "d2", null, "d3", "d4", null],
    keys: ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"],
    office: HOME,
    night: HOME,
    fixed: {},
    effort: Array(7).fill(false),
    exam: Array(7).fill(false),
    tail: null,
    todayIdx: -1,
    bevel: { recovery: { score: 20, zone: "low" } },
  });
  assert.equal(res.bevelAdjustment, null);
  assert.deepEqual(res.arr, ["d1", null, "d2", null, "d3", "d4", null]);
});

test("Bevel acepta el historial completo { byDate, today }, domingo sin huecos y recuperación alta intercambia d1 por d2", () => {
  // Domingo (último día de la semana) con recuperación baja: pasa a 'low' y pospone d4 sin romper nada
  const sunPlan = { [MK]: { office: HOME, night: HOME, targets: LEGACY, plan: ["d1", null, "d2", null, "d3", null, "d4"] } };
  const sunLog = { "2026-11-09": { r: "d1" }, "2026-11-11": { r: "d2" }, "2026-11-13": { r: "d3" } };
  const bevelHistory = {
    byDate: {
      "2026-11-15": {
        date: "2026-11-15",
        recovery: { score: 22, zone: "low", alert: null },
        strain: { score: 5, target: { min: 15, max: 35, label: "Suave" } },
      },
    },
    today: null,
  };
  const wsSun = weekState(sunPlan, sunLog, MK, [], null, { today: "2026-11-15", bevel: bevelHistory });
  assert.equal(wsSun.arr[6], "low");
  assert.equal(wsSun.bevelAdjustment.applied, true);
  assert.equal(wsSun.bevelAdjustment.movedToDate, null);

  // Recuperación alta cuando hoy tenía d1 (menor carga) y más adelante hay d2: prioriza d2 hoy sin romper reglas
  const lightTodayPlan = { [MK]: { office: HOME, night: HOME, targets: LEGACY, plan: ["d1", null, "d2", null, "d3", null, "d4"] } };
  const highBevel = { recovery: { score: 90, zone: "high", alert: null }, strain: { target: { min: 60, max: 85, label: "Óptimo" } } };
  const wsHigh = weekState(lightTodayPlan, {}, MK, [], null, { today: "2026-11-09", bevelDay: highBevel });
  assert.equal(wsHigh.arr[0], "d2");
  assert.equal(wsHigh.bevelAdjustment.applied, true);
  assert.equal(wsHigh.bevelAdjustment.originalCode, "d1");
  assert.equal(wsHigh.bevelAdjustment.recommendedCode, "d2");
  wsHigh.arr.forEach((r, i) => assert.ok(!(r === "d3" && wsHigh.arr[i - 1] === "d2"), wsHigh.arr.join()));
});

test("computeStreak incluye días con entreno libre en setLog", () => {
  const now = new Date();
  const fmt = (daysAgo) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  };
  const log = { [fmt(4)]: { r: "d1" } };
  const setLog = { [fmt(1)]: { free: { lib_trx_curl: [{ reps: 12, load: "10 kg" }] } } };
  assert.equal(computeStreak(log, setLog), 2);
});

// Rutina semanal flexible: metas configurables y sesiones repetidas
import {
  DEFAULT_WEEK_TARGETS,
  normalizeWeekTargets,
  sumTargets,
  applyWeekTargets,
  assignDaySession,
  swapWeekDays,
  setPlannedFitbitDay,
  clearDayPin,
  weekCapacityStatus,
} from "../src/lib/planner.js";

test("normalizeWeekTargets valida enteros 0..7, acota suma a 1..7 y cae en DEFAULT_WEEK_TARGETS si es inválido", () => {
  assert.deepEqual(normalizeWeekTargets(null), DEFAULT_WEEK_TARGETS);
  assert.deepEqual(normalizeWeekTargets(undefined), DEFAULT_WEEK_TARGETS);
  assert.deepEqual(normalizeWeekTargets({}), DEFAULT_WEEK_TARGETS);
  assert.deepEqual(normalizeWeekTargets([]), DEFAULT_WEEK_TARGETS);
  assert.deepEqual(normalizeWeekTargets({ d1: 0, d2: 0, d3: 0, d4: 0 }), DEFAULT_WEEK_TARGETS);
  assert.deepEqual(normalizeWeekTargets({ d1: -3, d2: "abc", d3: NaN, d4: null }), DEFAULT_WEEK_TARGETS);

  assert.deepEqual(normalizeWeekTargets({ d3: 2, d4: 2 }), { d1: 0, d2: 0, d3: 2, d4: 2, d5: 0 });
  assert.deepEqual(normalizeWeekTargets({ d1: "1", d2: 0, d3: 2.9, d4: 1.2 }), { d1: 1, d2: 0, d3: 2, d4: 1, d5: 0 });
  assert.deepEqual(normalizeWeekTargets({ d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 }), DEFAULT_WEEK_TARGETS);

  const capped = normalizeWeekTargets({ d1: 3, d2: 3, d3: 3, d4: 3 });
  assert.equal(sumTargets(capped), 7);
  for (const c of MAIN) {
    assert.ok(Number.isInteger(capped[c]) && capped[c] >= 0 && capped[c] <= 7);
  }
});

test("rankPlans soporta mezclas repetidas sin duplicados y sin apilar el mismo entreno en días seguidos", () => {
  // 2 Full (d4) + 2 Run (d3)
  const tFullRun = { d1: 0, d2: 0, d3: 2, d4: 2 };
  const rankedFR = rankPlans(HOME, {}, 0, HOME, null, null, null, null, tFullRun);
  const seenFR = new Set(rankedFR.map((p) => p.arr.join(",")));
  assert.equal(seenFR.size, rankedFR.length, "no debe haber planes duplicados");
  const bestFR = rankedFR[0].arr;
  assert.equal(bestFR.filter((r) => r === "d3").length, 2);
  assert.equal(bestFR.filter((r) => r === "d4").length, 2);
  assert.equal(bestFR.filter((r) => r === "d1" || r === "d2").length, 0);
  for (let i = 1; i < 7; i++) {
    if (bestFR[i]) assert.notEqual(bestFR[i], bestFR[i - 1], `no repetir en días seguidos: ${bestFR.join(",")}`);
  }

  // 2 Run (d3) + Torso (d1) + Full (d4)
  const tRunTorsoFull = { d1: 1, d2: 0, d3: 2, d4: 1 };
  const bestRTF = rankPlans(OFFICE, {}, 0, NONE, null, null, null, null, tRunTorsoFull)[0].arr;
  assert.equal(bestRTF.filter((r) => r === "d1").length, 1);
  assert.equal(bestRTF.filter((r) => r === "d2").length, 0);
  assert.equal(bestRTF.filter((r) => r === "d3").length, 2);
  assert.equal(bestRTF.filter((r) => r === "d4").length, 1);
  for (let i = 1; i < 7; i++) {
    if (bestRTF[i] === "d3") assert.notEqual(bestRTF[i - 1], "d3", "separa los dos running");
  }

  // Semana de 3 sesiones
  const t3 = { d1: 1, d2: 0, d3: 1, d4: 1 };
  const best3 = rankPlans(OFFICE, {}, 0, NONE, null, null, null, null, t3)[0].arr;
  assert.equal(best3.filter(Boolean).length, 3);

  // Semana de 5 sesiones (incluyendo 2× d3)
  const t5 = { d1: 1, d2: 1, d3: 2, d4: 1 };
  const best5 = rankPlans(HOME, {}, 0, HOME, null, null, null, null, t5)[0].arr;
  assert.equal(best5.filter(Boolean).length, 5);
  assert.equal(best5.filter((r) => r === "d3").length, 2);
  best5.forEach((r, i) => {
    assert.ok(!(r === "d3" && best5[i - 1] === "d2"), "nunca correr tras pierna");
    if (r) assert.notEqual(r, best5[i - 1], "evita repetir rutina seguida en semana de 5");
  });
});

test("scorePlan penaliza fuertemente repetir fuerza seguida y también prefiere separar running seguido", () => {
  const targetsFull = { d1: 0, d2: 0, d3: 0, d4: 2 };
  const stackedStrength = scorePlan(["d4", "d4", null, null, null, null, null], HOME, HOME, null, null, null, null, targetsFull);
  const spacedStrength = scorePlan(["d4", null, "d4", null, null, null, null], HOME, HOME, null, null, null, null, targetsFull);
  assert.ok(stackedStrength - spacedStrength >= 40, "repetir fuerza seguida debe penalizar fuerte");

  const targetsRun = { d1: 0, d2: 0, d3: 2, d4: 0 };
  // Miércoles a viernes: días sin preferencia de running en el programa 2027.
  const stackedRun = scorePlan([null, null, "d3", "d3", null, null, null], HOME, HOME, null, null, null, null, targetsRun);
  const spacedRun = scorePlan([null, null, "d3", null, "d3", null, null], HOME, HOME, null, null, null, null, targetsRun);
  assert.ok(stackedRun - spacedRun >= 20, "repetir running seguido debe preferir separarse");

  // También considera continuidad con domingo de la semana anterior
  const afterSundayD4 = scorePlan(["d4", null, null, null, null, null, null], HOME, HOME, null, null, { r1: "d4" }, null, { d1: 0, d2: 0, d3: 0, d4: 1 });
  const freshMondayD4 = scorePlan(["d4", null, null, null, null, null, null], HOME, HOME, null, null, null, null, { d1: 0, d2: 0, d3: 0, d4: 1 });
  assert.ok(afterSundayD4 - freshMondayD4 >= 40);
});

test("conteo parcial tras completar 1 de 2 sesiones del mismo tipo (vía log y vía Fitbit)", () => {
  const targets = { d1: 0, d2: 0, d3: 2, d4: 2 };
  const weekPlan = {
    [MK]: {
      office: HOME,
      night: HOME,
      targets,
      plan: ["d3", null, "d4", null, "d3", "d4", null],
    },
  };

  // 1 de 2 Running completado por log
  const wsLog1 = weekState(weekPlan, { "2026-11-09": { r: "d3" } }, MK, [], null, { today: "2026-11-10" });
  assert.equal(wsLog1.totalTarget, 4);
  assert.equal(wsLog1.doneCount, 1);
  assert.deepEqual(wsLog1.remainingTargets, { d1: 0, d2: 0, d3: 1, d4: 2, d5: 0 });
  assert.equal(wsLog1.arr[0], "d3");
  assert.equal(wsLog1.arr[4], "d3", "mantiene la 2.ª sesión de running pendiente");
  assert.equal(wsLog1.arr.filter((r) => r === "d3").length, 2);

  // 2 de 2 Running completados (1 log + 1 Fitbit) y 1 de 2 Full Body vía Fitbit
  const wsFit = weekState(
    weekPlan,
    { "2026-11-09": { r: "d3" } },
    MK,
    [
      at(11, 7, "strength", 40, "Fuerza"), // miércoles -> cubre 1.º d4
      at(13, 7, "run", 35, "Correr"),      // viernes -> cubre 2.º d3
      at(15, 7, "run", 30, "Correr"),      // domingo -> 3.º run no suma extra sobre meta de 2
    ],
    null,
    { today: "2026-11-15" },
  );
  assert.equal(wsFit.fromFitbit[2], "d4");
  assert.equal(wsFit.fromFitbit[4], "d3");
  assert.equal(wsFit.fromFitbit[6], undefined, "un 3.º run no excede la meta de 2");
  assert.equal(wsFit.doneCount, 3);
  assert.deepEqual(wsFit.remainingTargets, { d1: 0, d2: 0, d3: 0, d4: 1, d5: 0 });

  // fitbitSession directo con targets repetidos
  assert.equal(fitbitSession("run", null, ["d3"], targets), "d3");
  assert.equal(fitbitSession("run", null, ["d3", "d3"], targets), null);
  assert.equal(fitbitSession("strength", null, ["d4"], targets), "d4");
  assert.equal(fitbitSession("strength", null, ["d4", "d4"], targets), null);

  // Si hizo la 1.ª d3 el martes en lugar del lunes, conserva la del viernes y no deja lunes como atrasada
  const wsShifted = weekState(weekPlan, { "2026-11-10": { r: "d3" } }, MK, [], null, { today: "2026-11-10" });
  assert.equal(wsShifted.arr[0], null);
  assert.equal(wsShifted.arr[1], "d3");
  assert.equal(wsShifted.arr[4], "d3");
});

test("applyWeekTargets: solo esta semana vs próximas semanas sin tocar días completados", () => {
  const nextMk = "2026-11-16";
  const log = { "2026-11-09": { r: "d1" } }; // lunes ya hecho

  // Solo esta semana (applyFuture: false)
  const onlyThis = applyWeekTargets({}, MK, { d1: 1, d2: 0, d3: 2, d4: 1 }, { applyFuture: false, log, today: "2026-11-10" });
  const wsThis = weekState(onlyThis, log, MK, [], null, { today: "2026-11-10" });
  assert.equal(wsThis.arr[0], "d1", "conserva el lunes completado");
  assert.deepEqual(wsThis.targets, { d1: 1, d2: 0, d3: 2, d4: 1, d5: 0 });
  assert.deepEqual(wsThis.defaultTargets, DEFAULT_WEEK_TARGETS);
  assert.equal(wsThis.arr.slice(1).filter((r) => r === "d3").length, 2);
  assert.equal(wsThis.arr.slice(1).filter((r) => r === "d4").length, 1);

  const wsNextDefault = weekState(onlyThis, log, nextMk, [], null, { today: "2026-11-16" });
  assert.deepEqual(wsNextDefault.targets, DEFAULT_WEEK_TARGETS, "el lunes siguiente vuelve a defaultTargets");

  // También en próximas semanas (applyFuture: true)
  const alsoFuture = applyWeekTargets({}, MK, { d1: 0, d2: 0, d3: 2, d4: 2 }, { applyFuture: true, log, today: "2026-11-10" });
  const wsNextInherited = weekState(alsoFuture, log, nextMk, [], null, { today: "2026-11-16" });
  assert.deepEqual(wsNextInherited.targets, { d1: 0, d2: 0, d3: 2, d4: 2, d5: 0 });
  assert.deepEqual(wsNextInherited.defaultTargets, { d1: 0, d2: 0, d3: 2, d4: 2, d5: 0 });
  assert.equal(wsNextInherited.arr.filter((r) => r === "d3").length, 2);
  assert.equal(wsNextInherited.arr.filter((r) => r === "d4").length, 2);
});

test("BevelAdjustment respeta conteos configurados con sesiones repetidas", () => {
  const targets = { d1: 0, d2: 0, d3: 2, d4: 2 };
  const weekPlan = {
    [MK]: {
      office: HOME,
      night: HOME,
      targets,
      plan: ["d3", "d4", null, "d3", null, "d4", null],
    },
  };
  const log = { "2026-11-09": { r: "d3" } }; // lunes ya hecho
  const lowBevel = {
    date: "2026-11-10",
    recovery: { score: 24, zone: "low", alert: null },
    strain: { score: 5, target: { min: 15, max: 35, label: "Suave" } },
  };
  const wsLow = weekState(weekPlan, log, MK, [], null, { today: "2026-11-10", bevelDay: lowBevel });
  assert.equal(wsLow.arr[0], "d3", "lunes completado intacto");
  assert.equal(wsLow.arr[1], "low", "martes pasa a Modo Baja Energía");
  assert.equal(wsLow.arr.slice(2).filter((r) => r === "d4").length, 2, "conserva las 2 sesiones de Full Body");
  assert.equal(wsLow.arr.slice(2).filter((r) => r === "d3").length, 1, "conserva el 2.º Running pendiente");
  assert.equal(wsLow.bevelAdjustment.applied, true);
  assert.equal(wsLow.bevelAdjustment.originalCode, "d4");
  assert.ok(wsLow.bevelAdjustment.movedToDate > "2026-11-10");

  // Recuperación media: separa martes (d4) pegado al lunes (d3) sin perder sesiones
  const midBevel = {
    date: "2026-11-10",
    recovery: { score: 50, zone: "mid", alert: null },
    strain: { score: 10, target: { min: 35, max: 60, label: "Moderado" } },
  };
  const wsMid = weekState(weekPlan, log, MK, [], null, { today: "2026-11-10", bevelDay: midBevel });
  assert.equal(wsMid.arr[0], "d3");
  assert.equal(wsMid.arr[1], null);
  assert.equal(wsMid.arr.filter((r) => r === "d4").length, 2);
  assert.equal(wsMid.arr.filter((r) => r === "d3").length, 2);
  assert.equal(wsMid.bevelAdjustment.action, "unstack");
});

test("retrocompatibilidad completa cuando weekPlan no trae targets", () => {
  const legacy = { [MK]: { office: OFFICE, night: NONE, targets: LEGACY, plan: ["d1", "d2", null, "d3", null, "d4", null] } };
  const ws = weekState(legacy, { "2026-11-09": { r: "d1" } }, MK, [], null, { today: "2026-11-10" });
  assert.deepEqual(ws.targets, LEGACY);
  assert.deepEqual(ws.defaultTargets, DEFAULT_WEEK_TARGETS);
  assert.equal(ws.totalTarget, 4);
  assert.equal(ws.doneCount, 1);
  assert.deepEqual(ws.remainingTargets, { d1: 0, d2: 1, d3: 1, d4: 1, d5: 0 });
  assert.deepEqual(ws.arr, ["d1", "d2", null, "d3", null, "d4", null]);
});

test("programa 2027: sin metas guardadas o con metas anteriores (sin d5) se planean Empuje, Tracción, Pierna, Torso y 2 carreras", () => {
  for (const weekPlan of [{}, { defaultTargets: { d1: 1, d2: 0, d3: 2, d4: 1 } }]) {
    const ws = weekState(weekPlan, {}, MK, [], null, { today: "2026-11-09" });
    assert.deepEqual(ws.targets, DEFAULT_WEEK_TARGETS);
    assert.equal(ws.totalTarget, 6);
    const counts = ws.arr.reduce((acc, r) => (r ? { ...acc, [r]: (acc[r] || 0) + 1 } : acc), {});
    assert.deepEqual(counts, { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 });
    ws.arr.forEach((r, i) => assert.ok(!(r === "d3" && ws.arr[i - 1] === "d2"), ws.arr.join()));
  }
  // Con la semana de oficina por defecto y en casa toda la semana, cada sesión cae en su día del programa.
  assert.deepEqual(weekState({}, {}, MK, [], null, { today: "2026-11-09" }).arr, ["d1", "d3", "d5", "d2", "d4", "d3", null]);
  const home = { [MK]: { office: HOME, night: HOME } };
  assert.deepEqual(weekState(home, {}, MK, [], null, { today: "2026-11-09" }).arr, ["d1", "d3", "d5", "d2", "d4", "d3", null]);
});

test("PR 2: Fútbol y cardio/bici cubren d3 automáticamente sin volver a programar d3", () => {
  const weekPlan = { [MK]: { office: HOME, night: HOME, targets: LEGACY, plan: ["d1", null, null, "d3", "d2", "d4", null] } };
  const soccer = {
    id: "2026-11-10-soccer",
    type: "Fútbol",
    kind: "sport",
    exerciseType: "SOCCER",
    min: 60,
    start: new Date(2026, 10, 10, 19, 0).toISOString(),
  };

  const ws = buildWeekState(weekPlan, {}, MK, [soccer], null, { today: "2026-11-10" });
  assert.equal(ws.fromFitbit[1], "d3");
  assert.equal(ws.fixed[1], "d3");
  assert.equal(ws.doneCount, 1);
  assert.equal(ws.remainingTargets.d3, 0);
  assert.equal(ws.arr[3], null, "no vuelve a programar d3 en el resto de la semana");
  assert.equal(ws.fitLinks[soccer.id].resolvedSlot, "d3");
  assert.equal(ws.fitLinks[soccer.id].linkSource, "auto");

  // Bici, Natación, Elíptica, HIIT también cubren d3 si queda cuota; Circuit/Crossfit prefieren d4
  assert.equal(fitbitSession({ id: "b1", kind: "bike", exerciseType: "BIKING", min: 35 }, null, []), "d3");
  assert.equal(fitbitSession({ id: "c1", kind: "cardio", exerciseType: "SWIMMING", min: 30 }, null, []), "d3");
  assert.equal(fitbitSession({ id: "c2", kind: "cardio", exerciseType: "ELLIPTICAL", min: 25 }, null, []), "d3");
  assert.equal(fitbitSession({ id: "c3", kind: "cardio", exerciseType: "HIIT", min: 25 }, null, []), "d3");
  assert.equal(fitbitSession({ id: "s1", kind: "strength", exerciseType: "CROSSFIT", min: 40 }, null, []), "d4");
  assert.equal(fitbitSession({ id: "h1", kind: "walk", type: "Senderismo", exerciseType: "HIKING", min: 50 }, null, []), null);
});

test("PR 2: workoutLinks manual ('none', 'd4', quitar para volver a automático) y pruneWorkoutLinks", () => {
  const soccer = {
    id: "2026-11-09T19:00-sport",
    type: "Fútbol",
    kind: "sport",
    exerciseType: "SOCCER",
    min: 60,
    start: new Date(2026, 10, 9, 19, 0).toISOString(),
  };
  const hiit = {
    id: "2026-11-11T07:00-cardio",
    type: "HIIT",
    kind: "cardio",
    exerciseType: "HIIT",
    min: 30,
    start: new Date(2026, 10, 11, 7, 0).toISOString(),
  };
  const yoga = {
    id: "2026-11-12T07:00-mobility",
    type: "Yoga",
    kind: "mobility",
    exerciseType: "YOGA",
    min: 30,
    start: new Date(2026, 10, 12, 7, 0).toISOString(),
  };

  // Forzar 'none' en fútbol permite que HIIT cubra d3
  const wsNone = weekState({ defaultTargets: LEGACY }, {}, MK, [soccer, hiit], null, {
    today: "2026-11-12",
    workoutLinks: { [soccer.id]: "none" },
  });
  assert.equal(wsNone.fromFitbit[0], undefined);
  assert.equal(wsNone.fitLinks[soccer.id].resolvedSlot, null);
  assert.equal(wsNone.fitLinks[soccer.id].manualLink, "none");
  assert.equal(wsNone.fromFitbit[2], "d3");
  assert.equal(wsNone.fitLinks[hiit.id].linkSource, "auto");

  // Reasignar HIIT manualmente a 'd4' y Yoga a 'd1'
  const wsManual = weekState({ defaultTargets: LEGACY }, {}, MK, [soccer, hiit, yoga], null, {
    today: "2026-11-12",
    workoutLinks: { [hiit.id]: "d4", [yoga.id]: "d1" },
  });
  assert.equal(wsManual.fromFitbit[0], "d3");
  assert.equal(wsManual.fromFitbit[2], "d4");
  assert.equal(wsManual.fromFitbit[3], "d1");
  assert.equal(wsManual.fitLinks[hiit.id].linkSource, "manual");

  // Quitar clave vuelve a automático
  const wsAuto = weekState({ defaultTargets: LEGACY }, {}, MK, [soccer], null, { today: "2026-11-12", workoutLinks: {} });
  assert.equal(wsAuto.fromFitbit[0], "d3");
  assert.equal(wsAuto.fitLinks[soccer.id].linkSource, "auto");

  // pruneWorkoutLinks limpia entradas viejas (> 400 días) y valores inválidos
  const pruned = pruneWorkoutLinks({
    "2025-01-01T10:00-sport": "d3",
    "2026-11-09T19:00-sport": "none",
    "custom-id-sin-fecha": "d4",
    "2026-11-10-bad": "low",
    "2026-11-10-bad2": "d9",
  }, "2026-12-14", 400);
  assert.deepEqual(pruned, {
    "2026-11-09T19:00-sport": "none",
    "custom-id-sin-fecha": "d4",
  });
});

test("PR 3: assignDaySession mueve d3 a hoy lunes, actualiza pinned y reemplaza plannedFitbit", () => {
  const baseEntry = {
    office: OFFICE,
    night: NONE,
    targets: LEGACY,
    plan: [null, "d3", "d1", null, "d2", null, "d4"],
    plannedFitbit: {
      0: { exerciseType: "YOGA", label: "Yoga", kind: "mobility", countAs: "none" },
    },
  };
  const updated = assignDaySession(baseEntry, 0, "d3", baseEntry.plan);
  assert.equal(updated.pinned[0], "d3");
  assert.equal(updated.pinned[1], null);
  assert.equal(updated.plan[0], "d3");
  assert.equal(updated.plan[1], null);
  assert.equal(updated.plannedFitbit?.[0], undefined);

  const ws = weekState({ [MK]: updated }, {}, MK, [], null, { today: "2026-11-09" });
  assert.equal(ws.arr[0], "d3");
  assert.equal(ws.arr[1], null);
  assert.equal(ws.arr.filter((r) => r === "d3").length, 1);

  // Fijar Descanso explícito en lunes también respeta rankPlans
  const restEntry = assignDaySession(updated, 0, null, updated.plan);
  assert.equal(restEntry.pinned[0], null);
  const wsRest = weekState({ [MK]: restEntry }, {}, MK, [], null, { today: "2026-11-09" });
  assert.equal(wsRest.arr[0], null);
  assert.equal(wsRest.arr.filter((r) => r === "d3").length, 1, "reacomoda d3 en otro día disponible");
});

test("PR 3: swapWeekDays intercambia pinned y plannedFitbit y respeta días ya hechos (fixed)", () => {
  const entry = {
    office: HOME,
    night: HOME,
    plan: ["d1", null, "d2", null, "d3", "d4", null],
    pinned: { 0: "d1" },
    plannedFitbit: {
      1: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" },
    },
  };
  const swapped = swapWeekDays(entry, 0, 1, entry.plan, {});
  assert.equal(swapped.plannedFitbit[0].exerciseType, "SOCCER");
  assert.equal(swapped.plannedFitbit[1], undefined);
  assert.equal(swapped.pinned[1], "d1");
  assert.equal(swapped.pinned[0], undefined);
  assert.equal(swapped.plan[0], null);
  assert.equal(swapped.plan[1], "d1");

  // No permite intercambiar si uno de los días está completado en fixed
  const locked = swapWeekDays(entry, 0, 1, entry.plan, { 0: "d1" });
  assert.equal(locked.plannedFitbit[1].exerciseType, "SOCCER");
  assert.equal(locked.pinned[0], "d1");
});

test("PR 3: setPlannedFitbitDay con SOCCER descuenta d3 en rankPlans, protege miércoles contra d2/d3 y no duplica al sincronizar Fitbit", () => {
  const initial = {
    office: HOME,
    night: HOME,
    targets: LEGACY,
    pinned: { 1: "d1" },
    plan: ["d4", "d1", "d2", "d3", null, null, null],
  };
  const withSoccer = setPlannedFitbitDay(initial, 1, {
    exerciseType: "SOCCER",
    label: "Fútbol",
    kind: "sport",
    countAs: "d3",
  });
  assert.equal(withSoccer.pinned?.[1], undefined, "al agendar deporte limpia pinned[1]");
  assert.equal(withSoccer.plannedFitbit[1].exerciseType, "SOCCER");

  const ws = weekState({ [MK]: withSoccer }, {}, MK, [], null, { today: "2026-11-09" });
  assert.equal(ws.arr[1], null, "no programa rutina encima del martes con Fútbol");
  assert.equal(ws.arr.filter((r) => r === "d3").length, 0, "descuenta d3 para no duplicar Running");
  assert.notEqual(ws.arr[2], "d2", "evita Pierna el miércoles siguiente tras Fútbol");
  assert.notEqual(ws.arr[2], "d3", "evita Running el miércoles siguiente tras Fútbol");
  assert.equal(ws.arr.filter((r) => r === "d1").length, 1);
  assert.equal(ws.arr.filter((r) => r === "d2").length, 1);
  assert.equal(ws.arr.filter((r) => r === "d4").length, 1);

  // Cuando Fitbit real sincroniza el partido de Fútbol el martes, prevalece sin doble conteo
  const realSoccer = {
    id: "2026-11-10T19:00-sport",
    type: "Fútbol",
    kind: "sport",
    exerciseType: "SOCCER",
    min: 65,
    start: new Date(2026, 10, 10, 19, 0).toISOString(),
  };
  const wsAfterFitbit = weekState({ [MK]: withSoccer }, {}, MK, [realSoccer], null, { today: "2026-11-10" });
  assert.equal(wsAfterFitbit.fromFitbit[1], "d3");
  assert.equal(wsAfterFitbit.fixed[1], "d3");
  assert.equal(wsAfterFitbit.activePlannedFitbit[1], undefined, "una vez fijado en fixed no queda duplicado en activePlannedFitbit");
  assert.equal(wsAfterFitbit.doneCount, 1);
  assert.equal(wsAfterFitbit.remainingTargets.d3, 0);

  // clearDayPin elimina pin manual y opcionalmente plannedFitbit
  const clearedPin = clearDayPin({ pinned: { 0: "d1", 2: "d2" }, plannedFitbit: withSoccer.plannedFitbit }, 0);
  assert.equal(clearedPin.pinned[0], undefined);
  assert.equal(clearedPin.pinned[2], "d2");
  const clearedBoth = clearDayPin({ pinned: { 2: "d2" }, plannedFitbit: withSoccer.plannedFitbit }, 1, { clearFitbit: true });
  assert.equal(clearedBoth.plannedFitbit, undefined);
});

test("PR 3: weekCapacityStatus quita aviso punitivo mientras las sesiones quepan en la semana", () => {
  // Jueves (todayIdx = 3), 0 hechas, 4 pendientes y 4 días disponibles (Jue..Dom) -> cabe (late = false)
  const fits = weekCapacityStatus({ fixed: {}, pinned: {} }, LEGACY, 3, {});
  assert.equal(fits.pendingCount, 4);
  assert.equal(fits.availableDaysLeft, 4);
  assert.equal(fits.fitsInWeek, true);
  assert.equal(fits.late, false);
  assert.match(fits.label, /Faltan 4 sesiones/i);

  // Viernes (todayIdx = 4), 0 hechas, 4 pendientes y 3 días disponibles -> no cabe (late = true)
  const tight = weekCapacityStatus({ fixed: {}, pinned: {} }, LEGACY, 4, {});
  assert.equal(tight.pendingCount, 4);
  assert.equal(tight.availableDaysLeft, 3);
  assert.equal(tight.fitsInWeek, false);
  assert.equal(tight.late, true);

  // Jueves con Fútbol planeado el viernes (cubre d3) -> 3 pendientes en 3 días libres -> cabe (late = false)
  const withSport = weekCapacityStatus(
    { fixed: {}, pinned: {} },
    LEGACY,
    3,
    { 4: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" } },
  );
  assert.equal(withSport.pendingCount, 3);
  assert.equal(withSport.availableDaysLeft, 3);
  assert.equal(withSport.fitsInWeek, true);
  assert.equal(withSport.late, false);

  // Si además bloquea sábado como Descanso -> 3 pendientes en 2 días libres -> late = true
  const blockedRest = weekCapacityStatus(
    { fixed: {}, pinned: { 5: null } },
    LEGACY,
    3,
    { 4: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" } },
  );
  assert.equal(blockedRest.availableDaysLeft, 2);
  assert.equal(blockedRest.late, true);
});

test("PR 3: applyWeekTargets preserva pinned y plannedFitbit", () => {
  const base = {
    [MK]: {
      office: HOME,
      night: HOME,
      pinned: { 0: "d4" },
      plannedFitbit: { 2: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" } },
      plan: ["d4", null, null, "d1", null, "d2", null],
    },
  };
  const next = applyWeekTargets(base, MK, { d1: 1, d2: 0, d3: 1, d4: 2 }, { today: "2026-11-09" });
  assert.equal(next[MK].pinned[0], "d4");
  assert.equal(next[MK].plannedFitbit[2].exerciseType, "SOCCER");
  assert.equal(next[MK].plan[0], "d4");
  assert.equal(next[MK].plan[2], null);
  assert.equal(next[MK].plan.filter((r) => r === "d3").length, 0, "Fútbol cubre la meta d3");
});
