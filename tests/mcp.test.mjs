import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import worker, { clearWorkerDataCache } from "../mcp/worker.mjs";
import { signToken, sha256Base64Url } from "../mcp/oauth.mjs";
import { createLocalDataLoader } from "../mcp/dataLoader.mjs";
import { computeBodyReadiness } from "../src/lib/insights.js";
import { dkey, fromKey, addDays, mondayOf } from "../src/lib/dates.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.resolve(__dirname, "../mcp/server.mjs");

const TEST_ORIGIN = "https://shift-mcp.example.workers.dev";
const TEST_ENV = Object.freeze({
  ESPALDERA_REPO: "synthetic/espaldera-data",
  GITHUB_TOKEN: "synthetic-github-token-000",
  MCP_CLIENT_ID: "synthetic-client-id",
  MCP_CLIENT_SECRET: "synthetic-client-secret-abc+123",
  MCP_PASSCODE: "synthetic-passcode-987",
});

function shift(dateKey, delta) {
  return dkey(addDays(fromKey(dateKey), delta));
}

/**
 * Construye un estado 100 % sintético de 60 días envuelto en `{ v, at }` (formato real de data.json),
 * incluyendo `reviews` y `wins` con cadenas centinela para verificar privacidad estricta por defecto.
 */
function buildSyntheticWrappedDataJson(today = "2026-11-30", { withZones = true } = {}) {
  const sleep = {};
  const vitals = {};
  const habits = {};
  const dopamine = {};
  const workouts = [];
  const setLog = {};
  const log = {};
  const weekPlan = {};
  const calBusy = { days: {} };
  const freeSessions = {};

  const customExercises = [
    {
      id: "cus_band_pull",
      name: "Band pull-apart",
      primaryGroup: "upperBack",
      secondaryGroups: ["shoulders"],
      reps: "12–15",
    },
  ];

  const officePattern = [true, false, true, true, true, false, false];
  const nightPattern = [true, false, false, true, false, false, false];

  for (let offset = 59; offset >= 0; offset--) {
    const d = shift(today, -offset);
    const dt = fromKey(d);
    const dow = (dt.getDay() + 6) % 7;
    const mk = dkey(mondayOf(dt));

    if (!weekPlan[mk]) {
      weekPlan[mk] = {
        office: officePattern.slice(),
        night: nightPattern.slice(),
        plan: ["d1", null, "d2", "d3", null, "d4", null],
      };
    }

    calBusy.days[d] = {
      nightBusy: !nightPattern[dow],
      exam: dow === 4 && offset < 7,
      // Campo extra sintético para comprobar que nunca se filtran títulos de eventos.
      title: "SECRET_CALENDAR_EVENT_TITLE",
    };

    const isRecent30 = offset < 30;
    const isRecent7 = offset < 7;
    const isOffice = officePattern[dow];
    const screensOff = offset % 3 !== 0;
    const cheapOver = offset % 4 === 0;
    const prevScreensOff = (offset + 1) % 3 !== 0;
    const prevCheapOver = (offset + 1) % 4 === 0;

    const baseSleep = 425 + (isRecent30 ? 15 : 0) + (isRecent7 ? 10 : 0) + (prevScreensOff ? 22 : -18) + (prevCheapOver ? -15 : 8);
    sleep[d] = {
      min: baseSleep,
      bed: prevScreensOff ? "22:35" : "23:55",
      wake: "06:30",
      inBedMin: baseSleep + 30,
      deepMin: Math.round(baseSleep * 0.2),
      remMin: Math.round(baseSleep * 0.22),
      lightMin: Math.round(baseSleep * 0.58),
      awakeMin: 16,
      awakenings: prevScreensOff ? 1 : 3,
      eff: prevScreensOff ? 0.93 : 0.87,
    };

    const hrv = Math.round(58 + (isRecent30 ? 5 : 0) + (isRecent7 ? 4 : 0) + (prevCheapOver ? -8 : 4) + (offset % 5));
    const rhr = Math.round(58 - (isRecent30 ? 2 : 0) - (isRecent7 ? 1 : 0) + (prevCheapOver ? 3 : 0));
    const steps = (isOffice ? 9100 : 6200) + (isRecent7 ? 800 : 0);
    vitals[d] = {
      hrv,
      rhr,
      resp: 14.4,
      spo2: 97.5,
      tempDev: 0.04,
      steps,
      sleepHr: rhr + 2,
      awakeHr: rhr + 15 + (prevCheapOver ? 5 : 0),
    };

    habits[d] = {
      o_creatine: offset > 1 ? true : false, // perdido ayer y hoy -> missedYesterday
      o_prep: offset % 6 !== 0,
      o_water: offset % 5 === 0 ? 1 : 2,
      o_pills: true,
      o_screens: screensOff,
      f_read: offset % 2 === 0,
      f_shake: dow === 0 || dow === 2 || dow === 5,
      f_fruit: offset % 3 !== 1,
    };

    dopamine[d] = {
      d_social: cheapOver ? 3 : 1,
      d_shorts: cheapOver ? 2 : 0,
      d_walk: isOffice ? 1 : 0,
      d_read: offset % 2 === 0 ? 1 : 0,
    };

    const weekNum = Math.floor((59 - offset) / 7);
    if (dow === 0 && offset > 0) {
      const loadBar = `${35 + Math.min(10, weekNum * 1.25)} kg`;
      log[d] = { r: "d1", at: new Date(`${d}T19:15:00`).getTime() };
      setLog[d] = {
        d1: {
          d1a1: [{ reps: 5, load: "" }, { reps: 5, load: "" }, { reps: 5, load: "" }],
          d1b1: [
            { reps: 9, load: loadBar },
            { reps: 9, load: loadBar },
            { reps: 9, load: loadBar },
          ],
        },
      };
      workouts.push({
        id: `w-${d}-str`,
        type: "Strength",
        kind: "strength",
        start: `${d}T19:15:00`,
        end: `${d}T20:00:00`,
        min: 45,
        ...(withZones
          ? { avgHr: 128, zones: { light: 20, moderate: 18, vigorous: 7, peak: 0 } }
          : { noHr: true }),
      });
    } else if (dow === 2) {
      const sqLoad = `${40 + Math.min(12, weekNum * 1.5)} kg`;
      log[d] = { r: "d2", at: new Date(`${d}T06:40:00`).getTime() };
      setLog[d] = {
        d2: {
          d2a: [
            { reps: 8, load: sqLoad },
            { reps: 8, load: sqLoad },
            { reps: 8, load: sqLoad },
          ],
        },
      };
      workouts.push({
        id: `w-${d}-leg`,
        type: "Strength",
        kind: "strength",
        start: `${d}T06:40:00`,
        end: `${d}T07:30:00`,
        min: 50,
        ...(withZones
          ? { avgHr: 132, zones: { light: 18, moderate: 22, vigorous: 10, peak: 0 } }
          : { noHr: true }),
      });
    } else if (dow === 3) {
      log[d] = { r: "d3", at: new Date(`${d}T19:05:00`).getTime() };
      workouts.push({
        id: `w-${d}-run`,
        type: "Run",
        kind: "run",
        start: `${d}T19:05:00`,
        end: `${d}T19:40:00`,
        min: 35,
        km: 4.5,
        ...(withZones
          ? { avgHr: 148, zones: { light: 6, moderate: 14, vigorous: 12, peak: 3 } }
          : { noHr: true }),
      });
    } else if (dow === 5) {
      freeSessions[d] = { exIds: ["cus_band_pull"] };
      setLog[d] = {
        free: {
          cus_band_pull: [
            { reps: 15, load: "5 kg" },
            { reps: 15, load: "5 kg" },
          ],
        },
      };
    }
  }

  const thisMon = dkey(mondayOf(fromKey(today)));
  const prevMon = shift(thisMon, -7);

  const health = [
    { weekStart: shift(thisMon, -28), totalSteps: 56000, sleepAvgMin: 430, restingHr: 58, azmTotal: 150, distanceKm: 41.2, weightKg: 74.5 },
    { weekStart: shift(thisMon, -21), totalSteps: 59500, sleepAvgMin: 438, restingHr: 57, azmTotal: 165, distanceKm: 43.8, weightKg: 74.2 },
    { weekStart: shift(thisMon, -14), totalSteps: 61200, sleepAvgMin: 445, restingHr: 56, azmTotal: 180, distanceKm: 45.1, weightKg: 74.0 },
    { weekStart: prevMon, totalSteps: 63000, sleepAvgMin: 452, restingHr: 55.5, azmTotal: 190, distanceKm: 46.5, weightKg: 73.8 },
  ];

  const reviews = {
    [thisMon]: { good: "SECRET_REVIEW_GOOD_CURRENT", adjust: "SECRET_REVIEW_ADJUST_CURRENT", at: 1700000000000 },
    [prevMon]: { good: "SECRET_REVIEW_GOOD_PREV", adjust: "SECRET_REVIEW_ADJUST_PREV", at: 1699400000000 },
  };
  const wins = [
    { id: "w1", date: today, text: "SECRET_WIN_TODAY" },
    { id: "w2", date: shift(today, -3), text: "SECRET_WIN_PREV" },
  ];

  const plain = {
    sleep,
    vitals,
    habits,
    dopamine,
    workouts,
    setLog,
    log,
    weekPlan,
    calBusy,
    freeSessions,
    customExercises,
    health,
    reviews,
    wins,
    healthPrefs: { sleepBaseMin: 450, age: 30, hrvKind: "rmssd" },
  };

  const now = 1796000000000;
  const wrapped = {};
  for (const [k, v] of Object.entries(plain)) {
    wrapped[k] = { v, at: now };
  }
  // Clave sensible desconocida que unpackDataJson debe descartar siempre
  wrapped["@ghToken"] = { v: "SHOULD_NEVER_LEAK", at: now };
  return wrapped;
}

