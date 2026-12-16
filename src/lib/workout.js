// Modo entreno y resumen al terminar: cálculos puros (sin interfaz).
// Lee el registro por serie (`setLog`) y las casillas (`sets`) tal como ya se guardan; no cambia su forma.
import { getLastExerciseLog, resolveDefaultSet, parseLoad, isWarmupSet, splitSeries } from "./setLog.js";
import { parseRepRange, suggestProgression } from "./progression.js";

export { parseLoad };
// Si pasan más de 2 h sin registrar series, la siguiente serie abre una sesión nueva (otro momento del día).
export const SESSION_GAP_MS = 2 * 3600000;

/** Ejercicios por tiempo («30 s», «5 min»): sus «reps» son segundos o minutos y no suman carga levantada. */
export function isTimedSpec(repsSpec) {
  const range = parseRepRange(repsSpec);
  if (range) return range.unit === "s";
  return /\bmin\b/i.test(String(repsSpec || ""));
}

const numReps = (s) => (s && s.reps !== "" && s.reps != null && !isNaN(Number(s.reps)) ? Number(s.reps) : null);

/** Carga total de una lista de series: suma de reps × carga (kg). Excluye calentamiento y series sin número. */
export function seriesVolume(series, { timed = false, fallbackLoad = "", defaultUnit = "kg", plateLb = 10 } = {}) {
  if (timed || !Array.isArray(series)) return 0;
  let total = 0;
  for (const s of series) {
    if (!s || isWarmupSet(s)) continue;
    const reps = numReps(s);
    const kg = parseLoad((s && s.load) || fallbackLoad, { defaultUnit, plateLb });
    if (reps && kg) total += reps * kg;
  }
  return Math.round(total * 10) / 10;
}

/** Índice de la primera serie pendiente, o -1 si todas están hechas. */
export function nextPendingSet(done) {
  if (!Array.isArray(done)) return 0;
  return done.findIndex((d) => !d);
}

/** Índice del primer ejercicio con series pendientes a partir de `from` (da la vuelta); -1 si no queda ninguno. */
export function nextPendingExercise(doneByExercise, from = 0) {
  const n = doneByExercise.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    if (nextPendingSet(doneByExercise[i]) >= 0) return i;
  }
  return -1;
}

/**
 * Lo que se precarga en el modo entreno para la serie `setIndex`:
 * - si ya está registrada, sus propios valores;
 * - reps: la meta de la progresión (lib/progression.js) o, si no hay historial, lo de la serie anterior / el rango;
 * - carga: la de hoy, la de la serie anterior o la de la última vez (igual que al tocar una serie en la lista).
 */
export function suggestSet({ series = [], setIndex, exReps, currentLoad = "", lastLog = null, last = null, sets, meta = null }) {
  const progression = suggestProgression(last, exReps, sets, meta);
  const own = series[setIndex];
  if (own) return { reps: own.reps, load: own.load || "", progression };
  const resolved = resolveDefaultSet({ series, setIndex, exReps, currentLoad, lastLog });
  const reps = progression && progression.targetReps != null ? progression.targetReps : resolved.reps;
  return { reps, load: resolved.load || "", progression };
}

/**
 * Marca nueva de un ejercicio frente a la última vez (o null):
 * 1. "load": más carga máxima que la última vez.
 * 2. "reps": misma carga máxima (o sin carga) y más repeticiones en la mejor serie.
 * 3. "volume": más carga total (reps × carga).
 */
