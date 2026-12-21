import { getLastExerciseLog, parseLoad, parsePlateCount, LB_TO_KG, isWarmupSet } from "./setLog.js";

/**
 * Parsea la especificación de repeticiones de un ejercicio (ej. "4–6", "8–10 / lado", "10", "10–20 s").
 * Devuelve { min, max, unit: "reps" | "s", perSide: "lado" | "pierna" | null } o null si no es progresable por reps/segundos.
 */
export function parseRepRange(repsSpec) {
  if (typeof repsSpec === "number" && Number.isFinite(repsSpec) && repsSpec > 0) {
    return { min: repsSpec, max: repsSpec, unit: "reps", perSide: null };
  }
  if (Array.isArray(repsSpec) && repsSpec.length >= 2) {
    const min = Number(repsSpec[0]);
    const max = Number(repsSpec[1]);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
      return { min, max, unit: "reps", perSide: null };
    }
    return null;
  }
  if (repsSpec && typeof repsSpec === "object" && !Array.isArray(repsSpec)) {
    const min = Number(repsSpec.min);
    const max = Number(repsSpec.max ?? repsSpec.min);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
      return {
        min,
        max,
        unit: repsSpec.unit === "s" ? "s" : "reps",
        perSide: repsSpec.perSide || null,
      };
    }
    return null;
  }
  if (!repsSpec || typeof repsSpec !== "string") return null;

  const str = repsSpec.trim();
  // Descartar ejercicios compuestos con "+", tiempos en minutos o rondas
  if (str.includes("+") || /\bmin\b/i.test(str) || /\bronda\b/i.test(str)) {
    return null;
  }

  const rangeMatch = str.match(/^(\d+)\s*[–-]\s*(\d+)(?:\s*(s)\b)?(?:\s*\/\s*(lado|pierna))?$/i);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (min > 0 && max >= min) {
      return {
        min,
        max,
        unit: rangeMatch[3] ? "s" : "reps",
        perSide: rangeMatch[4] ? rangeMatch[4].toLowerCase() : null,
      };
    }
    return null;
  }

  const singleMatch = str.match(/^(\d+)(?:\s*(s)\b)?(?:\s*\/\s*(lado|pierna))?$/i);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    if (val > 0) {
      return {
        min: val,
        max: val,
        unit: singleMatch[2] ? "s" : "reps",
        perSide: singleMatch[3] ? singleMatch[3].toLowerCase() : null,
      };
    }
  }

  return null;
}

/**
 * Extrae las series y la última carga desde distintas formas de historial:
 * - Array de series: [{ reps, load }, ...]
 * - Objeto de sesión: { series: [...], load, v }
 * - Array de sesiones: [{ date, series: [...] }, ...]
 */
function normalizeHistory(history) {
  if (!history) return null;

  if (Array.isArray(history)) {
    if (history.length === 0) return null;
    // Si es una lista de sesiones con .series, tomar la más reciente con series de trabajo
    if (history.some((item) => item && typeof item === "object" && Array.isArray(item.series))) {
      const sorted = [...history]
        .filter((item) => item && Array.isArray(item.series) && item.series.some((s) => s && !isWarmupSet(s)))
        .sort((a, b) => String(b.date || b.d || "").localeCompare(String(a.date || a.d || "")));
      if (sorted.length === 0) return null;
      return normalizeHistory(sorted[0]);
    }
    // Lista directa de series [{ reps, load }, ...] excluyendo calentamiento
    const series = history.filter((s) => s && !isWarmupSet(s));
    if (series.length === 0) return null;
    let load = "";
    for (let i = series.length - 1; i >= 0; i--) {
      if (series[i] && series[i].load) {
        load = String(series[i].load).trim();
        break;
      }
    }
    return { series, load };
  }

  if (typeof history === "object") {
    if (Array.isArray(history.series)) {
      const series = history.series.filter((s) => s && !isWarmupSet(s));
      if (series.length === 0) return null;
      let load = history.load || history.v || "";
      for (let i = series.length - 1; i >= 0; i--) {
        if (series[i] && series[i].load) {
          load = String(series[i].load).trim();
          break;
        }
      }
      return { series, load: String(load || "").trim() };
    }
  }

  return null;
}

