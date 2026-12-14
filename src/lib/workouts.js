import { dkey, mondayOf, fmtShort } from "./dates.js";

export const WORKOUT_KINDS = ["run", "sport", "cardio", "bike", "strength", "walk", "mobility", "other"];

export const KIND_LABELS = {
  run: "Running",
  sport: "Deporte",
  cardio: "Cardio",
  bike: "Bici",
  strength: "Fuerza",
  walk: "Caminata",
  mobility: "Movilidad",
  other: "Otro",
};

const EXERCISE_TYPE_KIND = Object.freeze({
  RUNNING: "run",
  TREADMILL_RUNNING: "run",
  TRAIL_RUNNING: "run",
  SOCCER: "sport",
  BASKETBALL: "sport",
  VOLLEYBALL: "sport",
  TENNIS: "sport",
  BADMINTON: "sport",
  SQUASH: "sport",
  RACQUETBALL: "sport",
  TABLE_TENNIS: "sport",
  BASEBALL: "sport",
  SOFTBALL: "sport",
  CRICKET: "sport",
  FOOTBALL: "sport",
  RUGBY: "sport",
  HOCKEY: "sport",
  MARTIAL_ARTS: "sport",
  BOXING: "sport",
  KICKBOXING: "sport",
  WRESTLING: "sport",
  FENCING: "sport",
  GOLF: "sport",
  SPORT: "sport",
  BIKING: "bike",
  CYCLING: "bike",
  INDOOR_BIKING: "bike",
  SPINNING: "bike",
  MOUNTAIN_BIKING: "bike",
  SWIMMING: "cardio",
  OPEN_WATER_SWIMMING: "cardio",
  ROWING: "cardio",
  ROWING_MACHINE: "cardio",
  KAYAKING: "cardio",
  PADDLEBOARDING: "cardio",
  CANOEING: "cardio",
  ELLIPTICAL: "cardio",
  STAIR_CLIMBING: "cardio",
  STAIR_STEPPER: "cardio",
  HIIT: "cardio",
  INTERVAL_TRAINING: "cardio",
  JUMP_ROPE: "cardio",
  DANCING: "cardio",
  AEROBICS: "cardio",
  SKIING: "cardio",
  SNOWBOARDING: "cardio",
  CROSS_COUNTRY_SKIING: "cardio",
  SKATING: "cardio",
  ROLLER_SKATING: "cardio",
  WEIGHTLIFTING: "strength",
  STRENGTH_TRAINING: "strength",
  WEIGHTS: "strength",
  WEIGHT_MACHINES: "strength",
  CALISTHENICS: "strength",
  CIRCUIT_TRAINING: "strength",
  CROSSFIT: "strength",
  BOOTCAMP: "strength",
  WALKING: "walk",
  TREADMILL_WALKING: "walk",
  HIKING: "walk",
  YOGA: "mobility",
  PILATES: "mobility",
  STRETCHING: "mobility",
  FLEXIBILITY: "mobility",
  MOBILITY: "mobility",
});

const ICON_BY_EXERCISE_TYPE = Object.freeze({
  RUNNING: "Footprints",
  TREADMILL_RUNNING: "Footprints",
  TRAIL_RUNNING: "Mountain",
  SOCCER: "Volleyball",
  VOLLEYBALL: "Volleyball",
  BASKETBALL: "Dribbble",
  TENNIS: "Target",
  BADMINTON: "Target",
  SQUASH: "Target",
  RACQUETBALL: "Target",
  TABLE_TENNIS: "Target",
  BASEBALL: "Trophy",
  SOFTBALL: "Trophy",
  CRICKET: "Trophy",
  FOOTBALL: "Shield",
  RUGBY: "Shield",
  HOCKEY: "Shield",
  MARTIAL_ARTS: "Swords",
  BOXING: "Swords",
  KICKBOXING: "Swords",
  WRESTLING: "Swords",
  FENCING: "Sword",
  GOLF: "Compass",
  BIKING: "Bike",
  CYCLING: "Bike",
  INDOOR_BIKING: "Bike",
  SPINNING: "Bike",
  MOUNTAIN_BIKING: "Mountain",
  SWIMMING: "Waves",
  OPEN_WATER_SWIMMING: "Waves",
  ROWING: "Waves",
  ROWING_MACHINE: "Waves",
  KAYAKING: "Sailboat",
  PADDLEBOARDING: "Sailboat",
  CANOEING: "Sailboat",
  ELLIPTICAL: "Activity",
  STAIR_CLIMBING: "TrendingUp",
  STAIR_STEPPER: "TrendingUp",
  HIIT: "Zap",
  INTERVAL_TRAINING: "Zap",
  JUMP_ROPE: "Zap",
  DANCING: "Music",
  AEROBICS: "Music",
  SKIING: "Snowflake",
  SNOWBOARDING: "Snowflake",
  CROSS_COUNTRY_SKIING: "Snowflake",
  SKATING: "Wind",
  ROLLER_SKATING: "Wind",
  WEIGHTLIFTING: "Dumbbell",
  STRENGTH_TRAINING: "Dumbbell",
  WEIGHTS: "Dumbbell",
  WEIGHT_MACHINES: "Dumbbell",
  CALISTHENICS: "Dumbbell",
  CIRCUIT_TRAINING: "Flame",
  CROSSFIT: "Flame",
  BOOTCAMP: "Flame",
  WALKING: "Footprints",
  TREADMILL_WALKING: "Footprints",
  HIKING: "Mountain",
  YOGA: "PersonStanding",
  PILATES: "PersonStanding",
  STRETCHING: "StretchHorizontal",
  FLEXIBILITY: "StretchHorizontal",
  MOBILITY: "StretchHorizontal",
});

