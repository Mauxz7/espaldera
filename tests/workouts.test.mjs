import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKOUT_KINDS,
  KIND_LABELS,
  groupWorkoutsByWeek,
  validWorkouts,
  normalizeWorkout,
  resolveWorkoutKind,
  isExtraActivity,
  isTrainingWorkout,
  workoutIconName,
  TYPE_LABELS,
  PLANNABLE_FITBIT_CATALOG,
  PLANNABLE_FITBIT_ITEMS,
  findPlannableFitbit,
  plannedFitbitShortLabel,
  isLowerBodyStressSport,
} from "../src/lib/workouts.js";
import * as lucideIcons from "lucide-react";

// Construye un ISO UTC a partir de una fecha y hora en hora local del sistema.
function localIso(year, month, day, hour = 7, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

test("groupWorkoutsByWeek agrupa de lunes a domingo en hora local y suma entrenos y minutos por kind", () => {
  // Semana del lunes 2 nov 2026 al domingo 8 nov 2026 (hora local)
  // Semana del lunes 9 nov 2026 al domingo 15 nov 2026 (hora local)
  const items = [
    { id: "1", type: "Correr", kind: "run", start: localIso(2026, 11, 2, 6, 40), min: 32 },
    { id: "2", type: "Bici fija", kind: "bike", start: localIso(2026, 11, 5, 18, 0), min: 45 },
    { id: "3", type: "Caminata", kind: "walk", start: localIso(2026, 11, 8, 22, 30), min: 25 }, // domingo de noche local
    { id: "4", type: "Fuerza", kind: "strength", start: localIso(2026, 11, 9, 6, 30), min: 40 }, // lunes siguiente
    { id: "5", type: "Yoga", kind: "other", start: localIso(2026, 11, 11, 19, 0), min: 30 },
    { id: "6", type: "Correr", kind: "run", start: localIso(2026, 11, 12, 6, 45), min: 35 },
  ];

  const weeks = groupWorkoutsByWeek(items);
  assert.equal(weeks.length, 2);

  // Primera semana: 2026-11-02 (lunes a domingo incluye el domingo 8 a las 22:30 local)
  assert.equal(weeks[0].weekStart, "2026-11-02");
  assert.equal(weeks[0].count, 3);
  assert.equal(weeks[0].totalMin, 102);
  assert.equal(weeks[0].min, 102);
  assert.deepEqual(weeks[0].byKind, {
    run: 32,
    sport: 0,
    cardio: 0,
    bike: 45,
    strength: 0,
    walk: 25,
    mobility: 0,
    other: 0,
  });
  assert.equal(weeks[0].run, 32);
  assert.equal(weeks[0].bike, 45);
  assert.equal(weeks[0].walk, 25);

  // Segunda semana: 2026-11-09 (Yoga con kind viejo "other" se retroclasifica a "mobility")
  assert.equal(weeks[1].weekStart, "2026-11-09");
  assert.equal(weeks[1].count, 3);
  assert.equal(weeks[1].totalMin, 105);
  assert.deepEqual(weeks[1].byKind, {
    run: 35,
    sport: 0,
    cardio: 0,
    bike: 0,
    strength: 40,
    walk: 0,
    mobility: 30,
    other: 0,
  });
});

test("groupWorkoutsByWeek acepta entrenos con min null (cuenta el entreno con 0 minutos) y normaliza kind desconocido a other", () => {
  const items = [
    { id: "a", type: "Caminar", kind: "walk", start: localIso(2026, 11, 10, 12, 0), min: null },
    { id: "b", type: "Natación", kind: "swim", start: localIso(2026, 11, 11, 12, 0), min: 50 },
    { id: "c", type: "Actividad desconocida", kind: "raro", start: localIso(2026, 11, 12, 12, 0), min: 20 },
  ];

  const weeks = groupWorkoutsByWeek(items);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].weekStart, "2026-11-09");
  assert.equal(weeks[0].count, 3);
  assert.equal(weeks[0].totalMin, 70);
  assert.deepEqual(weeks[0].byKind, {
    run: 0,
    sport: 0,
    cardio: 50,
    bike: 0,
    strength: 0,
    walk: 0,
    mobility: 0,
    other: 20,
  });
});

