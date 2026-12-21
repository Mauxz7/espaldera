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

test("LAYOUT_SECTIONS define exactamente los 10 bloques de home y 5 de health en orden por defecto", () => {
  assert.deepEqual(
    LAYOUT_SECTIONS.home.map((w) => w.id),
    ["rings", "today", "body", "nutrition", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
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
      order: ["rings", "today", "body", "nutrition", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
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
    order: ["weekPlan", "rings", "block", "today", "body", "nutrition", "weekRings", "habits", "identity", "review"],
    hidden: ["block"],
  });

  // Si todos los widgets estuvieran ocultos, desoculta el primero de order
  const allHiddenHome = normalizeSectionLayout("home", {
    order: ["weekPlan", "rings", "today", "body", "nutrition", "weekRings", "habits", "identity", "review", "block"],
    hidden: ["rings", "today", "body", "nutrition", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
  });
  assert.equal(allHiddenHome.hidden.includes("weekPlan"), false);
  assert.equal(allHiddenHome.hidden.length, 9);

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
      order: ["weekPlan", "rings", "today", "body", "weekRings", "habits", "identity", "review", "block"],
      hidden: ["block"],
    };
    const norm = normalizeSectionLayout("home", saved);
    assert.deepEqual(norm, {
      order: ["weekPlan", "rings", "today", "body", "weekRings", "habits", "identity", "review", "block", "nutrition", "testFutureWidget"],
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

  // Subir weekPlan de índice 5 a 4
  const step1 = moveWidget(start, "home", "weekPlan", -1);
  assert.deepEqual(step1.home.order, ["rings", "today", "body", "nutrition", "weekPlan", "weekRings", "habits", "identity", "review", "block"]);

  // Bajar rings en health 2 posiciones
  const step2 = moveWidget(step1, "health", "rings", 2);
  assert.deepEqual(step2.health.order, ["monitor", "fitness", "rings", "biomarkers", "workouts"]);

  // No mutó start ni ignoró delta 0 / desconocido
  assert.deepEqual(start, frozenCopy);
  assert.deepEqual(moveWidget(start, "home", "noExiste", 1), DEFAULT_LAYOUT_PREFS);
  assert.deepEqual(moveWidget(start, "home", "rings", 0), DEFAULT_LAYOUT_PREFS);
});

test("reorderWidget recoloca elementos de arriba→abajo y abajo→arriba (drag-and-drop)", () => {
  // Abajo → arriba: weekPlan (5) al lugar de rings (0)
  const up = reorderWidget(DEFAULT_LAYOUT_PREFS, "home", "weekPlan", "rings");
  assert.deepEqual(up.home.order, [
    "weekPlan", "rings", "today", "body", "nutrition", "weekRings", "habits", "identity", "review", "block",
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
  for (const id of ["rings", "today", "body", "nutrition", "weekRings", "habits", "identity", "review", "block"]) {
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
    "weekPlan", "rings", "today", "body", "nutrition", "weekRings", "habits", "review",
  ]);

  prefs = reorderWidget(prefs, "health", "workouts", "rings");
  prefs = toggleWidgetVisibility(prefs, "health", "biomarkers");

  assert.deepEqual(getVisibleOrder("health", prefs), [
    "workouts", "rings", "monitor", "fitness",
  ]);
});

test("PR 7: widget body («Cuerpo hoy») visible por defecto, retrocompatible con layoutPrefs previo y reordenable/ocultable", () => {
  // Visible por defecto en home justo después de today
  const defaultVisible = getVisibleOrder("home", DEFAULT_LAYOUT_PREFS);
  assert.equal(defaultVisible.includes("body"), true);
  assert.equal(defaultVisible.indexOf("body"), 2);

  // Retrocompatibilidad: usuario con layoutPrefs guardado de 8 bloques (antes de PR 7)
  const legacySaved = {
    home: {
      order: ["weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block"],
      hidden: ["block", "review"],
    },
    health: {
      order: ["fitness", "rings", "monitor", "biomarkers", "workouts"],
      hidden: [],
    },
  };
  const migrated = normalizeLayoutPrefs(legacySaved);
  assert.deepEqual(migrated.home.order, [
    "weekPlan", "rings", "today", "weekRings", "habits", "identity", "review", "block", "body", "nutrition",
  ]);
  assert.deepEqual(migrated.home.hidden, ["block", "review"]);
  assert.equal(getVisibleOrder("home", migrated).includes("body"), true);

  // Mover, reordenar, ocultar, mostrar y restaurar body
  let custom = moveWidget(DEFAULT_LAYOUT_PREFS, "home", "body", -2);
  assert.equal(custom.home.order[0], "body");
  custom = reorderWidget(custom, "home", "body", "weekPlan");
  assert.equal(custom.home.order.indexOf("body"), 5);
  custom = toggleWidgetVisibility(custom, "home", "body");
  assert.equal(custom.home.hidden.includes("body"), true);
  assert.equal(getVisibleOrder("home", custom).includes("body"), false);
  custom = toggleWidgetVisibility(custom, "home", "body");
  assert.equal(getVisibleOrder("home", custom).includes("body"), true);
  const restored = resetSectionLayout(custom, "home");
  assert.deepEqual(restored.home, DEFAULT_LAYOUT_PREFS.home);
});

test("PR 4: widget nutrition («Nutrición de hoy») visible por defecto y retrocompatible con layoutPrefs de 9 bloques", () => {
  const defaultVisible = getVisibleOrder("home", DEFAULT_LAYOUT_PREFS);
  assert.equal(defaultVisible.includes("nutrition"), true);
  assert.equal(defaultVisible.indexOf("nutrition"), 3);

  const legacySaved = {
    home: {
      order: ["rings", "today", "body", "weekRings", "weekPlan", "habits", "identity", "review", "block"],
      hidden: ["block"],
    },
    health: {
      order: ["rings", "monitor", "fitness", "biomarkers", "workouts"],
      hidden: [],
    },
  };
  const migrated = normalizeLayoutPrefs(legacySaved);
  assert.deepEqual(migrated.home.order, [
    "rings", "today", "body", "weekRings", "weekPlan", "habits", "identity", "review", "block", "nutrition",
  ]);
  assert.equal(getVisibleOrder("home", migrated).includes("nutrition"), true);
});
