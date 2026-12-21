import { dkey, fromKey, mondayOf, dayDiff, fmtShort } from "./dates.js";

export const WORKOUT_KINDS = ["run", "sport", "cardio", "bike", "strength", "walk", "mobility", "other"];

export const WORKOUT_LINK_VALUES = Object.freeze(["d1", "d2", "d3", "d4", "d5", "none"]);
export const FIT_SESSION_MIN = 20;
export const FIT_EFFORT_MIN = 30;

const MAIN_CODES = ["d1", "d2", "d3", "d4", "d5"];
const DEFAULT_WEEK_TARGETS_PURE = { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 };
const STRENGTH_ORDER = ["d1", "d5", "d4", "d2"];
const STRENGTH_CODES = new Set(["d1", "d2", "d4", "d5"]);
const WORKOUT_LINK_VALUE_SET = new Set(WORKOUT_LINK_VALUES);
const DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export const TYPE_LABELS = Object.freeze({
  RUNNING: "Correr",
  TREADMILL_RUNNING: "Correr en cinta",
  TRAIL_RUNNING: "Correr en sendero",
  SOCCER: "Fútbol",
  BASKETBALL: "Básquetbol",
  VOLLEYBALL: "Voleibol",
  TENNIS: "Tenis",
  BADMINTON: "Bádminton",
  SQUASH: "Squash",
  RACQUETBALL: "Raquetbol",
  TABLE_TENNIS: "Ping-pong",
  BASEBALL: "Béisbol",
  SOFTBALL: "Sóftbol",
  CRICKET: "Críquet",
  FOOTBALL: "Fútbol americano",
  RUGBY: "Rugby",
  HOCKEY: "Hockey",
  MARTIAL_ARTS: "Artes marciales",
  BOXING: "Boxeo",
  KICKBOXING: "Kickboxing",
  WRESTLING: "Lucha",
  FENCING: "Esgrima",
  GOLF: "Golf",
  SPORT: "Deporte",
  BIKING: "Bici",
  CYCLING: "Bici",
  INDOOR_BIKING: "Bici estática",
  SPINNING: "Spinning",
  MOUNTAIN_BIKING: "Bici de montaña",
  SWIMMING: "Natación",
  OPEN_WATER_SWIMMING: "Aguas abiertas",
  ROWING: "Remo",
  ROWING_MACHINE: "Remo",
  KAYAKING: "Kayak",
  PADDLEBOARDING: "Paddleboard",
  CANOEING: "Canoa",
  ELLIPTICAL: "Elíptica",
  STAIR_CLIMBING: "Escaladora",
  STAIR_STEPPER: "Escaladora",
  HIIT: "HIIT",
  INTERVAL_TRAINING: "Intervalos",
  JUMP_ROPE: "Saltar cuerda",
  DANCING: "Baile",
  AEROBICS: "Aeróbicos",
  SKIING: "Esquí",
  SNOWBOARDING: "Snowboard",
  CROSS_COUNTRY_SKIING: "Esquí de fondo",
  SKATING: "Patinaje",
  ROLLER_SKATING: "Patinaje",
  WEIGHTLIFTING: "Pesas",
  STRENGTH_TRAINING: "Fuerza",
  WEIGHTS: "Pesas",
  WEIGHT_MACHINES: "Máquinas",
  CALISTHENICS: "Calistenia",
  CIRCUIT_TRAINING: "Circuito",
  CROSSFIT: "Crossfit",
  BOOTCAMP: "Bootcamp",
  WALKING: "Caminata",
  TREADMILL_WALKING: "Caminata en cinta",
  HIKING: "Senderismo",
  YOGA: "Yoga",
  PILATES: "Pilates",
  STRETCHING: "Estiramientos",
  FLEXIBILITY: "Flexibilidad",
  MOBILITY: "Movilidad",
  WORKOUT: "Entreno",
  OTHER: "Entreno",
});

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

function catalogItem(exerciseType, shortLabel, defaultCountAs, labelOverride = null) {
  const kind = EXERCISE_TYPE_KIND[exerciseType] || "other";
  const label = labelOverride || TYPE_LABELS[exerciseType] || KIND_LABELS[kind] || exerciseType;
  return Object.freeze({
    exerciseType,
    label,
    shortLabel,
    kind: WORKOUT_KINDS.includes(kind) ? kind : "other",
    defaultCountAs: WORKOUT_LINK_VALUE_SET.has(defaultCountAs) ? defaultCountAs : "none",
  });
}