test("groupWorkoutsByWeek y validWorkouts ignoran entradas inválidas", () => {
  const mixed = [
    null,
    undefined,
    "no es objeto",
    42,
    [],
    {},
    { type: "Correr", kind: "run", start: "" },
    { type: "Correr", kind: "run", start: "fecha-invalida" },
    { type: "Correr", kind: "run", start: null },
    { type: "", kind: "run", start: localIso(2026, 11, 12, 7, 0), min: 30 },
    { type: "Correr", kind: "run", start: localIso(2026, 11, 12, 7, 0), min: -15 },
    { type: "Correr", kind: "run", start: localIso(2026, 11, 12, 7, 0), min: "abc" },
    { id: "ok", type: "Correr", kind: "run", start: localIso(2026, 11, 12, 7, 0), min: 30 },
  ];

  assert.equal(normalizeWorkout(null), null);
  assert.deepEqual(groupWorkoutsByWeek(null), []);
  assert.deepEqual(groupWorkoutsByWeek("invalido"), []);

  const valid = validWorkouts(mixed);
  assert.equal(valid.length, 1);
  assert.equal(valid[0].id, "ok");

  const weeks = groupWorkoutsByWeek(mixed);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].count, 1);
  assert.equal(weeks[0].totalMin, 30);
});

test("groupWorkoutsByWeek recorta a las últimas N semanas cuando se indica maxWeeks", () => {
  const items = Array.from({ length: 10 }, (_, i) => ({
    id: `w-${i}`,
    type: "Correr",
    kind: "run",
    start: localIso(2026, 9, 7 + i * 7, 7, 0),
    min: 20 + i,
  }));

  const all = groupWorkoutsByWeek(items);
  assert.equal(all.length, 10);

  const last8 = groupWorkoutsByWeek(items, 8);
  assert.equal(last8.length, 8);
  assert.equal(last8[0].weekStart, all[2].weekStart);
  assert.equal(last8[7].weekStart, all[9].weekStart);
});

test("KIND_LABELS expone las 8 etiquetas en español requeridas", () => {
  assert.deepEqual(WORKOUT_KINDS, ["run", "sport", "cardio", "bike", "strength", "walk", "mobility", "other"]);
  assert.deepEqual(KIND_LABELS, {
    run: "Running",
    sport: "Deporte",
    cardio: "Cardio",
    bike: "Bici",
    strength: "Fuerza",
    walk: "Caminata",
    mobility: "Movilidad",
    other: "Otro",
  });
});

test("lastWeeks devuelve 8 semanas seguidas con ceros donde no hubo entrenos", async () => {
  const { lastWeeks } = await import("../src/lib/workouts.js");
  const today = new Date(2026, 10, 12, 12); // jueves 12 nov 2026, hora local
  const weeks = lastWeeks([
    { id: "a", type: "Correr", kind: "run", start: new Date(2026, 10, 10, 7).toISOString(), min: 30 },
    { id: "b", type: "Caminar", kind: "walk", start: new Date(2026, 9, 20, 18).toISOString(), min: 40 },
  ], 8, today);
  assert.equal(weeks.length, 8);
  assert.equal(weeks[7].weekStart, "2026-11-09");
  assert.equal(weeks[0].weekStart, "2026-09-21");
  assert.equal(weeks[7].run, 30);
  assert.equal(weeks.find((w) => w.weekStart === "2026-10-19").walk, 40);
  assert.equal(weeks.filter((w) => w.count === 0).length, 6);
});

