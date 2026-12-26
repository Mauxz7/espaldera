import test from "node:test";
import assert from "node:assert/strict";
import { homeTiles, weekDots, sparkPoints } from "../src/lib/homeTiles.js";
import { LAYOUT_SECTIONS } from "../src/lib/layoutPrefs.js";

const ALL = LAYOUT_SECTIONS.home.map((b) => b.id);

test("homeTiles incluye todos los bloques de Inicio una sola vez", () => {
  const tiles = homeTiles(ALL);
  assert.deepEqual(tiles.flatMap((t) => t.blocks).sort(), [...ALL].sort());
  assert.equal(new Set(tiles.map((t) => t.id)).size, tiles.length);
});

test("homeTiles pone los anchos primero y respeta el orden elegido en cada tamaño", () => {
  const tiles = homeTiles(["weekRings", "block", "body", "today", "weekPlan", "rings", "identity"]);
  assert.deepEqual(tiles.map((t) => t.id), ["today", "rings", "week", "body", "block", "identity"]);
  assert.deepEqual(tiles[2].blocks, ["weekRings", "weekPlan"]);
});

test("homeTiles respeta los bloques ocultos y tolera datos inválidos", () => {
  assert.deepEqual(homeTiles(["weekPlan", "desconocido"]), [{ id: "week", size: "half", blocks: ["weekPlan"] }]);
  assert.deepEqual(homeTiles(null), []);
});

test("weekDots distingue hecho, hoy, planeado y libre", () => {
  assert.deepEqual(
    weekDots({ keys: ["l", "m", "x", "j", "v", "s", "d"], todayIdx: 2, fixed: { 0: "d1" }, extraDone: { 1: "d3" }, planned: [null, null, "d2", "d4"], plannedFitbit: { 5: { label: "Fútbol" } } }),
    ["done", "done", "today", "planned", "rest", "planned", "rest"],
  );
  assert.deepEqual(weekDots(), []);
});

test("weekDots marca hoy como hecho si ya entrenaste", () => {
  assert.deepEqual(weekDots({ keys: ["l", "m"], todayIdx: 1, fixed: { 1: "d3" } }), ["rest", "done"]);
});

test("sparkPoints ignora huecos, usa todo el alto y centra valores iguales", () => {
  const pts = sparkPoints([40, null, 60], 100, 30);
  assert.deepEqual(pts, [{ x: 5, y: 25 }, { x: 95, y: 5 }]);
  assert.deepEqual(sparkPoints([50, 50], 100, 30).map((p) => p.y), [15, 15]);
  assert.deepEqual(sparkPoints([50], 100, 30), []);
});
