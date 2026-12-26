// OAuth 2.1 + PKCE S256 sin estado (Web Crypto API exclusivamente: Cloudflare Workers + Node 22).
// Soporta RFC 9728, RFC 8414, OpenID discovery, cliente estático (Cloud MCP) y DCR sin estado (/register).

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const CODE_TTL_SEC = 300; // 5 minutos
const ACCESS_TOKEN_TTL_SEC = 3600; // 1 hora
const REFRESH_TOKEN_TTL_SEC = 90 * 86400; // 90 días
const DCR_CLIENT_TTL_SEC = 365 * 86400; // 1 año
const READ_SCOPE = "mcp:read";
const WRITE_SCOPE = "mcp:write"; // solo comidas
const GRANTED_SCOPE = `${READ_SCOPE} ${WRITE_SCOPE}`;

// Las conexiones autorizadas antes de existir la escritura siguen siendo de solo lectura.
export const hasWriteScope = (payload) => String(payload?.scope || "").split(/\s+/).includes(WRITE_SCOPE);

// Registro en memoria del isolate contra reuso de `code` (poda automática por expiración).
const usedCodeJtis = new Map();

export class OAuthConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "OAuthConfigError";
  }
}

// ───────────────────────── Base64url & Web Crypto ─────────────────────────

export function base64UrlEncodeBytes(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlEncodeText(text) {
  return base64UrlEncodeBytes(encoder.encode(String(text)));
}

export function base64UrlDecodeBytes(str) {
  if (typeof str !== "string" || !/^[A-Za-z0-9_-]+$/.test(str)) {
    throw new Error("Invalid base64url encoding");
  }
  const padLen = (4 - (str.length % 4)) % 4;
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLen);
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function base64UrlDecodeText(str) {
  return decoder.decode(base64UrlDecodeBytes(str));
}

async function sha256Bytes(data) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

export async function sha256Base64Url(text) {
  return base64UrlEncodeBytes(await sha256Bytes(text));
}

function randomBase64Url(byteLen = 16) {
  const buf = new Uint8Array(byteLen);
  globalThis.crypto.getRandomValues(buf);
  return base64UrlEncodeBytes(buf);
}

/**
 * Comparación en tiempo constante (compara digests SHA-256 + longitud exacta).
 */
export async function timingSafeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const [ha, hb] = await Promise.all([sha256Bytes(aBytes), sha256Bytes(bBytes)]);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < ha.length; i++) {
    diff |= ha[i] ^ hb[i];
  }
  return diff === 0;
}

export function sanitizeSecret(value) {
  return typeof value === "string" ? value.replace(/^[\r\n]+|[\r\n]+$/g, "") : "";
}

async function deriveSigningKey(env) {
  const explicit = sanitizeSecret(env?.MCP_SIGNING_SECRET);
  const passcode = sanitizeSecret(env?.MCP_PASSCODE);
  const clientSecret = sanitizeSecret(env?.MCP_CLIENT_SECRET);

  let rawKey;
  if (explicit.length > 0) {
    rawKey = await sha256Bytes(`shift-mcp-explicit-v1:${explicit}`);
  } else if (passcode.length > 0) {
    rawKey = await sha256Bytes(`shift-mcp-derived-v1:${passcode}:${clientSecret}`);
  } else {
    throw new OAuthConfigError(
      "Configuración OAuth incompleta: define MCP_PASSCODE (y opcionalmente MCP_SIGNING_SECRET).",
    );
  }

  return globalThis.crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function hmacSignBase64Url(signingKey, input) {
  const sig = await globalThis.crypto.subtle.sign("HMAC", signingKey, encoder.encode(input));
  return base64UrlEncodeBytes(new Uint8Array(sig));
}

export async function signToken(payload, env) {
  const key = await deriveSigningKey(env);
  const headerB64 = base64UrlEncodeText(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadB64 = base64UrlEncodeText(JSON.stringify(payload));
  const data = `${headerB64}.${payloadB64}`;
  const sigB64 = await hmacSignBase64Url(key, data);
  return `${data}.${sigB64}`;
}

export async function verifySignedToken(token, env, expectedTyp = null, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof token !== "string") return { ok: false, error: "invalid_token" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, error: "invalid_token" };

  let key;
  try {
    key = await deriveSigningKey(env);
  } catch {
    return { ok: false, error: "server_misconfigured" };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecodeText(headerB64));
    payload = JSON.parse(base64UrlDecodeText(payloadB64));
  } catch {
    return { ok: false, error: "invalid_token" };
  }

  if (!header || header.alg !== "HS256" || !payload || typeof payload !== "object") {
    return { ok: false, error: "invalid_token" };
  }

  const expectedSig = await hmacSignBase64Url(key, `${headerB64}.${payloadB64}`);
  const validSig = await timingSafeEqualStrings(sigB64, expectedSig);
  if (!validSig) {
    return { ok: false, error: "invalid_signature" };
  }

  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return { ok: false, error: "token_expired" };
  }

  if (expectedTyp && payload.typ !== expectedTyp) {
    return { ok: false, error: "invalid_token_type" };
  }

  return { ok: true, payload };
}

