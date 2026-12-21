import { useMemo } from "react";
import { usePersisted } from "./storage.js";
import { dkey, fromKey, addDays, mondayOf, dayDiff, pruneDays, DAYS_LONG } from "./dates.js";
import { routineById } from "../data/program.js";
import { calNight, calExamSoon } from "./calendar.js";
import { hasFreeWorkout } from "./metrics.js";
import {
  FIT_SESSION_MIN,
  FIT_EFFORT_MIN,
  WORKOUT_KINDS,
  WORKOUT_LINK_VALUES,
  pruneWorkoutLinks,
  resolveFitbitSessionSlot,
  resolveFitbitWeek,
  findPlannableFitbit,
  isLowerBodyStressSport,
} from "./workouts.js";

export { FIT_SESSION_MIN, FIT_EFFORT_MIN, WORKOUT_LINK_VALUES, pruneWorkoutLinks };

export const MAIN = ["d1", "d2", "d3", "d4", "d5"];

export const TAG = { d1: "EMP", d2: "PIE", d3: "RUN", d4: "TOR", d5: "TRA", low: "RES" };

export const DEFAULT_OFFICE = [true, false, true, true, true, false, false]; // Lun…Dom: true = voy a la oficina

// Programa 2027: Empuje (d1) · Tracción (d5) · Pierna (d2) · Torso (d4) + 2 carreras (d3).
export const DEFAULT_WEEK_TARGETS = { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 };

// Día preferido de cada sesión (0 = lunes): Lun Empuje · Mar Run largo · Mié Tracción · Jue Pierna · Vie Torso · Sáb Run base.
// Solo desempata: oficina, exámenes, recuperación y la regla de no correr tras pierna mandan.
export const PREFERRED_DAYS = { d1: [0], d3: [1, 5], d5: [2], d2: [3], d4: [4] };

export const WEEK_TARGET_PRESETS = [
  { id: "p27", label: "Programa 2027", detail: "Emp · Tra · Pie · Tor + 2 Run", targets: { d1: 1, d2: 1, d3: 2, d4: 1, d5: 1 } },
  { id: "upper_lower", label: "Torso × 2 + Pierna + 2 Run", detail: "Emp · Tra · Pie + 2 Run", targets: { d1: 1, d2: 1, d3: 2, d4: 0, d5: 1 } },
  { id: "easy", label: "Semana ligera", detail: "Emp · Tra · Pie · 1 Run", targets: { d1: 1, d2: 1, d3: 1, d4: 0, d5: 1 } },
];

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_KEY_RE = /^[0-6]$/;
const STRENGTH_CODES = new Set(["d1", "d2", "d4", "d5"]);
const hasOwn = (obj, k) => Boolean(obj && Object.prototype.hasOwnProperty.call(obj, k));
const isValidDayIdx = (i) => Number.isInteger(i) && i >= 0 && i <= 6;

// Prioridad de carga para favorecer sesiones exigentes cuando la recuperación es alta.
const SESSION_PRIORITY = { d2: 4, d4: 3, d3: 2, d1: 1, d5: 1 };

export function normalizePinned(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!DAY_KEY_RE.test(String(k))) continue;
    const idx = Number(k);
    if (v === null || MAIN.includes(v)) out[idx] = v;
  }
  return out;
}

export function normalizePlannedFitbitEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const catalogMatch = findPlannableFitbit(raw.exerciseType);
  const exerciseType = typeof raw.exerciseType === "string" && raw.exerciseType.trim()
    ? raw.exerciseType.trim().toUpperCase()
    : (catalogMatch?.exerciseType || "");
  const label = typeof raw.label === "string" && raw.label.trim()
    ? raw.label.trim()
    : (catalogMatch?.label || "");
  if (!exerciseType && !label) return null;
  const kind = typeof raw.kind === "string" && WORKOUT_KINDS.includes(raw.kind)
    ? raw.kind
    : (catalogMatch?.kind || "sport");
  const countAs = typeof raw.countAs === "string" && WORKOUT_LINK_VALUES.includes(raw.countAs)
    ? raw.countAs
    : (catalogMatch?.defaultCountAs || "none");
  return {
    exerciseType: exerciseType || "SPORT",
    label: label || "Deporte",
    kind,
    countAs,
  };
}

export function normalizePlannedFitbitMap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!DAY_KEY_RE.test(String(k))) continue;
    const norm = normalizePlannedFitbitEntry(v);
    if (norm) out[Number(k)] = norm;
  }
  return out;
}

function stripEmptyFlexMeta(entry) {
  const out = { ...(entry || {}) };
  if (out.pinned && Object.keys(out.pinned).length === 0) delete out.pinned;
  if (out.plannedFitbit && Object.keys(out.plannedFitbit).length === 0) delete out.plannedFitbit;
  return out;
}

function activePlannedFitbitForWeek(plannedFitbit, fromIdx = 0, fixed = null) {
  const norm = normalizePlannedFitbitMap(plannedFitbit);
  const start = Math.max(0, Number.isFinite(fromIdx) ? Math.floor(fromIdx) : 0);
  const out = {};
  for (const [k, val] of Object.entries(norm)) {
    const idx = Number(k);
    if (idx >= start && idx < 7 && !(fixed && fixed[idx])) {
      out[idx] = val;
    }
  }
  return out;
}

function normalizePlanArray(plan) {
  if (!Array.isArray(plan)) return null;
  return Array.from({ length: 7 }, (_, i) => {
    const r = plan[i];
    return r && MAIN.includes(r) ? r : null;
  });
}

/**
 * Fija una rutina (`"d1".."d4"`) o Descanso (`null`) en `dayIdx`.
 * Si la rutina ya estaba asignada en otro día no completado, la desplaza limpiando ese día
 * (`pinned[otherIdx] = null`) para no duplicar sesiones fuera de cuota, y limpia `plannedFitbit[dayIdx]`.
 */
export function assignDaySession(weekEntry, dayIdx, routineId, currentPlan = null, fixed = null) {
  const base = weekEntry && typeof weekEntry === "object" && !Array.isArray(weekEntry) ? { ...weekEntry } : {};
  const pinned = normalizePinned(base.pinned);
  const plannedFitbit = normalizePlannedFitbitMap(base.plannedFitbit);
  const planArr = normalizePlanArray(Array.isArray(currentPlan) ? currentPlan : base.plan);

  if (!isValidDayIdx(dayIdx)) return stripEmptyFlexMeta({ ...base, pinned, plannedFitbit });
  if (routineId !== null && !MAIN.includes(routineId)) return stripEmptyFlexMeta({ ...base, pinned, plannedFitbit });
  if (fixed && fixed[dayIdx]) return stripEmptyFlexMeta({ ...base, pinned, plannedFitbit });

  delete plannedFitbit[dayIdx];

  if (routineId === null) {
    pinned[dayIdx] = null;
    if (planArr) planArr[dayIdx] = null;
  } else {
    const alreadyHere = planArr ? planArr[dayIdx] === routineId : pinned[dayIdx] === routineId;
    if (!alreadyHere) {
      const candidates = [];
      for (let i = 0; i < 7; i++) {
        if (i === dayIdx || (fixed && fixed[i])) continue;
        const val = planArr ? planArr[i] : (hasOwn(pinned, i) ? pinned[i] : null);
        if (val === routineId) candidates.push(i);
      }
      if (candidates.length > 0) {
        const unpinnedMatch = candidates.find((i) => !hasOwn(pinned, i));
        const otherIdx = unpinnedMatch !== undefined ? unpinnedMatch : candidates[0];
        pinned[otherIdx] = null;
        if (planArr) planArr[otherIdx] = null;
      }
    }
    pinned[dayIdx] = routineId;
    if (planArr) planArr[dayIdx] = routineId;
  }

  const next = { ...base, pinned, plannedFitbit };
  if (planArr) next.plan = planArr;
  return stripEmptyFlexMeta(next);
}

/**
 * Intercambia limpiamente dos días (`fromIdx` y `toIdx`) incluyendo `pinned`, `plan` y `plannedFitbit`.
 * Nunca modifica ni intercambia si alguno de los dos días está completado (`fixed`).
 */