const ICON_BY_KIND = Object.freeze({
  run: "Footprints",
  sport: "Trophy",
  cardio: "Activity",
  bike: "Bike",
  strength: "Dumbbell",
  walk: "Footprints",
  mobility: "StretchHorizontal",
  other: "Activity",
});

const HIKING_RE = /senderismo|hiking|\bhike\b/i;

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Infiere la categoría de un entreno a partir del texto `type` y/o enum `exerciseType`.
 */
export function inferWorkoutKind(type, exerciseType = "") {
  const enumKey = String(exerciseType || "").trim().toUpperCase();
  if (enumKey && EXERCISE_TYPE_KIND[enumKey]) return EXERCISE_TYPE_KIND[enumKey];

  const typeAsEnum = stripAccents(String(type || "").trim()).toUpperCase().replace(/[\s-]+/g, "_");
  if (typeAsEnum && EXERCISE_TYPE_KIND[typeAsEnum]) return EXERCISE_TYPE_KIND[typeAsEnum];

  const t = stripAccents(type).replace(/_/g, " ").toLowerCase();
  if (/\brun|\bcorr|\bcarrera|\btrote|\bjog/.test(t)) return "run";
  if (/\bcycl|\bbici|\bbik|\bciclis|\bspinning|\bride\b/.test(t)) return "bike";
  if (/\bwalk|\bcamin|\bhik|\bsenderis/.test(t)) return "walk";
  if (/\byoga|\bpilates|\bstretch|\bestiram|\bflexib|\bmovilid|\bmobility/.test(t)) return "mobility";
  if (/\bsoccer|\bfutbol|\bfootball|\bbasket|\bbasquet|\bbaloncesto|\bvolley|\bvoleib|\btenis|\btennis|\bpadel|\bbadminton|\bsquash|\bracquet|\braquet|\bracket|\btable.?tennis|\bping.?pong|\bbaseball|\bbeisbol|\bsoftbol|\bsoftball|\bcricket|\bcriquet|\brugby|\bhockey|\bmartial|\bartes marcial|\bbox(eo|ing)?\b|\bkickbox|\bwrestl|\blucha\b|\bfenc|\besgrima|\bgolf\b|\bdeporte\b|\bsport\b/.test(t)) return "sport";
  if (/\bswim|\bnatac|\baguas abiertas|\browing|\bremo\b|\bkayak|\bpaddleboard|\bcano[ea]|\belliptic|\beliptic|\bstair|\bescalador|\bhiit\b|\binterval|\bjump.?rope|\bsaltar cuerda|\bcomba|\bdanc|\bbail|\baerobic|\bski|\besqui|\bsnowboard|\bskat|\bpatin|\bcardio/.test(t)) return "cardio";
  if (/\bstrength|\bfuerza|\bfuncional|\bfunctional|\bcore\b|\bcrossfit|\bcalisten|\bcalisthenics|\bpesas|\bweight|\bcircuit|\bbootcamp|\bmaquinas?\b|\bkettlebell|\bhalterofil/.test(t)) return "strength";
  return "other";
}

/**
 * Resuelve la categoría efectiva de un entreno (retroclasificando registros históricos "other"
 * y sacando HIIT/Intervalos de "strength" hacia "cardio"). Funciona incluso sin `start`.
 */
export function resolveWorkoutKind(w) {
  const exType = typeof w?.exerciseType === "string" ? w.exerciseType.trim().toUpperCase() : "";
  const typeStr = typeof w?.type === "string" ? w.type.trim() : "";
  let kind = WORKOUT_KINDS.includes(w?.kind) ? w.kind : "other";
  if (kind === "other") {
    const inferred = inferWorkoutKind(typeStr, exType);
    if (inferred !== "other") kind = inferred;
  }
  if (kind === "strength" && (exType === "HIIT" || exType === "INTERVAL_TRAINING" || /\bhiit\b|\binterval/i.test(stripAccents(typeStr)))) {
    kind = "cardio";
  }
  return kind;
}

