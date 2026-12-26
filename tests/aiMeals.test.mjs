import test from "node:test";
import assert from "node:assert/strict";
import worker, { clearWorkerDataCache } from "../mcp/worker.mjs";
import { signToken } from "../mcp/oauth.mjs";
import { AI_MEALS_PATH, costaRicaToday, hideAiMeal, macroWarning, mergeAiMeals, normalizeAiMeals, parseItems, parseMealDate, putAiMeal } from "../src/lib/aiMeals.js";
import { dayTotals } from "../src/lib/nutrition.js";

const ENV = { ESPALDERA_REPO: "synthetic/data", GITHUB_TOKEN: "synthetic", MCP_CLIENT_ID: "c", MCP_CLIENT_SECRET: "s", MCP_PASSCODE: "p" };
const TODAY = costaRicaToday();
const enc = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64");
const dec = (s) => JSON.parse(Buffer.from(s, "base64").toString("utf8"));
const CASADO = [
  { name: "Arroz", portion: "1 taza", kcal: 205, protein: 4, carbs: 45, fat: 0.4 },
  { name: "Pechuga de pollo", portion: "150 g", kcal: 250, protein: 46, carbs: 0, fat: 5 },
];

/** GitHub simulado con sha; `conflicts` fuerza que otro proceso escriba antes. */
function fakeGithub({ data = {}, conflicts = 0, putStatus = null } = {}) {
  const gh = { file: null, sha: null, n: 0, puts: [], paths: new Set(), data };
  gh.fetch = async (url, opt = {}) => {
    const path = String(url).split("/contents/")[1];
    const method = opt.method || "GET";
    gh.paths.add(`${method} ${path}`);
    if (path === "data.json") return new Response(JSON.stringify(gh.data));
    if (method === "GET") {
      return gh.sha ? new Response(JSON.stringify({ sha: gh.sha, content: gh.file })) : new Response("{}", { status: 404 });
    }
    const body = JSON.parse(opt.body);
    gh.puts.push(body);
    if (putStatus) return new Response("{}", { status: putStatus });
    if (conflicts > 0) {
      conflicts -= 1;
      const cur = gh.sha ? dec(gh.file) : { version: 1, days: {} };
      gh.file = enc(putAiMeal(normalizeAiMeals(cur), { date: TODAY, meal: { id: `otro${conflicts}`, name: "Otra", kcal: 10, protein: 1, at: 1 } }));
      gh.sha = `s${++gh.n}`;
      return new Response("{}", { status: 409 });
    }
    if ((body.sha || null) !== gh.sha) return new Response("{}", { status: 409 });
    gh.file = body.content;
    gh.sha = `s${++gh.n}`;
    return new Response(JSON.stringify({ content: { sha: gh.sha } }));
  };
  return gh;
}

async function withGithub(gh, fn, scope = "mcp:read mcp:write") {
  clearWorkerDataCache();
  const token = await signToken({ typ: "access", scope, client_id: "c", exp: Math.floor(Date.now() / 1000) + 600 }, ENV);
  const original = globalThis.fetch;
  globalThis.fetch = gh.fetch;
  try {
    return await fn(async (name, args = {}) => {
      const res = await worker.fetch(new Request("https://x.dev/mcp", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }), ENV);
      const { result } = await res.json();
      return result.isError ? { error: result.content[0].text } : result.structuredContent;
    });
  } finally {
    globalThis.fetch = original;
  }
}

test("log_meal guarda en su archivo, suma totales y nunca escribe data.json", async () => {
  const gh = fakeGithub({ data: { meals: { v: { [TODAY]: [{ id: "m1", name: "Whey", n: 1, kcal: 120, protein: 24, at: 1 }] }, at: 1 }, nutritionPrefs: { v: { proteinG: 145, kcal: 2400 }, at: 1 } } });
  await withGithub(gh, async (call) => {
    const r = await call("log_meal", { name: "Casado con pollo", items: CASADO });
    assert.equal(r.saved, true);
    assert.deepEqual([r.meal.kcal, r.meal.protein, r.meal.carbs, r.meal.fat], [455, 50, 45, 5]);
    assert.deepEqual(r.day.totals, { kcal: 575, protein: 74 });
    assert.deepEqual(r.day.remaining, { kcal: 1825, protein: 71 });
    const day = (await call("get_meals")).days[0];
    assert.deepEqual(day.meals.map((m) => [m.name, m.editable]), [["Whey", false], ["Casado con pollo", true]]);
  });
  assert.deepEqual([...gh.paths].filter((p) => p.startsWith("PUT")), [`PUT ${AI_MEALS_PATH}`]);
  assert.equal(gh.puts[0].message.includes("Casado"), false);
});

test("log_meal no duplica si Gemini repite la llamada, salvo que la borraras en Shift", async () => {
  const gh = fakeGithub();
  await withGithub(gh, async (call) => {
    const first = await call("log_meal", { items: CASADO });
    const again = await call("log_meal", { items: CASADO });
    assert.equal(again.alreadyLogged, true);
    assert.equal(again.meal.id, first.meal.id);
    gh.data = { mealsHidden: { v: { [first.meal.id]: Date.now() }, at: 1 } };
    assert.equal((await call("log_meal", { items: CASADO })).alreadyLogged, false);
  });
  assert.equal(dec(gh.file).days[TODAY].length, 2);
});