export function swapWeekDays(weekEntry, fromIdx, toIdx, currentPlan = null, fixed = null) {
  const base = weekEntry && typeof weekEntry === "object" && !Array.isArray(weekEntry) ? { ...weekEntry } : {};
  const pinned = normalizePinned(base.pinned);
  const plannedFitbit = normalizePlannedFitbitMap(base.plannedFitbit);
  const planArr = normalizePlanArray(Array.isArray(currentPlan) ? currentPlan : base.plan);

  if (!isValidDayIdx(fromIdx) || !isValidDayIdx(toIdx) || fromIdx === toIdx) {
    const res = { ...base, pinned, plannedFitbit };
    if (planArr) res.plan = planArr;
    return stripEmptyFlexMeta(res);
  }
  if ((fixed && fixed[fromIdx]) || (fixed && fixed[toIdx])) {
    const res = { ...base, pinned, plannedFitbit };
    if (planArr) res.plan = planArr;
    return stripEmptyFlexMeta(res);
  }

  const readDay = (idx) => {
    if (plannedFitbit[idx]) return { type: "fitbit", value: { ...plannedFitbit[idx] } };
    if (hasOwn(pinned, idx)) return { type: "session", value: pinned[idx], wasPinned: true };
    if (planArr) return { type: "session", value: planArr[idx] || null, wasPinned: false };
    return { type: "session", value: null, wasPinned: false };
  };

  const fromState = readDay(fromIdx);
  const toState = readDay(toIdx);
  const anyMeaningful = Boolean(
    fromState.type === "fitbit"
    || toState.type === "fitbit"
    || fromState.value != null
    || toState.value != null
    || fromState.wasPinned
    || toState.wasPinned,
  );

  const writeDay = (targetIdx, st) => {
    if (st.type === "fitbit") {
      plannedFitbit[targetIdx] = st.value;
      delete pinned[targetIdx];
      if (planArr) planArr[targetIdx] = null;
    } else {
      delete plannedFitbit[targetIdx];
      // Solo se fija el día que recibe una sesión (o un descanso que ya estaba fijado a propósito).
      // Antes el día que quedaba vacío también se fijaba como «vacío» y, tras varios arrastres,
      // la semana entera quedaba fija y el planificador ya no podía colocar lo que faltaba.
      if (anyMeaningful && (st.value != null || st.wasPinned)) pinned[targetIdx] = st.value ?? null;
      else delete pinned[targetIdx];
      if (planArr) planArr[targetIdx] = st.value ?? null;
    }
  };

  writeDay(fromIdx, toState);
  writeDay(toIdx, fromState);

  const next = { ...base, pinned, plannedFitbit };
  if (planArr) next.plan = planArr;
  return stripEmptyFlexMeta(next);
}

/**
 * Agenda o elimina un deporte de Fitbit en `dayIdx`.
 * Al agendar un deporte, limpia `pinned[dayIdx]` si ese día tenía una rutina fija.
 */
export function setPlannedFitbitDay(weekEntry, dayIdx, entryOrNull) {
  const base = weekEntry && typeof weekEntry === "object" && !Array.isArray(weekEntry) ? { ...weekEntry } : {};
  const pinned = normalizePinned(base.pinned);
  const plannedFitbit = normalizePlannedFitbitMap(base.plannedFitbit);
  const planArr = normalizePlanArray(base.plan);

  if (!isValidDayIdx(dayIdx)) {
    const res = { ...base, pinned, plannedFitbit };
    if (planArr) res.plan = planArr;
    return stripEmptyFlexMeta(res);
  }

  if (entryOrNull == null) {
    delete plannedFitbit[dayIdx];
  } else {
    const norm = normalizePlannedFitbitEntry(entryOrNull);
    if (!norm) {
      const res = { ...base, pinned, plannedFitbit };
      if (planArr) res.plan = planArr;
      return stripEmptyFlexMeta(res);
    }
    plannedFitbit[dayIdx] = norm;
    delete pinned[dayIdx];
    if (planArr) planArr[dayIdx] = null;
  }

  const next = { ...base, pinned, plannedFitbit };
  if (planArr) next.plan = planArr;
  return stripEmptyFlexMeta(next);
}

/**
 * Elimina la fijación manual (`pinned[dayIdx]`) y opcionalmente el deporte agendado (`plannedFitbit[dayIdx]`),
 * devolviendo el día al optimizador automático.
 */
export function clearDayPin(weekEntry, dayIdx, optsOrBool = false) {
  const base = weekEntry && typeof weekEntry === "object" && !Array.isArray(weekEntry) ? { ...weekEntry } : {};
  const pinned = normalizePinned(base.pinned);
  const plannedFitbit = normalizePlannedFitbitMap(base.plannedFitbit);

  if (isValidDayIdx(dayIdx)) {
    delete pinned[dayIdx];
    const clearFitbit = optsOrBool === true || Boolean(optsOrBool && typeof optsOrBool === "object" && optsOrBool.clearFitbit);
    if (clearFitbit) delete plannedFitbit[dayIdx];
  }

  return stripEmptyFlexMeta({ ...base, pinned, plannedFitbit });
}

/**
 * Evalúa si las sesiones pendientes reales aún caben en los días disponibles restantes de la semana,
 * eliminando avisos punitivos mientras haya espacio suficiente.
 */
export function weekCapacityStatus(ws, targets = null, todayIdx = null, plannedFitbit = null) {
  const normTargets = normalizeWeekTargets(targets || ws?.targets || DEFAULT_WEEK_TARGETS);
  const fixed = ws?.fixed && typeof ws.fixed === "object" ? ws.fixed : {};
  const pinned = normalizePinned(ws?.pinned);
  const rawIdx = typeof todayIdx === "number" && Number.isFinite(todayIdx)
    ? todayIdx
    : (typeof ws?.todayIdx === "number" && Number.isFinite(ws.todayIdx) ? ws.todayIdx : 0);
  const startIdx = Math.max(0, Math.min(7, Math.floor(rawIdx)));
  const pfSource = plannedFitbit !== null && plannedFitbit !== undefined
    ? plannedFitbit
    : (ws?.activePlannedFitbit || ws?.plannedFitbit);
  const activePf = activePlannedFitbitForWeek(pfSource, startIdx, fixed);

  const rem = computeRemainingTargets(normTargets, fixed);
  for (let i = startIdx; i < 7; i++) {
    const pf = activePf[i];
    if (!pf || fixed[i]) continue;
    if (MAIN.includes(pf.countAs) && rem[pf.countAs] > 0) {
      rem[pf.countAs] -= 1;
    }
  }

  const pendingCount = MAIN.reduce((acc, c) => acc + (rem[c] || 0), 0);
  let availableDaysLeft = 0;
  for (let i = startIdx; i < 7; i++) {
    if (fixed[i]) continue;
    if (activePf[i]) continue;
    if (hasOwn(pinned, i) && pinned[i] === null) continue;
    availableDaysLeft += 1;
  }

  const fitsInWeek = pendingCount <= availableDaysLeft;
  const late = pendingCount > availableDaysLeft;
  const doneMain = countMainCodes(fixed);
  const doneCount = MAIN.reduce((acc, c) => acc + Math.min(doneMain[c] || 0, normTargets[c] || 0), 0);
  const totalTarget = sumTargets(normTargets);

  let label = "";
  if (pendingCount === 0) {
    label = doneCount >= totalTarget ? "Meta semanal completa" : "Meta semanal cubierta con tu plan";
  } else if (fitsInWeek) {
    const sWord = pendingCount === 1 ? "sesión" : "sesiones";
    const fVerb = pendingCount === 1 ? "Falta" : "Faltan";
    const dWord = availableDaysLeft === 1 ? "día disponible" : "días disponibles";
    label = `${fVerb} ${pendingCount} ${sWord} · ${availableDaysLeft} ${dWord}`;
  } else {
    const sWord = pendingCount === 1 ? "sesión pendiente" : "sesiones pendientes";
    const dWord = availableDaysLeft === 1 ? "día disponible" : "días disponibles";
    label = `Te quedan ${pendingCount} ${sWord} y ${availableDaysLeft} ${dWord}. Ajusta tu meta en «Elegir sesiones» o reacomoda.`;
  }

  return { pendingCount, availableDaysLeft, fitsInWeek, late, label };
}