export function exerciseRecord(todaySeries, lastSeries, { timed = false, fallbackLoad = "", defaultUnit = "kg", plateLb = 10 } = {}) {
  const today = (todaySeries || []).filter((s) => s && !isWarmupSet(s) && numReps(s));
  const prev = (lastSeries || []).filter((s) => s && !isWarmupSet(s) && numReps(s));
  if (!today.length || !prev.length) return null;

  const loadOpts = { defaultUnit, plateLb };
  const loadOf = (s) => parseLoad(s.load || fallbackLoad, loadOpts);
  const best = (list) => {
    let top = null;
    for (const s of list) {
      const kg = loadOf(s);
      if (kg != null && (top == null || kg > top.kg)) top = { kg, label: s.load || fallbackLoad };
    }
    return top;
  };
  const repsAt = (list, kg) => Math.max(...list.filter((s) => (kg == null ? loadOf(s) == null : loadOf(s) === kg)).map(numReps), 0);

  const tTop = best(today);
  const pTop = best(prev);
  if (tTop && pTop && tTop.kg > pTop.kg) {
    return { type: "load", from: pTop.label, to: tTop.label, text: `Carga: ${pTop.label} → ${tTop.label}` };
  }
  if ((tTop && pTop && tTop.kg === pTop.kg) || (!tTop && !pTop)) {
    const kg = tTop ? tTop.kg : null;
    const t = repsAt(today, kg);
    const p = repsAt(prev, kg);
    if (t > p) {
      const unit = timed ? "s" : "reps";
      return { type: "reps", from: p, to: t, text: `${timed ? "Tiempo" : "Reps"}: ${p} → ${t} ${unit}${tTop ? ` con ${tTop.label}` : ""}` };
    }
  }
  const tv = seriesVolume(today, { timed, fallbackLoad, defaultUnit, plateLb });
  const pv = seriesVolume(prev, { timed, defaultUnit, plateLb });
  if (tv > 0 && pv > 0 && tv > pv) {
    return { type: "volume", from: pv, to: tv, text: `Carga total: ${formatKg(pv)} → ${formatKg(tv)}` };
  }
  return null;
}

/**
 * Resumen de la rutina de hoy.
 * exercises: [{ id, name, reps, sets, loadUnit?, plateLb?, aliasIds? }] con el nombre y las reps del sustituto si hay uno, y `sets` = series efectivas.
 * Devuelve { durationMs, setsDone, setsTotal, volume, exercises: [...], records: [...], complete }.
 */
export function buildWorkoutSummary({ exercises = [], setLog = {}, sets = {}, loads = {}, date, routineId, session = null, now = Date.now() }) {
  const daySetLog = (setLog[date] || {})[routineId] || {};
  const daySets = (sets[date] || {})[routineId] || {};
  const dayLoads = (loads[date] || {})[routineId] || {};
  let setsDone = 0;
  let setsTotal = 0;
  let volume = 0;
  const rows = [];
  const records = [];

  for (const ex of exercises) {
    const n = ex.sets || 0;
    const { working } = splitSeries(daySetLog[ex.id]);
    const series = working.slice(0, n);
    const boxes = daySets[ex.id] || [];
    let done = 0;
    for (let i = 0; i < n; i++) if (series[i] || boxes[i]) done++;
    const timed = isTimedSpec(ex.reps);
    const fallbackLoad = dayLoads[ex.id] || "";
    const loadOpts = { defaultUnit: ex.loadUnit || "kg", plateLb: ex.plateLb || 10 };
    const vol = seriesVolume(series, { timed, fallbackLoad, ...loadOpts });
    setsDone += done;
    setsTotal += n;
    volume += vol;
    rows.push({ id: ex.id, name: ex.name, done, total: n, volume: vol });

    const last = getLastExerciseLog(setLog, ex.id, date, routineId, ex.aliasIds || null);
    const rec = last ? exerciseRecord(series.filter(Boolean), last.series, { timed, fallbackLoad, ...loadOpts }) : null;
    if (rec) records.push({ exerciseId: ex.id, name: ex.name, ...rec });
  }

  return {
    durationMs: sessionDuration(session, { date, routineId, now }),
    setsDone,
    setsTotal,
    volume: Math.round(volume * 10) / 10,
    exercises: rows,
    records,
    complete: setsTotal > 0 && setsDone >= setsTotal,
  };
}

