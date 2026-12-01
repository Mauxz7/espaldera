import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  WEEKLY_EMAIL_WORKFLOW,
  DEFAULT_COOLDOWN_MS,
  triggerWeeklyEmail,
  isWeeklyEmailInFlight,
  resetWeeklyEmailGuard,
} from "../src/lib/weeklyEmail.js";

function makeResponse(status, body = null, headersObj = {}) {
  const lower = Object.fromEntries(Object.entries(headersObj).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k) => (k.toLowerCase() in lower ? lower[k.toLowerCase()] : null) },
    json: async () => {
      if (status === 204) throw new Error("No se debe llamar json() sobre 204 No Content");
      return body;
    },
  };
}

beforeEach(() => {
  resetWeeklyEmailGuard();
});

test("triggerWeeklyEmail: semana anterior por defecto, 204 sin res.json() y polling hasta completed/success", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");
  const statuses = [];
  const calls = [];

  const responses = [
    makeResponse(204),
    makeResponse(200, {
      workflow_runs: [
        // Corrida vieja anterior a dispatchedAt - 10s: debe ignorarse
        { status: "completed", conclusion: "failure", created_at: "2026-11-30T14:58:00Z", html_url: "https://github.com/old" },
        // Corrida nueva todavía en curso
        { status: "in_progress", conclusion: null, created_at: "2026-11-30T15:00:01Z", html_url: "https://github.com/u/r/actions/runs/321" },
      ],
    }),
    makeResponse(200, {
      workflow_runs: [
        { status: "completed", conclusion: "success", created_at: "2026-11-30T15:00:01Z", html_url: "https://github.com/u/r/actions/runs/321" },
      ],
    }),
  ];

  const fetchImpl = async (url, opt) => {
    calls.push({ url, opt });
    return responses.shift();
  };

  const res = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl,
    onStatus: (s) => statuses.push(s),
    pollIntervalMs: 3500,
    timeoutMs: 75000,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(res.ok, true);
  assert.equal(res.conclusion, "success");
  assert.equal(res.semana, "anterior");
  assert.equal(res.runUrl, "https://github.com/u/r/actions/runs/321");
  assert.equal(res.message, "Resumen semanal enviado a tu correo.");
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, `https://api.github.com/repos/owner/data-repo/actions/workflows/${WEEKLY_EMAIL_WORKFLOW}/dispatches`);
  assert.equal(calls[0].opt.method, "POST");
  assert.equal(calls[0].opt.headers.Authorization, "Bearer tok_test");
  assert.equal(calls[0].opt.headers.Accept, "application/vnd.github+json");
  assert.equal(calls[0].opt.headers["X-GitHub-Api-Version"], "2022-11-28");
  assert.deepEqual(JSON.parse(calls[0].opt.body), {
    ref: "main",
    inputs: { semana: "anterior", prueba: false },
  });
  assert.equal(
    calls[1].url,
    `https://api.github.com/repos/owner/data-repo/actions/workflows/${WEEKLY_EMAIL_WORKFLOW}/runs?event=workflow_dispatch&per_page=3`,
  );
  assert.deepEqual(statuses.map((s) => s.text), [
    "Enviando…",
    "Esperando confirmación…",
    "Enviado a tu correo ✓",
  ]);
});

test("triggerWeeklyEmail: semana actual envía { ref: 'main', inputs: { semana: 'actual', prueba: false } }", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");
  const calls = [];
  const responses = [
    makeResponse(204),
    makeResponse(200, {
      workflow_runs: [
        { status: "completed", conclusion: "success", created_at: "2026-11-30T15:00:02Z", html_url: "https://github.com/u/r/actions/runs/322" },
      ],
    }),
  ];

  const res = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    semana: "actual",
    fetchImpl: async (url, opt) => {
      calls.push({ url, opt });
      return responses.shift();
    },
    pollIntervalMs: 3500,
    timeoutMs: 75000,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(res.ok, true);
  assert.equal(res.conclusion, "success");
  assert.equal(res.semana, "actual");
  assert.deepEqual(JSON.parse(calls[0].opt.body), {
    ref: "main",
    inputs: { semana: "actual", prueba: false },
  });
});

test("triggerWeeklyEmail: devuelve workflow_failed cuando la corrida termina en failure", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");
  const responses = [
    makeResponse(204),
    makeResponse(200, {
      workflow_runs: [
        { status: "completed", conclusion: "failure", created_at: "2026-11-30T15:00:01Z", html_url: "https://github.com/u/r/actions/runs/456" },
      ],
    }),
  ];

  const res = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl: async () => responses.shift(),
    pollIntervalMs: 3500,
    timeoutMs: 75000,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(res.ok, false);
  assert.equal(res.code, "workflow_failed");
  assert.equal(res.conclusion, "failure");
  assert.equal(res.runUrl, "https://github.com/u/r/actions/runs/456");
  assert.equal(
    res.message,
    "Falló el envío del correo en GitHub Actions (revisa SMTP_USER, SMTP_PASS y SUMMARY_EMAIL en tu repo de datos).",
  );
});

