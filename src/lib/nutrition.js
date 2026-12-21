// Lógica pura de nutrición por porciones, metas y tendencia de peso (0 React, 0 JSX, 0 DOM).
import { dkey, fromKey, addDays, dayDiff, pruneDays, DAYS, fmtShort } from "./dates.js";
import { FOODS, FOOD_GROUPS, DEFAULT_FAVORITE_IDS } from "../data/foods.js";

export const MEALS_RETENTION_DAYS = 120;
export const DEFAULT_PROTEIN_TARGET = 140;
export const DEFAULT_KCAL_TARGET = 2300;
export const PORTION_STEP = 0.5;
export const MIN_PORTION = 0.5;
export const MAX_PORTION = 20;

const VALID_GROUP_IDS = new Set(FOOD_GROUPS.map((g) => g.id));

function normalizeDateKey(ref = new Date()) {
  if (typeof ref === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ref)) return ref;
  if (ref instanceof Date && !Number.isNaN(ref.getTime())) return dkey(ref);
  return dkey(new Date());
}

function stripAccents(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function toPositiveNumber(val) {
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function roundTo(val, step) {
  return Math.round(val / step) * step;
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

/**
 * Redondea una cantidad de porciones a pasos de ½ (mín. 0.5, máx. 20).
 */
export function normalizePortion(n) {
  const raw = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(raw)) return 1;
  const snapped = Math.round(raw / PORTION_STEP) * PORTION_STEP;
  return Math.max(MIN_PORTION, Math.min(MAX_PORTION, snapped));
}

/**
 * Formatea porciones con fracción legible: ½, 1, 1½, 2, 2½…
 */
export function formatPortion(n) {
  const p = normalizePortion(n);
  const whole = Math.floor(p);
  const hasHalf = Math.abs(p - whole - 0.5) < 1e-6;
  if (whole === 0 && hasHalf) return "½";
  if (hasHalf) return `${whole}½`;
  return String(whole);
}

/**
 * Deduplica y ordena cronológicamente los reportes semanales de `health` con `weightKg` válido.
 */
function validWeightWeeks(health) {
  if (!Array.isArray(health)) return [];
  const byWeek = new Map();
  for (const w of health) {
    if (!w || typeof w !== "object" || typeof w.weekStart !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(w.weekStart)) {
      continue;
    }
    if (w.hidden) {
      byWeek.delete(w.weekStart);
      continue;
    }
    const weight = toPositiveNumber(w.weightKg);
    if (weight != null) {
      byWeek.set(w.weekStart, { weekStart: w.weekStart, weightKg: weight });
    }
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/**
 * Devuelve el peso más reciente en los reportes semanales de `health` (`{ weightKg, weekStart } | null`).
 */
export function latestWeightFromHealth(health) {
  const list = validWeightWeeks(health);
  return list.length ? list[list.length - 1] : null;
}

/**
 * Limpia las metas manuales de nutrición (`proteinG`, `kcal`).
 */
export function normalizeNutritionPrefs(prefs) {
  const src = prefs && typeof prefs === "object" ? prefs : {};
  const proteinG = toPositiveNumber(src.proteinG);
  const kcal = toPositiveNumber(src.kcal);
  return {
    proteinG: proteinG != null ? Math.round(proteinG) : null,
    kcal: kcal != null ? Math.round(kcal) : null,
  };
}

/**
 * Calcula las metas diarias de proteína y calorías.
 * Si hay metas manuales en `prefs`, ganan sobre las automáticas.
 * Si no hay peso, usa 140 g y 2300 kcal.
 */
export function nutritionTargets({ weightKg = null, prefs = null, health = null } = {}) {
  const normPrefs = normalizeNutritionPrefs(prefs);
  const directWeight = toPositiveNumber(weightKg);
  const healthWeight = directWeight == null ? latestWeightFromHealth(health) : null;
  const resolvedWeight = directWeight != null ? directWeight : (healthWeight ? healthWeight.weightKg : null);
  const weightWeekStart = directWeight != null ? null : (healthWeight ? healthWeight.weekStart : null);

  const autoProteinG = resolvedWeight != null
    ? roundTo(2.1 * resolvedWeight, 5)
    : DEFAULT_PROTEIN_TARGET;
  const autoKcal = resolvedWeight != null
    ? roundTo(35 * resolvedWeight, 50)
    : DEFAULT_KCAL_TARGET;
  const autoSource = resolvedWeight != null ? "weight" : "default";

  const proteinG = normPrefs.proteinG != null ? normPrefs.proteinG : autoProteinG;
  const kcal = normPrefs.kcal != null ? normPrefs.kcal : autoKcal;
  const proteinSource = normPrefs.proteinG != null ? "manual" : autoSource;
  const kcalSource = normPrefs.kcal != null ? "manual" : autoSource;

  return {
    proteinG,
    kcal,
    autoProteinG,
    autoKcal,
    autoSource,
    weightKg: resolvedWeight != null ? round1(resolvedWeight) : null,
    weightWeekStart,
    proteinSource,
    kcalSource,
    isCustom: normPrefs.proteinG != null || normPrefs.kcal != null,
  };
}

/**
 * Crea un registro congelado de comida (copia kcal y proteína al momento de anotar).
 */
export function createMealEntry(food, n = 1, { at = Date.now(), id = null } = {}) {
  const portions = normalizePortion(n);
  const baseKcal = Number(food?.kcal) || 0;
  const baseProtein = Number(food?.protein) || 0;
  const ts = typeof at === "number" && Number.isFinite(at) ? at : Date.now();
  const entryId = id || `m_${ts.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    id: entryId,
    food: String(food?.id || "custom"),
    name: String(food?.name || "Comida").trim() || "Comida",
    n: portions,
    kcal: Math.round(baseKcal * portions),
    protein: Math.round(baseProtein * portions),
    at: ts,
  };
}

/**
 * Agrega un registro a una fecha sin mutar `meals` y recorta a 120 días.
 */
export function addMealEntry(meals, dateKey, entry, { maxDays = MEALS_RETENTION_DAYS } = {}) {
  const safe = meals && typeof meals === "object" ? meals : {};
  const key = normalizeDateKey(dateKey);
  if (!entry || typeof entry !== "object") return safe;
  const list = Array.isArray(safe[key]) ? safe[key] : [];
  return pruneDays({ ...safe, [key]: [...list, entry] }, maxDays);
}

/**
 * Quita un registro por `id` sin mutar `meals`; si el día queda vacío, elimina la clave.
 */
export function removeMealEntry(meals, dateKey, entryId) {
  const safe = meals && typeof meals === "object" ? meals : {};
  const key = normalizeDateKey(dateKey);
  const list = Array.isArray(safe[key]) ? safe[key] : null;
  if (!list) return safe;
  const nextList = list.filter((item) => item && item.id !== entryId);
  if (nextList.length === 0) {
    const next = { ...safe };
    delete next[key];
    return next;
  }
  return { ...safe, [key]: nextList };
}

/**
 * Totales del día leyendo exclusivamente la copia guardada en cada registro.
 */
export function dayTotals(meals, date) {
  const safe = meals && typeof meals === "object" ? meals : {};
  const key = normalizeDateKey(date);
  const items = Array.isArray(safe[key]) ? safe[key].filter((it) => it && typeof it === "object") : [];
  let kcal = 0;
  let protein = 0;
  for (const it of items) {
    kcal += Number(it.kcal) || 0;
    protein += Number(it.protein) || 0;
  }
  return {
    kcal: Math.round(kcal),
    protein: Math.round(protein),
    items,
  };
}

function summarizeDays(dayList) {
  const loggedList = dayList.filter((d) => d.logged);
  const loggedDays = loggedList.length;
  if (loggedDays === 0) {
    return { loggedDays: 0, avgKcal: null, avgProtein: null };
  }
  const sumKcal = loggedList.reduce((acc, d) => acc + (d.kcal || 0), 0);
  const sumProtein = loggedList.reduce((acc, d) => acc + (d.protein || 0), 0);
  return {
    loggedDays,
    avgKcal: Math.round(sumKcal / loggedDays),
    avgProtein: Math.round(sumProtein / loggedDays),
  };
}

/**
 * Resumen por día y promedio semanal contando solo los días con registro.
 */
export function weekSummary(meals, { today = dkey(), weeks = 1 } = {}) {
  const todayKey = normalizeDateKey(today);
  const todayDate = fromKey(todayKey);
  const numWeeks = Math.max(1, Math.trunc(Number(weeks)) || 1);
  const totalDays = numWeeks * 7;

  const days = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const dt = addDays(todayDate, -i);
    const date = dkey(dt);
    const tot = dayTotals(meals, date);
    const logged = tot.items.length > 0;
    days.push({
      date,
      label: DAYS[(dt.getDay() + 6) % 7],
      shortDate: fmtShort(date),
      kcal: logged ? tot.kcal : null,
      protein: logged ? tot.protein : null,
      count: tot.items.length,
      logged,
      isToday: date === todayKey,
    });
  }

  const weekly = [];
  for (let w = 0; w < numWeeks; w++) {
    const slice = days.slice(w * 7, (w + 1) * 7);
    const stats = summarizeDays(slice);
    weekly.push({
      startDate: slice[0].date,
      endDate: slice[slice.length - 1].date,
      days: slice,
      ...stats,
    });
  }

  const overall = summarizeDays(days);
  return {
    today: todayKey,
    weeks: numWeeks,
    days,
    weekly,
    ...overall,
  };
}

/**
 * Serie semanal de peso desde `health` (últimas N semanas) y cambios en kg.
 */
export function weightTrend(health, weeks = 8) {
  const count = Math.max(1, Math.trunc(Number(weeks)) || 8);
  const all = validWeightWeeks(health);
  const recent = all.slice(-count);
  const series = recent.map((w) => ({
    weekStart: w.weekStart,
    label: fmtShort(w.weekStart),
    weightKg: round1(w.weightKg),
  }));

  if (series.length === 0) {
    return {
      series,
      latestKg: null,
      latestWeekStart: null,
      firstKg: null,
      changeKg: null,
      change4wKg: null,
      weeksCount: 0,
    };
  }

  const latest = series[series.length - 1];
  const first = series[0];
  const changeKg = series.length >= 2 ? round1(latest.weightKg - first.weightKg) : null;

  let change4wKg = null;
  if (series.length >= 2) {
    let ref = null;
    let bestDist = Infinity;
    for (let i = 0; i < series.length - 1; i++) {
      const diffDays = dayDiff(latest.weekStart, series[i].weekStart);
      if (diffDays >= 14 && diffDays <= 42) {
        const dist = Math.abs(diffDays - 28);
        if (dist < bestDist) {
          bestDist = dist;
          ref = series[i];
        }
      }
    }
    if (!ref) {
      ref = series[Math.max(0, series.length - 4)];
    }
    if (ref) {
      change4wKg = round1(latest.weightKg - ref.weightKg);
    }
  }

  return {
    series,
    latestKg: latest.weightKg,
    latestWeekStart: latest.weekStart,
    firstKg: first.weightKg,
    changeKg,
    change4wKg,
    weeksCount: series.length,
  };
}

/**
 * Lectura simple de tendencia de peso combinada con proteína promedio.
 */
export function weightReading({ trend, avgProtein = null, proteinTarget = null, loggedDays = 0 } = {}) {
  if (!trend || trend.weeksCount < 2 || trend.change4wKg == null) {
    return {
      status: "insufficient",
      tone: "muted",
      title: "Faltan datos de peso",
      text: "Necesitas al menos 2 semanas con peso en Google Health para ver la tendencia.",
    };
  }

  if (trend.change4wKg > 0.5) {
    return {
      status: "gain",
      tone: "warn",
      title: "Subiendo de peso",
      text: "Subiste más de 0,5 kg en 4 semanas. Prueba bajar unas 200 kcal al día.",
    };
  }

  if (trend.change4wKg < -0.5) {
    return {
      status: "loss",
      tone: "cool",
      title: "Bajando de peso",
      text: "Bajaste más de 0,5 kg en 4 semanas. Prueba subir unas 200 kcal al día.",
    };
  }

  const hasMeals = loggedDays > 0 && avgProtein != null;
  const onTarget = hasMeals && proteinTarget > 0 && avgProtein >= proteinTarget * 0.9;
  if (onTarget) {
    return {
      status: "recomp",
      tone: "good",
      title: "En recomposición",
      text: "Peso estable (±0,5 kg) con proteína en meta. Sigue así.",
    };
  }

  if (hasMeals) {
    return {
      status: "stable_low_protein",
      tone: "accent",
      title: "Peso estable · sube proteína",
      text: "Tu peso está estable (±0,5 kg), pero la proteína promedio queda bajo tu meta.",
    };
  }

  return {
    status: "stable_no_meals",
    tone: "plain",
    title: "Peso estable",
    text: "Tu peso se mantiene estable (±0,5 kg). Anota tus comidas para cruzar con tu proteína.",
  };
}

/**
 * Une la tabla base de alimentos con los alimentos propios guardados por el usuario.
 */
export function buildFoodCatalog(customFoods = []) {
  const seen = new Set(FOODS.map((f) => f.id));
  const custom = [];
  for (const item of Array.isArray(customFoods) ? customFoods : []) {
    if (!item || typeof item !== "object" || !item.id || !item.name || seen.has(item.id)) continue;
    seen.add(item.id);
    custom.push({
      id: String(item.id),
      name: String(item.name).trim(),
      group: VALID_GROUP_IDS.has(item.group) ? item.group : "plato",
      portion: String(item.portion || "1 porción").trim() || "1 porción",
      kcal: Math.max(0, Math.round(Number(item.kcal) || 0)),
      protein: Math.max(0, Math.round(Number(item.protein) || 0)),
      emoji: item.emoji || "🍴",
      custom: true,
    });
  }
  return [...custom, ...FOODS];
}

/**
 * Devuelve hasta `limit` alimentos favoritos según historial (desempate por fecha más reciente).
 * Si no hay historial suficiente, completa con los 8 iniciales.
 */
export function getFavoriteFoods(meals, catalog = FOODS, { limit = 8, excludeIds = ["creatina"] } = {}) {
  const excluded = new Set(excludeIds || []);
  const byId = new Map();
  for (const f of Array.isArray(catalog) ? catalog : []) {
    if (f && f.id && !excluded.has(f.id)) byId.set(f.id, f);
  }

  const stats = new Map();
  if (meals && typeof meals === "object") {
    for (const list of Object.values(meals)) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        if (!entry || !entry.food || !byId.has(entry.food)) continue;
        const prev = stats.get(entry.food) || { count: 0, lastAt: 0 };
        stats.set(entry.food, {
          count: prev.count + 1,
          lastAt: Math.max(prev.lastAt, Number(entry.at) || 0),
        });
      }
    }
  }

  const ranked = [...stats.entries()]
    .sort((a, b) => (b[1].count - a[1].count) || (b[1].lastAt - a[1].lastAt))
    .map(([id]) => byId.get(id));

  const picked = [];
  const used = new Set();
  for (const item of ranked) {
    if (picked.length >= limit) break;
    if (item && !used.has(item.id)) {
      used.add(item.id);
      picked.push(item);
    }
  }
  for (const defId of DEFAULT_FAVORITE_IDS) {
    if (picked.length >= limit) break;
    const item = byId.get(defId);
    if (item && !used.has(item.id)) {
      used.add(item.id);
      picked.push(item);
    }
  }
  return picked;
}

/**
 * Filtra alimentos por búsqueda sin acentos (nombre o porción) y por grupo.
 */
export function filterFoods(catalog = FOODS, { query = "", group = "all" } = {}) {
  const q = stripAccents(query);
  const g = group && group !== "all" ? group : null;
  return (Array.isArray(catalog) ? catalog : []).filter((item) => {
    if (!item || typeof item !== "object") return false;
    if (g && item.group !== g) return false;
    if (!q) return true;
    const hay = `${stripAccents(item.name)} ${stripAccents(item.portion)}`;
    return hay.includes(q);
  });
}

/**
 * Valida y crea un alimento propio para guardar en `customFoods`.
 */
export function createCustomFood(
  customFoods,
  { name, portion, kcal, protein, group = "plato", emoji = "🍴" } = {},
  { now = Date.now() } = {},
) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return { error: "Escribe el nombre del alimento.", field: "name" };

  const cleanPortion = String(portion || "").trim();
  if (!cleanPortion) return { error: "Indica la porción (ej. 1 plato o 1 taza).", field: "portion" };

  const rawKcal = String(kcal ?? "").trim();
  const numKcal = rawKcal === "" ? NaN : Number(rawKcal.replace(",", "."));
  if (!Number.isFinite(numKcal) || numKcal < 0 || numKcal > 5000) {
    return { error: "Ingresa calorías entre 0 y 5000.", field: "kcal" };
  }

  const rawProt = String(protein ?? "").trim();
  const numProt = rawProt === "" ? NaN : Number(rawProt.replace(",", "."));
  if (!Number.isFinite(numProt) || numProt < 0 || numProt > 300) {
    return { error: "Ingresa proteína entre 0 y 300 g.", field: "protein" };
  }

  const ts = typeof now === "number" && Number.isFinite(now) ? now : Date.now();
  const food = {
    id: `cf_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName.slice(0, 60),
    group: VALID_GROUP_IDS.has(group) ? group : "plato",
    portion: cleanPortion.slice(0, 60),
    kcal: Math.round(numKcal),
    protein: Math.round(numProt),
    emoji: emoji || "🍴",
    custom: true,
  };
  const base = Array.isArray(customFoods) ? customFoods : [];
  return { food, list: [food, ...base] };
}