export const PLANNABLE_FITBIT_CATALOG = Object.freeze([
  Object.freeze({
    group: "Deportes",
    items: Object.freeze([
      catalogItem("SOCCER", "FUT", "d3"),
      catalogItem("BASKETBALL", "BAS", "d3"),
      catalogItem("VOLLEYBALL", "VOL", "d3"),
      catalogItem("TENNIS", "TEN", "d3"),
      catalogItem("BADMINTON", "BAD", "d3"),
      catalogItem("SQUASH", "SQU", "d3"),
      catalogItem("TABLE_TENNIS", "PIN", "d3"),
      catalogItem("BOXING", "BOX", "d3"),
      catalogItem("MARTIAL_ARTS", "MAR", "d3"),
      catalogItem("GOLF", "GOL", "none"),
    ]),
  }),
  Object.freeze({
    group: "Cardio",
    items: Object.freeze([
      catalogItem("BIKING", "BIC", "d3"),
      catalogItem("SPINNING", "SPI", "d3"),
      catalogItem("SWIMMING", "NAT", "d3"),
      catalogItem("ROWING", "REM", "d3"),
      catalogItem("ELLIPTICAL", "ELI", "d3"),
      catalogItem("STAIR_CLIMBING", "ESC", "d3"),
      catalogItem("HIIT", "HII", "d3"),
      catalogItem("DANCING", "BAI", "d3"),
      catalogItem("HIKING", "SEN", "none"),
    ]),
  }),
  Object.freeze({
    group: "Fuerza y movilidad",
    items: Object.freeze([
      catalogItem("WEIGHT_MACHINES", "PES", "d4", "Pesas / Máquinas"),
      catalogItem("CALISTHENICS", "CAL", "d4"),
      catalogItem("CIRCUIT_TRAINING", "CIR", "d4", "Circuito / Crossfit"),
      catalogItem("YOGA", "YOG", "none"),
      catalogItem("PILATES", "PIL", "none"),
      catalogItem("STRETCHING", "EST", "none"),
    ]),
  }),
]);

export const PLANNABLE_FITBIT_ITEMS = Object.freeze(
  PLANNABLE_FITBIT_CATALOG.flatMap((category) => category.items),
);

const PLANNABLE_BY_TYPE = Object.freeze(
  Object.fromEntries(PLANNABLE_FITBIT_ITEMS.map((item) => [item.exerciseType, item])),
);

const LOWER_BODY_STRESS_TYPES = new Set([
  "SOCCER",
  "BASKETBALL",
  "VOLLEYBALL",
  "TENNIS",
  "BADMINTON",
  "SQUASH",
  "RACQUETBALL",
  "FOOTBALL",
  "RUGBY",
  "HOCKEY",
  "RUNNING",
  "TREADMILL_RUNNING",
  "TRAIL_RUNNING",
  "JUMP_ROPE",
  "KICKBOXING",
]);

/**
 * Busca una entrada del catálogo planeable de Fitbit por `exerciseType`.
 */
export function findPlannableFitbit(exerciseType) {
  const key = typeof exerciseType === "string" ? exerciseType.trim().toUpperCase() : "";
  return (key && PLANNABLE_BY_TYPE[key]) || null;
}

/**
 * Devuelve una abreviatura corta de 3 letras para mostrar un deporte planeado en `Mi semana`.
 */