// ───────────────────────── Helpers HTTP y validación ─────────────────────────

export function getOrigin(request) {
  return new URL(request.url).origin;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function noStoreJson(body, status = 200, extraHeaders = {}) {
  return jsonResponse(body, status, {
    "Cache-Control": "no-store",
    Pragma: "no-cache",
    ...extraHeaders,
  });
}

export function isAllowedRedirectUri(uri) {
  if (typeof uri !== "string" || uri.length === 0 || uri.length > 2048) return false;
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }
  if (parsed.hash) return false; // RFC 6749 §3.1.2 prohíbe fragmentos en redirect_uri
  if (parsed.protocol === "https:") {
    return Boolean(parsed.hostname);
  }
  if (parsed.protocol === "http:") {
    const h = parsed.hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  }
  return false;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeFormComponent(value) {
  try {
    return decodeURIComponent(String(value).replace(/\+/g, " "));
  } catch {
    return String(value);
  }
}

function parseBasicAuth(authHeader) {
  if (typeof authHeader !== "string") return null;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(authHeader.trim());
  if (!match) return null;
  let decoded;
  try {
    decoded = atob(match[1]);
  } catch {
    return null;
  }
  const idx = decoded.indexOf(":");
  if (idx < 0) return null;
  const rawId = decoded.slice(0, idx);
  const rawSecret = decoded.slice(idx + 1);
  return {
    rawId,
    rawSecret,
    id: decodeFormComponent(rawId),
    secret: decodeFormComponent(rawSecret),
  };
}

async function parseTokenBody(request) {
  const ct = (request.headers.get("content-type") || "").toLowerCase();
  const raw = await request.text();
  if (ct.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

function pruneUsedCodes(nowSec) {
  for (const [jti, exp] of usedCodeJtis.entries()) {
    if (exp <= nowSec) usedCodeJtis.delete(jti);
  }
}

// ───────────────────────── Resolución de clientes (estático + DCR) ─────────────────────────

async function deriveDcrClientSecret(clientId, env) {
  const key = await deriveSigningKey(env);
  return hmacSignBase64Url(key, `dcr-secret-v1:${clientId}`);
}

async function resolveClient(clientId, env) {
  if (typeof clientId !== "string" || !clientId.trim()) return null;

  const ownerId = typeof env?.MCP_CLIENT_ID === "string" ? env.MCP_CLIENT_ID.trim() : "";
  const ownerSecret = sanitizeSecret(env?.MCP_CLIENT_SECRET);

  if (ownerId && (await timingSafeEqualStrings(clientId, ownerId))) {
    return {
      kind: "owner",
      client_id: ownerId,
      confidential: ownerSecret.length > 0,
      expectedSecret: ownerSecret,
      redirectUris: null, // Permite cualquier redirect_uri seguro (HTTPS o localhost)
      authMethod: ownerSecret.length > 0 ? "client_secret" : "none",
    };
  }

  if (clientId.startsWith("dcr_")) {
    const verified = await verifySignedToken(clientId.slice(4), env, "dcr_client");
    if (!verified.ok) return null;
    const p = verified.payload;
    if (!Array.isArray(p.redirect_uris) || p.redirect_uris.length === 0) return null;
    const authMethod = p.auth_method || "client_secret_post";
    const confidential = authMethod !== "none";
    const expectedSecret = confidential ? await deriveDcrClientSecret(clientId, env) : "";
    return {
      kind: "dcr",
      client_id: clientId,
      confidential,
      expectedSecret,
      redirectUris: p.redirect_uris,
      authMethod,
    };
  }

  return null;
}

function isRedirectAllowedForClient(client, redirectUri) {
  if (!isAllowedRedirectUri(redirectUri)) return false;
  if (client.redirectUris === null) return true;
  return client.redirectUris.includes(redirectUri);
}

// ───────────────────────── Metadata RFC 9728 / RFC 8414 ─────────────────────────

export function handleProtectedResourceMetadata(request) {
  const origin = getOrigin(request);
  return jsonResponse({
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: [READ_SCOPE, WRITE_SCOPE],
  });
}

export function handleAuthorizationServerMetadata(request) {
  const origin = getOrigin(request);
  return jsonResponse({
    issuer: origin,
    authorization_endpoint: `${origin}/authorize`,
    token_endpoint: `${origin}/token`,
    registration_endpoint: `${origin}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
    scopes_supported: [READ_SCOPE, WRITE_SCOPE],
  });
}

export function unauthorizedResponse(request, description = "Bearer token requerido.") {
  const origin = getOrigin(request);
  return noStoreJson(
    { error: "unauthorized", error_description: description },
    401,
    {
      "WWW-Authenticate": `Bearer realm="shift-mcp", resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    },
  );
}

// ───────────────────────── Dynamic Client Registration (/register) ─────────────────────────

export async function handleRegister(request, env) {
  if (request.method !== "POST") {
    return noStoreJson({ error: "invalid_request", error_description: "Usa POST en /register." }, 405);
  }

  try {
    await deriveSigningKey(env);
  } catch (err) {
    return noStoreJson({ error: "server_error", error_description: err.message }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "invalid_client_metadata", error_description: "Cuerpo JSON inválido." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return noStoreJson({ error: "invalid_client_metadata", error_description: "Se esperaba un objeto JSON." }, 400);
  }

  const redirectUris = body.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || redirectUris.length > 10) {
    return noStoreJson(
      { error: "invalid_redirect_uri", error_description: "redirect_uris debe tener entre 1 y 10 URLs válidas." },
      400,
    );
  }

  for (const uri of redirectUris) {
    if (!isAllowedRedirectUri(uri)) {
      return noStoreJson(
        {
          error: "invalid_redirect_uri",
          error_description: "redirect_uri no permitido (usa https:// o http://localhost / http://127.0.0.1).",
        },
        400,
      );
    }
  }

  const allowedMethods = ["client_secret_basic", "client_secret_post", "none"];
  const requestedMethod = body.token_endpoint_auth_method || "client_secret_post";
  if (!allowedMethods.includes(requestedMethod)) {
    return noStoreJson(
      { error: "invalid_client_metadata", error_description: "token_endpoint_auth_method no soportado." },
      400,
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const clientToken = await signToken(
    {
      typ: "dcr_client",
      id: randomBase64Url(12),
      redirect_uris: redirectUris,
      auth_method: requestedMethod,
      iat: nowSec,
      exp: nowSec + DCR_CLIENT_TTL_SEC,
    },
    env,
  );
  const clientId = `dcr_${clientToken}`;

  const responsePayload = {
    client_id: clientId,
    client_id_issued_at: nowSec,
    redirect_uris: redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: requestedMethod,
    scope: GRANTED_SCOPE,
  };

  if (requestedMethod !== "none") {
    responsePayload.client_secret = await deriveDcrClientSecret(clientId, env);
    responsePayload.client_secret_expires_at = 0;
  }
  if (typeof body.client_name === "string" && body.client_name.trim()) {
    responsePayload.client_name = body.client_name.trim().slice(0, 100);
  }

  return noStoreJson(responsePayload, 201);
}

// ───────────────────────── /authorize (GET + POST) ─────────────────────────

function renderAuthorizePage(fields, errorMessage = "") {
  const hiddenInputs = [
    "response_type",
    "client_id",
    "redirect_uri",
    "state",
    "scope",
    "code_challenge",
    "code_challenge_method",
    "resource",
  ]
    .filter((k) => typeof fields[k] === "string" && fields[k].length > 0)
    .map((k) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(fields[k])}">`)
    .join("\n      ");

  const errorBlock = errorMessage
    ? `<p class="err" role="alert">${escapeHtml(errorMessage)}</p>`
    : "";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Autorizar Shift MCP</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
      background: #0b0d12; color: #f3f5f8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    main {
      width: 100%; max-width: 390px; background: #13161f;
      border: 1px solid #242938; border-radius: 16px; padding: 24px;
    }
    h1 { margin: 0 0 8px; font-size: 20px; letter-spacing: -0.01em; }
    p { margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #9ea6b8; }
    .badge {
      display: inline-block; margin-bottom: 14px; padding: 4px 10px; border-radius: 999px;
      background: rgba(212, 255, 63, 0.12); color: #d4ff3f; font-size: 12px; font-weight: 600;
    }
    label { display: block; font-size: 13px; margin-bottom: 6px; color: #d6dbe6; }
    input[type="password"] {
      width: 100%; padding: 12px 14px; border-radius: 10px;
      border: 1px solid #2d3448; background: #0b0d12; color: #f3f5f8;
      font-size: 15px; margin-bottom: 14px;
    }
    button {
      width: 100%; padding: 12px 16px; border: 0; border-radius: 10px;
      background: #d4ff3f; color: #0b0d12; font-weight: 700; font-size: 15px; cursor: pointer;
    }
    .err {
      padding: 10px 12px; border-radius: 10px; background: rgba(255, 92, 92, 0.14);
      border: 1px solid rgba(255, 92, 92, 0.35); color: #ff9c9c; font-size: 13px;
    }
  </style>
</head>
<body>
  <main>
    <span class="badge">Shift MCP</span>
    <h1>Conectar tu entrenador IA</h1>
    <p>Ingresa tu clave personal para que tu entrenador IA pueda <strong>leer</strong> tus métricas de entrenamiento, sueño, hábitos y comidas, y <strong>anotar, corregir o borrar las comidas que él registre</strong>. No puede cambiar nada más. Tus notas y logros siguen ocultos por defecto.</p>
    ${errorBlock}
    <form method="POST" action="/authorize" autocomplete="off">
      ${hiddenInputs}
      <label for="passcode">Clave de acceso</label>
      <input id="passcode" name="passcode" type="password" required autofocus placeholder="MCP_PASSCODE">
      <button type="submit">Autorizar acceso</button>
    </form>
  </main>
</body>
</html>`;

  return html;
}

// Sin directiva form-action: Chromium/Safari la aplican a cada salto posterior de la
// cadena de redirects OAuth (p. ej. callback de Google -> gemini.google.com o un esquema
// de app) y abortan la navegación en silencio si falta algún origen intermedio. El
// formulario ya queda protegido por default-src 'none' + base-uri 'self' +
// frame-ancestors 'none' y la validación estricta de redirect_uri en el servidor.
function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'self'; frame-ancestors 'none'",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

async function validateAuthorizeParams(params, env) {
  const expectedPasscode = sanitizeSecret(env?.MCP_PASSCODE);
  if (!expectedPasscode) {
    return { status: 503, error: "server_error", description: "Falta configurar MCP_PASSCODE en el servidor." };
  }

  const responseType = params.response_type || "";
  if (responseType !== "code") {
    return { status: 400, error: "unsupported_response_type", description: 'response_type debe ser "code".' };
  }

  const clientId = params.client_id || "";
  const client = await resolveClient(clientId, env);
  if (!client) {
    return { status: 400, error: "invalid_client", description: "client_id no reconocido." };
  }

  const redirectUri = params.redirect_uri || "";
  if (!isRedirectAllowedForClient(client, redirectUri)) {
    return {
      status: 400,
      error: "invalid_redirect_uri",
      description: "redirect_uri inválido o no permitido (debe ser https:// o http://localhost).",
    };
  }

  const codeChallenge = params.code_challenge || "";
  const codeChallengeMethod = params.code_challenge_method || (codeChallenge ? "S256" : "");
  if (codeChallenge && codeChallengeMethod !== "S256") {
    return {
      status: 400,
      error: "invalid_request",
      description: 'Solo se admite code_challenge_method="S256".',
    };
  }
  if (!client.confidential && !codeChallenge) {
    return {
      status: 400,
      error: "invalid_request",
      description: "Los clientes públicos requieren PKCE S256 (code_challenge).",
    };
  }

  return {
    ok: true,
    client,
    fields: {
      response_type: responseType,
      client_id: client.client_id,
      redirect_uri: redirectUri,
      state: typeof params.state === "string" ? params.state : "",
      // La pantalla describe ambos permisos y la clave personal los aprueba juntos.
      scope: GRANTED_SCOPE,
      code_challenge: codeChallenge,
      code_challenge_method: codeChallenge ? "S256" : "",
      resource: typeof params.resource === "string" ? params.resource : "",
    },
  };
}

export async function handleAuthorize(request, env) {
  if (request.method === "GET") {
    const url = new URL(request.url);
    const params = Object.fromEntries(url.searchParams.entries());
    const check = await validateAuthorizeParams(params, env);
    if (!check.ok) {
      return noStoreJson({ error: check.error, error_description: check.description }, check.status);
    }
    return htmlResponse(renderAuthorizePage(check.fields));
  }

  if (request.method === "POST") {
    const form = new URLSearchParams(await request.text());
    const params = Object.fromEntries(form.entries());
    const check = await validateAuthorizeParams(params, env);
    if (!check.ok) {
      return noStoreJson({ error: check.error, error_description: check.description }, check.status);
    }

    const submitted = typeof params.passcode === "string" ? params.passcode : "";
    const validPass = await timingSafeEqualStrings(submitted, sanitizeSecret(env?.MCP_PASSCODE));
    if (!validPass) {
      return htmlResponse(renderAuthorizePage(check.fields, "Clave incorrecta. Intenta de nuevo."), 403);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const code = await signToken(
      {
        typ: "code",
        jti: randomBase64Url(16),
        client_id: check.fields.client_id,
        redirect_uri: check.fields.redirect_uri,
        code_challenge: check.fields.code_challenge || null,
        code_challenge_method: check.fields.code_challenge ? "S256" : null,
        resource: check.fields.resource || null,
        scope: check.fields.scope,
        iat: nowSec,
        exp: nowSec + CODE_TTL_SEC,
      },
      env,
    );

    const target = new URL(check.fields.redirect_uri);
    target.searchParams.set("code", code);
    if (check.fields.state) {
      target.searchParams.set("state", check.fields.state);
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: target.toString(),
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      },
    });
  }

  return noStoreJson({ error: "invalid_request", error_description: "Método no permitido en /authorize." }, 405);
}

// ───────────────────────── /token (POST) ─────────────────────────

async function authenticateTokenClient(request, body, env) {
  const basic = parseBasicAuth(request.headers.get("authorization"));
  const bodyClientId = typeof body.client_id === "string" ? body.client_id : "";
  const bodyClientSecret = typeof body.client_secret === "string" ? body.client_secret : "";

  if (basic && bodyClientSecret) {
    const matchesDecoded = await timingSafeEqualStrings(bodyClientSecret, basic.secret);
    const matchesRaw = basic.rawSecret !== basic.secret
      ? await timingSafeEqualStrings(bodyClientSecret, basic.rawSecret)
      : false;
    if (!matchesDecoded && !matchesRaw) {
      return { ok: false, status: 401, error: "invalid_client", description: "client_secret no coincide con Authorization Basic." };
    }
  }

  const clientIdCandidates = [];
  if (basic) {
    if (bodyClientId && bodyClientId !== basic.id && bodyClientId !== basic.rawId) {
      return { ok: false, status: 401, error: "invalid_client", description: "client_id no coincide con Authorization Basic." };
    }
    clientIdCandidates.push(basic.id);
    if (basic.rawId !== basic.id) clientIdCandidates.push(basic.rawId);
  } else if (bodyClientId) {
    clientIdCandidates.push(bodyClientId);
  } else {
    return { ok: false, status: 401, error: "invalid_client", description: "Falta client_id." };
  }

  let client = null;
  for (const cid of clientIdCandidates) {
    client = await resolveClient(cid, env);
    if (client) break;
  }
  if (!client) {
    return { ok: false, status: 401, error: "invalid_client", description: "Cliente no reconocido." };
  }

  if (client.confidential) {
    if (basic) {
      const okDecoded = await timingSafeEqualStrings(basic.secret, client.expectedSecret);
      const okRaw = basic.rawSecret !== basic.secret
        ? await timingSafeEqualStrings(basic.rawSecret, client.expectedSecret)
        : false;
      if (!okDecoded && !okRaw) {
        return { ok: false, status: 401, error: "invalid_client", description: "Credenciales de cliente inválidas." };
      }
      if (bodyClientSecret) {
        const okPost = await timingSafeEqualStrings(bodyClientSecret, client.expectedSecret);
        if (!okPost) {
          return { ok: false, status: 401, error: "invalid_client", description: "Credenciales de cliente inválidas." };
        }
      }
    } else if (bodyClientSecret) {
      const okPost = await timingSafeEqualStrings(bodyClientSecret, client.expectedSecret);
      if (!okPost) {
        return { ok: false, status: 401, error: "invalid_client", description: "Credenciales de cliente inválidas." };
      }
    } else {
      return { ok: false, status: 401, error: "invalid_client", description: "Se requiere client_secret." };
    }
  }

  return { ok: true, client };
}

async function issueTokenPair({ clientId, scope, resource }, env) {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = await signToken(
    {
      typ: "access",
      sub: "owner",
      client_id: clientId,
      scope: scope || READ_SCOPE,
      resource: resource || null,
      iat: nowSec,
      exp: nowSec + ACCESS_TOKEN_TTL_SEC,
    },
    env,
  );
  const refreshToken = await signToken(
    {
      typ: "refresh",
      sub: "owner",
      client_id: clientId,
      scope: scope || READ_SCOPE,
      resource: resource || null,
      jti: randomBase64Url(16),
      iat: nowSec,
      exp: nowSec + REFRESH_TOKEN_TTL_SEC,
    },
    env,
  );
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SEC,
    refresh_token: refreshToken,
    scope: scope || READ_SCOPE,
  };
}

export async function handleToken(request, env) {
  if (request.method !== "POST") {
    return noStoreJson({ error: "invalid_request", error_description: "Usa POST en /token." }, 405);
  }

  try {
    await deriveSigningKey(env);
  } catch (err) {
    return noStoreJson({ error: "server_error", error_description: err.message }, 503);
  }

  const body = await parseTokenBody(request);
  if (!body) {
    return noStoreJson({ error: "invalid_request", error_description: "Cuerpo inválido en /token." }, 400);
  }

  const grantType = body.grant_type;
  if (grantType !== "authorization_code" && grantType !== "refresh_token") {
    return noStoreJson({ error: "unsupported_grant_type", error_description: "grant_type no soportado." }, 400);
  }

  const auth = await authenticateTokenClient(request, body, env);
  if (!auth.ok) {
    return noStoreJson({ error: auth.error, error_description: auth.description }, auth.status);
  }
  const client = auth.client;
  const nowSec = Math.floor(Date.now() / 1000);

  if (grantType === "authorization_code") {
    const code = typeof body.code === "string" ? body.code : "";
    if (!code) {
      return noStoreJson({ error: "invalid_request", error_description: "Falta el parámetro code." }, 400);
    }

    const verified = await verifySignedToken(code, env, "code", nowSec);
    if (!verified.ok) {
      return noStoreJson({ error: "invalid_grant", error_description: "Código de autorización inválido o expirado." }, 400);
    }
    const payload = verified.payload;

    if (!(await timingSafeEqualStrings(payload.client_id, client.client_id))) {
      return noStoreJson({ error: "invalid_grant", error_description: "El código no corresponde a este cliente." }, 400);
    }

    const redirectUri = typeof body.redirect_uri === "string" ? body.redirect_uri : "";
    if (redirectUri !== payload.redirect_uri) {
      return noStoreJson({ error: "invalid_grant", error_description: "redirect_uri no coincide." }, 400);
    }

    if (payload.code_challenge || !client.confidential) {
      const verifier = typeof body.code_verifier === "string" ? body.code_verifier : "";
      if (!verifier || !payload.code_challenge) {
        return noStoreJson({ error: "invalid_grant", error_description: "Falta code_verifier para PKCE." }, 400);
      }
      const computed = await sha256Base64Url(verifier);
      if (!(await timingSafeEqualStrings(computed, payload.code_challenge))) {
        return noStoreJson({ error: "invalid_grant", error_description: "code_verifier inválido." }, 400);
      }
    }

    pruneUsedCodes(nowSec);
    if (payload.jti && usedCodeJtis.has(payload.jti)) {
      return noStoreJson({ error: "invalid_grant", error_description: "El código ya fue utilizado." }, 400);
    }
    if (payload.jti) {
      usedCodeJtis.set(payload.jti, payload.exp);
    }

    const pair = await issueTokenPair(
      { clientId: client.client_id, scope: payload.scope, resource: payload.resource },
      env,
    );
    return noStoreJson(pair, 200);
  }

  // grant_type === "refresh_token"
  const refreshToken = typeof body.refresh_token === "string" ? body.refresh_token : "";
  if (!refreshToken) {
    return noStoreJson({ error: "invalid_request", error_description: "Falta refresh_token." }, 400);
  }

  const verified = await verifySignedToken(refreshToken, env, "refresh", nowSec);
  if (!verified.ok) {
    return noStoreJson({ error: "invalid_grant", error_description: "refresh_token inválido o expirado." }, 400);
  }
  const payload = verified.payload;

  if (!(await timingSafeEqualStrings(payload.client_id, client.client_id))) {
    return noStoreJson({ error: "invalid_grant", error_description: "refresh_token no corresponde a este cliente." }, 400);
  }

  const pair = await issueTokenPair(
    { clientId: client.client_id, scope: payload.scope, resource: payload.resource },
    env,
  );
  return noStoreJson(pair, 200);
}

// ───────────────────────── Verificación Bearer token ─────────────────────────

export async function verifyAccessToken(authHeader, env, nowSec = Math.floor(Date.now() / 1000)) {
  if (typeof authHeader !== "string") {
    return { ok: false, error: "Falta cabecera Authorization Bearer." };
  }
  const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
  if (!match) {
    return { ok: false, error: "Formato de cabecera Authorization inválido." };
  }
  const verified = await verifySignedToken(match[1], env, "access", nowSec);
  if (!verified.ok) {
    return { ok: false, error: `Token inválido (${verified.error}).` };
  }
  return { ok: true, payload: verified.payload };
}