function parseTargetCount(val) {
  if (val == null || val === "" || typeof val === "boolean") return 0;
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(7, Math.floor(n)));
}

export function normalizeWeekTargets(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_WEEK_TARGETS };
  }
  const out = {};
  let sum = 0;
  for (const c of MAIN) {
    const v = parseTargetCount(raw[c]);
    out[c] = v;
    sum += v;
  }
  if (sum < 1) return { ...DEFAULT_WEEK_TARGETS };
  if (sum > 7) {
    let remaining = 7;
    for (const c of MAIN) {
      out[c] = Math.min(out[c], remaining);
      remaining -= out[c];
    }
  }
  return out;
}

export function sumTargets(targets) {
  const norm = normalizeWeekTargets(targets);
  return MAIN.reduce((acc, c) => acc + norm[c], 0);
}

export function countMainCodes(items) {
  const counts = { d1: 0, d2: 0, d3: 0, d4: 0, d5: 0 };
  const list = Array.isArray(items) ? items : Object.values(items || {});
  for (const r of list) {
    if (r && Object.prototype.hasOwnProperty.call(counts, r)) counts[r] += 1;
  }
  return counts;
}

export function computeRemainingTargets(targets, doneItems) {
  const norm = normalizeWeekTargets(targets);
  const doneCounts = countMainCodes(doneItems);
  const rem = {};
  for (const c of MAIN) {
    rem[c] = Math.max(0, norm[c] - doneCounts[c]);
  }
  return rem;
}

// Metas guardadas antes del programa 2027 no tienen la clave d5 (Tracción): esas ya no son la meta por defecto.
const isPre2027Targets = (t) => Boolean(t && typeof t === "object" && !Object.prototype.hasOwnProperty.call(t, "d5"));
// Al guardar, normalizeWeekTargets agrega d5: 0 a metas viejas, así que la clave sola no basta:
// la meta por defecto solo vale si se eligió con el programa 2027 (`weekPlan.program === 2027`).
export const WEEK_PLAN_PROGRAM = 2027;

export function resolveDefaultTargets(weekPlan, mk = null) {
  if (weekPlan && typeof weekPlan === "object" && weekPlan.defaultTargets) {
    if (isPre2027Targets(weekPlan.defaultTargets) || weekPlan.program !== WEEK_PLAN_PROGRAM) return { ...DEFAULT_WEEK_TARGETS };
    return normalizeWeekTargets(weekPlan.defaultTargets);
  }
  if (weekPlan && typeof weekPlan === "object") {
    const lastDefKey = Object.keys(weekPlan)
      .filter((k) => DATE_KEY_RE.test(k) && (!mk || k <= mk) && weekPlan[k] && weekPlan[k].defaultTargets)
      .sort()
      .pop();
    if (lastDefKey && !isPre2027Targets(weekPlan[lastDefKey].defaultTargets)) return normalizeWeekTargets(weekPlan[lastDefKey].defaultTargets);
  }
  return { ...DEFAULT_WEEK_TARGETS };
}

/** Meta menos lo ya cubierto por segundas sesiones del día (nunca bajo 0). */
export function subtractTargetCounts(targets, counts) {
  const norm = normalizeWeekTargets(targets);
  const out = {};
  for (const c of MAIN) out[c] = Math.max(0, (norm[c] || 0) - ((counts && counts[c]) || 0));
  return out;
}

export function resolveWeekTargets(weekPlan, mk) {
  const stored = weekPlan && typeof weekPlan === "object" ? weekPlan[mk] : null;
  if (stored && stored.targets) return normalizeWeekTargets(stored.targets);
  return resolveDefaultTargets(weekPlan, mk);
}

function pruneWeekPlan(all, maxWeeks = 8) {
  const src = all && typeof all === "object" ? all : {};
  const dateEntries = Object.fromEntries(
    Object.entries(src).filter(([k]) => DATE_KEY_RE.test(k)),
  );
  const pruned = pruneDays(dateEntries, maxWeeks);
  if (src.defaultTargets) {
    pruned.defaultTargets = normalizeWeekTargets(src.defaultTargets);
  }
  if (src.program) pruned.program = src.program;
  return pruned;
}

export function normalizeBevelSignal(bevelInput, dateKey = null) {
  if (!bevelInput || typeof bevelInput !== "object") return null;
  const day = bevelInput.byDate && typeof bevelInput.byDate === "object"
    ? ((dateKey && bevelInput.byDate[dateKey]) || bevelInput.today || null)
    : bevelInput;
  if (!day || typeof day !== "object") return null;

  const rec = day.recovery && typeof day.recovery === "object" ? day.recovery : null;
  if (!rec) return null;
  const hasScore = typeof rec.score === "number" && Number.isFinite(rec.score);
  const biometricsOff = rec.alert === "biometrics_off";
  if (!hasScore && !rec.zone && !biometricsOff) return null;

  const recoveryScore = hasScore ? Math.round(rec.score) : null;
  let zone = rec.zone || null;
  if (biometricsOff || (recoveryScore != null && recoveryScore <= 33)) zone = "low";
  else if (!zone && recoveryScore != null) zone = recoveryScore >= 67 ? "high" : "mid";
  if (!zone) return null;

  const strain = day.strain && typeof day.strain === "object" ? day.strain : null;
  const targetStrain = strain && strain.target && typeof strain.target === "object"
    ? { min: strain.target.min, max: strain.target.max, label: strain.target.label }
    : zone === "high"
      ? { min: 60, max: 85, label: "Óptimo" }
      : zone === "mid"
        ? { min: 35, max: 60, label: "Moderado" }
        : { min: 15, max: 35, label: "Suave" };

  return {
    recoveryScore,
    zone,
    biometricsOff,
    alert: rec.alert || null,
    strainScore: strain && typeof strain.score === "number" && Number.isFinite(strain.score) ? strain.score : null,
    targetStrain,
  };
}

// Puntaje de una semana (menor es mejor). arr[i] = rutina del día i o null.
// Un día de oficina con la noche libre (sin clase) se entrena de noche: no compite con la mañana corta.
export const isEvening = (office, night, i) => !!(night && night[i] && office[i]);