/**
 * Dado el historial de un ejercicio y su rango de repeticiones, sugiere la meta de hoy:
 * - "reps": subir 1 repetición (cuando completó todas las series dentro del rango sin llegar al tope).
 * - "load": subir carga y volver al mínimo del rango (cuando completó todas las series en o sobre el tope del rango).
 * - "repeat": repetir la meta si no completó todas las series o alguna quedó por debajo del mínimo.
 *
 * Cuando existe `maxLoadKg` (p. ej. 68.04 kg / 150 lb en Torre Marcy MWM-4965):
 * - Si aún está por debajo del tope (< maxLoadKg - 1.2), sugiere subir `stepLb` lb o +1 placa sin pasar del tope.
 * - Si ya alcanzó el tope (≥ maxLoadKg - 1.2), aplica la escalera determinista de 3 niveles sin sugerir más peso:
 *   1. `minRepsDone < 15` → `type: "reps"` hasta 15 reps limpias con el tope.
 *   2. `minRepsDone >= 15` y (`!unilateralId` o `minRepsDone < 16`) → `type: "tempo"` (bajada 3 s + pausa 1 s).
 *   3. `unilateralId && minRepsDone >= 16` → `type: "swap"` hacia `unilateralId` para recuperar margen de carga.
 *
 * Puede invocarse como:
 *   suggestProgression(history, repsSpec, targetSets, meta)
 * o con un objeto de opciones:
 *   suggestProgression({ history, reps, targetSets, setLog, exerciseId, beforeDate, routineId, aliasIds, meta })
 */
