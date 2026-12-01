// Envío bajo demanda del resumen semanal por correo vía GitHub Actions (workflow_dispatch).
// Módulo puro con guarda en memoria y cooldown anti-doble toque. Sin interfaz; pruebas en tests/weekly-email.test.mjs.

export const WEEKLY_EMAIL_WORKFLOW = "resumen-correo.yml";
export const WEEKLY_EMAIL_REF = "main";
export const WEEKLY_EMAIL_WEEKS = ["anterior", "actual"];
export const DEFAULT_POLL_INTERVAL_MS = 3500;
export const DEFAULT_TIMEOUT_MS = 75000;
export const DISPATCH_CLOCK_SKEW_MS = 10000;
export const DEFAULT_COOLDOWN_MS = 15000;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let activeEmailPromise = null;
let activeEmailKey = null;
let lastDispatchGuard = null; // { key, atMs }

export function isWeeklyEmailInFlight() {
  return activeEmailPromise !== null;
}

export function resetWeeklyEmailGuard() {
  lastDispatchGuard = null;
}

function isRateLimited(res) {
  if (!res) return false;
  if (res.status === 429) return true;
  const remaining = res.headers && typeof res.headers.get === "function"
    ? res.headers.get("x-ratelimit-remaining")
    : null;
  return res.status === 403 && remaining === "0";
}

function makeHeaders(token, withJson = false) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (withJson) headers["Content-Type"] = "application/json";
  return headers;
}

function normalizeSemana(semana) {
  const value = semana == null ? "anterior" : String(semana);
  return WEEKLY_EMAIL_WEEKS.includes(value) ? value : null;
}

async function runWeeklyEmail({
  repo,
  token,
  semana = "anterior",
  workflow = WEEKLY_EMAIL_WORKFLOW,
  ref = WEEKLY_EMAIL_REF,
  fetchImpl = globalThis.fetch,
  onStatus = null,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  sleepFn = defaultSleep,
  nowFn = () => Date.now(),
  guardKey,
} = {}) {
  const normalizedSemana = normalizeSemana(semana);
  if (!normalizedSemana) {
    return {
      ok: false,
      code: "invalid_week",
      message: "Semana no válida. Elige «Semana anterior» o «Semana actual».",
    };
  }
  if (!repo || !token) {
    return {
      ok: false,
      code: "no_config",
      semana: normalizedSemana,
      message: "Conecta primero tu repositorio privado de GitHub en Ajustes para enviar el resumen por correo.",
    };
  }
  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      code: "network",
      semana: normalizedSemana,
      message: "No se pudo conectar con GitHub. Revisa tu conexión e inténtalo de nuevo.",
    };
  }

  const emitStatus = (stage, text) => {
    if (typeof onStatus === "function") {
      try { onStatus({ stage, text }); } catch (e) {}
    }
  };

  emitStatus("dispatching", "Enviando…");
  const dispatchedAt = nowFn();
  const encodedWorkflow = encodeURIComponent(workflow);
  const dispatchUrl = `https://api.github.com/repos/${repo}/actions/workflows/${encodedWorkflow}/dispatches`;

  let dispatchRes;
  try {
    dispatchRes = await fetchImpl(dispatchUrl, {
      method: "POST",
      cache: "no-store",
      headers: makeHeaders(token, true),
      body: JSON.stringify({
        ref,
        inputs: {
          semana: normalizedSemana,
          prueba: false,
        },
      }),
    });
  } catch (e) {
    return {
      ok: false,
      code: "network",
      semana: normalizedSemana,
      message: "No se pudo conectar con GitHub. Revisa tu conexión e inténtalo de nuevo.",
    };
  }

  if (isRateLimited(dispatchRes)) {
    return {
      ok: false,
      code: "rate_limit",
      semana: normalizedSemana,
      message: "GitHub limitó temporalmente las peticiones. Espera unos minutos e inténtalo de nuevo.",
    };
  }

  if (dispatchRes.status === 403) {
    return {
      ok: false,
      code: "forbidden",
      semana: normalizedSemana,
      message: "Tu token de GitHub necesita el permiso «Actions: Read and write» en tu repo de datos para enviar el resumen por correo.",
    };
  }

  if (dispatchRes.status === 401) {
    return {
      ok: false,
      code: "unauthorized",
      semana: normalizedSemana,
      message: "Tu token de GitHub venció o no es válido. Actualízalo en Ajustes.",
    };
  }

  if (dispatchRes.status === 404) {
    return {
      ok: false,
      code: "not_found",
      semana: normalizedSemana,
      message: `No se encontró el repositorio o el workflow ${workflow} en GitHub.`,
    };
  }

  if (dispatchRes.status !== 204 && !dispatchRes.ok) {
    return {
      ok: false,
      code: "http_error",
      status: dispatchRes.status,
      semana: normalizedSemana,
      message: `GitHub respondió con el error ${dispatchRes.status} al enviar el resumen por correo.`,
    };
  }

  // 204 No Content: no intentamos parsear JSON.
  lastDispatchGuard = { key: guardKey, atMs: nowFn() };
  emitStatus("waiting", "Esperando confirmación…");

  const runsUrl = `https://api.github.com/repos/${repo}/actions/workflows/${encodedWorkflow}/runs?event=workflow_dispatch&per_page=3`;
  const stepMs = Math.max(1, Number(pollIntervalMs) || DEFAULT_POLL_INTERVAL_MS);
  const maxMs = Math.max(stepMs, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  let logicalElapsed = 0;

  const pendingFallback = (code, message) => {
    lastDispatchGuard = { key: guardKey, atMs: nowFn() };
    return {
      ok: true,
      code,
      pending: true,
      fallback: true,
      semana: normalizedSemana,
      message,
    };
  };

  while (logicalElapsed < maxMs && (nowFn() - dispatchedAt) < maxMs) {
    const waitMs = Math.min(stepMs, maxMs - logicalElapsed);
    await sleepFn(waitMs);
    logicalElapsed += waitMs;

    let runsRes;
    try {
      runsRes = await fetchImpl(runsUrl, {
        method: "GET",
        cache: "no-store",
        headers: makeHeaders(token, false),
      });
    } catch (e) {
      return pendingFallback(
        "runs_error_fallback",
        "El envío fue disparado en GitHub Actions, pero no pudimos confirmar el estado aquí. Revisa tu bandeja en unos segundos.",
      );
    }

    if (runsRes.status === 403) {
      return pendingFallback(
        "runs_forbidden_fallback",
        "El envío fue disparado en GitHub Actions (sin permiso para consultar la corrida). Revisa tu bandeja en unos segundos.",
      );
    }
    if (!runsRes.ok) {
      return pendingFallback(
        "runs_error_fallback",
        "El envío fue disparado en GitHub Actions, pero no pudimos confirmar el estado aquí. Revisa tu bandeja en unos segundos.",
      );
    }

    let payload;
    try {
      payload = await runsRes.json();
    } catch (e) {
      return pendingFallback(
        "runs_error_fallback",
        "El envío fue disparado en GitHub Actions, pero no pudimos confirmar el estado aquí. Revisa tu bandeja en unos segundos.",
      );
    }

    const runs = Array.isArray(payload?.workflow_runs) ? payload.workflow_runs : [];
    const match = runs.find((r) => {
      const created = Date.parse(r?.created_at || "");
      return Number.isFinite(created) && created >= dispatchedAt - DISPATCH_CLOCK_SKEW_MS;
    });

    if (match && match.status === "completed") {
      const runUrl = match.html_url || null;
      const conclusion = match.conclusion || "unknown";
      if (conclusion === "success") {
        lastDispatchGuard = { key: guardKey, atMs: nowFn() };
        emitStatus("sent", "Enviado a tu correo ✓");
        return {
          ok: true,
          code: "success",
          conclusion: "success",
          runUrl,
          semana: normalizedSemana,
          message: "Resumen semanal enviado a tu correo.",
        };
      }
      if (lastDispatchGuard && lastDispatchGuard.key === guardKey) {
        lastDispatchGuard = null;
      }
      return {
        ok: false,
        code: "workflow_failed",
        conclusion,
        runUrl,
        semana: normalizedSemana,
        message: "Falló el envío del correo en GitHub Actions (revisa SMTP_USER, SMTP_PASS y SUMMARY_EMAIL en tu repo de datos).",
      };
    }
  }

  lastDispatchGuard = { key: guardKey, atMs: nowFn() };
  return {
    ok: true,
    code: "timeout",
    pending: true,
    semana: normalizedSemana,
    message: "El envío fue disparado en GitHub Actions y sigue en curso. Revisa tu bandeja en unos segundos.",
  };
}