/**
 * Regla del dueño: las caminatas cotidianas (`WALKING`, `TREADMILL_WALKING`, `kind: "walk"` salvo senderismo)
 * cuentan solo como «actividad extra» y NO figuran como entrenamiento.
 */
export function isExtraActivity(w) {
  if (!w || typeof w !== "object") return false;
  const exType = typeof w.exerciseType === "string" ? w.exerciseType.trim().toUpperCase() : "";
  const typeStr = typeof w.type === "string" ? w.type.trim() : "";
  if (exType === "HIKING" || HIKING_RE.test(typeStr)) return false;
  if (exType === "WALKING" || exType === "TREADMILL_WALKING") return true;
  return resolveWorkoutKind(w) === "walk";
}

/**
 * Devuelve true para cualquier entreno que sí cuenta como entrenamiento (todo salvo caminatas cotidianas).
 */
export function isTrainingWorkout(w) {
  if (!w || typeof w !== "object") return false;
  return !isExtraActivity(w);
}

function typeTextIcon(typeStr) {
  const t = stripAccents(typeStr).replace(/_/g, " ").toLowerCase();
  if (!t) return null;
  if (/\btrail|\bsendero|\bmontan|\bhik|\bsenderis/.test(t)) return "Mountain";
  if (/\bcorr|\brun|\btrote|\bcarrera|\bjog/.test(t)) return "Footprints";
  if (/\bfutbol americano|\bfootball|\brugby|\bhockey/.test(t)) return "Shield";
  if (/\bfutbol|\bsoccer|\bvoleib|\bvolley/.test(t)) return "Volleyball";
  if (/\bbasquet|\bbasket|\bbaloncesto/.test(t)) return "Dribbble";
  if (/\btenis|\btennis|\bpadel|\bbadminton|\bsquash|\bracquet|\braquet|\bracket|\btable.?tennis|\bping.?pong/.test(t)) return "Target";
  if (/\bbaseball|\bbeisbol|\bsoftbol|\bsoftball|\bcricket|\bcriquet/.test(t)) return "Trophy";
  if (/\bfenc|\besgrima/.test(t)) return "Sword";
  if (/\bmartial|\bartes marcial|\bbox(eo|ing)?\b|\bkickbox|\bwrestl|\blucha\b/.test(t)) return "Swords";
  if (/\bgolf\b/.test(t)) return "Compass";
  if (/\bbici|\bbik|\bcycl|\bciclis|\bspinning/.test(t)) return "Bike";
  if (/\bnatac|\bswim|\baguas abiertas|\bremo\b|\browing/.test(t)) return "Waves";
  if (/\bkayak|\bpaddleboard|\bcano[ea]/.test(t)) return "Sailboat";
  if (/\belliptic|\beliptic/.test(t)) return "Activity";
  if (/\bstair|\bescalador/.test(t)) return "TrendingUp";
  if (/\bhiit\b|\binterval|\bjump.?rope|\bsaltar cuerda|\bcomba/.test(t)) return "Zap";
  if (/\bdanc|\bbail|\baerobic/.test(t)) return "Music";
  if (/\bski|\besqui|\bsnowboard/.test(t)) return "Snowflake";
  if (/\bskat|\bpatin/.test(t)) return "Wind";
  if (/\bcircuit|\bcrossfit|\bbootcamp/.test(t)) return "Flame";
  if (/\bpesas|\bweight|\bstrength|\bfuerza|\bcalisten|\bmaquinas?\b/.test(t)) return "Dumbbell";
  if (/\bwalk|\bcamin/.test(t)) return "Footprints";
  if (/\byoga|\bpilates/.test(t)) return "PersonStanding";
  if (/\bstretch|\bestiram|\bflexib|\bmovilid|\bmobility/.test(t)) return "StretchHorizontal";
  return null;
}

/**
 * Devuelve el nombre verificado del ícono de `lucide-react@0.453.0` para un entreno.
 */
export function workoutIconName(w) {
  if (!w || typeof w !== "object") return "Activity";
  const exType = typeof w.exerciseType === "string" ? w.exerciseType.trim().toUpperCase() : "";
  if (exType && ICON_BY_EXERCISE_TYPE[exType]) return ICON_BY_EXERCISE_TYPE[exType];
  const fromText = typeof w.type === "string" ? typeTextIcon(w.type) : null;
  if (fromText) return fromText;
  return ICON_BY_KIND[resolveWorkoutKind(w)] || "Activity";
}

function optNumber(v, { min = 0, strictPositive = false } = {}) {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (strictPositive ? n <= min : n < min) return null;
  return n;
}

