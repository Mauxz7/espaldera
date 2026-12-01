// Cargador local de datos de Shift para Node.js (stdio MCP en MacBook).
// Orden de origen: 1) ESPALDERA_DATA_DIR, 2) `gh api` (probando PATH y rutas estándar macOS), 3) GITHUB_TOKEN vía fetch.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { unpackDataJson } from "../src/lib/insights.js";

const execFileAsync = promisify(execFile);

const DEFAULT_REPO = "Mauxz7/espaldera-data";
const DEFAULT_TTL_MS = 60_000;
const GH_CANDIDATES = Object.freeze(["gh", "/opt/homebrew/bin/gh", "/usr/local/bin/gh"]);

const isPlainObject = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));

function decodeGithubContent(rawText) {
  const parsed = JSON.parse(rawText);
  if (isPlainObject(parsed) && typeof parsed.content === "string" && parsed.encoding === "base64") {
    const text = Buffer.from(parsed.content.replace(/\s+/g, ""), "base64").toString("utf8");
    return JSON.parse(text);
  }
  return parsed;
}

async function readOptionalJson(filePath) {
  try {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return null;
    return null;
  }
}

function mergeOptionalHealthFiles(state, { workoutsExtra, sleepExtra, vitalsExtra }) {
  const next = { ...state };

  if (workoutsExtra) {
    const list = Array.isArray(workoutsExtra)
      ? workoutsExtra
      : Array.isArray(workoutsExtra.workouts)
        ? workoutsExtra.workouts
        : null;
    if (list && list.length > 0) {
      const existing = Array.isArray(next.workouts) ? next.workouts : [];
      const seen = new Set(existing.map((w) => w && w.id).filter(Boolean));
      const merged = [...existing];
      for (const w of list) {
        if (!w || typeof w !== "object") continue;
        if (w.id && seen.has(w.id)) continue;
        if (w.id) seen.add(w.id);
        merged.push(w);
      }
      next.workouts = merged;
    }
  }

  if (isPlainObject(sleepExtra)) {
    const base = isPlainObject(next.sleep) ? next.sleep : {};
    next.sleep = { ...sleepExtra, ...base };
  }

  if (isPlainObject(vitalsExtra)) {
    const base = isPlainObject(next.vitals) ? next.vitals : {};
    next.vitals = { ...vitalsExtra, ...base };
  }

  return next;
}

async function loadFromDataDir(dataDir) {
  const mainPath = path.join(dataDir, "data.json");
  const raw = await readFile(mainPath, "utf8");
  const state = unpackDataJson(JSON.parse(raw));

  const [workoutsExtra, sleepExtra, vitalsExtra] = await Promise.all([
    readOptionalJson(path.join(dataDir, "health", "workouts.json")),
    readOptionalJson(path.join(dataDir, "health", "sleep.json")),
    readOptionalJson(path.join(dataDir, "health", "vitals.json")),
  ]);

  return mergeOptionalHealthFiles(state, { workoutsExtra, sleepExtra, vitalsExtra });
}

async function loadFromGhCli(repo, execImpl = execFileAsync, ghCandidates = GH_CANDIDATES) {
  const args = [
    "api",
    `repos/${repo}/contents/data.json`,
    "-H",
    "Accept: application/vnd.github.raw+json",
  ];
  let lastErr = null;
  for (const bin of ghCandidates) {
    try {
      const { stdout } = await execImpl(bin, args, {
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024,
        timeout: 15_000,
      });
      const rawJson = decodeGithubContent(stdout);
      return unpackDataJson(rawJson);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("No se pudo ejecutar gh api.");
}

async function loadFromGithubToken(repo, token, fetchImpl = globalThis.fetch) {
  const url = `https://api.github.com/repos/${repo}/contents/data.json`;
  const res = await fetchImpl(url, {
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
  return unpackDataJson(decodeGithubContent(rawText));
}

/**
 * Crea un cargador local de estado de Shift con caché TTL (60 s por defecto).
 */
export function createLocalDataLoader(options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_TTL_MS;
  const nowFn = typeof options.now === "function" ? options.now : Date.now;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const execImpl = options.execFileImpl || execFileAsync;
  const ghCandidates = Array.isArray(options.ghCandidates) ? options.ghCandidates : GH_CANDIDATES;
  const disableGh = options.disableGh === true;

  let cachedState = null;
  let cachedAt = 0;

  async function loadState({ refresh = false } = {}) {
    const now = nowFn();
    if (!refresh && cachedState !== null && now - cachedAt < ttlMs) {
      return cachedState;
    }

    const dataDir = options.dataDir !== undefined ? options.dataDir : process.env.ESPALDERA_DATA_DIR;
    const repo = (options.repo !== undefined ? options.repo : process.env.ESPALDERA_REPO) || DEFAULT_REPO;
    const githubToken = options.githubToken !== undefined ? options.githubToken : process.env.GITHUB_TOKEN;

    let state = null;
    const errors = [];

    if (typeof dataDir === "string" && dataDir.trim()) {
      try {
        state = await loadFromDataDir(dataDir.trim());
      } catch (err) {
        throw new Error(`No se pudo leer data.json en ESPALDERA_DATA_DIR (${dataDir}): ${err.message}`);
      }
    } else {
      if (!disableGh) {
        try {
          state = await loadFromGhCli(repo, execImpl, ghCandidates);
        } catch (err) {
          errors.push(`gh: ${err.message}`);
        }
      }

      if (state === null && typeof githubToken === "string" && githubToken.trim()) {
        try {
          state = await loadFromGithubToken(repo, githubToken.trim(), fetchImpl);
        } catch (err) {
          errors.push(`GITHUB_TOKEN: ${err.message}`);
        }
      }

      if (state === null) {
        const detail = errors.length ? ` (${errors.join("; ")})` : "";
        throw new Error(
          `No se pudieron cargar los datos de Shift. Configura ESPALDERA_DATA_DIR, autentica GitHub CLI (gh auth login) o define GITHUB_TOKEN${detail}.`,
        );
      }
    }

    cachedState = state;
    cachedAt = now;
    return state;
  }

  loadState.clearCache = () => {
    cachedState = null;
    cachedAt = 0;
  };

  return loadState;
}
