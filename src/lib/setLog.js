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
 * Busca la serie anterior completada en una sesión de un ejercicio.
 */
export function getPreviousSet(series, setIndex) {
  if (!Array.isArray(series) || setIndex <= 0) return null;
  for (let i = setIndex - 1; i >= 0; i--) {
    if (series[i] && (series[i].reps != null || series[i].load != null)) {
      return series[i];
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
        const series = r[id].filter(Boolean);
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
 * Registra o actualiza una serie en setLog de forma inmutable, recortando a maxDays (90 por defecto).
 */
export function recordSet({ setLog = {}, date, routineId, exerciseId, setIndex, reps, load, maxDays = 90 }) {
  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const curSeries = [...(r[exerciseId] || [])];

  while (curSeries.length < setIndex) {
    curSeries.push(null);
  }
  curSeries[setIndex] = {
    reps: reps !== "" && !isNaN(Number(reps)) ? Number(reps) : reps,
    load: typeof load === "string" ? load.trim() : (load || ""),
  };

  r[exerciseId] = curSeries;
  day[routineId] = r;
  const next = { ...setLog, [date]: day };
  return pruneDays(next, maxDays);
}

/**
 * Elimina o desmarca una serie de setLog de forma inmutable.
 */
export function removeSet({ setLog = {}, date, routineId, exerciseId, setIndex, maxDays = 90 }) {
  if (!setLog[date]?.[routineId]?.[exerciseId]) return setLog;

  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const curSeries = [...(r[exerciseId] || [])];

  if (setIndex < curSeries.length) {
    curSeries[setIndex] = null;
  }

  while (curSeries.length > 0 && curSeries[curSeries.length - 1] == null) {
    curSeries.pop();
  }

  if (curSeries.length === 0 || curSeries.every((s) => s == null)) {
    delete r[exerciseId];
  } else {
    r[exerciseId] = curSeries;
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
 * Actualiza la carga de todas las series existentes de un ejercicio en una fecha en setLog.
 */
export function updateExerciseLoad({ setLog = {}, date, routineId, exerciseId, load, maxDays = 90 }) {
  if (!setLog[date]?.[routineId]?.[exerciseId]) return setLog;
  const day = { ...(setLog[date] || {}) };
  const r = { ...(day[routineId] || {}) };
  const curSeries = (r[exerciseId] || []).map((s) => (s ? { ...s, load: typeof load === "string" ? load.trim() : (load || "") } : null));

  r[exerciseId] = curSeries;
  day[routineId] = r;
  const next = { ...setLog, [date]: day };
  return pruneDays(next, maxDays);
}
