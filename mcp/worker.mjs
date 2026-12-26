// Entrypoint de Cloudflare Workers para Shift MCP (Streamable HTTP + OAuth 2.1 + PKCE).
// 100 % compatible con Cloudflare Workers y Node 22 (sin imports node:*).
import { unpackDataJson } from "../src/lib/insights.js";
import { createShiftRegistry } from "./tools.mjs";
import { createGithubMealStore } from "./mealStore.mjs";
import { createMealTools, MEAL_RULES } from "./mealTools.mjs";
import { costaRicaToday } from "../src/lib/aiMeals.js";
import { handleMcpMessage, jsonRpcError, JSONRPC_ERRORS } from "./protocol.mjs";
import {
  handleProtectedResourceMetadata,
  handleAuthorizationServerMetadata,
  handleRegister,
  handleAuthorize,
  handleToken,
  verifyAccessToken,
  hasWriteScope,
  unauthorizedResponse,
  sha256Base64Url,
  sanitizeSecret,
} from "./oauth.mjs";

const DEFAULT_REPO = "Mauxz7/espaldera-data";
const CACHE_TTL_MS = 60_000;

const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Accept",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
});

// Caché en memoria del isolate (clave por repo + huella del token para evitar mezclar entornos).
const dataCache = new Map();

export function clearWorkerDataCache() {
  dataCache.clear();
}

function withCors(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function decodeGithubContent(rawText) {
  const parsed = JSON.parse(rawText);
  if (
    parsed
    && typeof parsed === "object"
    && !Array.isArray(parsed)
    && typeof parsed.content === "string"
    && parsed.encoding === "base64"
  ) {
    const cleanB64 = parsed.content.replace(/\s+/g, "");
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  return parsed;
}

function githubConfig(env) {
  return {
    repo: (typeof env?.ESPALDERA_REPO === "string" && env.ESPALDERA_REPO.trim()) || DEFAULT_REPO,
    token: sanitizeSecret(env?.GITHUB_TOKEN).trim(),
  };
}

async function createGithubDataLoader({ repo, token }) {
  const cacheKey = `${repo}::${token ? await sha256Base64Url(token) : "anon"}`;

  return async function loadState({ refresh = false } = {}) {
    const now = Date.now();
    const cached = dataCache.get(cacheKey);
    if (!refresh && cached && now - cached.at < CACHE_TTL_MS) {
      return cached.state;
    }

    if (!token) {
      throw new Error("Falta configurar el secreto GITHUB_TOKEN en el Worker.");
    }

    const url = `https://api.github.com/repos/${repo}/contents/data.json`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/vnd.github.raw+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "espaldera-shift-mcp/1.0",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });

    if (!res.ok) {
      throw new Error(`No se pudo leer data.json desde GitHub (${res.status}).`);
    }

    const rawText = await res.text();
    const rawJson = decodeGithubContent(rawText);
    const state = unpackDataJson(rawJson);

    dataCache.set(cacheKey, { at: now, state });
    return state;
  };
}

async function handleMcpEndpoint(request, env) {
  if (request.method === "DELETE") {
    return new Response(null, { status: 204 });
  }

  if (request.method !== "POST" && request.method !== "GET") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "POST, DELETE, OPTIONS",
      },
    });
  }

  const auth = await verifyAccessToken(request.headers.get("authorization"), env);
  if (!auth.ok) {
    return unauthorizedResponse(request, auth.error);
  }

  if (request.method === "GET") {
    return new Response(
      JSON.stringify({
        error: "method_not_allowed",
        error_description: "Este servidor MCP Streamable HTTP solo acepta solicitudes JSON-RPC por POST.",
      }),
      {
        status: 405,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Allow: "POST, DELETE, OPTIONS",
        },
      },
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return new Response(
      JSON.stringify(jsonRpcError(null, JSONRPC_ERRORS.PARSE_ERROR, "Parse error: invalid JSON.")),
      {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  const github = githubConfig(env);
  const loadState = await createGithubDataLoader(github);
  const today = () => costaRicaToday();
  const registry = createShiftRegistry({
    loadState,
    todayKey: today,
    extraTools: createMealTools({ loadState, store: createGithubMealStore(github), canWrite: hasWriteScope(auth.payload), today }),
    extraInstructions: MEAL_RULES,
  });
  const rpcResponse = await handleMcpMessage(payload, registry);

  if (rpcResponse === null) {
    return new Response(null, { status: 202 });
  }

  return new Response(JSON.stringify(rpcResponse), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export default {
  async fetch(request, env = {}) {
    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    const url = new URL(request.url);
    const path = url.pathname;
    let response;

    if (path === "/.well-known/oauth-protected-resource" || path.startsWith("/.well-known/oauth-protected-resource/")) {
      response = request.method === "GET"
        ? handleProtectedResourceMetadata(request)
        : new Response(JSON.stringify({ error: "method_not_allowed" }), {
            status: 405,
            headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, OPTIONS" },
          });
    } else if (
      path === "/.well-known/oauth-authorization-server"
      || path.startsWith("/.well-known/oauth-authorization-server/")
      || path === "/.well-known/openid-configuration"
    ) {
      response = request.method === "GET"
        ? handleAuthorizationServerMetadata(request)
        : new Response(JSON.stringify({ error: "method_not_allowed" }), {
            status: 405,
            headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, OPTIONS" },
          });
    } else if (path === "/register") {
      response = await handleRegister(request, env);
    } else if (path === "/authorize") {
      response = await handleAuthorize(request, env);
    } else if (path === "/token") {
      response = await handleToken(request, env);
    } else if (path === "/health") {
      response = request.method === "GET"
        ? new Response(JSON.stringify({ ok: true, service: "espaldera-shift-mcp" }), {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
          })
        : new Response(JSON.stringify({ error: "method_not_allowed" }), {
            status: 405,
            headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, OPTIONS" },
          });
    } else if (path === "/mcp" || path === "/") {
      response = await handleMcpEndpoint(request, env);
    } else {
      response = new Response(JSON.stringify({ error: "not_found" }), {
        status: 404,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    return withCors(response);
  },
};