export function triggerWeeklyEmail(opts = {}) {
  const {
    repo = "",
    token = "",
    semana = "anterior",
    workflow = WEEKLY_EMAIL_WORKFLOW,
    cooldownMs = DEFAULT_COOLDOWN_MS,
    nowFn = () => Date.now(),
  } = opts;

  const normalizedSemana = normalizeSemana(semana);
  const guardKey = `${repo}::${workflow}::${normalizedSemana || ""}`;

  if (activeEmailPromise) {
    if (activeEmailKey === guardKey) return activeEmailPromise;
    return Promise.resolve({
      ok: false,
      code: "in_flight",
      semana: normalizedSemana || "anterior",
      message: "Ya hay un envío de resumen en curso. Espera a que termine antes de enviar otro.",
    });
  }

  const effectiveCooldownMs = Math.max(0, Number(cooldownMs) || 0);
  if (repo && token && normalizedSemana && effectiveCooldownMs > 0 && lastDispatchGuard && lastDispatchGuard.key === guardKey) {
    const now = nowFn();
    const elapsed = now - lastDispatchGuard.atMs;
    if (elapsed >= 0 && elapsed < effectiveCooldownMs) {
      const retryAfterMs = effectiveCooldownMs - elapsed;
      const secs = Math.max(1, Math.ceil(retryAfterMs / 1000));
      return Promise.resolve({
        ok: false,
        code: "cooldown",
        retryAfterMs,
        semana: normalizedSemana,
        message: `Acabas de enviar este resumen. Espera ${secs} s antes de enviarlo de nuevo.`,
      });
    }
  }

  const run = runWeeklyEmail({ ...opts, guardKey }).finally(() => {
    if (activeEmailPromise === run) {
      activeEmailPromise = null;
      activeEmailKey = null;
    }
  });
  activeEmailPromise = run;
  activeEmailKey = guardKey;
  return run;
}