export function plannedFitbitShortLabel(entry) {
  if (!entry || typeof entry !== "object") return "FIT";
  if (typeof entry.shortLabel === "string" && entry.shortLabel.trim()) {
    return entry.shortLabel.trim().toUpperCase().slice(0, 4);
  }
  const match = findPlannableFitbit(entry.exerciseType);
  if (match) return match.shortLabel;
  const clean = stripAccents(entry.label || entry.type || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return clean ? clean.slice(0, 3) : "FIT";
}

/**
 * Indica si un deporte o actividad genera estrés de impacto en tren inferior (rodilla/tobillo),
 * para evitar Pierna (`d2`) o Running (`d3`) al día siguiente.
 */
export function isLowerBodyStressSport(entry) {
  if (!entry || typeof entry !== "object") return false;
  const exType = typeof entry.exerciseType === "string" ? entry.exerciseType.trim().toUpperCase() : "";
  if (exType) {
    if (LOWER_BODY_STRESS_TYPES.has(exType)) return true;
    if (exType !== "SPORT" && exType !== "OTHER" && exType !== "WORKOUT") return false;
  }
  const text = stripAccents(entry.label || entry.type || "").replace(/_/g, " ").toLowerCase();
  if (!text || /\bping.?pong|\btable.?tennis/.test(text)) return false;
  return /\bsoccer|\bfutbol|\bfootball|\bbasket|\bbasquet|\bbaloncesto|\bvolley|\bvoleib|\btenis|\btennis|\bpadel|\bbadminton|\bsquash|\bracquet|\braquet|\brugby|\bhockey|\brun|\bcorr|\bcarrera|\btrote|\bjump.?rope|\bsaltar cuerda|\bkickbox/.test(text);
}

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
  const textCandidate = typeof w.type === "string" ? w.type : (typeof w.label === "string" ? w.label : "");
  const fromText = textCandidate ? typeTextIcon(textCandidate) : null;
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

/**
 * Quita copias del mismo entreno: Fitbit a veces guarda dos registros del mismo tipo casi a la misma hora.
 * Si se solapan más de la mitad del más corto, queda el que trae zonas de FC (o el más largo).
 */
export function dropDuplicateWorkouts(list) {
  const span = (w) => {
    const s = Date.parse(w.start);
    return [s, s + (w.min || 0) * 60000];
  };
  const score = (w) => (w.zones ? 100000 : 0) + (w.min || 0);
  const kept = [];
  for (const w of Array.isArray(list) ? list : []) {
    const [s, e] = span(w);
    const i = kept.findIndex((k) => {
      if (k.kind !== w.kind) return false;
      const [ks, ke] = span(k);
      const shorter = Math.min(e - s, ke - ks);
      return shorter > 0 && Math.min(e, ke) - Math.max(s, ks) > shorter / 2;
    });
    if (i < 0) kept.push(w);
    else if (score(w) > score(kept[i])) kept[i] = w;
  }
  return kept;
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
 * Limpia el mapa de asociaciones manuales (`workoutLinks`), descartando valores inválidos
 * y entradas cuyo ID comience por una fecha YYYY-MM-DD más antigua que `keepDays`.
 */
export function pruneWorkoutLinks(links, todayKey = dkey(), keepDays = 400) {
  if (!links || typeof links !== "object" || Array.isArray(links)) return {};
  const ref = typeof todayKey === "string" && DATE_ONLY_RE.test(todayKey) ? todayKey : dkey();
  const maxAge = Number.isFinite(Number(keepDays)) && Number(keepDays) >= 0 ? Number(keepDays) : 400;
  const out = {};
  for (const [id, value] of Object.entries(links)) {
    if (typeof id !== "string" || !id.trim()) continue;
    if (typeof value !== "string" || !WORKOUT_LINK_VALUE_SET.has(value)) continue;
    const m = id.match(DATE_PREFIX_RE);
    if (m) {
      const parsed = fromKey(m[1]);
      if (!isNaN(parsed.getTime()) && dkey(parsed) === m[1] && dayDiff(ref, m[1]) > maxAge) {
        continue;
      }
    }
    out[id] = value;
  }
  return out;
}

function parseTargetCountPure(val) {
  if (val == null || val === "" || typeof val === "boolean") return 0;
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(7, Math.floor(n)));
}

function normalizeTargetsPure(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_WEEK_TARGETS_PURE };
  }
  const out = {};
  let sum = 0;
  for (const c of MAIN_CODES) {
    const v = parseTargetCountPure(raw[c]);
    out[c] = v;
    sum += v;
  }
  if (sum < 1) return { ...DEFAULT_WEEK_TARGETS_PURE };
  if (sum > 7) {
    let remaining = 7;
    for (const c of MAIN_CODES) {
      out[c] = Math.min(out[c], remaining);
      remaining -= out[c];
    }
  }
  return out;
}

function countMainCodesPure(items) {
  const counts = { d1: 0, d2: 0, d3: 0, d4: 0, d5: 0 };
  const list = Array.isArray(items) ? items : Object.values(items || {});
  for (const r of list) {
    if (r && Object.prototype.hasOwnProperty.call(counts, r)) counts[r] += 1;
  }
  return counts;
}

function isGolfWorkout(w) {
  if (!w || typeof w !== "object") return false;
  const exType = typeof w.exerciseType === "string" ? w.exerciseType.trim().toUpperCase() : "";
  if (exType === "GOLF") return true;
  const t = stripAccents(w.type || "").toLowerCase();
  return /\bgolf\b/.test(t);
}

function isFullBodyStrengthWorkout(w) {
  if (!w || typeof w !== "object") return false;
  const exType = typeof w.exerciseType === "string" ? w.exerciseType.trim().toUpperCase() : "";
  if (exType === "CIRCUIT_TRAINING" || exType === "CROSSFIT" || exType === "BOOTCAMP") return true;
  const t = stripAccents(w.type || "").toLowerCase();
  return /\bcircuit|\bcrossfit|\bbootcamp/.test(t);
}