async function withMockedFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function performFullOAuthCodeGrant({
  env = TEST_ENV,
  clientId = TEST_ENV.MCP_CLIENT_ID,
  clientSecret = TEST_ENV.MCP_CLIENT_SECRET,
  redirectUri = "https://gemini.google.com/oauth/callback",
  authStyle = "basic",
  verifier = "synthetic-pkce-verifier-string-0123456789abcdef",
  state = "xyz-state-42",
} = {}) {
  const challenge = await sha256Base64Url(verifier);
  const form = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: "mcp:read",
    code_challenge: challenge,
    code_challenge_method: "S256",
    passcode: env.MCP_PASSCODE,
  });

  const authRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    }),
    env,
  );
  assert.equal(authRes.status, 302);
  const location = new URL(authRes.headers.get("location"));
  assert.equal(location.searchParams.get("state"), state);
  const code = location.searchParams.get("code");
  assert.ok(code);

  const tokenParams = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (authStyle === "basic") {
    headers.Authorization = `Basic ${btoa(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`)}`;
  } else if (authStyle === "post") {
    tokenParams.set("client_id", clientId);
    tokenParams.set("client_secret", clientSecret);
  } else if (authStyle === "none") {
    tokenParams.set("client_id", clientId);
  }

  const tokenRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers,
      body: tokenParams.toString(),
    }),
    env,
  );
  assert.equal(tokenRes.status, 200);
  const tokens = await tokenRes.json();
  return { code, tokens, verifier, challenge };
}

async function rpcCall(pathName, token, body, env = TEST_ENV) {
  return worker.fetch(
    new Request(`${TEST_ORIGIN}${pathName}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
  );
}