// ---- Sesión (hora de inicio y fin), guardada solo en este dispositivo ----

const sameSession = (s, date, routineId) => !!(s && s.date === date && s.rid === routineId && s.startAt);

/** Registra actividad: abre la sesión si no hay una de hoy para esa rutina (o si hubo una pausa larga) y la reabre si se había terminado. */
export function touchSession(prev, { date, routineId, now = Date.now() }) {
  if (sameSession(prev, date, routineId) && now - (prev.lastAt || prev.startAt) <= SESSION_GAP_MS) {
    return { ...prev, lastAt: now, endAt: null };
  }
  return { date, rid: routineId, startAt: now, lastAt: now, endAt: null };
}

/** Fija la hora de fin (al terminar o al completar todas las series). */
export function finishSession(prev, { date, routineId, now = Date.now() }) {
  if (!sameSession(prev, date, routineId)) return prev;
  return prev.endAt ? prev : { ...prev, endAt: now };
}

/** Duración en ms de la sesión de hoy para esa rutina, o null si no se sabe cuándo empezó. */
export function sessionDuration(session, { date, routineId, now = Date.now() }) {
  if (!sameSession(session, date, routineId)) return null;
  const end = session.endAt || now;
  return Math.max(0, end - session.startAt);
}

// ---- Formatos ----

