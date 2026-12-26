// Lectura y escritura de nutrition/gemini.json en el repo privado. Es el ÚNICO archivo que el MCP modifica.
// Sin APIs node:* (Cloudflare Workers y Node 22).
import { AI_MEALS_PATH, normalizeAiMeals } from "../src/lib/aiMeals.js";

const MAX_TRIES = 4;

function toBase64(text) {
  let bin = "";
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s+/g, "")), (c) => c.charCodeAt(0)));
}

export function createGithubMealStore({ repo, token, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const url = `https://api.github.com/repos/${repo}/contents/${AI_MEALS_PATH}`;

  function request(method, body) {
    if (!token) throw new Error("Falta configurar el secreto GITHUB_TOKEN en el Worker.");
    return fetchImpl(url, {
      method,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "espaldera-shift-mcp/1.0",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function load() {
    const res = await request("GET");
    if (res.status === 404) return { doc: normalizeAiMeals(null), sha: null };
    if (!res.ok) throw new Error(`No se pudieron leer las comidas desde GitHub (${res.status}).`);
    const json = await res.json();
    let raw;
    try {
      raw = JSON.parse(fromBase64(json.content || ""));
    } catch {
      // No sobrescribir un archivo dañado: se perdería el historial.
      throw new Error("El archivo de comidas está dañado. No se cambió nada.");
    }
    return { doc: normalizeAiMeals(raw), sha: json.sha };
  }

  return {
    async read() {
      return (await load()).doc;
    },

    /**
     * Aplica `change(doc) → { doc, result }`. Si otro proceso escribió antes, relee y reintenta.
     * Con `doc` nulo no se escribe nada.
     */
    async mutate(change) {
      for (let i = 0; i < MAX_TRIES; i++) {
        const { doc, sha } = await load();
        const { doc: next, result } = change(doc);
        if (!next) return result;
        const body = { message: "comidas desde Gemini", content: toBase64(JSON.stringify(next)) };
        if (sha) body.sha = sha;
        const res = await request("PUT", body);
        if (res.ok) return result;
        if (res.status === 409 || res.status === 422) continue;
        if (res.status === 403 || res.status === 404) {
          throw new Error("GitHub no permitió guardar: el token del MCP debe tener permiso Contents: Read and write. No se guardó nada.");
        }
        throw new Error(`GitHub no pudo guardar la comida (${res.status}). No se guardó nada.`);
      }
      throw new Error("Otro cambio estaba en curso y la comida no se guardó. Inténtalo de nuevo.");
    },
  };
}
