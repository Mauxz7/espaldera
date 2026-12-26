// Comidas que anota Gemini por el MCP. Lógica pura compartida por la app y el Worker (0 React, 0 DOM).
//
// Viven en un archivo aparte del repo privado (`nutrition/gemini.json`), que solo escribe el MCP:
// data.json lo reescribe entero cada dispositivo y ahí se perderían. La app las une al mostrar y, si
// borras una, guarda su id en `mealsHidden` (sincronizada) para que no vuelva a aparecer.
import { dkey, fromKey, addDays, pruneDays } from "./dates.js";
import { MEALS_RETENTION_DAYS } from "./nutrition.js";

export const AI_MEALS_PATH = "nutrition/gemini.json";
export const AI_FOOD_ID = "gemini";
export const MAX_DAYS_BACK = 7;
const MAX_ITEMS = 20;
const LIMITS = Object.freeze({ kcal: 5000, protein: 300, carbs: 800, fat: 400 });
const DUPLICATE_MS = 10 * 60 * 1000;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export class MealInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "MealInputError";
  }
}

export const isAiMeal = (entry) => entry?.source === AI_FOOD_ID;

/** Fecha de hoy (YYYY-MM-DD) en Costa Rica, sin depender de la zona horaria del servidor. */
export function costaRicaToday(now = Date.now()) {
  const d = new Date(now - 6 * 3600 * 1000); // UTC−6 todo el año, sin horario de verano
  return d.toISOString().slice(0, 10);
}

/** Documento válido `{ version, days }`, tolerante a archivos vacíos o dañados. */
export function normalizeAiMeals(raw) {
  const days = {};
  for (const [date, list] of Object.entries(isObj(raw) && isObj(raw.days) ? raw.days : {})) {
    if (!DATE_RE.test(date) || !Array.isArray(list)) continue;
    const ok = list.filter((m) => isObj(m) && typeof m.id === "string" && m.id && isNum(m.kcal) && isNum(m.protein));
    if (ok.length) days[date] = ok.map((m) => ({ ...m, food: AI_FOOD_ID, source: AI_FOOD_ID, n: 1, name: String(m.name || "Comida") }));
  }
  return { version: 1, days };
}

/** Une las comidas anotadas a mano con las de Gemini, sin repetir ids ni mostrar las borradas. */
export function mergeAiMeals(meals, aiDoc, hidden) {
  const base = isObj(meals) ? meals : {};
  const off = isObj(hidden) ? hidden : {};
  const out = { ...base };
  for (const [date, list] of Object.entries(normalizeAiMeals(aiDoc).days)) {
    const own = Array.isArray(base[date]) ? base[date] : [];
    const seen = new Set(own.map((m) => m?.id));
    const extra = list.filter((m) => !off[m.id] && !seen.has(m.id));
    if (extra.length) out[date] = [...own, ...extra].sort((a, b) => (a?.at || 0) - (b?.at || 0));
  }
  return out;
}

/** Marca una comida de Gemini como borrada; olvida las marcas más viejas que el historial. */
export function hideAiMeal(hidden, id, now = Date.now()) {
  const limit = now - (MEALS_RETENTION_DAYS + MAX_DAYS_BACK + 1) * 86400000;
  const kept = Object.entries(isObj(hidden) ? hidden : {}).filter(([, at]) => isNum(at) && at >= limit);
  return { ...Object.fromEntries(kept), [id]: now };
}

// ───────────────────────── Escritura (MCP) ─────────────────────────

function cleanText(value, field, max, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new MealInputError(`Falta "${field}".`);
    return null;
  }
  if (typeof value !== "string") throw new MealInputError(`"${field}" debe ser texto.`);
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  if (required && !text) throw new MealInputError(`"${field}" no puede estar vacío.`);
  return text || null;
}

function amount(value, field, required) {
  if (value === undefined || value === null) {
    if (required) throw new MealInputError(`Falta "${field}".`);
    return null;
  }
  const max = LIMITS[field.split(".").pop()];
  if (!isNum(value) || value < 0 || value > max) throw new MealInputError(`"${field}" debe ser un número entre 0 y ${max}.`);
  return Math.round(value * 10) / 10;
}