// tail: los dos últimos días de la semana anterior ({ r1: domingo, r2: sábado, effort1, eve1 }).
// Así el lunes no se planea «en blanco»: si el domingo hubo pierna o deporte fuerte, cuenta como el día anterior.
// bevelOpts (opcional): { todayIdx, zone, biometricsOff } para modular la puntuación de hoy según recuperación.
export function scorePlan(arr, office, night, effort, exam, tail, bevelOpts = null, targets = DEFAULT_WEEK_TARGETS, extraOpts = null) {
  const t = tail || {};
  const pfMap = extraOpts && extraOpts.plannedFitbit ? extraOpts.plannedFitbit : null;
  const P = (j) => (j >= 0 ? arr[j] : j === -1 ? t.r1 || null : j === -2 ? t.r2 || null : null);
  const E = (j) => (j >= 0 ? !!(effort && effort[j]) : j === -1 ? !!t.effort1 : false);
  const V = (j) => (j >= 0 ? isEvening(office, night, j) : j === -1 ? !!t.eve1 : false);
  const PF = (j) => (j >= 0 ? (pfMap && pfMap[j]) || null : null);
  let s = 0;
  for (let i = 0; i < 7; i++) {
    const r = arr[i];
    if (!r) continue;
    const prev = P(i - 1);
    const prevPf = PF(i - 1);
    const eve = isEvening(office, night, i);
    if (eve) s -= 8; // marcaste esa noche libre para entrenar: se aprovecha
    if (prev && V(i - 1) && !eve) s += office[i] ? 6 : 3; // de noche y otra vez al amanecer: poca recuperación (en casa puedes empezar más tarde)
    if (office[i] && !eve) s += 6 + Math.max(0, routineById(r).minutes - 35) * 0.4; // mañana corta: mejor descansar o sesión breve
    if (i === 6) s += 3; // el domingo se prefiere libre
    // Su día habitual del programa (lunes a sábado, elegido a propósito): bonifica y no cuenta como «días seguidos».
    // Las reglas duras siguen mandando: correr tras pierna, deporte de impacto o repetir la misma sesión.
    const onPreferredDay = Boolean(PREFERRED_DAYS[r] && PREFERRED_DAYS[r].includes(i));
    if (onPreferredDay) s -= 10;
    if (exam && exam[i]) s += r === "d2" || r === "d4" ? 8 : 4; // examen o entrega hoy o mañana (Google Calendar): mejor descanso o algo liviano
    if ((E(i - 1) || prevPf) && !prev) {
      s += 2; // el día anterior hubo deporte fuerte o planeado en Fitbit: cuenta como días seguidos
      const lowerStress = Boolean(
        (E(i - 1) && !prevPf && !(i === 0 && t.lowerBodyStress1 === false))
        || (prevPf && isLowerBodyStressSport(prevPf))
        || (i === 0 && t.lowerBodyStress1),
      );
      if (lowerStress) {
        if (r === "d2") s += prevPf || t.lowerBodyStress1 ? 60 : 8; // proteger rodilla/tobillo tras deporte de impacto
        if (r === "d3") s += prevPf || t.lowerBodyStress1 ? 40 : 4;
      }
    }
    if (prev) {
      if (!onPreferredDay) s += 2; // días seguidos
      if (r === "d3" && prev === "d2") s += 1000; // nunca correr el día después de pierna
      if (r === "d2" && prev === "d3") s += 8; // pierna con las piernas del trote
      if (r === prev && MAIN.includes(r)) {
        // Evitar repetir la misma rutina en días consecutivos (especialmente fuerza repetida; también preferir separar running).
        s += STRENGTH_CODES.has(r) ? 45 : 24;
      }
      if (P(i - 2) && !onPreferredDay) s += 8; // tres días seguidos
    }
  }
  if (bevelOpts && typeof bevelOpts.todayIdx === "number" && bevelOpts.todayIdx >= 0 && bevelOpts.todayIdx < 7) {
    const ti = bevelOpts.todayIdx;
    const r = arr[ti];
    if (r && MAIN.includes(r)) {
      if (bevelOpts.zone === "low" || bevelOpts.biometricsOff) {
        s += r === "d2" || r === "d4" ? 25 : r === "d3" ? 20 : 18;
      } else if (bevelOpts.zone === "mid") {
        const prevHeavy = !!(P(ti - 1) && MAIN.includes(P(ti - 1))) || E(ti - 1) || !!PF(ti - 1);
        const nextHeavy = ti < 6 && (!!(arr[ti + 1] && MAIN.includes(arr[ti + 1])) || !!PF(ti + 1));
        if (prevHeavy) s += r === "d2" || r === "d4" ? 12 : 8;
        if (nextHeavy) s += 8;
      } else if (bevelOpts.zone === "high") {
        s -= r === "d2" || r === "d4" ? 6 : 3;
      }
    }
  }
  const normTargets = normalizeWeekTargets(targets);
  const counts = countMainCodes(arr);
  if (pfMap) {
    for (let i = 0; i < 7; i++) {
      const pf = pfMap[i];
      if (pf && !arr[i] && MAIN.includes(pf.countAs)) {
        counts[pf.countAs] += 1;
      }
    }
  }
  let missing = 0;
  for (const m of MAIN) {
    if (counts[m] < normTargets[m]) missing += normTargets[m] - counts[m];
  }
  s += missing * 100; // sesión que no cabe
  return s;
}

// Todas las formas únicas de colocar las sesiones pendientes (multiset) en los días libres desde fromIdx, de mejor a peor.
export function rankPlans(office, fixed, fromIdx, night, effort, exam, tail, bevelOpts = null, targets = DEFAULT_WEEK_TARGETS, flexOpts = null) {
  const normTargets = normalizeWeekTargets(targets);
  const pinnedMap = normalizePinned(flexOpts?.pinned);
  const start = Math.max(0, fromIdx || 0);
  const pfMap = activePlannedFitbitForWeek(flexOpts?.plannedFitbit, start, fixed);

  const base = Array(7).fill(null);
  const locked = Array(7).fill(false);
  Object.keys(fixed || {}).forEach((k) => {
    const idx = Number(k);
    if (isValidDayIdx(idx) && fixed[k]) {
      base[idx] = fixed[k];
      locked[idx] = true;
    }
  });
  for (let i = start; i < 7; i++) {
    if (locked[i]) continue;
    if (hasOwn(pinnedMap, i)) {
      base[i] = pinnedMap[i];
      locked[i] = true;
    } else if (pfMap[i]) {
      base[i] = null;
      locked[i] = true;
    }
  }

  const rem = computeRemainingTargets(normTargets, base);
  for (let i = start; i < 7; i++) {
    const pf = pfMap[i];
    if (!pf || (fixed && fixed[i]) || hasOwn(pinnedMap, i)) continue;
    if (MAIN.includes(pf.countAs) && rem[pf.countAs] > 0) {
      rem[pf.countAs] -= 1;
    }
  }

  const totalRem = MAIN.reduce((acc, c) => acc + rem[c], 0);
  const free = [];
  for (let i = start; i < 7; i++) if (!locked[i]) free.push(i);

  const extraScoreOpts = Object.keys(pfMap).length > 0 ? { plannedFitbit: pfMap } : null;
  const out = [];
  const generate = (targetPlace) => {
    const arr = base.slice();
    const left = { ...rem };
    let foundValid = false;
    const rec = (dayPos, toPlace) => {
      if (dayPos === free.length) {
        const score = scorePlan(arr, office, night, effort, exam, tail, bevelOpts, normTargets, extraScoreOpts);
        if (score < 900) foundValid = true;
        out.push({ arr: arr.slice(), score });
        return;
      }
      const d = free[dayPos];
      const daysLeft = free.length - dayPos;
      if (daysLeft > toPlace) {
        arr[d] = null;
        rec(dayPos + 1, toPlace);
      }
      if (toPlace > 0) {
        for (const c of MAIN) {
          if (left[c] > 0) {
            left[c] -= 1;
            arr[d] = c;
            rec(dayPos + 1, toPlace - 1);
            arr[d] = null;
            left[c] += 1;
          }
        }
      }
    };
    rec(0, targetPlace);
    return foundValid;
  };

  const maxPlaceable = Math.min(totalRem, free.length);
  let ok = generate(maxPlaceable);
  // Si colocar todas las sesiones posibles forzó un conflicto grave (p. ej. running tras pierna), evalúa dejando huecos.
  for (let k = maxPlaceable - 1; !ok && k >= 0; k--) {
    ok = generate(k);
  }
  out.sort((a, b) => a.score - b.score || a.arr.join().localeCompare(b.arr.join()));
  return out;
}

// Entrenos de Fitbit (clave `workouts`, solo lectura) por día de la semana.
// Fuerza, running, deportes (salvo golf), bici y cardio de FIT_SESSION_MIN o más cubren
// automáticamente un slot semanal (respetando overrides en `workoutLinks`); cualquier entreno
// de FIT_EFFORT_MIN o más cuenta como esfuerzo para no poner pierna al día siguiente.
export function fitbitWeek(workouts, keys, optsOrLinks = {}, targets = null) {
  return resolveFitbitWeek(workouts, keys, optsOrLinks, targets);
}

// Qué sesión del plan cubre un entreno de Fitbit: usa `workoutLinks` manual si existe,
// o la regla automática por categoría/tipo respetando las cuotas pendientes en `targets`.
export function fitbitSession(workoutOrKind, planned, done, targets = DEFAULT_WEEK_TARGETS, workoutLinks = null) {
  return resolveFitbitSessionSlot(workoutOrKind, planned, done, targets, workoutLinks);
}

// Cola de la semana anterior: lo hecho (registro o Fitbit) en sábado y domingo; si esos días todavía no
// pasan (vista previa desde el fin de semana), lo planeado. Un día que ya pasó sin entreno cuenta como descanso.
export function weekTail(weekPlan, log, mk, workouts, calBusy, today = dkey(), workoutLinks = {}) {
  const prevMk = dkey(addDays(fromKey(mk), -7));
  const pw = weekState(weekPlan, log, prevMk, workouts, calBusy, { noTail: true, today, workoutLinks });
  const pick = (i) => (pw.fixed[i] || (pw.keys[i] >= today ? pw.arr[i] : null)) || null;
  const r1 = pick(6);
  const sunPf = pw.activePlannedFitbit && pw.activePlannedFitbit[6] ? pw.activePlannedFitbit[6] : null;
  return {
    r1,
    r2: pick(5),
    effort1: !!pw.effort[6] || !!sunPf,
    lowerBodyStress1: sunPf ? isLowerBodyStressSport(sunPf) : undefined,
    eve1: !!r1 && isEvening(pw.office, pw.night, 6),
  };
}

