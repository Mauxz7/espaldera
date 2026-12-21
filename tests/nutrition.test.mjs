import test from "node:test";
import assert from "node:assert/strict";

import {
  FOODS,
  FOOD_GROUPS,
  FOOD_BY_ID,
  HAND_PORTION_GUIDE,
  DEFAULT_FAVORITE_IDS,
} from "../src/data/foods.js";
import {
  MEALS_RETENTION_DAYS,
  DEFAULT_PROTEIN_TARGET,
  DEFAULT_KCAL_TARGET,
  normalizePortion,
  formatPortion,
  latestWeightFromHealth,
  nutritionTargets,
  createMealEntry,
  addMealEntry,
  removeMealEntry,
  dayTotals,
  weekSummary,
  weightTrend,
  weightReading,
  buildFoodCatalog,
  getFavoriteFoods,
  filterFoods,
  createCustomFood,
} from "../src/lib/nutrition.js";
import { dkey, addDays, fromKey } from "../src/lib/dates.js";

test("FOODS incluye 37 alimentos válidos, guía de mano y 8 favoritos iniciales", () => {
  assert.equal(FOODS.length, 37);
  assert.equal(FOOD_GROUPS.length, 8);
  const validGroups = new Set(FOOD_GROUPS.map((g) => g.id));
  const ids = new Set();
  for (const f of FOODS) {
    assert.ok(f.id && !ids.has(f.id), `id duplicado o vacío: ${f.id}`);
    ids.add(f.id);
    assert.ok(f.name && f.portion);
    assert.ok(validGroups.has(f.group), `grupo inválido en ${f.id}: ${f.group}`);
    assert.ok(Number.isFinite(f.kcal) && f.kcal >= 0);
    assert.ok(Number.isFinite(f.protein) && f.protein >= 0);
  }
  assert.equal(HAND_PORTION_GUIDE.length, 4);
  assert.equal(DEFAULT_FAVORITE_IDS.length, 8);
  for (const id of DEFAULT_FAVORITE_IDS) {
    assert.ok(FOOD_BY_ID[id], `favorito inexistente: ${id}`);
  }
  // Estimaciones rápidas y suplementos clave
  assert.equal(FOOD_BY_ID.comida_s.kcal, 400);
  assert.equal(FOOD_BY_ID.comida_m.kcal, 700);
  assert.equal(FOOD_BY_ID.comida_l.kcal, 1000);
  assert.equal(FOOD_BY_ID.snack.kcal, 200);
  assert.equal(FOOD_BY_ID.whey.protein, 24);
  assert.equal(FOOD_BY_ID.creatina.kcal, 0);
});

test("normalizePortion y formatPortion trabajan en pasos de ½", () => {
  assert.equal(normalizePortion(0.1), 0.5);
  assert.equal(normalizePortion(0.5), 0.5);
  assert.equal(normalizePortion(0.74), 0.5);
  assert.equal(normalizePortion(0.76), 1);
  assert.equal(normalizePortion(1.5), 1.5);
  assert.equal(normalizePortion(25), 20);
  assert.equal(normalizePortion(NaN), 1);

  assert.equal(formatPortion(0.5), "½");
  assert.equal(formatPortion(1), "1");
  assert.equal(formatPortion(1.5), "1½");
  assert.equal(formatPortion(2), "2");
  assert.equal(formatPortion(3.5), "3½");
});