function sanitizeZones(z) {
  if (!z || typeof z !== "object" || Array.isArray(z)) return null;
  const out = { light: 0, moderate: 0, vigorous: 0, peak: 0 };
  let total = 0;
  for (const k of ["light", "moderate", "vigorous", "peak"]) {
    const n = optNumber(z[k], { min: 0 });
    if (n !== null) {
      out[k] = Math.round(n * 10) / 10;
      total += out[k];
    }
  }
  return total > 0 ? out : null;
}

/**
 * Valida y normaliza un entreno individual.
 * Devuelve null si la entrada no es un objeto válido o no tiene una fecha de inicio válida.
 */
export function normalizeWorkout(w) {
  if (!w || typeof w !== "object" || Array.isArray(w)) return null;
  if (typeof w.start !== "string" && !(w.start instanceof Date)) return null;
  if (typeof w.start === "string" && !w.start.trim()) return null;

  const startDate = new Date(w.start);
  if (isNaN(startDate.getTime())) return null;

  if (w.type !== undefined && (typeof w.type !== "string" || !w.type.trim())) return null;

  let min = null;
  if (w.min !== null && w.min !== undefined && w.min !== "") {
    if (typeof w.min === "boolean") return null;
    const n = Number(w.min);
    if (!Number.isFinite(n) || n < 0) return null;
    min = n > 0 ? Math.round(n) : 0;
  }

  const kind = resolveWorkoutKind(w);
  const type = typeof w.type === "string" ? w.type.trim() : KIND_LABELS[kind];
  const date = dkey(startDate);
  const weekStart = dkey(mondayOf(startDate));

  const out = {
    id: w.id || `${startDate.toISOString().slice(0, 16)}-${kind}`,
    type,
    kind,
    start: startDate.toISOString(),
    end: w.end && !isNaN(new Date(w.end)) ? new Date(w.end).toISOString() : null,
    min,
    date,
    weekStart,
  };

  if (typeof w.exerciseType === "string" && w.exerciseType.trim()) {
    out.exerciseType = w.exerciseType.trim().toUpperCase();
  }
  if (w.noHr === true) out.noHr = true;
  if (typeof w.source === "string" && w.source.trim()) out.source = w.source.trim();
  const km = optNumber(w.km, { strictPositive: true });
  if (km !== null) out.km = Math.round(km * 100) / 100;
  const avgHr = optNumber(w.avgHr, { strictPositive: true });
  if (avgHr !== null) out.avgHr = Math.round(avgHr);
  const azm = optNumber(w.azm, { min: 0 });
  if (azm !== null) out.azm = Math.round(azm);
  const kcal = optNumber(w.kcal, { strictPositive: true });
  if (kcal !== null) out.kcal = Math.round(kcal);
  const zones = sanitizeZones(w.zones);
  if (zones) out.zones = zones;

  return out;
}

/**
 * Filtra entradas inválidas y devuelve los entrenos ordenados del más reciente al más viejo.
 */
export function validWorkouts(workouts) {
  if (!Array.isArray(workouts)) return [];
  return workouts
    .map(normalizeWorkout)
    .filter(Boolean)
    .sort((a, b) => b.start.localeCompare(a.start));
}

function emptyWeekBucket(weekStart) {
  const byKind = Object.fromEntries(WORKOUT_KINDS.map((k) => [k, 0]));
  return {
    weekStart,
    week: fmtShort(weekStart),
    count: 0,
    totalMin: 0,
    min: 0,
    ...byKind,
    byKind,
  };
}

/**
 * Agrupa los entrenos válidos por semana de lunes a domingo en hora local
 * (usando mondayOf y dkey de src/lib/dates.js).
 */
export function groupWorkoutsByWeek(workouts, maxWeeks) {
  const valid = validWorkouts(workouts);
  const map = new Map();

  for (const w of valid) {
    let bucket = map.get(w.weekStart);
    if (!bucket) {
      bucket = emptyWeekBucket(w.weekStart);
      map.set(w.weekStart, bucket);
    }
    const m = w.min || 0;
    bucket.count += 1;
    bucket.totalMin += m;
    bucket.min += m;
    bucket[w.kind] += m;
    bucket.byKind[w.kind] += m;
  }

  const sorted = [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  if (typeof maxWeeks === "number" && maxWeeks > 0) {
    return sorted.slice(-maxWeeks);
  }
  return sorted;
}

/**
 * Las últimas `n` semanas del calendario (de lunes a domingo, hora local) que terminan en la semana
 * de `today`, incluidas las semanas sin entrenos en cero, para que el gráfico no oculte huecos.
 */
export function lastWeeks(workouts, n = 8, today = new Date()) {
  const byStart = new Map(groupWorkoutsByWeek(workouts).map((w) => [w.weekStart, w]));
  const thisMonday = mondayOf(today);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(thisMonday);
    d.setDate(d.getDate() - 7 * (n - 1 - i));
    const key = dkey(d);
    return byStart.get(key) || emptyWeekBucket(key);
  });
}
