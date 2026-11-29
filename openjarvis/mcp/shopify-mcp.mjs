#!/usr/bin/env node
// Servidor MCP de Shopify para OpenJarvis — sin dependencias (Node 18+), JSON-RPC por stdio.
// Usa las mismas herramientas y credenciales (memoria/shopify.json) que el Jarvis principal.
import { createInterface } from "node:readline";
import { SHOPIFY_TOOLS as tools } from "../../herramientas/shopify.mjs";

// ───────────────────────── Protocolo MCP (stdio) ─────────────────────────
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }); }
  const { id, method, params = {} } = msg;
  if (id === undefined) return; // notificaciones
  try {
    if (method === "initialize") {
      return send({ jsonrpc: "2.0", id, result: {
        protocolVersion: params.protocolVersion || "2025-06-18",
        capabilities: { tools: {} }, serverInfo: { name: "shopify-thermocup", version: "1.0.0" } } });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return send({ jsonrpc: "2.0", id, result: { tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema })) } });
    }
    if (method === "tools/call") {
      const t = tools[params.name];
      if (!t) return send({ jsonrpc: "2.0", id, error: { code: -32602, message: `Herramienta desconocida: ${params.name}` } });
      try {
        const out = await t.run(params.arguments || {});
        return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } });
      } catch (e) {
        return send({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: String(e.message || e) }] } });
      }
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Método no soportado: ${method}` } });
  } catch (e) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: String(e.message || e) } });
  }
});