test("nutritionTargets usa peso más reciente de health, redondea a 5 g / 50 kcal y respeta prefs", () => {
  // Sin peso ni prefs → valores por defecto
  const fallback = nutritionTargets();
  assert.equal(fallback.proteinG, DEFAULT_PROTEIN_TARGET);
  assert.equal(fallback.kcal, DEFAULT_KCAL_TARGET);
  assert.equal(fallback.autoSource, "default");
  assert.equal(fallback.weightKg, null);
  assert.equal(fallback.isCustom, false);

  // Peso directo: 70 kg -> 2.1*70=147 -> 145 g; 35*70=2450 kcal
  const direct = nutritionTargets({ weightKg: 70 });
  assert.equal(direct.proteinG, 145);
  assert.equal(direct.kcal, 2450);
  assert.equal(direct.autoSource, "weight");

  // Desde health ignorando entradas ocultas o sin peso
  const health = [
    { weekStart: "2026-10-05", weightKg: 68.0 },
    { weekStart: "2026-10-12", weightKg: 72.0 },
    { weekStart: "2026-10-19", weightKg: 75.0, hidden: true },
    { weekStart: "2026-10-26", weightKg: null },
  ];
  assert.deepEqual(latestWeightFromHealth(health), { weekStart: "2026-10-12", weightKg: 72.0 });
  // 72 * 2.1 = 151.2 -> 150 g; 72 * 35 = 2520 -> 2500 kcal
  const fromHealth = nutritionTargets({ health });
  assert.equal(fromHealth.weightKg, 72.0);
  assert.equal(fromHealth.weightWeekStart, "2026-10-12");
  assert.equal(fromHealth.proteinG, 150);
  assert.equal(fromHealth.kcal, 2500);

  // Override parcial (solo proteína manual)
  const partial = nutritionTargets({ health, prefs: { proteinG: 165 } });
  assert.equal(partial.proteinG, 165);
  assert.equal(partial.proteinSource, "manual");
  assert.equal(partial.kcal, 2500);
  assert.equal(partial.kcalSource, "weight");
  assert.equal(partial.autoProteinG, 150);
  assert.equal(partial.isCustom, true);

  // Override completo
  const manual = nutritionTargets({ health, prefs: { proteinG: 170, kcal: 2400 } });
  assert.equal(manual.proteinG, 170);
  assert.equal(manual.kcal, 2400);
  assert.equal(manual.proteinSource, "manual");
  assert.equal(manual.kcalSource, "manual");
});

test("createMealEntry congela copia de kcal y proteína; addMealEntry poda a 120 días y removeMealEntry limpia vacíos", () => {
  const mutableFood = { id: "pollo", name: "Pollo", kcal: 200, protein: 37 };
  const e1 = createMealEntry(mutableFood, 1.5, { at: 1000, id: "e1" });
  assert.deepEqual(e1, {
    id: "e1",
    food: "pollo",
    name: "Pollo",
    n: 1.5,
    kcal: 300,
    protein: 56,
    at: 1000,
  });

  // Si la tabla cambia después, el historial guardado no cambia
  mutableFood.kcal = 999;
  mutableFood.protein = 999;

  let meals = {};
  meals = addMealEntry(meals, "2026-12-20", e1);
  const e2 = createMealEntry({ id: "arroz", name: "Arroz blanco", kcal: 205, protein: 4 }, 0.5, { at: 2000, id: "e2" });
  meals = addMealEntry(meals, "2026-12-20", e2);

  const totals = dayTotals(meals, "2026-12-20");
  assert.equal(totals.kcal, 300 + 103); // Math.round(205 * 0.5) = 103
  assert.equal(totals.protein, 56 + 2);
  assert.equal(totals.items.length, 2);

  // Quitar uno y luego el otro borra la fecha
  const afterOne = removeMealEntry(meals, "2026-12-20", "e1");
  assert.equal(dayTotals(afterOne, "2026-12-20").items.length, 1);
  assert.equal(dayTotals(meals, "2026-12-20").items.length, 2); // inmutable

  const afterAll = removeMealEntry(afterOne, "2026-12-20", "e2");
  assert.equal("2026-12-20" in afterAll, false);

  // Poda a 120 días
  let many = {};
  const start = fromKey("2026-01-01");
  for (let i = 0; i < MEALS_RETENTION_DAYS + 10; i++) {
    const dk = dkey(addDays(start, i));
    many = addMealEntry(many, dk, createMealEntry(FOOD_BY_ID.huevo, 1, { id: `h_${i}` }));
  }
  assert.equal(Object.keys(many).length, MEALS_RETENTION_DAYS);
  assert.ok(!("2026-01-01" in many));
});

