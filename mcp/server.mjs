#!/usr/bin/env node
// Servidor MCP stdio de solo lectura para MacBook (Gemini Desktop Local MCP, Gemini CLI, Antigravity, Claude).
// Escribe exclusivamente líneas JSON-RPC 2.0 válidas en stdout; cualquier diagnóstico va a stderr.
import readline from "node:readline";
import { createLocalDataLoader } from "./dataLoader.mjs";
import { createShiftRegistry } from "./tools.mjs";
import { handleMcpMessage, jsonRpcError, JSONRPC_ERRORS } from "./protocol.mjs";

const loadState = createLocalDataLoader();
const registry = createShiftRegistry({ loadState });

function writeJsonLine(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

let queue = Promise.resolve();

async function processLine(rawLine) {
  const line = rawLine.replace(/\r$/, "").trim();
  if (!line) return;

  let payload;
  try {
    payload = JSON.parse(line);
  } catch {
    writeJsonLine(jsonRpcError(null, JSONRPC_ERRORS.PARSE_ERROR, "Parse error: invalid JSON."));
    return;
  }

  try {
    const response = await handleMcpMessage(payload, registry);
    if (response !== null) {
      writeJsonLine(response);
    }
  } catch (err) {
    console.error("[shift-mcp] Error inesperado procesando mensaje:", err);
    const id = payload && typeof payload === "object" && !Array.isArray(payload) && Object.prototype.hasOwnProperty.call(payload, "id")
      ? payload.id
      : null;
    writeJsonLine(jsonRpcError(id, JSONRPC_ERRORS.INTERNAL_ERROR, "Internal error."));
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  queue = queue.then(() => processLine(line)).catch((err) => {
    console.error("[shift-mcp] Error en cola stdio:", err);
  });
});

rl.on("close", () => {
  queue.finally(() => {
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  rl.close();
});

process.on("SIGTERM", () => {
  rl.close();
});