function pickBestValid(ranked) {
  return ranked.find((p) => p.score < 900) || ranked[0] || null;
}

function countMain(arr) {
  return (arr || []).filter((r) => MAIN.includes(r)).length;
}

function hasBackToBackAt(arr, idx, effort, tail) {
  const cur = arr[idx];
  if (!cur || !MAIN.includes(cur)) return false;
  const prevR = idx > 0 ? arr[idx - 1] : (tail && tail.r1) || null;
  const prevE = idx > 0 ? !!(effort && effort[idx - 1]) : !!(tail && tail.effort1);
  const nextR = idx < 6 ? arr[idx + 1] : null;
  const prevHeavy = !!(prevR && MAIN.includes(prevR)) || prevE;
  const nextHeavy = !!(nextR && MAIN.includes(nextR));
  return prevHeavy || nextHeavy;
}

function findMovedToIdx(prevArr, nextArr, fromIdx, code) {
  const fresh = nextArr.findIndex((r, idx) => idx > fromIdx && r === code && prevArr[idx] !== code);
  if (fresh > fromIdx) return fresh;
  return nextArr.findIndex((r, idx) => idx > fromIdx && r === code);
}

/**
 * Aplica ajuste opcional basado en el estado Bevel del día (`recovery` y `strain`)
 * sobre el plan de la semana en curso sin sobrescribir sesiones ya completadas ni romper reglas de calendario.
 */
export function applyBevelAdjustment({ arr, keys, office, night, fixed, effort, exam, tail, todayIdx, bevel, targets = DEFAULT_WEEK_TARGETS, pinned = null, plannedFitbit = null }) {
  const signal = normalizeBevelSignal(bevel, todayIdx >= 0 && todayIdx < 7 ? keys[todayIdx] : null);
  if (!signal || todayIdx < 0 || todayIdx > 6) {
    return { arr, bevelAdjustment: null };
  }

  const normTargets = normalizeWeekTargets(targets);
  const normPinned = normalizePinned(pinned);
  const normPf = activePlannedFitbitForWeek(plannedFitbit, todayIdx, fixed);
  const flexOpts = { pinned: normPinned, plannedFitbit: normPf };
  const { recoveryScore, zone, biometricsOff, targetStrain } = signal;
  const baseMeta = { recoveryScore, zone, targetStrain, biometricsOff };
  const originalCode = arr[todayIdx] || null;

  // Nunca sobrescribir una sesión ya completada hoy (registro en Shift o entreno de Fitbit).
  if (fixed && fixed[todayIdx]) {
    return {
      arr,
      bevelAdjustment: {
        ...baseMeta,
        applied: false,
        action: "completed",
        originalCode,
        recommendedCode: originalCode,
        reason: "Ya completaste la sesión de hoy; mantenemos tu registro sin cambios.",
      },
    };
  }

  // Respetar un deporte de Fitbit agendado o un día fijado manualmente por el usuario.
  if (normPf[todayIdx]) {
    return {
      arr,
      bevelAdjustment: {
        ...baseMeta,
        applied: false,
        action: "planned_fitbit",
        originalCode: null,
        recommendedCode: null,
        reason: `Hoy tienes ${normPf[todayIdx].label} agendado en Fitbit.`,
      },
    };
  }
  if (hasOwn(normPinned, todayIdx)) {
    return {
      arr,
      bevelAdjustment: {
        ...baseMeta,
        applied: false,
        action: "pinned",
        originalCode,
        recommendedCode: originalCode,
        reason: originalCode
          ? `Mantienes ${routineById(originalCode).name} fijado para hoy.`
          : "Mantienes hoy fijado como descanso.",
      },
    };
  }

  // 1. Recuperación baja (<= 33%) o biomarcadores fuera de rango (`biometrics_off`).
  if (zone === "low" || biometricsOff) {
    if (!originalCode || !MAIN.includes(originalCode)) {
      return {
        arr,
        bevelAdjustment: {
          ...baseMeta,
          applied: false,
          action: "keep_rest",
          originalCode,
          recommendedCode: originalCode,
          reason: biometricsOff
            ? "Tus señales biométricas están fuera de rango. Hoy toca descanso: prioriza hidratarte y dormir bien."
            : `Recuperación baja (${recoveryScore}%). Hoy ya toca descanso; aprovecha para recuperar.`,
        },
      };
    }

    const rescheduled = pickBestValid(rankPlans(office, fixed, todayIdx + 1, night, effort, exam, tail, null, normTargets, flexOpts));
    const nextArr = rescheduled ? rescheduled.arr.slice() : arr.slice();
    const recommendedCode = biometricsOff ? null : "low";
    nextArr[todayIdx] = recommendedCode;

    const movedToIdx = findMovedToIdx(arr, nextArr, todayIdx, originalCode);
    const movedToDate = movedToIdx > todayIdx ? keys[movedToIdx] : null;
    const origName = routineById(originalCode).name;
    const movedText = movedToIdx > todayIdx
      ? ` y movimos ${origName} al ${DAYS_LONG[movedToIdx].toLowerCase()}`
      : ` y pospusimos ${origName} para más adelante`;

    const reason = biometricsOff
      ? `Señales biométricas fuera de rango${recoveryScore != null ? ` (recuperación ${recoveryScore}%)` : ""}. Cambiamos hoy por descanso activo${movedText}.`
      : `Recuperación baja (${recoveryScore}%). Adaptamos hoy a Modo Baja Energía${movedText}.`;

    return {
      arr: nextArr,
      bevelAdjustment: {
        ...baseMeta,
        applied: true,
        action: biometricsOff ? "rest" : "swap_low",
        originalCode,
        recommendedCode,
        movedToIdx: movedToIdx > todayIdx ? movedToIdx : null,
        movedToDate,
        reason,
      },
    };
  }

  // 2. Recuperación media (34–66%): mantener sesiones clave, evitar apilar días exigentes seguidos si hay margen.
  if (zone === "mid") {
    if (!originalCode || !MAIN.includes(originalCode)) {
      return {
        arr,
        bevelAdjustment: {
          ...baseMeta,
          applied: false,
          action: "keep_rest",
          originalCode,
          recommendedCode: originalCode,
          reason: `Recuperación media (${recoveryScore}%). Hoy toca descanso; aprovecha para recargar.`,
        },
      };
    }

    const guidance = targetStrain
      ? `Controla el RIR y mantén tu Strain entre ${targetStrain.min} y ${targetStrain.max}%.`
      : "Controla el RIR y evita entrenar al fallo.";

    if (hasBackToBackAt(arr, todayIdx, effort, tail)) {
      const bevelOpts = { todayIdx, zone: "mid", biometricsOff: false };
      const ranked = rankPlans(office, fixed, todayIdx, night, effort, exam, tail, bevelOpts, normTargets, flexOpts);
      const curMain = countMain(arr);
      const cand = ranked.find((p) => (
        p.score < 900
        && countMain(p.arr) >= curMain
        && !hasBackToBackAt(p.arr, todayIdx, effort, tail)
      ));

      if (cand && cand.arr.join() !== arr.join()) {
        const nextArr = cand.arr.slice();
        const movedToIdx = findMovedToIdx(arr, nextArr, todayIdx, originalCode);
        const recommendedCode = nextArr[todayIdx] || null;
        return {
          arr: nextArr,
          bevelAdjustment: {
            ...baseMeta,
            applied: true,
            action: "unstack",
            originalCode,
            recommendedCode,
            movedToIdx: movedToIdx > todayIdx ? movedToIdx : null,
            movedToDate: movedToIdx > todayIdx ? keys[movedToIdx] : null,
            reason: `Recuperación media (${recoveryScore}%). Separamos días exigentes seguidos para repartir mejor la carga sin perder sesiones.`,
            guidance,
          },
        };
      }
    }

    return {
      arr,
      bevelAdjustment: {
        ...baseMeta,
        applied: false,
        action: "control_effort",
        originalCode,
        recommendedCode: originalCode,
        reason: `Recuperación media (${recoveryScore}%). Mantén ${routineById(originalCode).name} cuidando la intensidad. ${guidance}`,
        guidance,
      },
    };
  }

  // 3. Recuperación alta (67–100%): favorecer sesión de mayor prioridad/carga si había una diferida o una más exigente pendiente.
  const arrCounts = countMainCodes(arr);
  for (let i = todayIdx; i < 7; i++) {
    const pf = normPf[i];
    if (pf && !arr[i] && MAIN.includes(pf.countAs)) arrCounts[pf.countAs] += 1;
  }
  const hasDeferred = arr.some((r, i) => r && MAIN.includes(r) && i < todayIdx && !fixed[i])
    || MAIN.some((m) => arrCounts[m] < normTargets[m]);
  const todayPrio = originalCode ? (SESSION_PRIORITY[originalCode] || 0) : 0;
  const hasHigherLater = arr.some((r, i) => i > todayIdx && !fixed[i] && !hasOwn(normPinned, i) && (SESSION_PRIORITY[r] || 0) > todayPrio);

  if ((hasDeferred || (originalCode && hasHigherLater)) && !(exam && exam[todayIdx] && !originalCode)) {
    const bevelOpts = { todayIdx, zone: "high", biometricsOff: false };
    const extraScoreOpts = Object.keys(normPf).length > 0 ? { plannedFitbit: normPf } : null;
    const curScore = scorePlan(arr, office, night, effort, exam, tail, bevelOpts, normTargets, extraScoreOpts);
    const curMain = countMain(arr);
    const ranked = rankPlans(office, fixed, todayIdx, night, effort, exam, tail, bevelOpts, normTargets, flexOpts);
    const cand = ranked.find((p) => {
      if (p.score >= 900 || countMain(p.arr) < curMain) return false;
      const candToday = p.arr[todayIdx];
      if (!candToday || !MAIN.includes(candToday)) return false;
      if (hasDeferred && !originalCode) return true;
      return (SESSION_PRIORITY[candToday] || 0) > todayPrio && p.score <= curScore;
    });

    if (cand && cand.arr.join() !== arr.join()) {
      const nextArr = cand.arr.slice();
      const recommendedCode = nextArr[todayIdx];
      return {
        arr: nextArr,
        bevelAdjustment: {
          ...baseMeta,
          applied: true,
          action: "prioritize",
          originalCode,
          recommendedCode,
          reason: `Recuperación alta (${recoveryScore}%). Aprovechamos tu buen estado hoy para priorizar ${routineById(recommendedCode).name}.`,
        },
      };
    }
  }

  return {
    arr,
    bevelAdjustment: {
      ...baseMeta,
      applied: false,
      action: originalCode ? "ready_push" : "keep_rest",
      originalCode,
      recommendedCode: originalCode,
      reason: originalCode
        ? `Recuperación alta (${recoveryScore}%). Buen día para apretar en ${routineById(originalCode).name}${targetStrain ? ` (meta de Strain ${targetStrain.min}–${targetStrain.max}%)` : ""}.`
        : `Recuperación alta (${recoveryScore}%). Hoy tienes descanso programado.`,
    },
  };
}