test("weekSummary promedia solo días con registro y marca vacíos como no registrados", () => {
  const meals = {
    "2026-12-21": [{ id: "1", food: "casado", name: "Casado", n: 1, kcal: 800, protein: 40, at: 1 }],
    "2026-12-19": [
      { id: "2", food: "pollo", name: "Pollo", n: 1, kcal: 200, protein: 37, at: 2 },
      { id: "3", food: "arroz", name: "Arroz", n: 2, kcal: 410, protein: 8, at: 3 },
    ],
    "2026-12-18": [], // arreglo vacío no cuenta como día registrado
  };

  const sum = weekSummary(meals, { today: "2026-12-21", weeks: 1 });
  assert.equal(sum.days.length, 7);
  assert.equal(sum.loggedDays, 2);
  assert.equal(sum.avgKcal, Math.round((800 + 610) / 2));
  assert.equal(sum.avgProtein, Math.round((40 + 45) / 2));

  const emptyDay = sum.days.find((d) => d.date === "2026-12-18");
  assert.equal(emptyDay.logged, false);
  assert.equal(emptyDay.kcal, null);
  assert.equal(emptyDay.protein, null);

  const twoWeeks = weekSummary(meals, { today: "2026-12-21", weeks: 2 });
  assert.equal(twoWeeks.days.length, 14);
  assert.equal(twoWeeks.weekly.length, 2);
  assert.equal(twoWeeks.weekly[0].loggedDays, 0);
  assert.equal(twoWeeks.weekly[0].avgKcal, null);
  assert.equal(twoWeeks.weekly[1].loggedDays, 2);
});

test("weightTrend y weightReading cubren recomposición, subida, bajada y datos insuficientes", () => {
  // Insuficiente (< 2 semanas)
  const one = weightTrend([{ weekStart: "2026-12-14", weightKg: 70.0 }], 8);
  assert.equal(one.weeksCount, 1);
  assert.equal(one.changeKg, null);
  assert.equal(weightReading({ trend: one, avgProtein: 150, proteinTarget: 145, loggedDays: 5 }).status, "insufficient");

  // 8 semanas estables (±0.5 kg) → recomposición si proteína >= 90% de meta
  const stableRows = [
    { weekStart: "2026-10-26", weightKg: 70.0 },
    { weekStart: "2026-11-02", weightKg: 70.1 },
    { weekStart: "2026-11-09", weightKg: 69.9 },
    { weekStart: "2026-11-16", weightKg: 70.0 },
    { weekStart: "2026-11-23", weightKg: 70.2 },
    { weekStart: "2026-11-30", weightKg: 70.1 },
    { weekStart: "2026-12-07", weightKg: 70.0 },
    { weekStart: "2026-12-14", weightKg: 70.1 },
  ];
  const stable = weightTrend(stableRows, 8);
  assert.equal(stable.weeksCount, 8);
  assert.equal(stable.latestKg, 70.1);
  assert.equal(stable.changeKg, 0.1);
  assert.equal(stable.change4wKg, 0.1);
  assert.equal(weightReading({ trend: stable, avgProtein: 140, proteinTarget: 145, loggedDays: 5 }).status, "recomp");
  assert.equal(weightReading({ trend: stable, avgProtein: 100, proteinTarget: 145, loggedDays: 5 }).status, "stable_low_protein");
  assert.equal(weightReading({ trend: stable, avgProtein: null, proteinTarget: 145, loggedDays: 0 }).status, "stable_no_meals");

  // Subida > 0.5 kg en 4 semanas → sugerir bajar 200 kcal
  const gaining = weightTrend([
    { weekStart: "2026-11-16", weightKg: 70.0 },
    { weekStart: "2026-11-23", weightKg: 70.2 },
    { weekStart: "2026-11-30", weightKg: 70.5 },
    { weekStart: "2026-12-07", weightKg: 70.7 },
    { weekStart: "2026-12-14", weightKg: 70.9 },
  ], 8);
  assert.equal(gaining.change4wKg, 0.9);
  const gainRead = weightReading({ trend: gaining, avgProtein: 150, proteinTarget: 145, loggedDays: 6 });
  assert.equal(gainRead.status, "gain");
  assert.match(gainRead.text, /bajar unas 200 kcal/i);

  // Bajada < -0.5 kg en 4 semanas → sugerir subir 200 kcal
  const losing = weightTrend([
    { weekStart: "2026-11-16", weightKg: 70.8 },
    { weekStart: "2026-11-23", weightKg: 70.5 },
    { weekStart: "2026-11-30", weightKg: 70.2 },
    { weekStart: "2026-12-07", weightKg: 70.0 },
    { weekStart: "2026-12-14", weightKg: 69.9 },
  ], 8);
  assert.equal(losing.change4wKg, -0.9);
  const lossRead = weightReading({ trend: losing, avgProtein: 150, proteinTarget: 145, loggedDays: 6 });
  assert.equal(lossRead.status, "loss");
  assert.match(lossRead.text, /subir unas 200 kcal/i);

  // Respeta `hidden: true`
  const withHidden = weightTrend([
    { weekStart: "2026-11-16", weightKg: 70.0 },
    { weekStart: "2026-12-14", weightKg: 71.0 },
    { weekStart: "2026-12-14", hidden: true },
  ], 8);
  assert.equal(withHidden.weeksCount, 1);
});

