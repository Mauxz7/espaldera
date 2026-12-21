// Lógica pura para variantes de rutinas, biblioteca de alternativas, salto de bloques,
// extras diarios de rutina (ejercicios añadidos y series extra) y notas privadas por ejercicio.
import { pruneDays } from "./dates.js";
import { splitSeries } from "./setLog.js";
import { ROUTINES, effSets, routineById, variantsFor, day3Exercises } from "../data/program.js";
import { SUBS, EXERCISE_LIBRARY, PATTERNS } from "../data/subs.js";

const normName = (s) => String(s || "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/\s+/g, " ")
  .trim();

export function resolveVariantId(rid, routineVariants) {
  const list = variantsFor(rid);
  if (!list.length) return null;
  const picked = routineVariants && typeof routineVariants === "object" ? routineVariants[rid] : null;
  if (picked && list.some((v) => v.id === picked)) return picked;
  return list[0].id;
}

export function getActiveRoutine(rid, { runLevel, routineVariants } = {}) {
  const base = ROUTINES.find((r) => r.id === rid) || ROUTINES[0];
  const vid = resolveVariantId(base.id, routineVariants);
  return routineById(base.id, runLevel, vid);
}

export function setRoutineVariant(routineVariants, rid, variantId) {
  const list = variantsFor(rid);
  if (!list.length || !list.some((v) => v.id === variantId)) return routineVariants || {};
  return { ...(routineVariants || {}), [rid]: variantId };
}

export function isExerciseSkipped(skips, date, rid, exId) {
  return !!(skips && skips[date] && skips[date][rid] && skips[date][rid][exId]);
}

export function toggleSkipExercise(skips, { date, rid, exId, maxDays = 21 }) {
  const all = skips && typeof skips === "object" ? { ...skips } : {};
  const day = { ...(all[date] || {}) };
  const r = { ...(day[rid] || {}) };

  if (r[exId]) delete r[exId];
  else r[exId] = true;

  if (Object.keys(r).length === 0) delete day[rid];
  else day[rid] = r;

  if (Object.keys(day).length === 0) delete all[date];
  else all[date] = day;

  return pruneDays(all, maxDays);
}

export function computeRoutineProgress(exercises = [], { daySetLog = {}, daySets = {}, daySkips = {}, dayExtraSets = {}, week = 1 } = {}) {
  const activeExercises = [];
  const skippedExercises = [];
  let total = 0;
  let done = 0;

  for (const ex of exercises) {
    if (daySkips && daySkips[ex.id]) {
      skippedExercises.push(ex);
      continue;
    }
    activeExercises.push(ex);
    const n = effectiveExerciseSets(ex, week, dayExtraSets);
    total += n;
    const { working } = splitSeries(daySetLog[ex.id]);
    const ds = daySets[ex.id] || [];
    for (let i = 0; i < n; i++) {
      if (working[i] || ds[i]) done++;
    }
  }

  return {
    activeExercises,
    skippedExercises,
    done,
    total,
    progress: total > 0 ? done / total : 0,
  };
}

export function getAlternativesForExercise(ex) {
  const ownName = ex && ex.name ? normName(ex.name) : null;
  const suggested = ((ex && SUBS[ex.id]) || []).filter((a) => !ownName || normName(a.name) !== ownName);
  const seenIds = new Set(suggested.map((a) => a.id));
  const seenNames = new Set(suggested.map((a) => normName(a.name)));
  if (ex && ex.name) seenNames.add(normName(ex.name));

  const dedup = EXERCISE_LIBRARY.filter((item) => {
    if (seenIds.has(item.id)) return false;
    if (seenNames.has(normName(item.name))) return false;
    seenIds.add(item.id);
    seenNames.add(normName(item.name));
    return true;
  });

  const targetPattern = ex && ex.pattern;
  const samePattern = targetPattern ? dedup.filter((item) => item.pattern === targetPattern) : [];

  const otherPatterns = {};
  for (const key of Object.keys(PATTERNS)) {
    if (key === targetPattern) continue;
    const list = dedup.filter((item) => item.pattern === key);
    if (list.length) otherPatterns[key] = list;
  }

  return { suggested, samePattern, otherPatterns };
}

let cachedAliasGraph = null;

function buildAliasGraph(routinesList) {
  const graph = new Map();
  const link = (a, b) => {
    if (!a || !b || a === b) return;
    if (!graph.has(a)) graph.set(a, new Set());
    if (!graph.has(b)) graph.set(b, new Set());
    graph.get(a).add(b);
    graph.get(b).add(a);
  };
  const scan = (ex) => {
    if (ex && ex.id && ex.aliasId) link(ex.id, ex.aliasId);
  };
  for (const r of Array.isArray(routinesList) ? routinesList : []) {
    for (const ex of r?.exercises || []) scan(ex);
    for (const v of r?.variants || []) {
      for (const ex of v?.exercises || []) scan(ex);
    }
  }
  for (const ex of EXERCISE_LIBRARY) scan(ex);
  for (const list of Object.values(SUBS || {})) {
    for (const sub of Array.isArray(list) ? list : []) scan(sub);
  }
  return graph;
}

/**
 * Devuelve los IDs equivalentes bilaterales para compartir historial entre rutinas y biblioteca
 * (excluyendo el propio ID y excluyendo `unilateralId`, que usa cargas distintas).
 */
export function exerciseAliasIds(ex, routinesList = ROUTINES) {
  if (!ex) return [];
  const id = typeof ex === "string" ? ex : ex.id;
  const directAlias = typeof ex === "object" ? ex.aliasId : null;
  if (!id && !directAlias) return [];

  let graph;
  if (routinesList === ROUTINES) {
    if (!cachedAliasGraph) cachedAliasGraph = buildAliasGraph(ROUTINES);
    graph = cachedAliasGraph;
  } else {
    graph = buildAliasGraph(routinesList);
  }

  const visited = new Set();
  const queue = [];
  if (id) {
    visited.add(id);
    queue.push(id);
  }
  if (directAlias && !visited.has(directAlias)) {
    visited.add(directAlias);
    queue.push(directAlias);
  }

  while (queue.length) {
    const cur = queue.shift();
    const neighbors = graph.get(cur);
    if (!neighbors) continue;
    for (const nb of neighbors) {
      if (!visited.has(nb)) {
        visited.add(nb);
        queue.push(nb);
      }
    }
  }

  if (id) visited.delete(id);
  return [...visited];
}

// ───────────────────────── Extras diarios de rutina (`routineExtras`) ─────────────────────────

/**
 * Devuelve `{ added: string[], extraSets: Record<string, number> }` para una fecha y rutina.
 */
export function getRoutineExtrasForDay(routineExtras, date, rid) {
  const raw = routineExtras && date && rid ? routineExtras[date]?.[rid] : null;
  if (!raw || typeof raw !== "object") return { added: [], extraSets: {} };
  const added = Array.isArray(raw.added) ? raw.added.filter((id) => typeof id === "string" && id) : [];
  const extraSets = {};
  if (raw.extraSets && typeof raw.extraSets === "object") {
    for (const [k, v] of Object.entries(raw.extraSets)) {
      const n = Math.floor(Number(v));
      if (k && Number.isFinite(n) && n > 0) extraSets[k] = n;
    }
  }
  return { added, extraSets };
}

/**
 * Cantidad de series extra agregadas hoy a un ejercicio dentro de una rutina.
 */
export function getExtraSetsCount(routineExtras, date, rid, exId) {
  if (!exId) return 0;
  return getRoutineExtrasForDay(routineExtras, date, rid).extraSets[exId] || 0;
}

/**
 * Series efectivas de un ejercicio en una semana sumando las series extra del día.
 */
export function effectiveExerciseSets(ex, week = 1, dayExtraSets = null) {
  const base = effSets(ex, week);
  const extra = ex && dayExtraSets && typeof dayExtraSets === "object" ? (Math.floor(Number(dayExtraSets[ex.id])) || 0) : 0;
  return Math.max(1, base + Math.max(0, extra));
}

function writeRoutineDayExtras(routineExtras, date, rid, nextEntry, maxDays = 90) {
  const base = routineExtras && typeof routineExtras === "object" ? { ...routineExtras } : {};
  const day = base[date] && typeof base[date] === "object" ? { ...base[date] } : {};
  const cleanEntry = {};
  if (Array.isArray(nextEntry.added) && nextEntry.added.length) {
    cleanEntry.added = nextEntry.added;
  }
  if (nextEntry.extraSets && Object.keys(nextEntry.extraSets).length) {
    cleanEntry.extraSets = nextEntry.extraSets;
  }
  if (Object.keys(cleanEntry).length === 0) {
    delete day[rid];
  } else {
    day[rid] = cleanEntry;
  }
  if (Object.keys(day).length === 0) {
    delete base[date];
  } else {
    base[date] = day;
  }
  return pruneDays(base, maxDays);
}

/**
 * Añade ejercicios puntuales para hoy a una rutina (`d1`, `d2`, `d3`, `d4`, `low`) sin alterar la plantilla.
 */
export function addExercisesToRoutineDay(routineExtras, { date, rid, exIds = [], excludeIds = [], maxDays = 90 } = {}) {
  if (!date || !rid) return routineExtras || {};
  const cur = getRoutineExtrasForDay(routineExtras, date, rid);
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds.filter(Boolean) : []);
  const nextAdded = cur.added.slice();
  let changed = false;

  for (const id of Array.isArray(exIds) ? exIds : []) {
    if (!id || typeof id !== "string" || excluded.has(id) || nextAdded.includes(id)) continue;
    nextAdded.push(id);
    changed = true;
  }
  if (!changed) return routineExtras || {};
  return writeRoutineDayExtras(routineExtras, date, rid, { added: nextAdded, extraSets: cur.extraSets }, maxDays);
}