export function suggestProgression(historyOrOptions, repsSpec, targetSets, meta = null) {
  let history = historyOrOptions;
  let reps = repsSpec;
  let sets = targetSets;
  let machineMeta = meta;

  if (
    historyOrOptions &&
    typeof historyOrOptions === "object" &&
    !Array.isArray(historyOrOptions) &&
    repsSpec === undefined &&
    ("reps" in historyOrOptions ||
      "exReps" in historyOrOptions ||
      "history" in historyOrOptions ||
      "last" in historyOrOptions ||
      "setLog" in historyOrOptions)
  ) {
    const opts = historyOrOptions;
    reps = opts.reps ?? opts.exReps;
    sets = opts.targetSets ?? opts.sets;
    machineMeta = opts.meta || opts;
    if (opts.history !== undefined || opts.last !== undefined) {
      history = opts.history ?? opts.last;
    } else if (opts.setLog && opts.exerciseId) {
      history = getLastExerciseLog(opts.setLog, opts.exerciseId, opts.beforeDate, opts.routineId, opts.aliasIds);
    }
  }

  const range = parseRepRange(reps);
  if (!range) return null;

  const norm = normalizeHistory(history);
  if (!norm || !Array.isArray(norm.series) || norm.series.length === 0) return null;

  const validSets = norm.series
    .filter((s) => s != null && !isWarmupSet(s) && s.reps !== "" && s.reps != null && !isNaN(Number(s.reps)))
    .map((s) => ({
      reps: Number(s.reps),
      load: s.load ? String(s.load).trim() : "",
    }))
    .filter((s) => s.reps > 0);

  if (validSets.length === 0) return null;

  const expectedSets =
    typeof sets === "number" && sets > 0 ? sets : validSets.length;
  const completedAllSets = validSets.length >= expectedSets;
  const minRepsDone = Math.min(...validSets.map((s) => s.reps));
  const load = norm.load || "";
  const unitLabel = range.unit === "s" ? "s" : "reps";
  const stepUnit = range.unit === "s" ? "s" : "rep";

  const maxLoadKg = typeof machineMeta?.maxLoadKg === "number" && Number.isFinite(machineMeta.maxLoadKg) && machineMeta.maxLoadKg > 0
    ? machineMeta.maxLoadKg
    : null;
  const loadUnit = machineMeta?.loadUnit || "kg";
  const stepLb = typeof machineMeta?.stepLb === "number" && machineMeta.stepLb > 0 ? machineMeta.stepLb : 10;
  const plateLb = typeof machineMeta?.plateLb === "number" && machineMeta.plateLb > 0 ? machineMeta.plateLb : 10;
  const unilateralId = typeof machineMeta?.unilateralId === "string" && machineMeta.unilateralId ? machineMeta.unilateralId : null;
  const stepKg = typeof machineMeta?.stepKg === "number" && machineMeta.stepKg > 0 ? machineMeta.stepKg : 2.5;
  const belt = Boolean(machineMeta?.belt);
  const fmtKg = (kg) => `${Math.round(kg * 10) / 10} kg`;

  // 1. Si no completó todas las series o alguna serie cayó por debajo del mínimo -> repetir
  if (!completedAllSets || minRepsDone < range.min) {
    const goalReps = minRepsDone >= range.min ? Math.min(range.max, minRepsDone) : range.min;
    const loadSuffix = load ? ` con ${load}` : "";
    const text = `Meta hoy: repite ${expectedSets} × ${goalReps} ${unitLabel}${loadSuffix}`;
    return {
      type: "repeat",
      action: "repeat",
      targetReps: goalReps,
      reps: goalReps,
      targetSets: expectedSets,
      sets: expectedSets,
      load,
      unit: range.unit,
      text,
    };
  }

  // 2. Si todas las series llegaron al tope del rango (o lo superaron) -> subir carga (o escalera si hay tope de máquina)
  if (minRepsDone >= range.max) {
    if (maxLoadKg != null) {
      const inKg = loadUnit === "kg";
      // Mancuernas fijas (7 kg) o barra al tope: sin carga anotada se asume el tope del equipo.
      const loadKg = load ? parseLoad(load, { defaultUnit: loadUnit, plateLb }) : (inKg ? maxLoadKg : null);
      const maxLb = Math.round(maxLoadKg / LB_TO_KG);
      const maxPlates = Math.max(1, Math.round(maxLb / plateLb));
      const capLabel = inKg ? fmtKg(maxLoadKg) : `${maxLb} lb`;
      const capTol = inKg ? 0.5 : 1.2;

      if (inKg && loadKg != null && loadKg < maxLoadKg - capTol) {
        const nextKg = Math.min(maxLoadKg, loadKg + stepKg);
        return {
          type: "load",
          action: "load",
          targetReps: range.min,
          reps: range.min,
          targetSets: expectedSets,
          sets: expectedSets,
          load,
          nextLoad: fmtKg(nextKg),
          unit: range.unit,
          text: `Meta hoy: sube a ${fmtKg(nextKg)} (+${fmtKg(nextKg - loadKg)}) · ${expectedSets} × ${range.min} ${unitLabel}`,
        };
      }

      if (!inKg && loadKg != null && loadKg < maxLoadKg - 1.2) {
        const goalReps = range.min;
        const plates = parsePlateCount(load);
        if (plates != null) {
          const plateStep = Math.max(1, Math.round(stepLb / plateLb));
          const nextPlates = Math.min(maxPlates, plates + plateStep);
          const deltaPlates = Math.max(1, nextPlates - plates);
          const nextLabel = /^p\s*\d/i.test(load)
            ? `P${nextPlates}`
            : `${nextPlates} ${nextPlates === 1 ? "placa" : "placas"}`;
          return {
            type: "load",
            action: "load",
            targetReps: goalReps,
            reps: goalReps,
            targetSets: expectedSets,
            sets: expectedSets,
            load,
            nextLoad: nextLabel,
            unit: range.unit,
            text: `Meta hoy: sube a ${nextLabel} (+${deltaPlates} ${deltaPlates === 1 ? "placa" : "placas"}) · ${expectedSets} × ${goalReps} ${unitLabel}`,
          };
        }
        const currentLb = Math.round(loadKg / LB_TO_KG);
        const nextLb = Math.min(maxLb, currentLb + stepLb);
        const deltaLb = Math.max(1, nextLb - currentLb);
        const nextLabel = `${nextLb} lb`;
        return {
          type: "load",
          action: "load",
          targetReps: goalReps,
          reps: goalReps,
          targetSets: expectedSets,
          sets: expectedSets,
          load,
          nextLoad: nextLabel,
          unit: range.unit,
          text: `Meta hoy: sube a ${nextLabel} (+${deltaLb} lb) · ${expectedSets} × ${goalReps} ${unitLabel}`,
        };
      }

      if (loadKg != null && loadKg >= maxLoadKg - capTol) {
        // Nivel 1: ampliar reps limpias hasta 15 con el tope de 150 lb
        if (minRepsDone < 15) {
          const goalReps = Math.min(15, Math.max(minRepsDone + 1, range.min));
          return {
            type: "reps",
            action: "reps",
            targetReps: goalReps,
            reps: goalReps,
            targetSets: expectedSets,
            sets: expectedSets,
            load,
            unit: range.unit,
            atMaxLoad: true,
            text: `Tope de ${capLabel}: apunta a ${goalReps} reps limpias (hasta 15) con ${load || capLabel}`,
          };
        }
        // Nivel 2: dominar excéntrica/pausa al llegar a 15 reps (o tope sin unilateralId)
        if (!unilateralId || minRepsDone < 16) {
          return {
            type: "tempo",
            action: "tempo",
            targetReps: minRepsDone,
            reps: minRepsDone,
            targetSets: expectedSets,
            sets: expectedSets,
            load,
            unit: range.unit,
            atMaxLoad: true,
            text: `Tope de ${capLabel} dominado: baja en 3 s y haz pausa de 1 s (${expectedSets} × ${minRepsDone} ${unitLabel})`,
          };
        }
        // Nivel 3: pasar a versión unilateral al superar 15 reps limpias con control
        return {
          type: "swap",
          action: "swap",
          swapId: unilateralId,
          targetReps: 10,
          reps: 10,
          targetSets: expectedSets,
          sets: expectedSets,
          load,
          unit: range.unit,
          atMaxLoad: true,
          text: inKg ? "Listo para la versión unilateral (vuelves a tener margen de carga)" : "Listo para versión unilateral (la torre vuelve a darte margen)",
        };
      }
    }

    const goalReps = range.min;
    if (belt) {
      // Dominadas y fondos: el lastre cuelga del cinturón con cadena (mancuerna de 7 kg, KB de 8 kg o discos).
      const beltKg = load ? parseLoad(load, { defaultUnit: "kg", plateLb }) : null;
      const nextBelt = beltKg != null && beltKg > 0 ? beltKg + stepKg : stepKg;
      return {
        type: "load",
        action: "load",
        targetReps: goalReps,
        reps: goalReps,
        targetSets: expectedSets,
        sets: expectedSets,
        load,
        nextLoad: fmtKg(nextBelt),
        unit: range.unit,
        text: beltKg != null && beltKg > 0
          ? `Meta hoy: sube el lastre a ${fmtKg(nextBelt)} en el cinturón · ${expectedSets} × ${goalReps} ${unitLabel}`
          : `Meta hoy: cuelga ${fmtKg(nextBelt)} del cinturón (un disco; luego la mancuerna de 7 kg) · ${expectedSets} × ${goalReps} ${unitLabel}`,
      };
    }
    // Sin carga registrada (peso corporal): sugerir lastre o una variante más dura.
    const head = load ? `sube carga (>${load})` : "más difícil (lastre o variante)";
    const text = `Meta hoy: ${head} · ${expectedSets} × ${goalReps} ${unitLabel}`;
    return {
      type: "load",
      action: "load",
      targetReps: goalReps,
      reps: goalReps,
      targetSets: expectedSets,
      sets: expectedSets,
      load,
      unit: range.unit,
      text,
    };
  }

  // 3. Completó todas las series dentro del rango pero bajo el tope -> subir 1 repetición
  const goalReps = Math.min(range.max, minRepsDone + 1);
  const loadSuffix = load ? ` con ${load}` : "";
  const text = `Meta hoy: sube a ${expectedSets} × ${goalReps} ${unitLabel}${loadSuffix} (+1 ${stepUnit})`;
  return {
    type: "reps",
    action: "reps",
    targetReps: goalReps,
    reps: goalReps,
    targetSets: expectedSets,
    sets: expectedSets,
    load,
    unit: range.unit,
    text,
  };
}