export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "< 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Reloj del modo entreno: "4:05" o "1:02:09". */
export function formatClock(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function formatKg(kg) {
  const v = Math.round(kg || 0);
  return `${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} kg`;
}

// ---- Supersets ----

const itemBlockOf = (item) => (item && (item.ex?.block ?? item.block)) || null;
const itemSetsCount = (item) => {
  if (!item) return 0;
  if (typeof item.n === "number" && item.n > 0) return item.n;
  if (typeof item.sets === "number" && item.sets > 0) return item.sets;
  if (Array.isArray(item.done)) return item.done.length;
  return 0;
};
const isSetDoneAt = (item, setIdx) => Boolean(Array.isArray(item?.done) && item.done[setIdx]);

/**
 * Extrae la letra de grupo de un bloque en superset ("A1" → "A", "B2" → "B").
 * Para bloques individuales ("A", "D", null, "") devuelve null.
 */
export function supersetGroupKey(block) {
  if (typeof block !== "string") return null;
  const m = block.trim().match(/^([A-Z]+)\d+$/i);
  return m ? m[1].toUpperCase() : null;
}

/**
 * Agrupa ejercicios consecutivos activos que comparten `supersetGroupKey` cuando hay ≥ 2 en el grupo.
 * Los bloques saltados (`item.skipped`) o solos quedan como `{ kind: "single", item }`.
 */
export function groupExercisesBySuperset(items = []) {
  const list = Array.isArray(items) ? items : [];
  const out = [];
  let i = 0;

  while (i < list.length) {
    const cur = list[i];
    const key = cur && !cur.skipped ? supersetGroupKey(itemBlockOf(cur)) : null;
    if (!key) {
      out.push({ kind: "single", item: cur });
      i += 1;
      continue;
    }

    const run = [cur];
    let j = i + 1;
    while (j < list.length) {
      const next = list[j];
      if (!next || next.skipped) break;
      if (supersetGroupKey(itemBlockOf(next)) !== key) break;
      run.push(next);
      j += 1;
    }

    if (run.length < 2) {
      out.push({ kind: "single", item: cur });
      i += 1;
      continue;
    }

    const roundTotal = Math.max(0, ...run.map(itemSetsCount));
    let roundDone = 0;
    for (let r = 0; r < roundTotal; r++) {
      const activeInRound = run.filter((it) => r < itemSetsCount(it));
      if (activeInRound.length > 0 && activeInRound.every((it) => isSetDoneAt(it, r))) {
        roundDone += 1;
      }
    }
    out.push({ kind: "superset", key, items: run, roundDone, roundTotal });
    i = j;
  }

  return out;
}

/**
 * Al completar la serie `currentSetIdx` de `items[currentIdx]`:
 * - Si está en un superset consecutivo, alterna al compañero pendiente en la ronda `<= currentSetIdx`,
 *   luego a la siguiente ronda empezando por el primer ejercicio del superset, y al terminar pasa al
 *   primer ejercicio pendiente fuera del superset (o null si toda la rutina terminó).
 * - Si no está en un superset, devuelve la siguiente serie pendiente del mismo ejercicio o null.
 */
export function nextSupersetStep(items = [], currentIdx = 0, currentSetIdx = 0) {
  const list = Array.isArray(items) ? items : [];
  if (currentIdx < 0 || currentIdx >= list.length) return null;

  const cur = list[currentIdx];
  const curKey = cur && !cur.skipped ? supersetGroupKey(itemBlockOf(cur)) : null;

  if (curKey) {
    let start = currentIdx;
    while (start > 0 && !list[start - 1]?.skipped && supersetGroupKey(itemBlockOf(list[start - 1])) === curKey) {
      start -= 1;
    }
    let end = currentIdx;
    while (end < list.length - 1 && !list[end + 1]?.skipped && supersetGroupKey(itemBlockOf(list[end + 1])) === curKey) {
      end += 1;
    }

    if (end - start + 1 >= 2) {
      const pos = currentIdx - start;
      const groupLen = end - start + 1;
      const maxRound = Math.max(0, ...list.slice(start, end + 1).map(itemSetsCount));

      // 1. Compañeros posteriores primero, luego anteriores, en ronda <= currentSetIdx (prioriza currentSetIdx).
      const searchOrders = [
        Array.from({ length: groupLen - (pos + 1) }, (_, k) => start + pos + 1 + k),
        Array.from({ length: pos }, (_, k) => start + k),
      ];
      for (const order of searchOrders) {
        for (const gi of order) {
          const n = itemSetsCount(list[gi]);
          if (currentSetIdx < n && !isSetDoneAt(list[gi], currentSetIdx)) {
            return { index: gi, setIndex: currentSetIdx };
          }
          for (let r = 0; r < Math.min(currentSetIdx, n); r++) {
            if (!isSetDoneAt(list[gi], r)) return { index: gi, setIndex: r };
          }
        }
      }

      // 2. Siguiente ronda pendiente empezando por el primer ejercicio del superset (A1).
      for (let r = currentSetIdx + 1; r < maxRound; r++) {
        for (let gi = start; gi <= end; gi++) {
          if (r < itemSetsCount(list[gi]) && !isSetDoneAt(list[gi], r)) {
            return { index: gi, setIndex: r };
          }
        }
      }

      // 3. Si falta alguna serie del mismo ejercicio en rondas anteriores a currentSetIdx
      const curN = itemSetsCount(cur);
      for (let r = 0; r < Math.min(currentSetIdx, curN); r++) {
        if (!isSetDoneAt(cur, r)) return { index: currentIdx, setIndex: r };
      }

      // 4. Todo el superset terminó: buscar primer ejercicio pendiente fuera del superset.
      for (let offset = 1; offset <= list.length; offset++) {
        const idx = (end + offset) % list.length;
        if (idx >= start && idx <= end) continue;
        const candidate = list[idx];
        if (!candidate || candidate.skipped) continue;
        const s = nextPendingSet(candidate.done);
        if (s >= 0) return { index: idx, setIndex: s };
      }
      return null;
    }
  }

  const n = itemSetsCount(cur);
  for (let s = Math.max(0, currentSetIdx + 1); s < n; s++) {
    if (!isSetDoneAt(cur, s)) return { index: currentIdx, setIndex: s };
  }
  const pending = nextPendingSet(cur?.done);
  return pending >= 0 ? { index: currentIdx, setIndex: pending } : null;
}