export function weekState(weekPlan, log, mk, workouts, calBusy, opts = {}) {
  const keys = Array.from({ length: 7 }, (_, i) => dkey(addDays(fromKey(mk), i)));
  const stored = (weekPlan || {})[mk];
  const workoutLinks = opts.workoutLinks && typeof opts.workoutLinks === "object" ? opts.workoutLinks : {};
  const lastKey = Object.keys(weekPlan || {})
    .filter((k) => DATE_KEY_RE.test(k) && k <= mk && weekPlan[k] && weekPlan[k].office)
    .sort()
    .pop();
  const office = (stored && stored.office) || (lastKey && weekPlan[lastKey].office) || DEFAULT_OFFICE;
  // Noches: lo que marcaste esta semana manda; si no tocaste nada, se sugiere desde Google Calendar (sin datos = ocupada).
  // Las marcas no se heredan de otra semana.
  const night = (stored && Array.isArray(stored.night) && stored.night) || calNight(calBusy, keys);
  const exam = calExamSoon(calBusy, keys);
  const tail = opts.noTail ? null : weekTail(weekPlan, log, mk, workouts, calBusy, opts.today, workoutLinks);
  const defaultTargets = resolveDefaultTargets(weekPlan, mk);
  const targets = opts.targets ? normalizeWeekTargets(opts.targets) : resolveWeekTargets(weekPlan, mk);
  const totalTarget = sumTargets(targets);

  const fixed = {};
  keys.forEach((k, i) => { if (log && log[k]) fixed[i] = log[k].r; });
  const fit = fitbitWeek(workouts, keys, {
    workoutLinks,
    targets,
    planned: stored && Array.isArray(stored.plan) ? stored.plan : null,
    log,
  });
  const effort = fit.map((f) => !!(f && f.effort));
  const fromFitbit = {};
  const fitLinks = {};
  fit.forEach((f, i) => {
    if (!f) return;
    if (Array.isArray(f.links)) {
      for (const link of f.links) {
        if (link?.workout?.id) {
          fitLinks[link.workout.id] = { ...link, dayIdx: i, date: keys[i] };
        }
      }
    }
    if (!f.sessionSlot || fixed[i]) return;
    fixed[i] = f.sessionSlot;
    fromFitbit[i] = f.sessionSlot;
  });

  // Segundas sesiones del día (pesas + fútbol en la noche): ya cuentan para la meta, así que el resto
  // de la semana se planifica con la meta menos lo que cubrieron (`planTargets`).
  const extraDone = {};
  fit.forEach((f, i) => { if (f && f.secondSlot) extraDone[i] = f.secondSlot; });
  const extraCounts = countMainCodes(extraDone);
  const planTargets = subtractTargetCounts(targets, extraCounts);
  const doneCounts = countMainCodes(fixed);
  const remainingTargets = computeRemainingTargets(planTargets, fixed);
  const doneCount = MAIN.reduce((acc, c) => acc + Math.min(doneCounts[c] + extraCounts[c], targets[c]), 0);

  const pinned = normalizePinned(stored && stored.pinned);
  // Semanas fijadas enteras por el error de arrastre (los 7 días con pin): los días vacíos no eran
  // descansos elegidos, así que se liberan para que el planificador pueda colocar lo pendiente.
  if (Object.keys(pinned).length === 7) {
    for (const [k, v] of Object.entries(pinned)) if (v === null) delete pinned[k];
  }
  const effectivePinned = {};
  for (const [k, v] of Object.entries(pinned)) {
    const idx = Number(k);
    if (!fixed[idx]) effectivePinned[idx] = v;
  }
  const plannedFitbit = normalizePlannedFitbitMap(stored && stored.plannedFitbit);
  const todayKey = opts.today || null;
  const ti = todayKey ? keys.indexOf(todayKey) : -1;
  const pfFromIdx = ti >= 0 ? ti : (todayKey && keys[6] < todayKey ? 7 : 0);
  const activePlannedFitbit = activePlannedFitbitForWeek(plannedFitbit, pfFromIdx, fixed);
  const activePinned = {};
  for (const [k, v] of Object.entries(effectivePinned)) {
    const idx = Number(k);
    if (idx >= pfFromIdx && !activePlannedFitbit[idx]) activePinned[idx] = v;
  }

  let arr;
  if (stored && Array.isArray(stored.plan)) {
    const rem = { ...remainingTargets };
    arr = Array(7).fill(null);
    Object.keys(fixed).forEach((i) => { arr[i] = fixed[i]; });

    for (let i = pfFromIdx; i < 7; i++) {
      if (fixed[i]) continue;
      if (hasOwn(activePinned, i)) {
        const pr = activePinned[i];
        arr[i] = pr;
        if (pr && MAIN.includes(pr) && rem[pr] > 0) rem[pr] -= 1;
      } else if (activePlannedFitbit[i]) {
        const pf = activePlannedFitbit[i];
        if (MAIN.includes(pf.countAs) && rem[pf.countAs] > 0) rem[pf.countAs] -= 1;
      }
    }

    const order = ti >= 0
      ? [...Array.from({ length: 7 - ti }, (_, k) => ti + k), ...Array.from({ length: ti }, (_, k) => k)]
      : [0, 1, 2, 3, 4, 5, 6];
    let hasStressConflict = false;
    for (const i of order) {
      if (fixed[i] || activePlannedFitbit[i] || (i >= pfFromIdx && hasOwn(activePinned, i))) continue;
      const r = stored.plan[i];
      if (r && MAIN.includes(r) && rem[r] > 0) {
        if (i >= pfFromIdx && i > 0 && activePlannedFitbit[i - 1] && isLowerBodyStressSport(activePlannedFitbit[i - 1]) && (r === "d2" || r === "d3")) {
          hasStressConflict = true;
          continue;
        }
        arr[i] = r;
        rem[r] -= 1;
      }
    }

    const unplacedRem = MAIN.some((c) => (rem[c] || 0) > 0);
    if ((Object.keys(activePinned).length > 0 || Object.keys(activePlannedFitbit).length > 0) && (unplacedRem || hasStressConflict)) {
      const ranked = rankPlans(office, fixed, pfFromIdx, night, effort, exam, tail, null, planTargets, {
        pinned: activePinned,
        plannedFitbit: activePlannedFitbit,
      });
      const best = pickBestValid(ranked);
      if (best) arr = best.arr;
    }
  } else {
    arr = rankPlans(office, fixed, pfFromIdx, night, effort, exam, tail, null, planTargets, {
      pinned: activePinned,
      plannedFitbit: activePlannedFitbit,
    })[0].arr;
  }

  const bevelInput = opts.bevelDay || opts.bevel || null;
  let bevelAdjustment = null;
  if (bevelInput) {
    const today = opts.today || dkey();
    const todayIdx = keys.indexOf(today);
    const adjusted = applyBevelAdjustment({
      arr,
      keys,
      office,
      night,
      fixed,
      effort,
      exam,
      tail,
      todayIdx,
      bevel: bevelInput,
      targets: planTargets,
      pinned: activePinned,
      plannedFitbit: activePlannedFitbit,
    });
    arr = adjusted.arr;
    bevelAdjustment = adjusted.bevelAdjustment;
  }

  const capTodayIdx = ti >= 0 ? ti : (pfFromIdx === 7 ? 7 : 0);
  const capacity = weekCapacityStatus({ fixed, targets: planTargets, pinned: activePinned, plannedFitbit: activePlannedFitbit }, planTargets, capTodayIdx, activePlannedFitbit);

  return {
    keys,
    office,
    night,
    fixed,
    arr,
    fit,
    effort,
    fromFitbit,
    extraDone,
    planTargets,
    fitLinks,
    workoutLinks,
    exam,
    tail,
    bevelAdjustment,
    targets,
    defaultTargets,
    totalTarget,
    doneCount,
    remainingTargets,
    pinned: activePinned,
    plannedFitbit,
    activePlannedFitbit,
    capacity,
  };
}