// CSP de /authorize: protege el formulario sin form-action (rompería redirects multi-salto).
function assertAuthorizeCsp(csp) {
  assert.ok(csp, "falta Content-Security-Policy");
  assert.ok(csp.includes("default-src 'none'"));
  assert.ok(csp.includes("base-uri 'self'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(!csp.includes("form-action"), `CSP no debe incluir form-action: ${csp}`);
}

// ───────────────────────── 1. Discovery OAuth y 401 ─────────────────────────

test("OAuth metadata RFC 9728 / RFC 8414 / OIDC, /health y 401 con WWW-Authenticate", async () => {
  const pr1 = await worker.fetch(new Request(`${TEST_ORIGIN}/.well-known/oauth-protected-resource`), TEST_ENV);
  assert.equal(pr1.status, 200);
  assert.equal(pr1.headers.get("access-control-allow-origin"), "*");
  const pr1Json = await pr1.json();
  assert.equal(pr1Json.resource, `${TEST_ORIGIN}/mcp`);
  assert.deepEqual(pr1Json.authorization_servers, [TEST_ORIGIN]);
  assert.deepEqual(pr1Json.bearer_methods_supported, ["header"]);
  assert.deepEqual(pr1Json.scopes_supported, ["mcp:read", "mcp:write"]);

  const pr2 = await worker.fetch(new Request(`${TEST_ORIGIN}/.well-known/oauth-protected-resource/mcp`), TEST_ENV);
  assert.equal(pr2.status, 200);
  assert.deepEqual(await pr2.json(), pr1Json);

  const as1 = await worker.fetch(new Request(`${TEST_ORIGIN}/.well-known/oauth-authorization-server`), TEST_ENV);
  assert.equal(as1.status, 200);
  const as1Json = await as1.json();
  assert.equal(as1Json.issuer, TEST_ORIGIN);
  assert.equal(as1Json.authorization_endpoint, `${TEST_ORIGIN}/authorize`);
  assert.equal(as1Json.token_endpoint, `${TEST_ORIGIN}/token`);
  assert.equal(as1Json.registration_endpoint, `${TEST_ORIGIN}/register`);
  assert.deepEqual(as1Json.code_challenge_methods_supported, ["S256"]);
  assert.ok(as1Json.token_endpoint_auth_methods_supported.includes("client_secret_basic"));
  assert.ok(as1Json.token_endpoint_auth_methods_supported.includes("client_secret_post"));

  const oidc = await worker.fetch(new Request(`${TEST_ORIGIN}/.well-known/openid-configuration`), TEST_ENV);
  assert.equal(oidc.status, 200);
  assert.deepEqual(await oidc.json(), as1Json);

  const health = await worker.fetch(new Request(`${TEST_ORIGIN}/health`), TEST_ENV);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: "espaldera-shift-mcp" });

  // POST /mcp sin token -> 401 con WWW-Authenticate
  const unauth = await rpcCall("/mcp", null, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(unauth.status, 401);
  const wwwAuth = unauth.headers.get("www-authenticate") || "";
  assert.match(wwwAuth, /^Bearer realm="shift-mcp", resource_metadata="https:\/\/shift-mcp\.example\.workers\.dev\/\.well-known\/oauth-protected-resource"$/);

  // POST / sin token -> 401 también
  const unauthRoot = await rpcCall("/", null, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(unauthRoot.status, 401);
});

// ───────────────────────── 2. Flujo OAuth 2.1 + PKCE S256 y DCR ─────────────────────────

test("Flujo OAuth 2.1 + PKCE S256 completo: GET/POST /authorize, XSS, Basic/Post, reuso, refresh, expiración y DCR", async () => {
  // GET /authorize devuelve HTML seguro y escapa parámetros maliciosos contra XSS
  const maliciousState = '"><script>alert(1)</script>';
  const getUrl = new URL(`${TEST_ORIGIN}/authorize`);
  getUrl.searchParams.set("response_type", "code");
  getUrl.searchParams.set("client_id", TEST_ENV.MCP_CLIENT_ID);
  getUrl.searchParams.set("redirect_uri", "https://gemini.google.com/oauth/callback");
  getUrl.searchParams.set("state", maliciousState);
  getUrl.searchParams.set("code_challenge", await sha256Base64Url("v1"));
  getUrl.searchParams.set("code_challenge_method", "S256");

  const getRes = await worker.fetch(new Request(getUrl), TEST_ENV);
  assert.equal(getRes.status, 200);
  assert.match(getRes.headers.get("content-type"), /text\/html/);
  assert.equal(getRes.headers.get("x-frame-options"), "DENY");
  assertAuthorizeCsp(getRes.headers.get("content-security-policy"));
  assert.equal(getRes.headers.get("cache-control"), "no-store");
  const html = await getRes.text();
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"));

  // redirect_uri no-HTTPS público rechazado (400) y javascript: rechazado (400)
  for (const badRedirect of ["http://evil.example/cb", "javascript:alert(1)", "https://ok.example/cb#frag"]) {
    const badUrl = new URL(`${TEST_ORIGIN}/authorize`);
    badUrl.searchParams.set("response_type", "code");
    badUrl.searchParams.set("client_id", TEST_ENV.MCP_CLIENT_ID);
    badUrl.searchParams.set("redirect_uri", badRedirect);
    const badRes = await worker.fetch(new Request(badUrl), TEST_ENV);
    assert.equal(badRes.status, 400);
  }

  // POST /authorize con passcode incorrecto -> 403
  const wrongPassForm = new URLSearchParams({
    response_type: "code",
    client_id: TEST_ENV.MCP_CLIENT_ID,
    redirect_uri: "https://gemini.google.com/oauth/callback",
    state: "st1",
    passcode: "wrong-passcode",
  });
  const wrongPassRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: wrongPassForm.toString(),
    }),
    TEST_ENV,
  );
  assert.equal(wrongPassRes.status, 403);
  assertAuthorizeCsp(wrongPassRes.headers.get("content-security-policy"));
  assert.match(await wrongPassRes.text(), /Clave incorrecta/);

  // Flujo exitoso con client_secret_basic + PKCE S256
  const basicFlow = await performFullOAuthCodeGrant({ authStyle: "basic" });
  assert.equal(basicFlow.tokens.token_type, "Bearer");
  assert.equal(basicFlow.tokens.expires_in, 3600);
  assert.ok(basicFlow.tokens.access_token);
  assert.ok(basicFlow.tokens.refresh_token);

  // Reuso del mismo authorization code -> 400 invalid_grant
  const replayParams = new URLSearchParams({
    grant_type: "authorization_code",
    code: basicFlow.code,
    redirect_uri: "https://gemini.google.com/oauth/callback",
    code_verifier: basicFlow.verifier,
    client_id: TEST_ENV.MCP_CLIENT_ID,
    client_secret: TEST_ENV.MCP_CLIENT_SECRET,
  });
  const replayRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: replayParams.toString(),
    }),
    TEST_ENV,
  );
  assert.equal(replayRes.status, 400);
  assert.equal(replayRes.headers.get("cache-control"), "no-store");
  assert.equal((await replayRes.json()).error, "invalid_grant");

  // Flujo exitoso con client_secret_post
  const postFlow = await performFullOAuthCodeGrant({ authStyle: "post" });
  assert.ok(postFlow.tokens.access_token);

  // Rechazo de code_verifier incorrecto
  const wrongVerifierChallenge = await sha256Base64Url("correct-verifier-123");
  const authForm2 = new URLSearchParams({
    response_type: "code",
    client_id: TEST_ENV.MCP_CLIENT_ID,
    redirect_uri: "http://localhost:4321/cb",
    code_challenge: wrongVerifierChallenge,
    code_challenge_method: "S256",
    passcode: TEST_ENV.MCP_PASSCODE,
  });
  const authRes2 = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: authForm2.toString(),
    }),
    TEST_ENV,
  );
  assert.equal(authRes2.status, 302);
  const code2 = new URL(authRes2.headers.get("location")).searchParams.get("code");

  const badVerifierRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code2,
        redirect_uri: "http://localhost:4321/cb",
        code_verifier: "wrong-verifier-999",
        client_id: TEST_ENV.MCP_CLIENT_ID,
        client_secret: TEST_ENV.MCP_CLIENT_SECRET,
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(badVerifierRes.status, 400);
  assert.equal((await badVerifierRes.json()).error, "invalid_grant");

  // Rechazo de client_secret incorrecto
  const badSecretRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: code2,
        redirect_uri: "http://localhost:4321/cb",
        code_verifier: "correct-verifier-123",
        client_id: TEST_ENV.MCP_CLIENT_ID,
        client_secret: "wrong-secret",
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(badSecretRes.status, 401);
  assert.equal((await badSecretRes.json()).error, "invalid_client");

  // Renovación exitosa con grant_type=refresh_token
  const refreshRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: basicFlow.tokens.refresh_token,
        client_id: TEST_ENV.MCP_CLIENT_ID,
        client_secret: TEST_ENV.MCP_CLIENT_SECRET,
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(refreshRes.status, 200);
  const refreshed = await refreshRes.json();
  assert.ok(refreshed.access_token);
  assert.ok(refreshed.refresh_token);

  // Token alterado o expirado rechazado con 401
  const tamperedToken = `${basicFlow.tokens.access_token.slice(0, -4)}AAAA`;
  const tamperedRes = await rpcCall("/mcp", tamperedToken, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(tamperedRes.status, 401);

  const expiredToken = await signToken(
    { typ: "access", sub: "owner", client_id: TEST_ENV.MCP_CLIENT_ID, exp: Math.floor(Date.now() / 1000) - 60 },
    TEST_ENV,
  );
  const expiredRes = await rpcCall("/mcp", expiredToken, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(expiredRes.status, 401);

  // Fail-closed si faltan secretos de servidor
  const misconfigRes = await rpcCall("/mcp", basicFlow.tokens.access_token, { jsonrpc: "2.0", id: 1, method: "ping" }, {});
  assert.equal(misconfigRes.status, 401);

  // Flujo Dynamic Client Registration (POST /register) + PKCE completo
  const dcrRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Synthetic MCP Client",
        redirect_uris: ["http://127.0.0.1:9999/callback"],
        token_endpoint_auth_method: "client_secret_post",
      }),
    }),
    TEST_ENV,
  );
  assert.equal(dcrRes.status, 201);
  const dcrClient = await dcrRes.json();
  assert.ok(dcrClient.client_id.startsWith("dcr_"));
  assert.ok(dcrClient.client_secret);

  // DCR rechaza redirect_uri distinto al registrado
  const dcrBadRedirectUrl = new URL(`${TEST_ORIGIN}/authorize`);
  dcrBadRedirectUrl.searchParams.set("response_type", "code");
  dcrBadRedirectUrl.searchParams.set("client_id", dcrClient.client_id);
  dcrBadRedirectUrl.searchParams.set("redirect_uri", "https://other.example/cb");
  const dcrBadRes = await worker.fetch(new Request(dcrBadRedirectUrl), TEST_ENV);
  assert.equal(dcrBadRes.status, 400);

  // DCR con redirect_uri exacto obtiene access_token válido
  const dcrFlow = await performFullOAuthCodeGrant({
    clientId: dcrClient.client_id,
    clientSecret: dcrClient.client_secret,
    redirectUri: "http://127.0.0.1:9999/callback",
    authStyle: "post",
  });
  const dcrPing = await rpcCall("/mcp", dcrFlow.tokens.access_token, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(dcrPing.status, 200);
  assert.deepEqual((await dcrPing.json()).result, {});
});