test("normalizeWorkout conserva y sanitiza avgHr, azm, kcal, zones, source y km con retrocompatibilidad", () => {
  const start = localIso(2026, 11, 21, 7, 30);
  const end = localIso(2026, 11, 21, 8, 10);

  // Entreno clásico sin campos opcionales: no añade claves extra
  const legacy = normalizeWorkout({ id: "w1", type: "Correr", kind: "run", start, end, min: 40 });
  assert.equal("avgHr" in legacy, false);
  assert.equal("azm" in legacy, false);
  assert.equal("kcal" in legacy, false);
  assert.equal("zones" in legacy, false);
  assert.equal("source" in legacy, false);
  assert.equal("km" in legacy, false);

  // Entreno enriquecido válido
  const enriched = normalizeWorkout({
    id: "w2",
    type: "Correr",
    kind: "run",
    start,
    end,
    min: 38,
    source: "google",
    km: 5.412,
    avgHr: 152.4,
    azm: "44",
    kcal: 360.6,
    zones: { light: 8, moderate: 14, vigorous: 13.44, peak: 3 },
  });
  assert.equal(enriched.source, "google");
  assert.equal(enriched.km, 5.41);
  assert.equal(enriched.avgHr, 152);
  assert.equal(enriched.azm, 44);
  assert.equal(enriched.kcal, 361);
  assert.deepEqual(enriched.zones, { light: 8, moderate: 14, vigorous: 13.4, peak: 3 });

  // Valores inválidos en campos opcionales se omiten sin descartar el entreno
  const dirty = normalizeWorkout({
    id: "w3",
    type: "Fuerza",
    kind: "strength",
    start,
    min: 45,
    avgHr: -10,
    azm: "abc",
    kcal: false,
    km: 0,
    zones: { light: 0, moderate: -5, vigorous: "x", peak: null },
  });
  assert.ok(dirty);
  assert.equal(dirty.id, "w3");
  assert.equal("avgHr" in dirty, false);
  assert.equal("azm" in dirty, false);
  assert.equal("kcal" in dirty, false);
  assert.equal("km" in dirty, false);
  assert.equal("zones" in dirty, false);

  // azm = 0 es válido y se conserva; zonas parciales rellenan faltantes con 0
  const partial = normalizeWorkout({
    id: "w4",
    type: "Caminata",
    kind: "walk",
    start,
    min: 20,
    azm: 0,
    zones: { light: 12 },
  });
  assert.equal(partial.azm, 0);
  assert.deepEqual(partial.zones, { light: 12, moderate: 0, vigorous: 0, peak: 0 });
});

test("normalizeWorkout retroclasifica registros viejos 'other' / 'HIIT', preserva exerciseType y noHr", () => {
  const start = localIso(2026, 11, 21, 9, 0);
  const soccerOld = normalizeWorkout({ id: "old1", type: "Fútbol", kind: "other", start, min: 60, noHr: true });
  assert.equal(soccerOld.kind, "sport");
  assert.equal(soccerOld.noHr, true);

  const swimOld = normalizeWorkout({ id: "old2", type: "Natación", kind: "other", start, min: 40 });
  assert.equal(swimOld.kind, "cardio");

  const yogaOld = normalizeWorkout({ id: "old3", type: "Yoga", kind: "other", start, min: 30 });
  assert.equal(yogaOld.kind, "mobility");

  const hiitOld = normalizeWorkout({ id: "old4", type: "HIIT", kind: "strength", start, min: 25, exerciseType: "hiit" });
  assert.equal(hiitOld.kind, "cardio");
  assert.equal(hiitOld.exerciseType, "HIIT");

  assert.equal(resolveWorkoutKind({ type: "Básquetbol", kind: "other" }), "sport");
});