function getManualWorkoutLink(w, workoutLinks) {
  if (!w || typeof w !== "object" || !w.id || !workoutLinks || typeof workoutLinks !== "object") return null;
  const val = workoutLinks[w.id];
  return typeof val === "string" && WORKOUT_LINK_VALUE_SET.has(val) ? val : null;
}

/**
 * Resuelve qué slot semanal (`d1`..`d5` o `null`) cubre un entreno de Fitbit.
 * Acepta tanto un objeto workout normalizado como un string `kind` (retrocompatibilidad).
 */
export function resolveFitbitSessionSlot(workoutOrKind, planned, done, targets = DEFAULT_WEEK_TARGETS_PURE, workoutLinks = null) {
  const isObj = Boolean(workoutOrKind && typeof workoutOrKind === "object");
  const wObj = isObj ? workoutOrKind : null;
  const kind = isObj ? resolveWorkoutKind(wObj) : workoutOrKind;

  if (wObj) {
    const manual = getManualWorkoutLink(wObj, workoutLinks);
    if (manual === "none") return null;
    if (manual && MAIN_CODES.includes(manual)) return manual;
    if (isExtraActivity(wObj)) return null;
    if (wObj.min != null && Math.round(Number(wObj.min)) < FIT_SESSION_MIN) return null;
  }

  const norm = normalizeTargetsPure(targets);
  const doneCounts = countMainCodesPure(done);
  const hasRemaining = (code) => (doneCounts[code] || 0) < (norm[code] || 0);

  if (kind === "run") return hasRemaining("d3") ? "d3" : null;
  if (kind === "sport") {
    if (wObj && isGolfWorkout(wObj)) return null;
    return hasRemaining("d3") ? "d3" : null;
  }
  if (kind === "bike" || kind === "cardio") return hasRemaining("d3") ? "d3" : null;
  if (kind === "strength") {
    if (planned && STRENGTH_CODES.has(planned) && hasRemaining(planned)) return planned;
    if (wObj && isFullBodyStrengthWorkout(wObj) && hasRemaining("d4")) return "d4";
    return STRENGTH_ORDER.find((r) => hasRemaining(r)) || null;
  }
  return null;
}

/**
 * Agrupa entrenos de Fitbit por día dentro de `keys` y resuelve asociaciones automáticas/manuales
 * respetando `workoutLinks`, `targets`, `planned` y `log`.
 */
