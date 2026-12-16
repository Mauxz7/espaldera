import { pruneDays } from "./dates.js";

export const LB_TO_KG = 0.45359237;

/**
 * Extrae el número de placas en notaciones como "P8", "p10", "P 15", "8 placas" o "12 placa".
 * Devuelve un número positivo o null si no corresponde a placas.
 */
export function parsePlateCount(load) {
  if (typeof load !== "string") return null;
  const str = load.toLowerCase().replace(/(\d),(\d)/g, "$1.$2").trim();
  if (!str) return null;
  const pMatch = str.match(/(?:^|\s)p\s*(\d+(?:\.\d+)?)(?=$|[\s,.;)])/i);
  if (pMatch) {
    const n = Number(pMatch[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const wordMatch = str.match(/(\d+(?:\.\d+)?)\s*placas?\b/i);
  if (wordMatch) {
    const n = Number(wordMatch[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

/**
 * Convierte la carga escrita a mano en kilos: "40 kg" → 40, "17,5" → 17.5, "2 × 12 kg" → 24 (par de mancuernas),
 * "45 lb" → 20.4, "P8" / "8 placas" → 8 × plateLb lb en kg. Si no lleva unidad y `defaultUnit === "lb"`,
 * interpreta el número en libras. Lo que no tiene número (banda, peso corporal) devuelve null.
 */
export function parseLoad(load, { defaultUnit = "kg", plateLb = 10 } = {}) {
  if (typeof load === "number") {
    if (!Number.isFinite(load) || load <= 0) return null;
    if (defaultUnit === "lb") return Math.round(load * LB_TO_KG * 10) / 10;
    return load;
  }
  if (load == null) return null;
  const str = String(load).toLowerCase().replace(/(\d),(\d)/g, "$1.$2").trim();
  const plates = parsePlateCount(str);
  if (plates != null) {
    const kg = plates * (Number(plateLb) > 0 ? Number(plateLb) : 10) * LB_TO_KG;
    return Number.isFinite(kg) && kg > 0 ? Math.round(kg * 10) / 10 : null;
  }
  const m = str.match(/(\d+(?:\.\d+)?)\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?\s*(kg|kilos?|lbs?|libras?)?/);
  if (!m) return null;
  let kg = Number(m[1]);
  if (m[2]) kg *= Number(m[2]);
  const explicitUnit = m[3] || "";
  if (explicitUnit && /^(lb|libra)/.test(explicitUnit)) {
    kg *= LB_TO_KG;
  } else if (!explicitUnit && defaultUnit === "lb") {
    kg *= LB_TO_KG;
  }
  if (!Number.isFinite(kg) || kg <= 0) return null;
  return Math.round(kg * 10) / 10;
}

/**
 * Parsea el objetivo de repeticiones de una cadena como "4–6", "8–10", "30 s", etc.
 * Para rangos como "8–10" o "4–6", devuelve el número superior (meta de sobrecarga).
 * Para "8 / pierna", devuelve 8.
 * Si no contiene números, devuelve la cadena limpia.
 */
export function parseTargetReps(reps) {
  if (typeof reps === "number") return reps;
  if (!reps || typeof reps !== "string") return 10;
  const str = reps.trim();
  const rangeMatch = str.match(/(\d+)\s*[–-]\s*(\d+)/);
  if (rangeMatch) return Number(rangeMatch[2]);
  const numMatch = str.match(/^(\d+)/);
  if (numMatch) return Number(numMatch[1]);
  return str;
}

/**
 * Devuelve true si la serie está marcada explícitamente como calentamiento.
 * Series viejas sin la propiedad `warmup` se consideran series de trabajo.
 */
export const isWarmupSet = (s) => Boolean(s && typeof s === "object" && s.warmup === true);

/**
 * Filtra las series de trabajo válidas (no nulas y sin `warmup: true`).
 */
export function workingSeries(series) {
  return (Array.isArray(series) ? series : []).filter((s) => s && !isWarmupSet(s));
}

/**
 * Separa un array de series en `{ working, warmups }`, conservando huecos posicionales `null`
 * en `working` (recortando `null` finales) sin importar en qué orden vengan las series `warmup: true`.
 */
export function splitSeries(rawSeries) {
  const working = [];
  const warmups = [];
  for (const s of Array.isArray(rawSeries) ? rawSeries : []) {
    if (isWarmupSet(s)) {
      warmups.push({ ...s, warmup: true });
    } else {
      working.push(s ?? null);
    }
  }
  while (working.length > 0 && working[working.length - 1] == null) {
    working.pop();
  }
  return { working, warmups };
}

/**
 * Recompone `{ working, warmups }` en un único array para guardar en `setLog`.
 */
export function joinSeries(working = [], warmups = []) {
  const w = Array.isArray(working) ? working.slice() : [];
  while (w.length > 0 && w[w.length - 1] == null) {
    w.pop();
  }
  const wu = (Array.isArray(warmups) ? warmups : [])
    .filter((s) => s && typeof s === "object")
    .map((s) => ({ ...s, warmup: true }));
  return [...w, ...wu];
}

/**
 * Sugiere una carga liviana (~50 %) para una serie de calentamiento a partir de la carga de trabajo.
 */
export function suggestWarmupLoad(load, { loadUnit = "kg", stepLb = 10, plateLb = 10 } = {}) {
  if (load == null || load === "") return "";
  const str = String(load).trim();
  if (!str) return "";
  const plates = parsePlateCount(str);
  if (plates != null) {
    const halfPlates = Math.max(1, Math.floor(plates * 0.5));
    if (/^p\s*\d/i.test(str)) return `P${halfPlates}`;
    return `${halfPlates} ${halfPlates === 1 ? "placa" : "placas"}`;
  }
  const kg = parseLoad(str, { defaultUnit: loadUnit, plateLb });
  if (kg == null) return "";
  const isLb = loadUnit === "lb" || /\b(lb|libra)/i.test(str);
  if (isLb) {
    const step = Number(stepLb) > 0 ? Number(stepLb) : 10;
    const rawLb = (kg / LB_TO_KG) * 0.5;
    const halfLb = Math.max(step, Math.round(rawLb / step) * step);
    return `${halfLb} lb`;
  }
  const rawKg = kg * 0.5;
  const halfKg = rawKg >= 10
    ? Math.max(2.5, Math.round(rawKg / 2.5) * 2.5)
    : Math.max(2, Math.round(rawKg));
  return `${halfKg} kg`;
}

/**
 * Busca la serie de trabajo anterior completada en una sesión de un ejercicio.
 */
export function getPreviousSet(series, setIndex) {
  if (!Array.isArray(series) || setIndex <= 0) return null;
  for (let i = Math.min(setIndex - 1, series.length - 1); i >= 0; i--) {
    const s = series[i];
    if (s && !isWarmupSet(s) && (s.reps != null || s.load != null)) {
      return s;
    }
  }
  return null;
}

/**
 * Busca en setLog la última sesión registrada para un ejercicio (o sus aliasIds) antes de una fecha.
 * Devuelve { date, series, load, repsSummary } o null.
 */
export function getLastExerciseLog(setLog, exerciseId, beforeDate = null, routineId = null, aliasIds = null) {
  if (!setLog || typeof setLog !== "object") return null;
  const extra = Array.isArray(aliasIds) ? aliasIds : (aliasIds ? [aliasIds] : []);
  const ids = [];
  for (const id of [exerciseId, ...extra]) {
    if (id && typeof id === "string" && !ids.includes(id)) ids.push(id);
  }
  if (!ids.length) return null;

  const dates = Object.keys(setLog).sort().reverse();
  for (const d of dates) {
    if (beforeDate && d >= beforeDate) continue;
    const day = setLog[d];
    if (!day || typeof day !== "object") continue;

    // Si se pasa routineId, buscar primero en esa rutina
    const checkRoutines = routineId && day[routineId] ? [day[routineId], ...Object.values(day).filter((r) => r !== day[routineId])] : Object.values(day);

    for (const r of checkRoutines) {
      if (!r || typeof r !== "object") continue;
      for (const id of ids) {
        if (!Array.isArray(r[id])) continue;
        const series = r[id].filter((s) => s && !isWarmupSet(s));
        if (series.length > 0) {
          let lastLoad = "";
          for (let i = series.length - 1; i >= 0; i--) {
            if (series[i].load) {
              lastLoad = series[i].load;
              break;
            }
          }
          const repsSummary = series.map((s) => s.reps).filter((rep) => rep != null).join(", ");
          return {
            date: d,
            series,
            load: lastLoad,
            repsSummary: repsSummary ? `${repsSummary} reps` : "",
          };
        }
      }
    }
  }
  return null;
}

/**
 * Resuelve los valores por defecto ({ reps, load }) para una serie:
 * 1. Si la serie anterior en la sesión actual existe, precarga con ella.
 * 2. Si no, si hay una sesión previa del ejercicio en setLog, usa su última serie / carga.
 * 3. Si no, usa currentLoad o parseTargetReps(exReps).
 */
export function resolveDefaultSet({ series, setIndex, exReps, currentLoad, lastLog }) {
  const prev = getPreviousSet(series, setIndex);
  if (prev) {
    return { reps: prev.reps, load: prev.load || "" };
  }
  const load = currentLoad || (lastLog && lastLog.load) || "";
  let reps;
  if (lastLog && lastLog.series && lastLog.series.length > 0) {
    const prevSet = lastLog.series[setIndex] || lastLog.series[lastLog.series.length - 1];
    reps = prevSet.reps;
  } else {
    reps = parseTargetReps(exReps);
  }
  return { reps, load };
}

/**
 * Registra o actualiza una serie (de trabajo o de calentamiento) en setLog de forma inmutable,
 * recortando a maxDays (90 por defecto).
 */
export function recordSet({ setLog = {}, date, routineId, exerciseId, setIndex = null, reps, load, warmup = false, maxDays = 90 }) {
  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const { working, warmups } = splitSeries(r[exerciseId]);
  const parsedReps = reps !== "" && !isNaN(Number(reps)) ? Number(reps) : reps;
  const trimmedLoad = typeof load === "string" ? load.trim() : (load || "");

  if (warmup === true) {
    const nextWarmups = warmups.slice();
    const entry = { reps: parsedReps, load: trimmedLoad, warmup: true };
    if (setIndex == null || setIndex < 0 || setIndex >= nextWarmups.length) {
      nextWarmups.push(entry);
    } else {
      nextWarmups[setIndex] = entry;
    }
    r[exerciseId] = joinSeries(working, nextWarmups);
  } else {
    const nextWorking = working.slice();
    const idx = Math.max(0, Number(setIndex) || 0);
    while (nextWorking.length < idx) {
      nextWorking.push(null);
    }
    nextWorking[idx] = { reps: parsedReps, load: trimmedLoad };
    r[exerciseId] = joinSeries(nextWorking, warmups);
  }

  day[routineId] = r;
  const next = { ...setLog, [date]: day };
  return pruneDays(next, maxDays);
}

/**
 * Registra o actualiza una serie de calentamiento (`warmup: true`) en setLog.
 */
export function recordWarmupSet({ setLog = {}, date, routineId, exerciseId, warmupIndex = null, reps, load, maxDays = 90 }) {
  return recordSet({ setLog, date, routineId, exerciseId, setIndex: warmupIndex, reps, load, warmup: true, maxDays });
}

/**
 * Elimina o desmarca una serie (de trabajo o de calentamiento) de setLog de forma inmutable.
 */
export function removeSet({ setLog = {}, date, routineId, exerciseId, setIndex, warmup = false, maxDays = 90 }) {
  if (!setLog[date]?.[routineId]?.[exerciseId]) return setLog;

  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const { working, warmups } = splitSeries(r[exerciseId]);

  if (warmup === true) {
    if (setIndex >= 0 && setIndex < warmups.length) {
      warmups.splice(setIndex, 1);
    }
  } else if (setIndex >= 0 && setIndex < working.length) {
    working[setIndex] = null;
  }

  const joined = joinSeries(working, warmups);
  if (joined.length === 0) {
    delete r[exerciseId];
  } else {
    r[exerciseId] = joined;
  }

  if (Object.keys(r).length === 0) {
    delete day[routineId];
  } else {
    day[routineId] = r;
  }

  const next = { ...setLog };
  if (Object.keys(day).length === 0) {
    delete next[date];
  } else {
    next[date] = day;
  }

  return pruneDays(next, maxDays);
}

/**
 * Elimina una serie de calentamiento por su índice dentro de las series de calentamiento.
 */
export function removeWarmupSet({ setLog = {}, date, routineId, exerciseId, warmupIndex, maxDays = 90 }) {
  return removeSet({ setLog, date, routineId, exerciseId, setIndex: warmupIndex, warmup: true, maxDays });
}

/**
 * Actualiza la carga de las series de trabajo existentes de un ejercicio en una fecha en setLog,
 * preservando intactas las cargas de calentamiento.
 */
export function updateExerciseLoad({ setLog = {}, date, routineId, exerciseId, load, maxDays = 90 }) {
  if (!setLog[date]?.[routineId]?.[exerciseId]) return setLog;
  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const trimmed = typeof load === "string" ? load.trim() : (load || "");
  const curSeries = (r[exerciseId] || []).map((s) => (
    s && !isWarmupSet(s) ? { ...s, load: trimmed } : s
  ));

  r[exerciseId] = curSeries;
  day[routineId] = r;
  const next = { ...setLog, [date]: day };
  return pruneDays(next, maxDays);
}