test("isExtraActivity e isTrainingWorkout separan caminatas cotidianas de senderismo y demás entrenamientos", () => {
  const mk = (overrides) => ({ start: localIso(2026, 11, 20, 18, 0), min: 30, ...overrides });

  assert.equal(isExtraActivity(mk({ kind: "walk", type: "Caminata", exerciseType: "WALKING" })), true);
  assert.equal(isTrainingWorkout(mk({ kind: "walk", type: "Caminata", exerciseType: "WALKING" })), false);

  assert.equal(isExtraActivity(mk({ kind: "walk", type: "Caminata en cinta", exerciseType: "TREADMILL_WALKING" })), true);
  assert.equal(isExtraActivity(mk({ kind: "walk", type: "Walk" })), true);

  // Senderismo y todos los demás sí cuentan como entrenamiento
  assert.equal(isExtraActivity(mk({ kind: "walk", type: "Senderismo", exerciseType: "HIKING" })), false);
  assert.equal(isTrainingWorkout(mk({ kind: "walk", type: "Senderismo", exerciseType: "HIKING" })), true);
  assert.equal(isTrainingWorkout(mk({ kind: "walk", type: "Senderismo" })), true);

  for (const w of [
    mk({ kind: "run", type: "Correr", exerciseType: "RUNNING" }),
    mk({ kind: "sport", type: "Fútbol", exerciseType: "SOCCER" }),
    mk({ kind: "cardio", type: "HIIT", exerciseType: "HIIT" }),
    mk({ kind: "bike", type: "Bici", exerciseType: "BIKING" }),
    mk({ kind: "strength", type: "Pesas", exerciseType: "WEIGHTLIFTING" }),
    mk({ kind: "mobility", type: "Yoga", exerciseType: "YOGA" }),
    mk({ kind: "other", type: "Entreno", exerciseType: "OTHER" }),
  ]) {
    assert.equal(isExtraActivity(w), false, `No debe ser extra: ${w.type}`);
    assert.equal(isTrainingWorkout(w), true, `Debe ser entrenamiento: ${w.type}`);
  }
});

test("workoutIconName devuelve nombres válidos y verificados en lucide-react para todo el catálogo", () => {
  const cases = [
    [{ exerciseType: "SOCCER", type: "Fútbol" }, "Volleyball"],
    [{ exerciseType: "BASKETBALL", type: "Básquetbol" }, "Dribbble"],
    [{ exerciseType: "TENNIS", type: "Tenis" }, "Target"],
    [{ exerciseType: "OTHER", type: "Pádel" }, "Target"],
    [{ exerciseType: "RUGBY", type: "Rugby" }, "Shield"],
    [{ exerciseType: "BOXING", type: "Boxeo" }, "Swords"],
    [{ exerciseType: "FENCING", type: "Esgrima" }, "Sword"],
    [{ exerciseType: "GOLF", type: "Golf" }, "Compass"],
    [{ exerciseType: "SWIMMING", type: "Natación" }, "Waves"],
    [{ exerciseType: "KAYAKING", type: "Kayak" }, "Sailboat"],
    [{ exerciseType: "ELLIPTICAL", type: "Elíptica" }, "Activity"],
    [{ exerciseType: "STAIR_CLIMBING", type: "Escaladora" }, "TrendingUp"],
    [{ exerciseType: "HIIT", type: "HIIT" }, "Zap"],
    [{ exerciseType: "DANCING", type: "Baile" }, "Music"],
    [{ exerciseType: "SKIING", type: "Esquí" }, "Snowflake"],
    [{ exerciseType: "SKATING", type: "Patinaje" }, "Wind"],
    [{ exerciseType: "WEIGHT_MACHINES", type: "Máquinas" }, "Dumbbell"],
    [{ exerciseType: "CROSSFIT", type: "Crossfit" }, "Flame"],
    [{ exerciseType: "HIKING", type: "Senderismo" }, "Mountain"],
    [{ exerciseType: "TRAIL_RUNNING", type: "Correr en sendero" }, "Mountain"],
    [{ exerciseType: "WALKING", type: "Caminata" }, "Footprints"],
    [{ exerciseType: "YOGA", type: "Yoga" }, "PersonStanding"],
    [{ exerciseType: "STRETCHING", type: "Estiramientos" }, "StretchHorizontal"],
    [{ kind: "sport", type: "Deporte" }, "Trophy"],
    [{ kind: "bike", type: "Bici" }, "Bike"],
  ];

  for (const [workout, expected] of cases) {
    const iconName = workoutIconName(workout);
    assert.equal(iconName, expected);
    assert.ok(lucideIcons[iconName], `El ícono ${iconName} debe existir en lucide-react`);
  }
});