export function resolveFitbitWeek(workouts, keys, third = {}, fourth = null) {
  const safeKeys = Array.isArray(keys) ? keys : [];
  let workoutLinks = {};
  let targets = DEFAULT_WEEK_TARGETS_PURE;
  let planned = null;
  let log = null;

  if (third && typeof third === "object" && !Array.isArray(third)) {
    const hasOptsShape = (
      (Object.prototype.hasOwnProperty.call(third, "workoutLinks") && typeof third.workoutLinks === "object")
      || (Object.prototype.hasOwnProperty.call(third, "targets") && typeof third.targets === "object")
      || (Object.prototype.hasOwnProperty.call(third, "planned") && (third.planned == null || Array.isArray(third.planned)))
      || (Object.prototype.hasOwnProperty.call(third, "log") && typeof third.log === "object")
    );
    if (hasOptsShape) {
      workoutLinks = third.workoutLinks && typeof third.workoutLinks === "object" ? third.workoutLinks : {};
      targets = third.targets || DEFAULT_WEEK_TARGETS_PURE;
      planned = Array.isArray(third.planned) ? third.planned : null;
      log = third.log && typeof third.log === "object" ? third.log : null;
    } else {
      workoutLinks = third;
      targets = fourth || DEFAULT_WEEK_TARGETS_PURE;
    }
  } else if (fourth && typeof fourth === "object") {
    targets = fourth;
  }

  const byDay = safeKeys.map(() => ({ training: [], extra: [] }));
  for (const raw of Array.isArray(workouts) ? workouts : []) {
    const nw = normalizeWorkout(raw);
    if (!nw) continue;
    const i = safeKeys.indexOf(nw.date);
    if (i < 0) continue;
    const item = {
      id: nw.id,
      kind: nw.kind,
      type: nw.type || "Entreno",
      min: nw.min != null && nw.min > 0 ? Math.round(nw.min) : 0,
      ...(nw.exerciseType ? { exerciseType: nw.exerciseType } : {}),
      ...(nw.start ? { start: nw.start } : {}),
      ...(nw.date ? { date: nw.date } : {}),
      ...(nw.avgHr != null ? { avgHr: nw.avgHr } : {}),
      ...(nw.azm != null ? { azm: nw.azm } : {}),
    };
    if (isTrainingWorkout(nw)) byDay[i].training.push(item);
    else byDay[i].extra.push(item);
  }

  const runningDone = [];
  if (log) {
    for (const k of safeKeys) {
      if (log[k]?.r) runningDone.push(log[k].r);
    }
  }

  return byDay.map(({ training, extra }, i) => {
    if (!training.length && !extra.length) return null;
    const total = training.reduce((a, w) => a + w.min, 0);
    const extraMin = extra.reduce((a, w) => a + w.min, 0);
    const main = training.slice().sort((a, b) => b.min - a.min)[0] || null;
    const hasShiftLog = Boolean(log && log[safeKeys[i]] && log[safeKeys[i]].r);

    let win = null;
    let winSlot = null;
    let winSource = "none";

    if (!hasShiftLog && training.length > 0) {
      const manualWinner = training
        .filter((w) => {
          const m = getManualWorkoutLink(w, workoutLinks);
          return Boolean(m && MAIN_CODES.includes(m));
        })
        .sort((a, b) => b.min - a.min)[0] || null;

      if (manualWinner) {
        win = manualWinner;
        winSlot = getManualWorkoutLink(manualWinner, workoutLinks);
        winSource = "manual";
      } else {
        const autoCandidates = training
          .filter((w) => getManualWorkoutLink(w, workoutLinks) !== "none" && w.min >= FIT_SESSION_MIN)
          .sort((a, b) => b.min - a.min);
        const plannedDay = planned ? planned[i] : null;
        for (const w of autoCandidates) {
          const slot = resolveFitbitSessionSlot(w, plannedDay, runningDone, targets, workoutLinks);
          if (slot) {
            win = w;
            winSlot = slot;
            winSource = "auto";
            break;
          }
        }
      }
      if (winSlot) runningDone.push(winSlot);
    }

    // Segunda sesión del día (p. ej. pesas en la mañana y fútbol en la noche): otro entreno de Fitbit
    // que cubre un tipo de sesión distinto al principal. Dos de fuerza el mismo día no cuentan doble
    // (el registro de pesas de Shift también llega a Fitbit como «Pesas»), ni dos carreras.
    const primarySlot = hasShiftLog ? log[safeKeys[i]].r : winSlot;
    let second = null;
    let secondSlot = null;
    let secondSource = "none";
    if (primarySlot && MAIN_CODES.includes(primarySlot)) {
      const candidates = training
        .filter((w) => w !== win)
        .filter((w) => {
          const m = getManualWorkoutLink(w, workoutLinks);
          if (m === "none") return false;
          return Boolean(m && MAIN_CODES.includes(m)) || w.min >= FIT_SESSION_MIN;
        })
        .sort((a, b) => b.min - a.min);
      for (const w of candidates) {
        const manual = getManualWorkoutLink(w, workoutLinks);
        const slot = manual && MAIN_CODES.includes(manual)
          ? manual
          : resolveFitbitSessionSlot(w, null, runningDone, targets, workoutLinks);
        if (!slot || slot === primarySlot) continue;
        if (STRENGTH_CODES.has(slot) && STRENGTH_CODES.has(primarySlot)) continue;
        second = w;
        secondSlot = slot;
        secondSource = manual ? "manual" : "auto";
        break;
      }
      if (secondSlot) runningDone.push(secondSlot);
    }

    const links = training.map((w) => {
      const manualLink = getManualWorkoutLink(w, workoutLinks);
      const isWinner = Boolean(win && w === win && winSlot);
      const isSecond = Boolean(second && w === second && secondSlot);
      return {
        workout: w,
        resolvedSlot: isWinner ? winSlot : isSecond ? secondSlot : null,
        linkSource: isWinner ? winSource : isSecond ? secondSource : "none",
        ...(isSecond ? { second: true } : {}),
        manualLink,
      };
    });

    const session = winSlot ? win : null;
    return {
      list: training,
      training,
      extra,
      count: training.length,
      total,
      extraCount: extra.length,
      extraMin,
      main: session || main,
      session,
      sessionSlot: winSlot || null,
      sessionSource: winSlot ? winSource : "none",
      secondSession: second,
      secondSlot,
      secondSource,
      links,
      effort: training.some((w) => w.min >= FIT_EFFORT_MIN) || !!session,
    };
  });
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