test("si otro proceso escribe antes, relee y conserva ambas comidas", async () => {
  const gh = fakeGithub({ conflicts: 2 });
  await withGithub(gh, (call) => call("log_meal", { items: CASADO }));
  assert.equal(dec(gh.file).days[TODAY].length, 3);
});

test("update_meal corrige sin duplicar y delete_meal borra", async () => {
  const gh = fakeGithub();
  await withGithub(gh, async (call) => {
    const { meal } = await call("log_meal", { name: "Casado", items: CASADO });
    const up = await call("update_meal", { id: meal.id, items: [{ name: "Arroz", kcal: 100, protein: 2 }] });
    assert.deepEqual([up.meal.id, up.meal.name, up.meal.kcal, up.meal.carbs], [meal.id, "Casado", 100, null]);
    assert.equal(up.day.mealsCount, 1);
    assert.match((await call("update_meal", { id: "m1", name: "x" })).error, /No hay una comida de Gemini/);
    assert.equal((await call("delete_meal", { id: meal.id })).deleted, true);
  });
  assert.deepEqual(dec(gh.file).days, {});
});

test("una conexión antigua de solo lectura puede consultar, pero no escribir", async () => {
  const gh = fakeGithub();
  await withGithub(gh, async (call) => {
    assert.ok((await call("get_meals")).days);
    assert.match((await call("log_meal", { items: CASADO })).error, /vuelve a conectar Shift/);
    assert.match((await call("delete_meal", { id: "x" })).error, /solo lectura/);
  }, "mcp:read");
  assert.equal(gh.puts.length, 0);
});

test("explica el permiso faltante del token y no reporta un guardado falso", async () => {
  await withGithub(fakeGithub({ putStatus: 403 }), async (call) => {
    assert.match((await call("log_meal", { items: CASADO })).error, /Read and write.*No se guardó nada/);
  });
});

test("no sobrescribe un archivo de comidas dañado", async () => {
  const gh = fakeGithub();
  gh.sha = "s1";
  gh.file = Buffer.from("{roto").toString("base64");
  await withGithub(gh, async (call) => assert.match((await call("log_meal", { items: CASADO })).error, /dañado/));
  assert.equal(gh.puts.length, 0);
});

test("valida alimentos, cantidades y fechas", () => {
  assert.throws(() => parseItems([]), /entre 1 y 20/);
  assert.throws(() => parseItems([{ name: "x", kcal: -1, protein: 1 }]), /entre 0 y 5000/);
  assert.throws(() => parseItems([{ name: "x", kcal: "300", protein: 1 }]), /número/);
  assert.throws(() => parseItems([{ name: " \n", kcal: 1, protein: 1 }]), /vacío/);
  assert.equal(parseMealDate(undefined, "2026-12-26"), "2026-12-26");
  assert.equal(parseMealDate("2026-12-19", "2026-12-26"), "2026-12-19");
  assert.throws(() => parseMealDate("2026-12-27", "2026-12-26"), /entre/);
  assert.throws(() => parseMealDate("2026-02-31", "2026-12-26"), /formato/);
  assert.match(macroWarning({ kcal: 900, protein: 20, carbs: 20, fat: 5 }), /no cuadran/);
  assert.equal(macroWarning({ kcal: 455, protein: 50, carbs: 45, fat: 5 }), null);
});

test("de noche en Costa Rica sigue siendo hoy aunque en UTC ya sea mañana", () => {
  assert.equal(costaRicaToday(Date.UTC(2026, 11, 27, 3)), "2026-12-26");
  assert.equal(costaRicaToday(Date.UTC(2026, 11, 27, 6)), "2026-12-27");
});

test("mergeAiMeals une por hora, respeta lo borrado y no altera tus comidas", () => {
  const own = { "2026-12-26": [{ id: "m1", kcal: 100, protein: 10, at: 5 }] };
  const doc = { days: { "2026-12-26": [{ id: "g1", name: "A", kcal: 200, protein: 20, at: 3 }, { id: "g2", name: "B", kcal: 300, protein: 30, at: 9 }], malo: [1] } };
  const merged = mergeAiMeals(own, doc, hideAiMeal({}, "g2"));
  assert.deepEqual(merged["2026-12-26"].map((m) => m.id), ["g1", "m1"]);
  assert.equal(dayTotals(merged, "2026-12-26").kcal, 300);
  assert.equal(own["2026-12-26"].length, 1);
  assert.deepEqual(mergeAiMeals(own, null, null), own);
});

test("hideAiMeal olvida marcas más viejas que el historial", () => {
  const now = 200 * 86400000;
  assert.deepEqual(Object.keys(hideAiMeal({ vieja: 1, reciente: now - 86400000 }, "g1", now)), ["reciente", "g1"]);
});