/**
 * Quita un ejercicio añadido hoy de la rutina del día (y limpia sus series extra si tenía).
 */
export function removeExerciseFromRoutineDay(routineExtras, { date, rid, exId, maxDays = 90 } = {}) {
  if (!date || !rid || !exId || !routineExtras?.[date]?.[rid]) return routineExtras || {};
  const cur = getRoutineExtrasForDay(routineExtras, date, rid);
  const nextAdded = cur.added.filter((id) => id !== exId);
  const nextExtraSets = { ...cur.extraSets };
  delete nextExtraSets[exId];
  return writeRoutineDayExtras(routineExtras, date, rid, { added: nextAdded, extraSets: nextExtraSets }, maxDays);
}

/**
 * Suma 1 serie extra al ejercicio para la rutina de hoy (hasta `maxExtra`).
 */
export function addExtraSetToExercise(routineExtras, { date, rid, exId, maxExtra = 10, maxDays = 90 } = {}) {
  if (!date || !rid || !exId) return routineExtras || {};
  const cur = getRoutineExtrasForDay(routineExtras, date, rid);
  const prev = cur.extraSets[exId] || 0;
  const nextCount = Math.min(maxExtra, prev + 1);
  if (nextCount === prev) return routineExtras || {};
  const nextExtraSets = { ...cur.extraSets, [exId]: nextCount };
  return writeRoutineDayExtras(routineExtras, date, rid, { added: cur.added, extraSets: nextExtraSets }, maxDays);
}

