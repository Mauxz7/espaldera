// Herramientas de comidas: consultar, anotar, corregir y borrar. Solo existen en el Worker.
import {
  MealInputError,
  buildAiMeal,
  findAiMeal,
  findDuplicate,
  isAiMeal,
  macroWarning,
  mergeAiMeals,
  parseMealDate,
  putAiMeal,
} from "../src/lib/aiMeals.js";
import { dayTotals, nutritionTargets } from "../src/lib/nutrition.js";
import { dkey, fromKey, addDays } from "../src/lib/dates.js";

export const MEAL_RULES = [
  "Registro de comidas: cuando el usuario mande una foto o describa lo que comió, identifica cada alimento, estima su porción y calcula kcal, proteína, carbohidratos y grasa. Esta es la única excepción a no estimar cifras.",
  "Si algo cambia mucho el total y no se ve (aceite, salsas, tamaño), haz como máximo una pregunta corta; si no, usa una porción típica de Costa Rica y di qué supusiste.",
  "Llama a log_meal una sola vez por comida y confirma en una línea lo guardado y cuánta proteína y kcal faltan hoy. Aclara que es una estimación.",
  "Para corregir usa update_meal con el id; no anotes la comida otra vez. No digas que quedó guardada si la herramienta devolvió un error.",
].join("\n");

const WRITE = Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
const DESTRUCTIVE = Object.freeze({ ...WRITE, destructiveHint: true, idempotentHint: true });
const READ = Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });

const ITEMS_SCHEMA = {
  type: "array",
  minItems: 1,
  maxItems: 20,
  description: "Un elemento por alimento, con los valores de la porción que se comió (no por 100 g).",
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "Alimento, por ejemplo «Arroz blanco»." },
      portion: { type: "string", description: "Porción estimada, por ejemplo «1 taza» o «150 g»." },
      kcal: { type: "number", description: "Calorías de la porción." },
      protein: { type: "number", description: "Proteína en gramos." },
      carbs: { type: "number", description: "Carbohidratos en gramos." },
      fat: { type: "number", description: "Grasa en gramos." },
    },
    required: ["name", "kcal", "protein"],
    additionalProperties: false,
  },
};
const DATE_SCHEMA = { type: "string", description: "Fecha YYYY-MM-DD (por defecto hoy en Costa Rica; hasta 7 días atrás)." };
const NAME_SCHEMA = { type: "string", description: "Nombre corto de la comida, por ejemplo «Casado con pollo»." };

function pick(args, allowed) {
  const src = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  for (const k of Object.keys(src)) if (!allowed.includes(k)) throw new MealInputError(`Parámetro no reconocido: "${k}".`);
  return src;
}

const newId = (now) => {
  const rand = [...globalThis.crypto.getRandomValues(new Uint8Array(5))].map((b) => b.toString(36).padStart(2, "0")).join("");
  return `g_${now.toString(36)}_${rand}`;
};

const view = (m) => ({
  id: m.id,
  name: m.name,
  kcal: m.kcal,
  protein: m.protein,
  carbs: m.carbs ?? null,
  fat: m.fat ?? null,
  ...(m.items ? { items: m.items } : {}),
  editable: isAiMeal(m),
});

/**
 * @param {{ loadState: Function, store: object, canWrite: boolean, today: () => string, now?: () => number }} deps
 */