test("PR 3: PLANNABLE_FITBIT_CATALOG cubre Deportes, Cardio y Fuerza/movilidad con defaults, shortLabel e íconos", () => {
  assert.deepEqual(PLANNABLE_FITBIT_CATALOG.map((g) => g.group), ["Deportes", "Cardio", "Fuerza y movilidad"]);
  assert.ok(PLANNABLE_FITBIT_ITEMS.length >= 25);
  assert.equal(TYPE_LABELS.SOCCER, "Fútbol");

  const expected = [
    ["SOCCER", "Fútbol", "FUT", "sport", "d3"],
    ["BASKETBALL", "Básquetbol", "BAS", "sport", "d3"],
    ["VOLLEYBALL", "Voleibol", "VOL", "sport", "d3"],
    ["TENNIS", "Tenis", "TEN", "sport", "d3"],
    ["BADMINTON", "Bádminton", "BAD", "sport", "d3"],
    ["SQUASH", "Squash", "SQU", "sport", "d3"],
    ["TABLE_TENNIS", "Ping-pong", "PIN", "sport", "d3"],
    ["BOXING", "Boxeo", "BOX", "sport", "d3"],
    ["MARTIAL_ARTS", "Artes marciales", "MAR", "sport", "d3"],
    ["GOLF", "Golf", "GOL", "sport", "none"],
    ["BIKING", "Bici", "BIC", "bike", "d3"],
    ["SPINNING", "Spinning", "SPI", "bike", "d3"],
    ["SWIMMING", "Natación", "NAT", "cardio", "d3"],
    ["ROWING", "Remo", "REM", "cardio", "d3"],
    ["ELLIPTICAL", "Elíptica", "ELI", "cardio", "d3"],
    ["STAIR_CLIMBING", "Escaladora", "ESC", "cardio", "d3"],
    ["HIIT", "HIIT", "HII", "cardio", "d3"],
    ["DANCING", "Baile", "BAI", "cardio", "d3"],
    ["HIKING", "Senderismo", "SEN", "walk", "none"],
    ["WEIGHT_MACHINES", "Pesas / Máquinas", "PES", "strength", "d4"],
    ["CALISTHENICS", "Calistenia", "CAL", "strength", "d4"],
    ["CIRCUIT_TRAINING", "Circuito / Crossfit", "CIR", "strength", "d4"],
    ["YOGA", "Yoga", "YOG", "mobility", "none"],
    ["PILATES", "Pilates", "PIL", "mobility", "none"],
    ["STRETCHING", "Estiramientos", "EST", "mobility", "none"],
  ];

  for (const [exerciseType, label, shortLabel, kind, defaultCountAs] of expected) {
    const item = findPlannableFitbit(exerciseType);
    assert.ok(item, `Falta ${exerciseType} en PLANNABLE_FITBIT_CATALOG`);
    assert.equal(item.label, label);
    assert.equal(item.shortLabel, shortLabel);
    assert.equal(item.kind, kind);
    assert.equal(item.defaultCountAs, defaultCountAs);
    assert.ok(WORKOUT_KINDS.includes(item.kind));
    assert.equal(plannedFitbitShortLabel(item), shortLabel);
    const iconName = workoutIconName({ exerciseType: item.exerciseType, label: item.label, kind: item.kind });
    assert.ok(lucideIcons[iconName], `El ícono ${iconName} de ${exerciseType} debe existir en lucide-react`);
  }

  assert.equal(isLowerBodyStressSport({ exerciseType: "SOCCER", label: "Fútbol" }), true);
  assert.equal(isLowerBodyStressSport({ exerciseType: "TENNIS", label: "Tenis" }), true);
  assert.equal(isLowerBodyStressSport({ exerciseType: "BASKETBALL", label: "Básquetbol" }), true);
  assert.equal(isLowerBodyStressSport({ exerciseType: "TRAIL_RUNNING", label: "Correr en sendero" }), true);
  assert.equal(isLowerBodyStressSport({ exerciseType: "TABLE_TENNIS", label: "Ping-pong" }), false);
  assert.equal(isLowerBodyStressSport({ exerciseType: "BIKING", label: "Bici" }), false);
  assert.equal(isLowerBodyStressSport({ exerciseType: "SWIMMING", label: "Natación" }), false);
  assert.equal(isLowerBodyStressSport({ exerciseType: "GOLF", label: "Golf" }), false);
});
