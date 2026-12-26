import test from "node:test";
import assert from "node:assert/strict";
import { exerciseRowInfo } from "../src/lib/routineRows.js";

test("exerciseRowInfo usa el sustituto, la carga de hoy y las series hechas", () => {
  const r = exerciseRowInfo({ ex: { name: "Press" }, view: { name: "Press con correas", reps: "8–10" }, n: 3, done: [true, false, true], currentLoad: "40 kg", last: { v: "35 kg" } });
  assert.deepEqual(r, { name: "Press con correas", detail: "3 × 8–10, 40 kg", doneCount: 2, total: 3, complete: false });
});

test("exerciseRowInfo recurre a la última carga y no cuenta series de más", () => {
  const r = exerciseRowInfo({ ex: { name: "Remo", reps: "12" }, n: 2, done: [true, true, true], last: { v: "20 kg" } });
  assert.equal(r.detail, "2 × 12, 20 kg");
  assert.equal(r.doneCount, 2);
  assert.equal(r.complete, true);
});

test("exerciseRowInfo tolera datos incompletos", () => {
  assert.deepEqual(exerciseRowInfo(null), { name: "", detail: "0 series", doneCount: 0, total: 0, complete: false });
  assert.equal(exerciseRowInfo({ ex: { name: "X" }, n: 1 }).detail, "1 serie");
});
