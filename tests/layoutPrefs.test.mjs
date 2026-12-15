import test from "node:test";
import assert from "node:assert/strict";

import {
  LAYOUT_SECTIONS,
  DEFAULT_LAYOUT_PREFS,
  defaultSectionLayout,
  normalizeSectionLayout,
  normalizeLayoutPrefs,
  getVisibleOrder,
  moveWidget,
  reorderWidget,
  toggleWidgetVisibility,
  resetSectionLayout,
  isCustomLayout,
} from "../src/lib/layoutPrefs.js";

test("LAYOUT_SECTIONS define exactamente los 8 bloques de home y 5 de health en orden por defecto", () => {
  assert.deepEqual(
    LAYOUT_SECTIONS.home.map((w) => w.id),
    ["rings", "today", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
  );
  assert.deepEqual(
    LAYOUT_SECTIONS.health.map((w) => w.id),
    ["rings", "monitor", "fitness", "biomarkers", "workouts"],
  );
  for (const section of ["home", "health"]) {
    for (const item of LAYOUT_SECTIONS[section]) {
      assert.equal(typeof item.label, "string");
      assert.ok(item.label.length > 0);
      assert.equal(typeof item.description, "string");
      assert.ok(item.description.length > 0);
    }
  }
});

test("DEFAULT_LAYOUT_PREFS y defaultSectionLayout devuelven copias frescas", () => {
  assert.deepEqual(DEFAULT_LAYOUT_PREFS, {
    home: {
      order: ["rings", "today", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
      hidden: [],
    },
    health: {
      order: ["rings", "monitor", "fitness", "biomarkers", "workouts"],
      hidden: [],
    },
  });

  const a = defaultSectionLayout("home");
  const b = defaultSectionLayout("home");
  a.order.push("extra");
  a.hidden.push("rings");
  assert.deepEqual(b, DEFAULT_LAYOUT_PREFS.home);
  assert.deepEqual(defaultSectionLayout("unknown"), { order: [], hidden: [] });
});

test("normalizeSectionLayout y normalizeLayoutPrefs limpian entradas vacías, corruptas, duplicadas e IDs desconocidos", () => {
  assert.deepEqual(normalizeLayoutPrefs(null), DEFAULT_LAYOUT_PREFS);
  assert.deepEqual(normalizeLayoutPrefs(undefined), DEFAULT_LAYOUT_PREFS);
  assert.deepEqual(normalizeLayoutPrefs("corrupto"), DEFAULT_LAYOUT_PREFS);

  const normalizedHome = normalizeSectionLayout("home", {
    order: ["weekPlan", 42, "fakeId", "weekPlan", "rings", null, "block"],
    hidden: ["fakeId", "block", "block", 99],
  });

  // Conserva orden válido único, elimina desconocidos y añade los faltantes oficiales al final
  assert.deepEqual(normalizedHome, {
    order: ["weekPlan", "rings", "block", "today", "weekRings", "habits", "identity", "review"],
    hidden: ["block"],
  });

  // Si todos los widgets estuvieran ocultos, desoculta el primero de order
  const allHiddenHome = normalizeSectionLayout("home", {
    order: ["weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block"],
    hidden: ["rings", "today", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
  });
  assert.equal(allHiddenHome.hidden.includes("weekPlan"), false);
  assert.equal(allHiddenHome.hidden.length, 7);

  const allHiddenHealth = normalizeSectionLayout("health", {
    order: ["workouts", "rings", "monitor", "fitness", "biomarkers"],
    hidden: ["rings", "monitor", "fitness", "biomarkers", "workouts"],
  });
  assert.equal(allHiddenHealth.hidden.includes("workouts"), false);
  assert.equal(allHiddenHealth.hidden.length, 4);
  assert.deepEqual(normalizeSectionLayout("nope", { order: ["x"], hidden: ["x"] }), { order: [], hidden: [] });
});

test("retrocompatibilidad: si LAYOUT_SECTIONS suma un widget nuevo, se añade al final automáticamente", () => {
  LAYOUT_SECTIONS.home.push({
    id: "testFutureWidget",
    label: "Futuro",
    description: "Bloque nuevo de prueba",
  });
  try {
    const saved = {
      order: ["weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block"],
      hidden: ["block"],
    };
    const norm = normalizeSectionLayout("home", saved);
    assert.deepEqual(norm, {
      order: ["weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block", "testFutureWidget"],
      hidden: ["block"],
    });
  } finally {
    LAYOUT_SECTIONS.home.pop();
  }
});

test("moveWidget mueve bloques arriba/abajo respetando bordes y sin mutar la entrada", () => {
  const start = structuredClone(DEFAULT_LAYOUT_PREFS);
  const frozenCopy = structuredClone(start);

  // En el borde superior no cambia
  assert.deepEqual(moveWidget(start, "home", "rings", -1), DEFAULT_LAYOUT_PREFS);
  // En el borde inferior no cambia
  assert.deepEqual(moveWidget(start, "home", "block", 1), DEFAULT_LAYOUT_PREFS);

  // Subir weekPlan de índice 3 a 2
  const step1 = moveWidget(start, "home", "weekPlan", -1);
  assert.deepEqual(step1.home.order, ["rings", "today", "weekPlan", "weekRings", "habits", "identity", "review", "block"]);

  // Bajar rings en health 2 posiciones
  const step2 = moveWidget(step1, "health", "rings", 2);
  assert.deepEqual(step2.health.order, ["monitor", "fitness", "rings", "biomarkers", "workouts"]);

  // No mutó start ni ignoró delta 0 / desconocido
  assert.deepEqual(start, frozenCopy);
  assert.deepEqual(moveWidget(start, "home", "noExiste", 1), DEFAULT_LAYOUT_PREFS);
  assert.deepEqual(moveWidget(start, "home", "rings", 0), DEFAULT_LAYOUT_PREFS);
});

test("reorderWidget recoloca elementos de arriba→abajo y abajo→arriba (drag-and-drop)", () => {
  // Abajo → arriba: weekPlan (3) al lugar de rings (0)
  const up = reorderWidget(DEFAULT_LAYOUT_PREFS, "home", "weekPlan", "rings");
  assert.deepEqual(up.home.order, [
    "weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block",
  ]);

  // Arriba → abajo: rings (0) al lugar de workouts (4) en health
  const down = reorderWidget(DEFAULT_LAYOUT_PREFS, "health", "rings", "workouts");
  assert.deepEqual(down.health.order, ["monitor", "fitness", "biomarkers", "workouts", "rings"]);

  // Mismo ID o ID desconocido no rompe ni altera
  assert.deepEqual(reorderWidget(up, "home", "rings", "rings"), up);
  assert.deepEqual(reorderWidget(up, "home", "unknown", "rings"), up);
});

test("toggleWidgetVisibility oculta, muestra y nunca permite ocultar el último widget visible", () => {
  let prefs = toggleWidgetVisibility(DEFAULT_LAYOUT_PREFS, "health", "workouts");
  assert.deepEqual(prefs.health.hidden, ["workouts"]);

  // Volver a mostrar
  prefs = toggleWidgetVisibility(prefs, "health", "workouts");
  assert.deepEqual(prefs.health.hidden, []);

  // Ocultar 4 de los 5 en health dejando solo "rings"
  for (const id of ["monitor", "fitness", "biomarkers", "workouts"]) {
    prefs = toggleWidgetVisibility(prefs, "health", id);
  }
  assert.deepEqual(getVisibleOrder("health", prefs), ["rings"]);

  // Intentar ocultar el último visible ("rings") se bloquea
  const blocked = toggleWidgetVisibility(prefs, "health", "rings");
  assert.deepEqual(getVisibleOrder("health", blocked), ["rings"]);
  assert.deepEqual(blocked.health.hidden, ["monitor", "fitness", "biomarkers", "workouts"]);

  // Lo mismo para home: dejar solo "weekPlan" visible
  let homePrefs = DEFAULT_LAYOUT_PREFS;
  for (const id of ["rings", "today", "weekRings", "habits", "identity", "review", "block"]) {
    homePrefs = toggleWidgetVisibility(homePrefs, "home", id);
  }
  assert.deepEqual(getVisibleOrder("home", homePrefs), ["weekPlan"]);
  const blockedHome = toggleWidgetVisibility(homePrefs, "home", "weekPlan");
  assert.deepEqual(getVisibleOrder("home", blockedHome), ["weekPlan"]);
});

test("resetSectionLayout restaura solo la sección indicada y isCustomLayout lo detecta", () => {
  assert.equal(isCustomLayout("home", DEFAULT_LAYOUT_PREFS), false);
  assert.equal(isCustomLayout("health", DEFAULT_LAYOUT_PREFS), false);
  assert.equal(isCustomLayout("unknown", DEFAULT_LAYOUT_PREFS), false);

  let custom = reorderWidget(DEFAULT_LAYOUT_PREFS, "home", "weekPlan", "rings");
  custom = toggleWidgetVisibility(custom, "home", "block");
  custom = moveWidget(custom, "health", "workouts", -4);

  assert.equal(isCustomLayout("home", custom), true);
  assert.equal(isCustomLayout("health", custom), true);

  // Solo oculto sin reordenar también cuenta como personalizado
  const hiddenOnly = toggleWidgetVisibility(DEFAULT_LAYOUT_PREFS, "health", "workouts");
  assert.equal(isCustomLayout("health", hiddenOnly), true);

  // Restaurar home mantiene intacta health
  const resetHome = resetSectionLayout(custom, "home");
  assert.equal(isCustomLayout("home", resetHome), false);
  assert.equal(isCustomLayout("health", resetHome), true);
  assert.deepEqual(resetHome.home, DEFAULT_LAYOUT_PREFS.home);
  assert.deepEqual(resetHome.health, custom.health);
});

test("getVisibleOrder respeta el orden personalizado y omite bloques ocultos en home y health", () => {
  let prefs = reorderWidget(DEFAULT_LAYOUT_PREFS, "home", "weekPlan", "rings");
  prefs = toggleWidgetVisibility(prefs, "home", "block");
  prefs = toggleWidgetVisibility(prefs, "home", "identity");

  assert.deepEqual(getVisibleOrder("home", prefs), [
    "weekPlan", "rings", "today", "weekRings", "habits", "review",
  ]);

  prefs = reorderWidget(prefs, "health", "workouts", "rings");
  prefs = toggleWidgetVisibility(prefs, "health", "biomarkers");

  assert.deepEqual(getVisibleOrder("health", prefs), [
    "workouts", "rings", "monitor", "fitness",
  ]);
});