export const buildWeekState = weekState;

/**
 * Actualiza la mezcla semanal de sesiones dentro de `weekPlan` (sin tocar días ya completados)
 * y recalcula el plan desde hoy en adelante, respetando fijaciones y deportes planeados.
 */
export function applyWeekTargets(weekPlan, mk, nextTargets, { applyFuture = false, log = {}, workouts = [], calBusy = null, workoutLinks = {}, today = dkey() } = {}) {
  const normalized = normalizeWeekTargets(nextTargets);
  const cur = weekState(weekPlan, log, mk, workouts, calBusy, { targets: normalized, workoutLinks, today });
  const todayIdx = cur.keys.indexOf(today);
  const fromIdx = todayIdx >= 0 ? todayIdx : 0;
  const ranked = rankPlans(cur.office, cur.fixed, fromIdx, cur.night, cur.effort, cur.exam, cur.tail, null, subtractTargetCounts(normalized, countMainCodes(cur.extraDone || {})), {
    pinned: cur.pinned,
    plannedFitbit: cur.activePlannedFitbit,
  });
  const best = pickBestValid(ranked);
  const nextPlan = best ? best.arr : cur.arr;
  const base = { ...(weekPlan || {}) };
  base[mk] = stripEmptyFlexMeta({
    office: cur.office,
    plan: nextPlan,
    night: cur.night,
    targets: normalized,
    ...(cur.pinned && Object.keys(cur.pinned).length ? { pinned: cur.pinned } : {}),
    ...(cur.plannedFitbit && Object.keys(cur.plannedFitbit).length ? { plannedFitbit: cur.plannedFitbit } : {}),
  });
  if (applyFuture) {
    base.defaultTargets = normalized;
    base.program = WEEK_PLAN_PROGRAM;
  }
  return pruneWeekPlan(base, 8);
}