/**
 * Quita 1 serie extra del ejercicio para la rutina de hoy.
 */
export function removeExtraSetFromExercise(routineExtras, { date, rid, exId, maxDays = 90 } = {}) {
  if (!date || !rid || !exId || !routineExtras?.[date]?.[rid]) return routineExtras || {};
  const cur = getRoutineExtrasForDay(routineExtras, date, rid);
  const prev = cur.extraSets[exId] || 0;
  if (prev <= 0) return routineExtras || {};
  const nextExtraSets = { ...cur.extraSets };
  if (prev - 1 <= 0) delete nextExtraSets[exId];
  else nextExtraSets[exId] = prev - 1;
  return writeRoutineDayExtras(routineExtras, date, rid, { added: cur.added, extraSets: nextExtraSets }, maxDays);
}

function findStaticExerciseMeta(exId) {
  if (!exId) return null;
  const lib = EXERCISE_LIBRARY.find((item) => item && item.id === exId);
  if (lib) return lib;
  for (const r of ROUTINES) {
    for (const ex of r.exercises || []) {
      if (ex && ex.id === exId) return ex;
    }
    for (const v of r.variants || []) {
      for (const ex of v.exercises || []) {
        if (ex && ex.id === exId) return ex;
      }
    }
  }
  for (const ex of day3Exercises(1)) {
    if (ex && ex.id === exId) return ex;
  }
  for (const list of Object.values(SUBS || {})) {
    for (const sub of Array.isArray(list) ? list : []) {
      if (sub && sub.id === exId) return sub;
    }
  }
  return null;
}

/**
 * Hidrata un ejercicio añadido al día (`addedToday: true`) con los campos que esperan
 * ExerciseCard, WorkoutMode, effSets, effRir y buildWorkoutSummary.
 */
export function resolveRoutineExtraExercise(exId, customExercises = [], extraIndex = 0) {
  const custom = (Array.isArray(customExercises) ? customExercises : []).find((c) => c && c.id === exId);
  const item = custom || findStaticExerciseMeta(exId);
  const tips = Array.isArray(item?.tips) && item.tips.length
    ? item.tips
    : item?.why
      ? [item.why]
      : [];
  const block = `+${extraIndex + 1}`;

  if (!item) {
    return {
      id: exId,
      name: exId,
      block,
      eq: [],
      sets: 3,
      fixedSets: true,
      reps: "8–12",
      rir: 2,
      tempo: "2-0-1-0",
      rest: 60,
      pattern: null,
      muscles: null,
      tips: [],
      custom: String(exId || "").startsWith("cus_"),
      addedToday: true,
    };
  }

  return {
    id: item.id,
    name: item.name,
    block,
    eq: Array.isArray(item.eq) ? item.eq : [],
    sets: typeof item.sets === "number" && item.sets > 0 ? item.sets : 3,
    fixedSets: true,
    reps: item.reps || "8–12",
    rir: typeof item.rir === "number" ? item.rir : 2,
    tempo: item.tempo || "2-0-1-0",
    rest: typeof item.rest === "number" ? item.rest : 60,
    pattern: item.pattern || null,
    muscles: item.muscles || null,
    tips,
    custom: Boolean(custom || String(item.id || "").startsWith("cus_")),
    addedToday: true,
    ...(item.loadUnit ? { loadUnit: item.loadUnit } : {}),
    ...(item.maxLoadKg != null ? { maxLoadKg: item.maxLoadKg } : {}),
    ...(item.stepLb != null ? { stepLb: item.stepLb } : {}),
    ...(item.plateLb != null ? { plateLb: item.plateLb } : {}),
    ...(item.unilateralId ? { unilateralId: item.unilateralId } : {}),
    ...(item.aliasId ? { aliasId: item.aliasId } : {}),
  };
}