test("Compatibilidad Gemini Cloud MCP: CSP sin form-action (redirects multi-salto), Basic + body en /token y saneamiento de saltos de línea en secretos", async () => {
  clearWorkerDataCache();
  const redirectUri = "https://oauth.gemini-client.example/v1/callback?src=mcp";

  // 1. GET /authorize no restringe form-action (rompe redirects multi-salto de Google)
  const getUrl = new URL(`${TEST_ORIGIN}/authorize`);
  getUrl.searchParams.set("response_type", "code");
  getUrl.searchParams.set("client_id", TEST_ENV.MCP_CLIENT_ID);
  getUrl.searchParams.set("redirect_uri", redirectUri);
  getUrl.searchParams.set("state", "csp-check");
  const getRes = await worker.fetch(new Request(getUrl), TEST_ENV);
  assert.equal(getRes.status, 200);
  const getCsp = getRes.headers.get("content-security-policy") || "";
  assertAuthorizeCsp(getCsp);
  assert.ok(!getCsp.includes("*"));

  // 2. POST /authorize con error 403 usa la misma CSP sin form-action
  const wrongPassRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        response_type: "code",
        client_id: TEST_ENV.MCP_CLIENT_ID,
        redirect_uri: redirectUri,
        state: "csp-check",
        passcode: "not-the-passcode",
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(wrongPassRes.status, 403);
  assertAuthorizeCsp(wrongPassRes.headers.get("content-security-policy"));

  // 3. POST /token con Authorization: Basic + client_id/client_secret coincidentes en el body -> 200
  const verifier = "synthetic-dual-auth-verifier-0123456789";
  const challenge = await sha256Base64Url(verifier);
  const authRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        response_type: "code",
        client_id: TEST_ENV.MCP_CLIENT_ID,
        redirect_uri: redirectUri,
        code_challenge: challenge,
        code_challenge_method: "S256",
        passcode: TEST_ENV.MCP_PASSCODE,
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(authRes.status, 302);
  const code = new URL(authRes.headers.get("location")).searchParams.get("code");
  assert.ok(code);

  const basicHeader = `Basic ${btoa(`${encodeURIComponent(TEST_ENV.MCP_CLIENT_ID)}:${encodeURIComponent(TEST_ENV.MCP_CLIENT_SECRET)}`)}`;

  // Primero: Basic + body.client_secret discrepante -> 401 invalid_client (y no consume el code)
  const mismatchRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: basicHeader,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: TEST_ENV.MCP_CLIENT_ID,
        client_secret: "different-body-secret",
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(mismatchRes.status, 401);
  assert.equal((await mismatchRes.json()).error, "invalid_client");

  // Luego: Basic + body.client_secret coincidente -> 200 con tokens
  const dualAuthRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: basicHeader,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: TEST_ENV.MCP_CLIENT_ID,
        client_secret: TEST_ENV.MCP_CLIENT_SECRET,
      }).toString(),
    }),
    TEST_ENV,
  );
  assert.equal(dualAuthRes.status, 200);
  const dualTokens = await dualAuthRes.json();
  assert.ok(dualTokens.access_token);
  assert.ok(dualTokens.refresh_token);

  // 4. Saneamiento de \r\n al inicio/fin de MCP_PASSCODE, MCP_CLIENT_SECRET, MCP_SIGNING_SECRET y GITHUB_TOKEN
  const cleanSecretEnv = {
    ESPALDERA_REPO: "synthetic/espaldera-data",
    GITHUB_TOKEN: "synthetic-gh-token-newline-test",
    MCP_CLIENT_ID: "synthetic-client-nl",
    MCP_CLIENT_SECRET: "secret with space+123",
    MCP_PASSCODE: "pass with space 99",
    MCP_SIGNING_SECRET: "signing-secret-xyz",
  };
  const dirtySecretEnv = {
    ESPALDERA_REPO: "synthetic/espaldera-data",
    GITHUB_TOKEN: `\r\n${cleanSecretEnv.GITHUB_TOKEN}\n\r`,
    MCP_CLIENT_ID: ` ${cleanSecretEnv.MCP_CLIENT_ID}\n`,
    MCP_CLIENT_SECRET: `\r\n${cleanSecretEnv.MCP_CLIENT_SECRET}\r\n`,
    MCP_PASSCODE: `\n${cleanSecretEnv.MCP_PASSCODE}\r\n`,
    MCP_SIGNING_SECRET: `\r\n${cleanSecretEnv.MCP_SIGNING_SECRET}\n`,
  };

  // El cliente envía las credenciales limpias (sin \r\n) contra un Worker con secretos pegados con \r\n
  const nlVerifier = "synthetic-nl-verifier-abcdef0123456789";
  const nlChallenge = await sha256Base64Url(nlVerifier);
  const nlAuthRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        response_type: "code",
        client_id: cleanSecretEnv.MCP_CLIENT_ID,
        redirect_uri: redirectUri,
        code_challenge: nlChallenge,
        code_challenge_method: "S256",
        passcode: cleanSecretEnv.MCP_PASSCODE,
      }).toString(),
    }),
    dirtySecretEnv,
  );
  assert.equal(nlAuthRes.status, 302);
  const nlCode = new URL(nlAuthRes.headers.get("location")).searchParams.get("code");

  const nlTokenRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${encodeURIComponent(cleanSecretEnv.MCP_CLIENT_ID)}:${encodeURIComponent(cleanSecretEnv.MCP_CLIENT_SECRET)}`)}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: nlCode,
        redirect_uri: redirectUri,
        code_verifier: nlVerifier,
        client_id: cleanSecretEnv.MCP_CLIENT_ID,
        client_secret: cleanSecretEnv.MCP_CLIENT_SECRET,
      }).toString(),
    }),
    dirtySecretEnv,
  );
  assert.equal(nlTokenRes.status, 200);
  const nlTokens = await nlTokenRes.json();

  // El access_token emitido bajo dirtySecretEnv verifica igual bajo cleanSecretEnv (clave de firma idéntica)
  const pingClean = await rpcCall("/mcp", nlTokens.access_token, { jsonrpc: "2.0", id: 1, method: "ping" }, cleanSecretEnv);
  assert.equal(pingClean.status, 200);

  // GITHUB_TOKEN con \r\n llega limpio en Authorization y comparte huella de caché con el token limpio
  const wrappedData = buildSyntheticWrappedDataJson("2026-11-30");
  let ghCalls = 0;
  await withMockedFetch(
    async (_url, init) => {
      ghCalls += 1;
      assert.equal(init.headers.Authorization, `Bearer ${cleanSecretEnv.GITHUB_TOKEN}`);
      return new Response(JSON.stringify(wrappedData), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    async () => {
      const r1 = await rpcCall(
        "/mcp",
        nlTokens.access_token,
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_today_snapshot", arguments: { date: "2026-11-30" } } },
        dirtySecretEnv,
      );
      assert.equal(r1.status, 200);
      assert.equal(ghCalls, 1);

      // Segunda llamada con cleanSecretEnv reutiliza la misma entrada de caché (misma huella SHA-256)
      const r2 = await rpcCall(
        "/mcp",
        nlTokens.access_token,
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_today_snapshot", arguments: { date: "2026-11-30" } } },
        cleanSecretEnv,
      );
      assert.equal(r2.status, 200);
      assert.equal(ghCalls, 1);
    },
  );
});

// ───────────────────────── 3. Streamable HTTP: 9 tools, 3 resources, 2 prompts ─────────────────────────

test("Streamable HTTP (/mcp y /): protocolo, 13 herramientas, privacidad estricta, 3 recursos, 2 prompts, CORS y errores", async () => {
  clearWorkerDataCache();
  const TODAY = "2026-11-30";
  const wrappedData = buildSyntheticWrappedDataJson(TODAY, { withZones: true });
  let fetchCalls = 0;

  const { tokens } = await performFullOAuthCodeGrant({ authStyle: "basic" });
  const token = tokens.access_token;

  // CORS OPTIONS, DELETE /mcp -> 204, GET /mcp sin token -> 401, GET /mcp con Bearer -> 405
  const optRes = await worker.fetch(new Request(`${TEST_ORIGIN}/mcp`, { method: "OPTIONS" }), TEST_ENV);
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("access-control-allow-origin"), "*");
  assert.match(optRes.headers.get("access-control-allow-methods"), /POST/);

  const delRes = await worker.fetch(new Request(`${TEST_ORIGIN}/mcp`, { method: "DELETE" }), TEST_ENV);
  assert.equal(delRes.status, 204);

  const getUnauthRes = await worker.fetch(new Request(`${TEST_ORIGIN}/mcp`, { method: "GET" }), TEST_ENV);
  assert.equal(getUnauthRes.status, 401);
  assert.match(
    getUnauthRes.headers.get("www-authenticate") || "",
    /^Bearer realm="shift-mcp", resource_metadata="https:\/\/shift-mcp\.example\.workers\.dev\/\.well-known\/oauth-protected-resource"$/,
  );

  const getAuthRes = await worker.fetch(
    new Request(`${TEST_ORIGIN}/mcp`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    }),
    TEST_ENV,
  );
  assert.equal(getAuthRes.status, 405);
  assert.equal(getAuthRes.headers.get("allow"), "POST, DELETE, OPTIONS");

  await withMockedFetch(
    async (url, init) => {
      fetchCalls += 1;
      assert.match(String(url), /\/repos\/synthetic\/espaldera-data\/contents\/data\.json$/);
      assert.equal(init.headers.Authorization, `Bearer ${TEST_ENV.GITHUB_TOKEN}`);
      return new Response(JSON.stringify(wrappedData), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    async () => {
      // initialize en /mcp y negociación de versión
      const initRes = await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
      });
      assert.equal(initRes.status, 200);
      const initJson = await initRes.json();
      assert.equal(initJson.result.protocolVersion, "2025-06-18");
      assert.equal(initJson.result.serverInfo.name, "espaldera-shift-mcp");
      assert.ok(initJson.result.instructions.includes("Coach personal de Shift"));

      // notifications/initialized -> 202 vacío
      const notifRes = await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        method: "notifications/initialized",
      });
      assert.equal(notifRes.status, 202);
      assert.equal(await notifRes.text(), "");

      // ping en raíz `/`
      const pingRes = await rpcCall("/", token, { jsonrpc: "2.0", id: 2, method: "ping" });
      assert.equal(pingRes.status, 200);
      assert.deepEqual((await pingRes.json()).result, {});

      // tools/list: 10 de lectura y 3 de escritura (solo comidas)
      const listToolsRes = await rpcCall("/mcp", token, { jsonrpc: "2.0", id: 3, method: "tools/list" });
      const listToolsJson = await listToolsRes.json();
      assert.equal(listToolsJson.result.tools.length, 13);
      const toolNames = listToolsJson.result.tools.map((t) => t.name);
      assert.deepEqual(toolNames, [
        "get_today_snapshot",
        "get_bevel_summary",
        "compare_periods",
        "get_strength_progression",
        "get_muscle_readiness",
        "get_habit_correlations",
        "get_weekly_review",
        "get_long_term_health",
        "get_raw_day_detail",
        "get_meals",
        "log_meal",
        "update_meal",
        "delete_meal",
      ]);
      const writeTools = ["log_meal", "update_meal", "delete_meal"];
      for (const tool of listToolsJson.result.tools.filter((t) => writeTools.includes(t.name))) {
        assert.equal(tool.annotations.readOnlyHint, false);
      }
      for (const tool of listToolsJson.result.tools.filter((t) => !writeTools.includes(t.name))) {
        assert.equal(tool.annotations.readOnlyHint, true);
        assert.equal(tool.annotations.destructiveHint, false);
        assert.equal(tool.annotations.idempotentHint, true);
        assert.equal(tool.annotations.openWorldHint, false);
        assert.equal(tool.inputSchema.type, "object");
      }

      async function callTool(name, args = {}) {
        const res = await rpcCall("/mcp", token, {
          jsonrpc: "2.0",
          id: `call-${name}`,
          method: "tools/call",
          params: { name, arguments: args },
        });
        assert.equal(res.status, 200);
        const rpc = await res.json();
        assert.equal(rpc.error, undefined);
        assert.notEqual(rpc.result.isError, true, `Tool ${name} failed: ${rpc.result.content?.[0]?.text}`);
        const text = rpc.result.content[0].text;
        const parsed = JSON.parse(text);
        assert.deepEqual(parsed, rpc.result.structuredContent);
        return { text, data: parsed };
      }

      // 1. get_today_snapshot: sin reviews/wins ni títulos de calendario
      const snap = await callTool("get_today_snapshot", { date: TODAY });
      assert.equal(snap.data.date, TODAY);
      assert.equal(snap.data.dataPending, false);
      assert.ok(snap.data.recovery && typeof snap.data.recovery.score === "number");
      assert.ok(snap.data.sleep && snap.data.sleep.min > 0);
      assert.ok(snap.data.calBusy && typeof snap.data.calBusy.nightBusy === "boolean");
      assert.ok(!snap.text.includes("SECRET_REVIEW"));
      assert.ok(!snap.text.includes("SECRET_WIN"));
      assert.ok(!snap.text.includes("SECRET_CALENDAR_EVENT_TITLE"));
      assert.ok(!snap.text.includes("SHOULD_NEVER_LEAK"));

      // 2. get_bevel_summary
      const bevel = await callTool("get_bevel_summary", { days: 30, endDate: TODAY });
      assert.equal(bevel.data.range.days, 30);
      assert.ok(bevel.data.trainingLoads.cardio);
      assert.ok(bevel.data.trainingLoads.muscular);
      assert.ok(bevel.data.cardioFocus && bevel.data.cardioFocus.focus);

      // 3. compare_periods
      const comp = await callTool("compare_periods", { preset: "7d_vs_prev7d", today: TODAY });
      assert.equal(comp.data.preset, "7d_vs_prev7d");
      assert.ok(Array.isArray(comp.data.highlights));

      // 4. get_strength_progression
      const strength = await callTool("get_strength_progression", { days: 90, today: TODAY });
      assert.ok(strength.data.count >= 3);
      const stalledOnly = await callTool("get_strength_progression", { days: 90, onlyStalled: true, today: TODAY });
      assert.ok(stalledOnly.data.exercises.every((e) => e.stalled === true));

      // 5. get_muscle_readiness: 11 grupos + ranking d1–d5
      const muscle = await callTool("get_muscle_readiness", { date: TODAY, days: 7 });
      assert.equal(muscle.data.groups.length, 11);
      assert.equal(muscle.data.ranking.length, 5);
      assert.deepEqual(
        muscle.data.ranking.map((r) => r.rid).sort(),
        ["d1", "d2", "d3", "d4", "d5"],
      );

      // 6. get_habit_correlations
      const corr = await callTool("get_habit_correlations", { days: 60, minGroupN: 5, today: TODAY });
      assert.ok(corr.data.habits.items.length >= 8);
      assert.ok(corr.data.habits.missedYesterday.some((h) => h.id === "o_creatine"));
      assert.ok(corr.data.correlations.length > 0);
      assert.ok(corr.data.correlations.some((c) => c.reliable === true && c.whenTrue.n >= 5));

      // 7. get_weekly_review: sin reviews/wins por defecto, con ellos solo si includeNotes: true
      const weeklyDefault = await callTool("get_weekly_review", { mondayKey: TODAY, weeks: 2 });
      assert.equal(weeklyDefault.data.notesIncluded, false);
      assert.equal(weeklyDefault.data.weeks.length, 2);
      assert.equal(typeof weeklyDefault.data.weeks[0].compliance.extraActivities, "number");
      assert.equal(typeof weeklyDefault.data.weeks[0].compliance.extraActivityMin, "number");
      assert.ok(!weeklyDefault.text.includes("SECRET_REVIEW"));
      assert.ok(!weeklyDefault.text.includes("SECRET_WIN"));
      assert.equal("review" in weeklyDefault.data.weeks[0], false);
      assert.equal("wins" in weeklyDefault.data.weeks[0], false);

      const weeklyWithNotes = await callTool("get_weekly_review", { mondayKey: TODAY, weeks: 2, includeNotes: true });
      assert.equal(weeklyWithNotes.data.notesIncluded, true);
      assert.ok(weeklyWithNotes.text.includes("SECRET_REVIEW_GOOD_CURRENT"));
      assert.ok(weeklyWithNotes.text.includes("SECRET_WIN_TODAY"));

      // 8. get_long_term_health
      const longTerm = await callTool("get_long_term_health", { weeks: 26, today: TODAY });
      assert.ok(longTerm.data.summary.weeksWithHealth >= 4);
      assert.ok(longTerm.data.summary.totalWorkouts > 0);

      // 9. get_raw_day_detail: sin reviews/wins por defecto; sí con includeJournal: true
      const rawDefault = await callTool("get_raw_day_detail", { from: shift(TODAY, -2), to: TODAY });
      assert.equal(rawDefault.data.daysCount, 3);
      assert.equal(rawDefault.data.journalIncluded, false);
      assert.ok(!rawDefault.text.includes("SECRET_REVIEW"));
      assert.ok(!rawDefault.text.includes("SECRET_WIN"));

      const rawWithJournal = await callTool("get_raw_day_detail", { from: TODAY, to: TODAY, includeJournal: true });
      assert.equal(rawWithJournal.data.journalIncluded, true);
      assert.ok(rawWithJournal.text.includes("SECRET_WIN_TODAY"));
      assert.ok(rawWithJournal.text.includes("SECRET_REVIEW_GOOD_CURRENT"));

      // Caché del Worker: todas las llamadas previas compartieron una sola lectura a GitHub
      assert.equal(fetchCalls, 1);

      // refresh: true fuerza una nueva lectura
      await callTool("get_today_snapshot", { date: TODAY, refresh: true });
      assert.equal(fetchCalls, 2);

      // resources/list + resources/read (3 recursos)
      const resList = await (await rpcCall("/mcp", token, { jsonrpc: "2.0", id: 10, method: "resources/list" })).json();
      assert.equal(resList.result.resources.length, 3);
      assert.deepEqual(
        resList.result.resources.map((r) => r.uri),
        ["shift://digest/latest", "shift://schema/metrics", "shift://catalog/exercises"],
      );

      const digestRes = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 11,
        method: "resources/read",
        params: { uri: "shift://digest/latest" },
      })).json();
      const digestText = digestRes.result.contents[0].text;
      const digestJson = JSON.parse(digestText);
      assert.equal(digestJson.meta.journalIncluded, false);
      assert.equal(digestJson.journal, undefined);
      assert.ok(!digestText.includes("SECRET_REVIEW"));
      assert.ok(!digestText.includes("SECRET_WIN"));

      const schemaRes = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 12,
        method: "resources/read",
        params: { uri: "shift://schema/metrics" },
      })).json();
      const schemaJson = JSON.parse(schemaRes.result.contents[0].text);
      assert.equal(schemaJson.privacyDefaults.notesAndWinsExcludedByDefault, true);
      assert.ok(schemaJson.lowImpactRules.constraints.includes("alwaysOfferNoJumpAlt"));
      assert.deepEqual(schemaJson.workoutKinds, ["run", "sport", "cardio", "bike", "strength", "walk", "mobility", "other"]);
      assert.equal(schemaJson.workoutKindLabels.sport, "Deporte");
      assert.equal(schemaJson.workoutKindLabels.mobility, "Movilidad");
      assert.ok(schemaJson.thresholds.extraActivityRule.walkRule.includes("HIKING"));

      const catalogRes = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 13,
        method: "resources/read",
        params: { uri: "shift://catalog/exercises" },
      })).json();
      const catalogJson = JSON.parse(catalogRes.result.contents[0].text);
      assert.ok(catalogJson.totalExercises > 20);
      assert.ok(catalogJson.exercises.some((e) => e.id === "cus_band_pull"));

      // prompts/list + prompts/get (2 prompts)
      const pList = await (await rpcCall("/mcp", token, { jsonrpc: "2.0", id: 14, method: "prompts/list" })).json();
      assert.deepEqual(
        pList.result.prompts.map((p) => p.name),
        ["weekly_coaching_review", "monthly_deep_dive"],
      );

      const pWeekly = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 15,
        method: "prompts/get",
        params: { name: "weekly_coaching_review", arguments: { mondayKey: "2026-11-23" } },
      })).json();
      assert.equal(pWeekly.result.messages.length, 1);
      assert.ok(pWeekly.result.messages[0].content.text.includes("2026-11-23"));

      const pMonthly = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 16,
        method: "prompts/get",
        params: { name: "monthly_deep_dive" },
      })).json();
      assert.equal(pMonthly.result.messages.length, 1);
      assert.ok(pMonthly.result.messages[0].content.text.includes("get_habit_correlations"));

      // Errores: -32601 método desconocido, -32602 herramienta desconocida, batch vacío -32600, isError: true (>14 días)
      const unknownMethod = await (await rpcCall("/mcp", token, { jsonrpc: "2.0", id: 20, method: "does/notExist" })).json();
      assert.equal(unknownMethod.error.code, -32601);

      const unknownTool = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: { name: "delete_everything", arguments: {} },
      })).json();
      assert.equal(unknownTool.error.code, -32602);

      const emptyBatch = await (await rpcCall("/mcp", token, [])).json();
      assert.equal(emptyBatch.error.code, -32600);

      const tooManyDays = await (await rpcCall("/mcp", token, {
        jsonrpc: "2.0",
        id: 22,
        method: "tools/call",
        params: { name: "get_raw_day_detail", arguments: { from: "2026-11-01", to: "2026-11-30" } },
      })).json();
      assert.equal(tooManyDays.result.isError, true);
      assert.match(tooManyDays.result.content[0].text, /14/);
    },
  );
});

test("get_bevel_summary devuelve cardioFocus: null explícito cuando los entrenos no tienen zonas de pulso", async () => {
  clearWorkerDataCache();
  const TODAY = "2026-11-30";
  const noHrData = buildSyntheticWrappedDataJson(TODAY, { withZones: false });
  const { tokens } = await performFullOAuthCodeGrant({ authStyle: "post" });

  await withMockedFetch(
    async () => new Response(JSON.stringify(noHrData), { status: 200 }),
    async () => {
      const res = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_bevel_summary", arguments: { days: 30, endDate: TODAY } },
      });
      const rpc = await res.json();
      assert.equal(rpc.result.structuredContent.cardioFocus, null);
      assert.equal(rpc.result.structuredContent.hrZoneCoverage.withZones, 0);
    },
  );
});

// ───────────────────────── 4. dataLoader.mjs local ─────────────────────────

test("dataLoader.mjs: ESPALDERA_DATA_DIR temporal, caché TTL 60 s, refresh: true y fallback GITHUB_TOKEN", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "shift-mcp-loader-"));
  try {
    const initial = buildSyntheticWrappedDataJson("2026-11-30");
    await writeFile(path.join(dir, "data.json"), JSON.stringify(initial), "utf8");
    await mkdir(path.join(dir, "health"), { recursive: true });
    await writeFile(
      path.join(dir, "health", "workouts.json"),
      JSON.stringify([
        { id: "extra-bike-1", type: "Bike", kind: "bike", start: "2026-11-29T08:00:00", end: "2026-11-29T08:30:00", min: 30 },
      ]),
      "utf8",
    );

    let fakeNow = 1_000_000;
    const loader = createLocalDataLoader({ dataDir: dir, ttlMs: 60_000, now: () => fakeNow });

    const s1 = await loader();
    assert.ok(s1.workouts.some((w) => w.id === "extra-bike-1"));
    assert.equal(s1["@ghToken"], undefined);

    // Modifica data.json en disco: dentro del TTL sigue sirviendo caché
    const updated = { ...initial, runLevel: { v: 5, at: 1796000001000 } };
    await writeFile(path.join(dir, "data.json"), JSON.stringify(updated), "utf8");

    fakeNow += 30_000;
    const s2 = await loader();
    assert.equal(s2.runLevel, undefined);

    // refresh: true omite caché y lee la actualización
    const s3 = await loader({ refresh: true });
    assert.equal(s3.runLevel, 5);

    // Fallback GITHUB_TOKEN con fetch mockeado (deshabilitando gh CLI local)
    let ghFetchCount = 0;
    const tokenLoader = createLocalDataLoader({
      dataDir: "",
      repo: "synthetic/espaldera-data",
      githubToken: "synthetic-local-fallback-token",
      disableGh: true,
      fetchImpl: async (url, init) => {
        ghFetchCount += 1;
        assert.match(String(url), /\/repos\/synthetic\/espaldera-data\/contents\/data\.json$/);
        assert.equal(init.headers.Authorization, "Bearer synthetic-local-fallback-token");
        return new Response(JSON.stringify(updated), { status: 200 });
      },
    });
    const sToken = await tokenLoader();
    assert.equal(ghFetchCount, 1);
    assert.equal(sToken.runLevel, 5);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ───────────────────────── 5. Integración stdio real (node mcp/server.mjs) ─────────────────────────

test("Integración stdio real con `node mcp/server.mjs` y ESPALDERA_DATA_DIR sintético", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "shift-mcp-stdio-"));
  const TODAY = "2026-11-30";
  try {
    await writeFile(path.join(dir, "data.json"), JSON.stringify(buildSyntheticWrappedDataJson(TODAY)), "utf8");

    const child = spawn(process.execPath, [SERVER_PATH], {
      env: { ...process.env, ESPALDERA_DATA_DIR: dir },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on("data", (c) => stdoutChunks.push(c));
    child.stderr.on("data", (c) => stderrChunks.push(c));

    const requests = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_today_snapshot", arguments: { date: TODAY } } },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "compare_periods", arguments: { preset: "7d_vs_prev7d", today: TODAY } } },
    ];

    for (const req of requests) {
      child.stdin.write(`${JSON.stringify(req)}\n`);
    }
    child.stdin.end();

    const exitCode = await new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });

    const stderrText = Buffer.concat(stderrChunks).toString("utf8");
    assert.equal(exitCode, 0, `server.mjs salió con código ${exitCode}. stderr: ${stderrText}`);

    const lines = Buffer.concat(stdoutChunks)
      .toString("utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    // 4 respuestas (la notificación notifications/initialized no debe emitir nada)
    assert.equal(lines.length, 4);
    const responses = lines.map((l) => JSON.parse(l));
    assert.deepEqual(responses.map((r) => r.id), [1, 2, 3, 4]);

    assert.equal(responses[0].result.protocolVersion, "2025-11-25");
    assert.equal(responses[0].result.serverInfo.name, "espaldera-shift-mcp");
    assert.equal(responses[1].result.tools.length, 9);

    const snap = responses[2].result.structuredContent;
    assert.equal(snap.date, TODAY);
    assert.equal(snap.dataPending, false);
    assert.ok(!responses[2].result.content[0].text.includes("SECRET_REVIEW"));
    assert.ok(!responses[2].result.content[0].text.includes("SECRET_WIN"));

    const comp = responses[3].result.structuredContent;
    assert.equal(comp.preset, "7d_vs_prev7d");
    assert.ok(comp.deltas && comp.current && comp.previous);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("MCP get_muscle_readiness y get_raw_day_detail soportan workoutLinks y deportes", async () => {
  clearWorkerDataCache();
  const TODAY = "2026-11-25";
  const data = {
    workouts: {
      v: [
        { id: "2026-11-24T19:00-sport", type: "Fútbol", kind: "sport", exerciseType: "SOCCER", start: "2026-11-24T19:00:00", min: 60 },
      ],
      at: 1796000000000,
    },
    workoutLinks: {
      v: { "2026-11-24T19:00-sport": "d3" },
      at: 1796000000000,
    },
    weekPlan: {
      v: { "2026-11-23": { office: Array(7).fill(false), night: Array(7).fill(false), plan: ["d1", null, "d2", "d3", null, "d4", null] } },
      at: 1796000000000,
    },
  };
  const { tokens } = await performFullOAuthCodeGrant({ authStyle: "basic" });

  await withMockedFetch(
    async () => new Response(JSON.stringify(data), { status: 200 }),
    async () => {
      const readinessRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_muscle_readiness", arguments: { date: TODAY, days: 7 } },
      });
      const readiness = (await readinessRes.json()).result.structuredContent;
      // El fútbol cubre 1 de las 2 carreras del programa: d3 aún no está completa en la semana.
      assert.ok(!readiness.weekDone.includes("d3"));
      assert.notEqual(readiness.recommendation.rid, "d2");
      assert.notEqual(readiness.recommendation.rid, "d3");
      assert.match(readiness.recommendation.reason, /Fútbol/i);

      const rawRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_raw_day_detail", arguments: { from: "2026-11-24", to: TODAY } },
      });
      const raw = (await rawRes.json()).result.structuredContent;
      assert.equal(raw.days[0].workouts[0].linkedTo, "d3");
      assert.equal(raw.days[0].workouts[0].linkSource, "manual");
    },
  );
});

test("PR 3: MCP get_today_snapshot y get_muscle_readiness contemplan pinned y plannedFitbit", async () => {
  clearWorkerDataCache();
  const TODAY = "2026-11-24"; // martes
  const data = {
    weekPlan: {
      v: {
        "2026-11-23": {
          office: Array(7).fill(false),
          night: Array(7).fill(false),
          pinned: { 0: "d3" },
          plannedFitbit: {
            1: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" },
          },
          plan: ["d3", "d2", null, null, "d4", null, null],
        },
      },
      at: 1796000000000,
    },
  };
  const { tokens } = await performFullOAuthCodeGrant({ authStyle: "basic" });

  await withMockedFetch(
    async () => new Response(JSON.stringify(data), { status: 200 }),
    async () => {
      const snapRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_today_snapshot", arguments: { date: TODAY } },
      });
      const snap = (await snapRes.json()).result.structuredContent;
      assert.equal(snap.calendar.plannedRid, null);
      assert.equal(snap.calendar.plannedFitbit.exerciseType, "SOCCER");

      const muscleRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_muscle_readiness", arguments: { date: "2026-11-23", days: 7 } },
      });
      const muscle = (await muscleRes.json()).result.structuredContent;
      assert.equal(muscle.plannedRid, "d3");
      assert.equal(muscle.pinned, true);
      assert.equal(muscle.tomorrow.groups.length, 11);
      assert.ok(Array.isArray(muscle.tomorrow.options));
      assert.ok(muscle.tomorrow.deltas);
    },
  );
});

test("PR 7: MCP get_muscle_readiness expone tomorrow, assumePlannedToday y coincide con computeBodyReadiness sin filtrar diario", async () => {
  clearWorkerDataCache();
  const TODAY = "2026-11-24"; // martes
  const data = {
    weekPlan: {
      v: {
        "2026-11-23": {
          office: Array(7).fill(false),
          night: Array(7).fill(false),
          plannedFitbit: {
            1: { exerciseType: "SOCCER", label: "Fútbol", kind: "sport", countAs: "d3" },
          },
          plan: ["d1", null, "d2", null, "d4", null, null],
        },
      },
      at: 1796000000000,
    },
    reviews: { v: { "2026-11-23": { good: "SECRET_REVIEW_MCP" } }, at: 1796000000000 },
    wins: { v: [{ id: "w1", date: TODAY, text: "SECRET_WIN_MCP" }], at: 1796000000000 },
  };
  const { tokens } = await performFullOAuthCodeGrant({ authStyle: "basic" });

  await withMockedFetch(
    async () => new Response(JSON.stringify(data), { status: 200 }),
    async () => {
      const simRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_muscle_readiness", arguments: { date: TODAY, days: 7, assumePlannedToday: true } },
      });
      const simRpc = await simRes.json();
      const sim = simRpc.result.structuredContent;
      const expected = computeBodyReadiness(data, { today: TODAY, days: 7, assumePlannedToday: true });

      assert.deepEqual(sim.tomorrow, expected.tomorrow);
      assert.equal(sim.tomorrow.assumedToday?.kind, "fitbit");
      assert.ok(sim.tomorrow.lowerBodyProtection?.simulated);
      assert.ok(!sim.tomorrow.options.some((o) => o.rid === "d2" || o.rid === "d3"));
      assert.equal(sim.tomorrow.allOptions.length, 6);
      assert.equal(JSON.stringify(sim).includes("SECRET_REVIEW_MCP"), false);
      assert.equal(JSON.stringify(sim).includes("SECRET_WIN_MCP"), false);

      const snapRes = await rpcCall("/mcp", tokens.access_token, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "get_today_snapshot", arguments: { date: TODAY } },
      });
      const snapText = (await snapRes.json()).result.content[0].text;
      const snap = JSON.parse(snapText);
      assert.ok(snap.muscleReadiness.tomorrow);
      assert.ok(Array.isArray(snap.muscleReadiness.tomorrow.options));
      assert.equal(snapText.includes("SECRET_REVIEW_MCP"), false);
      assert.equal(snapText.includes("SECRET_WIN_MCP"), false);
    },
  );
});