export function useWeekPlan(log, opts = {}) {
  const [weekPlan, setWeekPlan] = usePersisted("weekPlan", {});
  const [workouts] = usePersisted("workouts", []); // de Fitbit; solo lectura
  const [calBusy] = usePersisted("calBusy", null); // de Google Calendar; solo lectura
  const [localWorkoutLinks, setLocalWorkoutLinks] = usePersisted("workoutLinks", {});
  const workoutLinks = opts && opts.workoutLinks !== undefined ? opts.workoutLinks : localWorkoutLinks;
  const setWorkoutLinks = (opts && opts.setWorkoutLinks) || setLocalWorkoutLinks;
  const today = dkey();
  const mk = dkey(mondayOf(new Date()));
  const todayIdx = dayDiff(today, mk);
  const bevel = opts && typeof opts === "object" ? (opts.bevelDay || opts.bevel || (opts.recovery ? opts : null)) : null;
  const ws = useMemo(
    () => weekState(weekPlan, log, mk, workouts, calBusy, bevel ? { bevel, workoutLinks, today } : { workoutLinks, today }),
    [weekPlan, log, mk, workouts, calBusy, workoutLinks, bevel, today],
  );

  const save = (all, office, plan, night, overrides = null) => {
    const base = { ...(all || {}) };
    const prevEntry = base[mk];
    const nextTargets = overrides && overrides.targets !== undefined ? overrides.targets : prevEntry?.targets;
    const nextPinned = overrides && overrides.pinned !== undefined ? overrides.pinned : prevEntry?.pinned;
    const nextPf = overrides && overrides.plannedFitbit !== undefined ? overrides.plannedFitbit : prevEntry?.plannedFitbit;
    const entry = { office, plan, night };
    if (nextTargets) entry.targets = normalizeWeekTargets(nextTargets);
    if (nextPinned && Object.keys(nextPinned).length) entry.pinned = normalizePinned(nextPinned);
    if (nextPf && Object.keys(nextPf).length) entry.plannedFitbit = normalizePlannedFitbitMap(nextPf);
    base[mk] = stripEmptyFlexMeta(entry);
    return pruneWeekPlan(base, 8);
  };
  // Reacomodar: recoloca lo pendiente no fijado de hoy en adelante y, en cada toque, pasa a la siguiente mejor opción.
  const shuffle = () => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const ranked = rankPlans(cur.office, cur.fixed, todayIdx, cur.night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
      pinned: cur.pinned,
      plannedFitbit: cur.activePlannedFitbit,
    });
    const ok = ranked.filter((p) => p.score < 1000);
    const pool = (ok.length ? ok : ranked).slice(0, 6);
    const idx = pool.findIndex((p) => p.arr.join() === cur.arr.join());
    return save(all, cur.office, pool[(idx + 1) % pool.length].arr, cur.night);
  });
  const toggleOffice = (i) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const office = cur.office.map((v, k) => (k === i ? !v : v));
    const ranked = rankPlans(office, cur.fixed, todayIdx, cur.night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
      pinned: cur.pinned,
      plannedFitbit: cur.activePlannedFitbit,
    });
    return save(all, office, ranked[0].arr, cur.night);
  });
  const toggleNight = (i) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const night = cur.night.map((v, k) => (k === i ? !v : v));
    const ranked = rankPlans(cur.office, cur.fixed, todayIdx, night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
      pinned: cur.pinned,
      plannedFitbit: cur.activePlannedFitbit,
    });
    return save(all, cur.office, ranked[0].arr, night);
  });
  const assignDay = (dayIdx, routineId) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const prevEntry = (all && all[mk]) || { office: cur.office, night: cur.night, plan: cur.arr };
    const updated = assignDaySession(
      { ...prevEntry, office: cur.office, night: cur.night, targets: cur.targets },
      dayIdx,
      routineId,
      cur.arr,
      cur.fixed,
    );
    const nextPinned = updated.pinned || {};
    const nextPf = activePlannedFitbitForWeek(updated.plannedFitbit, todayIdx, cur.fixed);
    const cand = Array.isArray(updated.plan) ? updated.plan.slice() : cur.arr.slice();
    const candCounts = countMainCodes(cand);
    for (let i = todayIdx; i < 7; i++) {
      const pf = nextPf[i];
      if (pf && !cand[i] && MAIN.includes(pf.countAs)) candCounts[pf.countAs] += 1;
    }
    const missingAfter = MAIN.some((c) => candCounts[c] < ((cur.planTargets || cur.targets)[c] || 0));
    const hasConflict = cand.some((r, idx) => {
      if (!r) return false;
      if (idx > 0 && r === "d3" && cand[idx - 1] === "d2") return true;
      if (idx > 0 && nextPf[idx - 1] && isLowerBodyStressSport(nextPf[idx - 1]) && (r === "d2" || r === "d3")) return true;
      return false;
    });
    let finalPlan = cand;
    if (missingAfter || hasConflict) {
      const ranked = rankPlans(cur.office, cur.fixed, todayIdx, cur.night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
        pinned: nextPinned,
        plannedFitbit: nextPf,
      });
      const best = pickBestValid(ranked);
      if (best) finalPlan = best.arr;
    }
    return save(all, cur.office, finalPlan, cur.night, {
      targets: updated.targets,
      pinned: updated.pinned || {},
      plannedFitbit: updated.plannedFitbit || {},
    });
  });
  const swapDays = (fromIdx, toIdx) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const prevEntry = (all && all[mk]) || { office: cur.office, night: cur.night, plan: cur.arr };
    const updated = swapWeekDays(
      { ...prevEntry, office: cur.office, night: cur.night, targets: cur.targets },
      fromIdx,
      toIdx,
      cur.arr,
      cur.fixed,
    );
    return save(all, cur.office, updated.plan || cur.arr, cur.night, {
      targets: updated.targets,
      pinned: updated.pinned || {},
      plannedFitbit: updated.plannedFitbit || {},
    });
  });
  const setPlannedFitbit = (dayIdx, entryOrNull) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const prevEntry = (all && all[mk]) || { office: cur.office, night: cur.night, plan: cur.arr };
    const updated = setPlannedFitbitDay(
      { ...prevEntry, office: cur.office, night: cur.night, targets: cur.targets },
      dayIdx,
      entryOrNull,
    );
    const nextPf = activePlannedFitbitForWeek(updated.plannedFitbit, todayIdx, cur.fixed);
    const ranked = rankPlans(cur.office, cur.fixed, todayIdx, cur.night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
      pinned: updated.pinned || {},
      plannedFitbit: nextPf,
    });
    const best = pickBestValid(ranked);
    return save(all, cur.office, best ? best.arr : (updated.plan || cur.arr), cur.night, {
      targets: updated.targets,
      pinned: updated.pinned || {},
      plannedFitbit: updated.plannedFitbit || {},
    });
  });
  const clearPin = (dayIdx, clearOpts = false) => setWeekPlan((all) => {
    const cur = weekState(all, log, mk, workouts, calBusy, { workoutLinks, today });
    const prevEntry = (all && all[mk]) || { office: cur.office, night: cur.night, plan: cur.arr };
    const updated = clearDayPin(
      { ...prevEntry, office: cur.office, night: cur.night, targets: cur.targets },
      dayIdx,
      clearOpts,
    );
    const nextPf = activePlannedFitbitForWeek(updated.plannedFitbit, todayIdx, cur.fixed);
    const ranked = rankPlans(cur.office, cur.fixed, todayIdx, cur.night, cur.effort, cur.exam, cur.tail, null, cur.planTargets || cur.targets, {
      pinned: updated.pinned || {},
      plannedFitbit: nextPf,
    });
    const best = pickBestValid(ranked);
    return save(all, cur.office, best ? best.arr : cur.arr, cur.night, {
      targets: updated.targets,
      pinned: updated.pinned || {},
      plannedFitbit: updated.plannedFitbit || {},
    });
  });
  const setTargets = (nextTargets, { applyFuture = false } = {}) => setWeekPlan((all) => (
    applyWeekTargets(all, mk, nextTargets, { applyFuture, log, workouts, calBusy, workoutLinks, today })
  ));
  const setWorkoutLink = (workoutId, value) => {
    if (!workoutId || typeof workoutId !== "string") return;
    setWorkoutLinks((all) => {
      const next = { ...(all && typeof all === "object" && !Array.isArray(all) ? all : {}) };
      if (!value || value === "auto") {
        delete next[workoutId];
      } else if (WORKOUT_LINK_VALUES.includes(value)) {
        next[workoutId] = value;
      }
      return pruneWorkoutLinks(next, today);
    });
  };
  const dayInfo = (w, m, dateKey) => {
    const i = dayDiff(dateKey, m);
    const rid = w.arr[i] || null;
    const pf = (w.activePlannedFitbit && w.activePlannedFitbit[i]) || null;
    const isPinned = Boolean(w.pinned && hasOwn(w.pinned, i));
    const evening = !!(rid || pf) && isEvening(w.office, w.night, i);
    const base = {
      date: dateKey,
      office: !!w.office[i],
      night: !!w.night[i],
      rid,
      pinned: isPinned,
      plannedFitbit: pf,
      evening,
      wake: (rid || pf) && !evening ? "6:30" : "7:00",
      exam: !!(w.exam && w.exam[i]),
    };
    if (dateKey === today && w.bevelAdjustment) base.bevelAdjustment = w.bevelAdjustment;
    return base;
  };
  const info = (dateKey) => {
    const m = dkey(mondayOf(fromKey(dateKey)));
    return dayInfo(m === mk ? ws : weekState(weekPlan, log, m, workouts, calBusy, { workoutLinks, today }), m, dateKey);
  };
  // Próximos 14 días (para Google Calendar), calculando cada semana una sola vez.
  const upcoming = useMemo(() => {
    const cache = { [mk]: ws };
    return Array.from({ length: 14 }, (_, n) => {
      const k = dkey(addDays(fromKey(today), n));
      const m = dkey(mondayOf(fromKey(k)));
      if (!cache[m]) cache[m] = weekState(weekPlan, log, m, workouts, calBusy, { workoutLinks, today });
      return dayInfo(cache[m], m, k);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, today, weekPlan, log, workouts, calBusy, workoutLinks]);
  const nextRid = ws.arr.slice(todayIdx).find((r, k) => r && !ws.fixed[todayIdx + k]) || null;
  const capacity = weekCapacityStatus(ws, ws.targets, todayIdx, ws.activePlannedFitbit);
  const late = capacity.late;
  return {
    ...ws,
    todayIdx,
    shuffle,
    toggleOffice,
    toggleNight,
    assignDay,
    swapDays,
    setPlannedFitbit,
    clearPin,
    setTargets,
    setWorkoutLink,
    info,
    nextRid,
    capacity,
    late,
    upcoming,
  };
}

export function computeStreak(log, setLog = null) {
  const daySet = new Set(Object.keys(log || {}));
  for (const k of Object.keys(setLog || {})) {
    if (hasFreeWorkout(setLog, k)) daySet.add(k);
  }
  const keys = [...daySet].sort().reverse();
  if (!keys.length) return 0;
  if (dayDiff(dkey(), keys[0]) > 3) return 0;
  let n = 1;
  for (let i = 1; i < keys.length; i++) {
    if (dayDiff(keys[i - 1], keys[i]) <= 3) n++;
    else break;
  }
  return n;
}