/**
 * Combina los ejercicios de la plantilla con los ejercicios añadidos únicamente para `date` y `rid`,
 * sin mutar `baseExercises`.
 */
export function resolveRoutineExercises(baseExercises = [], { routineExtras = null, date = null, rid = null, customExercises = [] } = {}) {
  const base = Array.isArray(baseExercises) ? baseExercises : [];
  if (!date || !rid) return base;
  const { added } = getRoutineExtrasForDay(routineExtras, date, rid);
  if (!added.length) return base;

  const baseIds = new Set(base.map((ex) => ex && ex.id).filter(Boolean));
  const extras = [];
  for (const id of added) {
    if (!id || baseIds.has(id)) continue;
    baseIds.add(id);
    extras.push(resolveRoutineExtraExercise(id, customExercises, extras.length));
  }
  return extras.length ? [...base, ...extras] : base;
}

// ───────────────────────── Notas privadas por ejercicio (`exerciseNotes`) ─────────────────────────

/**
 * Devuelve todos los IDs de la clase de equivalencia bilateral de un ejercicio (propio + aliasIds),
 * ordenados de forma estable para compartir notas entre rutinas y biblioteca sin mezclar unilaterales.
 */
export function noteAliasGroup(ex, aliasIds = null, routinesList = ROUTINES) {
  const ids = new Set();
  const push = (v) => {
    if (typeof v === "string" && v.trim()) ids.add(v.trim());
  };
  if (typeof ex === "string") {
    push(ex);
  } else if (ex && typeof ex === "object") {
    push(ex.id);
    push(ex.aliasId);
    if (Array.isArray(ex.aliasIds)) ex.aliasIds.forEach(push);
  }
  if (Array.isArray(aliasIds)) aliasIds.forEach(push);
  else push(aliasIds);

  if (ex) {
    for (const a of exerciseAliasIds(ex, routinesList)) push(a);
  }
  return [...ids].sort();
}

/**
 * Elige la clave canónica única para guardar la nota de un ejercicio y todos sus alias:
 * prioriza el menor ID de biblioteca (`lib_*`) y si no hay, el menor ID alfabéticamente.
 */
export function canonicalNoteKey(ex, aliasIds = null, routinesList = ROUTINES) {
  const group = noteAliasGroup(ex, aliasIds, routinesList);
  if (!group.length) return null;
  const libId = group.find((id) => id.startsWith("lib_"));
  return libId || group[0];
}

/**
 * Lee la nota guardada para un ejercicio o cualquiera de sus alias (retrocompatible si se guardó bajo otro alias).
 */
export function getExerciseNote(exerciseNotes, ex, aliasIds = null, routinesList = ROUTINES) {
  if (!exerciseNotes || typeof exerciseNotes !== "object" || !ex) return "";
  const group = noteAliasGroup(ex, aliasIds, routinesList);
  if (!group.length) return "";
  const canon = canonicalNoteKey(ex, aliasIds, routinesList);
  if (canon && typeof exerciseNotes[canon] === "string") return exerciseNotes[canon];
  for (const id of group) {
    if (typeof exerciseNotes[id] === "string") return exerciseNotes[id];
  }
  return "";
}

/**
 * Guarda o borra la nota de un ejercicio de forma inmutable bajo su clave canónica de alias (máx. 500 caracteres),
 * limpiando duplicados previos en otros alias del mismo grupo.
 */
export function setExerciseNote(exerciseNotes, ex, text, aliasIds = null, routinesList = ROUTINES) {
  const canon = canonicalNoteKey(ex, aliasIds, routinesList);
  if (!canon) return exerciseNotes && typeof exerciseNotes === "object" ? exerciseNotes : {};
  const group = noteAliasGroup(ex, aliasIds, routinesList);
  const next = exerciseNotes && typeof exerciseNotes === "object" ? { ...exerciseNotes } : {};
  for (const id of group) delete next[id];
  const raw = typeof text === "string" ? text.slice(0, 500) : String(text || "").slice(0, 500);
  if (raw.trim()) {
    next[canon] = raw;
  }
  return next;
}