test("triggerWeeklyEmail: maneja 403, 401, 404, rate-limit, red y sin config con mensajes claros", async () => {
  const rNoCfg = await triggerWeeklyEmail({ repo: "", token: "" });
  assert.equal(rNoCfg.ok, false);
  assert.equal(rNoCfg.code, "no_config");

  const r403 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl: async () => makeResponse(403),
  });
  assert.equal(r403.ok, false);
  assert.equal(r403.code, "forbidden");
  assert.match(r403.message, /Actions: Read and write/);

  const r401 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_bad",
    fetchImpl: async () => makeResponse(401),
  });
  assert.equal(r401.ok, false);
  assert.equal(r401.code, "unauthorized");
  assert.match(r401.message, /token/i);

  const r404 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_ok",
    fetchImpl: async () => makeResponse(404),
  });
  assert.equal(r404.ok, false);
  assert.equal(r404.code, "not_found");
  assert.match(r404.message, /resumen-correo\.yml/);

  const rRate403 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_ok",
    fetchImpl: async () => makeResponse(403, null, { "x-ratelimit-remaining": "0" }),
  });
  assert.equal(rRate403.ok, false);
  assert.equal(rRate403.code, "rate_limit");

  const rRate429 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_ok",
    fetchImpl: async () => makeResponse(429),
  });
  assert.equal(rRate429.ok, false);
  assert.equal(rRate429.code, "rate_limit");

  const rNet = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_ok",
    fetchImpl: async () => { throw new TypeError("Failed to fetch"); },
  });
  assert.equal(rNet.ok, false);
  assert.equal(rNet.code, "network");
});

test("triggerWeeklyEmail: timeout cuando la corrida no termina dentro del límite", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");
  let polls = 0;

  const res = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl: async (url, opt) => {
      if (opt.method === "POST") return makeResponse(204);
      polls += 1;
      return makeResponse(200, {
        workflow_runs: [{ status: "in_progress", conclusion: null, created_at: "2026-11-30T15:00:01Z" }],
      });
    },
    pollIntervalMs: 3500,
    timeoutMs: 10500,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(polls, 3);
  assert.equal(res.ok, true);
  assert.equal(res.code, "timeout");
  assert.equal(res.pending, true);
  assert.match(res.message, /GitHub Actions/);
  assert.match(res.message, /bandeja/i);
});

test("triggerWeeklyEmail: fallback claro cuando GET runs devuelve 403 o error", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");

  const r403 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl: async (url, opt) => (opt.method === "POST" ? makeResponse(204) : makeResponse(403)),
    pollIntervalMs: 3500,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(r403.ok, true);
  assert.equal(r403.code, "runs_forbidden_fallback");
  assert.equal(r403.pending, true);
  assert.equal(r403.fallback, true);
  assert.match(r403.message, /GitHub Actions/);
  assert.match(r403.message, /bandeja/i);

  resetWeeklyEmailGuard();

  const r500 = await triggerWeeklyEmail({
    repo: "owner/data-repo",
    token: "tok_test",
    fetchImpl: async (url, opt) => (opt.method === "POST" ? makeResponse(204) : makeResponse(500)),
    pollIntervalMs: 3500,
    sleepFn: async (ms) => { clock += ms; },
    nowFn: () => clock,
  });

  assert.equal(r500.ok, true);
  assert.equal(r500.code, "runs_error_fallback");
  assert.equal(r500.pending, true);
  assert.equal(r500.fallback, true);
});

test("triggerWeeklyEmail: bloqueo anti-doble envío concurrente y cooldown anti-doble toque", async () => {
  let clock = Date.parse("2026-11-30T15:00:00Z");
  let postCount = 0;
  let releaseSleep;
  const sleepGate = new Promise((resolve) => { releaseSleep = resolve; });

  const fetchImpl = async (url, opt) => {
    if (opt.method === "POST") {
      postCount += 1;
      return makeResponse(204);
    }
    return makeResponse(200, {
      workflow_runs: [
        { status: "completed", conclusion: "success", created_at: "2026-11-30T15:00:01Z", html_url: "https://github.com/u/r/actions/runs/999" },
      ],
    });
  };

  const baseOpts = {
    repo: "owner/data-repo",
    token: "tok_test",
    semana: "anterior",
    fetchImpl,
    pollIntervalMs: 3500,
    sleepFn: async (ms) => { await sleepGate; clock += ms; },
    nowFn: () => clock,
  };

  const p1 = triggerWeeklyEmail(baseOpts);
  assert.equal(isWeeklyEmailInFlight(), true);
  // Mismo envío concurrente: reutiliza la promesa en vuelo sin un segundo POST
  const p2 = triggerWeeklyEmail(baseOpts);
  // Envío concurrente de otra semana mientras el primero sigue en vuelo: bloqueado sin POST
  const pOther = triggerWeeklyEmail({ ...baseOpts, semana: "actual" });

  releaseSleep();
  const [r1, r2, rOther] = await Promise.all([p1, p2, pOther]);

  assert.equal(isWeeklyEmailInFlight(), false);
  assert.equal(postCount, 1);
  assert.deepEqual(r1, r2);
  assert.equal(r1.ok, true);
  assert.equal(rOther.ok, false);
  assert.equal(rOther.code, "in_flight");

  // Doble toque inmediato para la misma semana: bloqueado por cooldown
  clock += 2000;
  const rCooldown = await triggerWeeklyEmail({
    ...baseOpts,
    sleepFn: async (ms) => { clock += ms; },
  });
  assert.equal(rCooldown.ok, false);
  assert.equal(rCooldown.code, "cooldown");
  assert.equal(postCount, 1);

  // Pasado el cooldown, permite enviar de nuevo
  clock += DEFAULT_COOLDOWN_MS;
  const rAfterCooldown = await triggerWeeklyEmail({
    ...baseOpts,
    sleepFn: async (ms) => { clock += ms; },
  });
  assert.equal(rAfterCooldown.ok, true);
  assert.equal(postCount, 2);
});