export function createMealTools({ loadState, store, canWrite, today, now = Date.now }) {
  function daySummary(state, doc, date) {
    const totals = dayTotals(mergeAiMeals(state.meals, doc, state.mealsHidden), date);
    const targets = nutritionTargets({ health: state.health, prefs: state.nutritionPrefs });
    return {
      date,
      totals: { kcal: totals.kcal, protein: totals.protein },
      targets: { kcal: targets.kcal, protein: targets.proteinG },
      remaining: { kcal: Math.max(0, targets.kcal - totals.kcal), protein: Math.max(0, targets.proteinG - totals.protein) },
      meals: totals.items.map(view),
    };
  }

  // La comida ya quedó guardada: si falla el resumen, no se reporta como error para que no la repita.
  async function summaryAfterWrite(doc, date) {
    try {
      const { meals, ...rest } = daySummary(await loadState({ refresh: true }), doc, date);
      return { ...rest, mealsCount: meals.length };
    } catch {
      return null;
    }
  }

  function assertWrite() {
    if (!canWrite) {
      throw new Error("Esta conexión es de solo lectura. Desconecta y vuelve a conectar Shift en Gemini para autorizar el registro de comidas. No se guardó nada.");
    }
  }

  return [
    {
      name: "get_meals",
      description: "Comidas anotadas en Shift (a mano y por Gemini) con totales, metas y lo que falta del día. Úsala para saber qué comió o para encontrar el id de una comida.",
      annotations: READ,
      inputSchema: {
        type: "object",
        properties: {
          date: { type: "string", description: "Último día a consultar, YYYY-MM-DD (por defecto hoy)." },
          days: { type: "integer", minimum: 1, maximum: 14, description: "Cuántos días incluir hacia atrás (por defecto 1)." },
        },
        additionalProperties: false,
      },
      async handler(raw) {
        const args = pick(raw, ["date", "days"]);
        const days = args.days ?? 1;
        if (!Number.isInteger(days) || days < 1 || days > 14) throw new MealInputError('"days" debe ser un entero entre 1 y 14.');
        const end = args.date ?? today();
        if (typeof end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(end) || dkey(fromKey(end)) !== end) {
          throw new MealInputError('"date" debe tener formato YYYY-MM-DD.');
        }
        const [state, doc] = await Promise.all([loadState({ refresh: true }), store.read()]);
        return { days: Array.from({ length: days }, (_, i) => daySummary(state, doc, dkey(addDays(fromKey(end), -i)))) };
      },
    },
    {
      name: "log_meal",
      description: "Anota en Shift una comida ya consumida, a partir de una foto o descripción. Envía cada alimento con su porción y macros estimados; los totales se calculan solos. Llámala una sola vez por comida.",
      annotations: WRITE,
      inputSchema: {
        type: "object",
        properties: { name: NAME_SCHEMA, items: ITEMS_SCHEMA, date: DATE_SCHEMA },
        required: ["items"],
        additionalProperties: false,
      },
      async handler(raw) {
        assertWrite();
        const args = pick(raw, ["name", "items", "date"]);
        const date = parseMealDate(args.date, today());
        const at = now();
        const meal = buildAiMeal(args, { now: at, id: newId(at) });
        const hidden = await loadState({ refresh: true }).then((s) => s.mealsHidden, () => null);
        const res = await store.mutate((doc) => {
          const dup = findDuplicate(doc, date, meal, hidden);
          if (dup) return { doc: null, result: { doc, meal: dup, duplicate: true } };
          const next = putAiMeal(doc, { date, meal });
          return { doc: next, result: { doc: next, meal, duplicate: false } };
        });
        return {
          saved: true,
          alreadyLogged: res.duplicate,
          date,
          meal: view(res.meal),
          warning: macroWarning(res.meal),
          day: await summaryAfterWrite(res.doc, date),
        };
      },
    },
    {
      name: "update_meal",
      description: "Corrige una comida que anotó Gemini (porción, alimentos, nombre o fecha). Si cambias alimentos, envía la lista completa: reemplaza la anterior.",
      annotations: DESTRUCTIVE,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "Id de la comida (de log_meal o get_meals)." }, name: NAME_SCHEMA, items: ITEMS_SCHEMA, date: DATE_SCHEMA },
        required: ["id"],
        additionalProperties: false,
      },
      async handler(raw) {
        assertWrite();
        const args = pick(raw, ["id", "name", "items", "date"]);
        if (args.name == null && args.items == null && args.date == null) throw new MealInputError("Indica qué quieres cambiar: name, items o date.");
        const newDate = args.date == null ? null : parseMealDate(args.date, today());
        const res = await store.mutate((doc) => {
          const found = findAiMeal(doc, args.id);
          if (!found) throw new MealInputError("No hay una comida de Gemini con ese id. Las que anotaste a mano se cambian en Shift.");
          const date = newDate || found.date;
          const meal = buildAiMeal(
            { name: args.name ?? found.meal.name, items: args.items ?? found.meal.items },
            { now: found.meal.at, id: found.meal.id },
          );
          const next = putAiMeal(doc, { id: args.id, date, meal });
          return { doc: next, result: { doc: next, meal, date } };
        });
        return { saved: true, date: res.date, meal: view(res.meal), warning: macroWarning(res.meal), day: await summaryAfterWrite(res.doc, res.date) };
      },
    },
    {
      name: "delete_meal",
      description: "Borra una comida que anotó Gemini. Úsala solo si el usuario lo pide.",
      annotations: DESTRUCTIVE,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "Id de la comida (de log_meal o get_meals)." } },
        required: ["id"],
        additionalProperties: false,
      },
      async handler(raw) {
        assertWrite();
        const { id } = pick(raw, ["id"]);
        const res = await store.mutate((doc) => {
          const found = findAiMeal(doc, id);
          if (!found) throw new MealInputError("No hay una comida de Gemini con ese id. Las que anotaste a mano se borran en Shift.");
          const next = putAiMeal(doc, { id });
          return { doc: next, result: { doc: next, ...found } };
        });
        return { deleted: true, date: res.date, name: res.meal.name, day: await summaryAfterWrite(res.doc, res.date) };
      },
    },
  ];
}
