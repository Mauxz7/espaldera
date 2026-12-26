import test from "node:test";
import assert from "node:assert/strict";
import { lastReading } from "../src/lib/lastReading.js";
import { nutritionHeadline } from "../src/lib/headlines.js";

test("lastReading usa el día pedido y no le pone etiqueta", () => {
  assert.deepEqual(lastReading({ "2026-12-26": 90, "2026-12-25": 80 }, "2026-12-26"), { value: 90, date: "2026-12-26", ago: 0, label: null });
});

test("lastReading retrocede y dice de cuándo es el dato", () => {
  assert.equal(lastReading({ "2026-12-31": 80 }, "2027-01-01").label, "ayer");
  assert.equal(lastReading({ "2026-12-24": 80 }, "2026-12-26").label, "hace 2 días");
});

test("lastReading no muestra datos viejos, futuros ni inválidos", () => {
  assert.equal(lastReading({ "2026-12-22": 80 }, "2026-12-26"), null);
  assert.equal(lastReading({ "2026-12-27": 80, "2026-12-25": null }, "2026-12-26"), null);
  assert.equal(lastReading(null, "2026-12-26"), null);
});

test("nutritionHeadline habla de lo que falta hoy", () => {
  const targets = { proteinG: 145, kcal: 2400 };
  assert.equal(nutritionHeadline({ today: { protein: 0, kcal: 0, items: [] }, targets }).lead, "Aún no anotas comida.");
  const mid = nutritionHeadline({ today: { protein: 100, kcal: 1500, items: [{}, {}] }, targets });
  assert.equal(mid.lead, "Te faltan 45 g de proteína.");
  assert.equal(mid.facts[0].value, "2 comidas");
  assert.equal(nutritionHeadline({ today: { protein: 150, kcal: 2300, items: [{}] }, targets }).lead, "Proteína cumplida.");
  assert.equal(nutritionHeadline({ today: { protein: 150, kcal: 3000, items: [{}] }, targets }).accent, "Vas sobre tu meta de calorías.");
});