export function parseItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS) {
    throw new MealInputError(`"items" debe tener entre 1 y ${MAX_ITEMS} alimentos.`);
  }
  return items.map((it, i) => {
    if (!isObj(it)) throw new MealInputError(`items[${i}] debe ser un objeto.`);
    const out = {
      name: cleanText(it.name, `items[${i}].name`, 60, true),
      kcal: amount(it.kcal, `items[${i}].kcal`, true),
      protein: amount(it.protein, `items[${i}].protein`, true),
    };
    const portion = cleanText(it.portion, `items[${i}].portion`, 40);
    const carbs = amount(it.carbs, `items[${i}].carbs`, false);
    const fat = amount(it.fat, `items[${i}].fat`, false);
    if (portion) out.portion = portion;
    if (carbs != null) out.carbs = carbs;
    if (fat != null) out.fat = fat;
    return out;
  });
}

/** Totales de la comida. Carbos y grasa solo se suman si vienen en todos los alimentos. */
export function sumItems(items) {
  const out = {};
  for (const k of ["kcal", "protein", "carbs", "fat"]) {
    if (items.every((it) => isNum(it[k]))) out[k] = Math.round(items.reduce((s, it) => s + it[k], 0));
    if (out[k] > LIMITS[k]) throw new MealInputError(`El total de "${k}" (${out[k]}) es demasiado alto para una comida. Revisa la estimación.`);
  }
  return out;
}

/** Aviso si las calorías no cuadran con los macros (4/4/9); no bloquea, porque es una estimación. */
export function macroWarning({ kcal, protein, carbs, fat }) {
  if (!isNum(carbs) || !isNum(fat) || kcal < 100) return null;
  const est = Math.round(protein * 4 + carbs * 4 + fat * 9);
  return Math.abs(est - kcal) / kcal > 0.3
    ? `Las calorías (${kcal}) no cuadran con los macros (≈${est} kcal). Revisa la estimación.`
    : null;
}

export function parseMealDate(date, today) {
  if (date === undefined || date === null) return today;
  if (typeof date !== "string" || !DATE_RE.test(date) || dkey(fromKey(date)) !== date) {
    throw new MealInputError('"date" debe tener formato YYYY-MM-DD.');
  }
  const oldest = dkey(addDays(fromKey(today), -MAX_DAYS_BACK));
  if (date > today || date < oldest) throw new MealInputError(`Solo se pueden anotar comidas entre ${oldest} y ${today}.`);
  return date;
}

export function buildAiMeal({ name, items }, { now = Date.now(), id }) {
  const list = parseItems(items);
  const title = cleanText(name, "name", 80) || list.map((it) => it.name).join(", ").slice(0, 80);
  return { id, food: AI_FOOD_ID, source: AI_FOOD_ID, name: title, n: 1, ...sumItems(list), items: list, at: now };
}

/** Comida igual anotada hace poco: evita duplicados si el asistente repite la llamada.
 *  Ignora las que el usuario ya borró en Shift. */
export function findDuplicate(doc, date, meal, hidden = null) {
  const key = (m) => `${m.name.toLowerCase()}|${m.kcal}|${m.protein}`;
  return (doc.days[date] || []).find((m) => !hidden?.[m.id] && key(m) === key(meal) && Math.abs(meal.at - (m.at || 0)) < DUPLICATE_MS) || null;
}

export function findAiMeal(doc, id) {
  for (const [date, list] of Object.entries(doc.days)) {
    const meal = list.find((m) => m.id === id);
    if (meal) return { date, meal };
  }
  return null;
}

/** Quita `id` (si se indica) y agrega `meal` en `date` (si se indica). Devuelve un documento nuevo. */
export function putAiMeal(doc, { id = null, date = null, meal = null }) {
  const days = {};
  for (const [d, list] of Object.entries(doc.days)) {
    const rest = id ? list.filter((m) => m.id !== id) : list;
    if (rest.length) days[d] = rest;
  }
  if (meal) days[date] = [...(days[date] || []), meal];
  return { version: 1, days: pruneDays(days, MEALS_RETENTION_DAYS) };
}