test("favoritos, filtro sin tildes y creación de alimentos propios", () => {
  // Sin historial → 8 favoritos iniciales
  const initialFavs = getFavoriteFoods({}, FOODS);
  assert.deepEqual(initialFavs.map((f) => f.id), DEFAULT_FAVORITE_IDS);

  // Con historial → más usados primero, excluyendo creatina
  const meals = {
    "2026-12-20": [
      { id: "a", food: "atun", at: 100 },
      { id: "b", food: "atun", at: 200 },
      { id: "c", food: "creatina", at: 999 },
      { id: "d", food: "aguacate", at: 300 },
    ],
  };
  const customRes = createCustomFood([], {
    name: "Bowl de quinoa",
    portion: "1 tazón",
    kcal: "520",
    protein: "28",
    group: "plato",
  }, { now: 1700000000000 });
  assert.ok(customRes.food);
  assert.equal(customRes.food.kcal, 520);
  assert.equal(customRes.food.protein, 28);
  assert.equal(customRes.list.length, 1);

  const catalog = buildFoodCatalog(customRes.list);
  assert.equal(catalog.length, FOODS.length + 1);

  const favs = getFavoriteFoods(meals, catalog);
  assert.equal(favs.length, 8);
  assert.equal(favs[0].id, "atun");
  assert.equal(favs[1].id, "aguacate");
  assert.ok(!favs.some((f) => f.id === "creatina"));

  // Búsqueda sin acentos
  assert.ok(filterFoods(catalog, { query: "platano" }).some((f) => f.id === "platano"));
  assert.ok(filterFoods(catalog, { query: "atun" }).some((f) => f.id === "atun"));
  assert.ok(filterFoods(catalog, { query: "quinoa", group: "plato" }).some((f) => f.id === customRes.food.id));
  assert.equal(filterFoods(catalog, { query: "quinoa", group: "bebida" }).length, 0);

  // Validaciones
  assert.equal(createCustomFood([], { name: "  ", portion: "1 taza", kcal: 100, protein: 5 }).field, "name");
  assert.equal(createCustomFood([], { name: "Avena", portion: "", kcal: 100, protein: 5 }).field, "portion");
  assert.equal(createCustomFood([], { name: "Avena", portion: "1 taza", kcal: -10, protein: 5 }).field, "kcal");
  assert.equal(createCustomFood([], { name: "Avena", portion: "1 taza", kcal: 150, protein: 400 }).field, "protein");
});
