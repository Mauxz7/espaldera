// Manejador puro JSON-RPC 2.0 MCP compartido entre Cloudflare Workers (Streamable HTTP) y stdio local.
// Sin APIs exclusivas de Node.js.
import { COACH_SYSTEM_RULES } from "../src/lib/insights.js";
import { ToolInputError } from "./tools.mjs";

export const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);

export const SERVER_INFO = Object.freeze({
  name: "espaldera-shift-mcp",
  version: "1.0.0",
});

export const JSONRPC_ERRORS = Object.freeze({
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
});

const isPlainObject = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));

export function negotiateProtocolVersion(requested) {
  if (typeof requested === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
    return requested;
  }
  if (typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested)) {
    const olderOrEqual = SUPPORTED_PROTOCOL_VERSIONS.find((v) => v <= requested);
    return olderOrEqual || SUPPORTED_PROTOCOL_VERSIONS[SUPPORTED_PROTOCOL_VERSIONS.length - 1];
  }
  return SUPPORTED_PROTOCOL_VERSIONS[0];
}

export function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

export function jsonRpcError(id, code, message, data = undefined) {
  const err = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: "2.0", id: id === undefined ? null : id, error: err };
}

async function handleSingleMessage(msg, registry) {
  if (!isPlainObject(msg)) {
    return jsonRpcError(null, JSONRPC_ERRORS.INVALID_REQUEST, "Invalid Request: expected JSON object.");
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id");
  const id = hasId ? msg.id : undefined;
  const validId = !hasId || id === null || typeof id === "string" || (typeof id === "number" && Number.isFinite(id));

  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string" || !msg.method || !validId) {
    return jsonRpcError(validId ? id : null, JSONRPC_ERRORS.INVALID_REQUEST, "Invalid Request.");
  }

  // Notificación JSON-RPC (sin `id`): no emite respuesta.
  if (!hasId) {
    return null;
  }

  const method = msg.method;
  const params = msg.params;

  if (params !== undefined && !isPlainObject(params)) {
    return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, "Invalid params: expected an object.");
  }

  try {
    switch (method) {
      case "initialize": {
        const protocolVersion = negotiateProtocolVersion(params?.protocolVersion);
        return jsonRpcResult(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
          instructions: registry.instructions || COACH_SYSTEM_RULES,
        });
      }

      case "ping": {
        return jsonRpcResult(id, {});
      }

      case "tools/list": {
        return jsonRpcResult(id, { tools: registry.listTools() });
      }

      case "tools/call": {
        const name = params?.name;
        if (typeof name !== "string" || !name.trim()) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, 'Invalid params: "name" is required.');
        }
        if (!registry.hasTool(name)) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, `Unknown tool: ${name}`);
        }
        const toolArgs = params?.arguments === undefined ? {} : params.arguments;
        if (!isPlainObject(toolArgs)) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, 'Invalid params: "arguments" must be an object.');
        }

        try {
          const data = await registry.callTool(name, toolArgs);
          const structuredContent = isPlainObject(data) ? data : { result: data };
          return jsonRpcResult(id, {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            structuredContent,
          });
        } catch (err) {
          const text = err instanceof Error ? err.message : String(err);
          return jsonRpcResult(id, {
            content: [{ type: "text", text }],
            isError: true,
          });
        }
      }

      case "resources/list": {
        return jsonRpcResult(id, { resources: registry.listResources() });
      }

      case "resources/templates/list": {
        return jsonRpcResult(id, { resourceTemplates: [] });
      }

      case "resources/read": {
        const uri = params?.uri;
        if (typeof uri !== "string" || !uri.trim()) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, 'Invalid params: "uri" is required.');
        }
        if (!registry.hasResource(uri)) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, `Unknown resource URI: ${uri}`);
        }
        const content = await registry.readResource(uri);
        return jsonRpcResult(id, { contents: [content] });
      }

      case "prompts/list": {
        return jsonRpcResult(id, { prompts: registry.listPrompts() });
      }

      case "prompts/get": {
        const name = params?.name;
        if (typeof name !== "string" || !name.trim()) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, 'Invalid params: "name" is required.');
        }
        if (!registry.hasPrompt(name)) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, `Unknown prompt: ${name}`);
        }
        const promptArgs = params?.arguments === undefined ? {} : params.arguments;
        if (!isPlainObject(promptArgs)) {
          return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, 'Invalid params: "arguments" must be an object.');
        }
        try {
          const promptResult = await registry.getPrompt(name, promptArgs);
          return jsonRpcResult(id, promptResult);
        } catch (err) {
          if (err instanceof ToolInputError) {
            return jsonRpcError(id, JSONRPC_ERRORS.INVALID_PARAMS, err.message);
          }
          throw err;
        }
      }

      default: {
        return jsonRpcError(id, JSONRPC_ERRORS.METHOD_NOT_FOUND, `Method not found: ${method}`);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    return jsonRpcError(id, JSONRPC_ERRORS.INTERNAL_ERROR, message);
  }
}

/**
 * Procesa un mensaje o batch JSON-RPC 2.0 MCP.
 * Devuelve `null` si el mensaje (o todos los mensajes del batch) son notificaciones sin `id`.
 */
export async function handleMcpMessage(payload, registry) {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return jsonRpcError(null, JSONRPC_ERRORS.INVALID_REQUEST, "Invalid Request: empty batch.");
    }
    const results = [];
    for (const item of payload) {
      const res = await handleSingleMessage(item, registry);
      if (res !== null) results.push(res);
    }
    return results.length > 0 ? results : null;
  }
  return handleSingleMessage(payload, registry);
}
