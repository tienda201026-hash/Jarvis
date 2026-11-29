// JARVIS → OpenJarvis: copia skills, personalidad, voz y conexión con Shopify a ~/.openjarvis.
// Se ejecuta solo cada vez que se abre Jarvis (server.js) si OpenJarvis está instalado.
// Así, cualquier cambio subido a GitHub llega también a OpenJarvis sin descargar nada a mano.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..");
const OJ = process.env.OPENJARVIS_HOME || path.join(os.homedir(), ".openjarvis");

// Bloques que Jarvis gestiona dentro de config.toml (el resto lo deja como lo configuró OpenJarvis).
function bloques() {
  return {
    "tools.mcp": `[tools.mcp]\nenabled = true\nservers = "mcp-servers.json"   # gestionado por Jarvis (Shopify)\n`,
    speech: `[speech]\n# Gestionado por Jarvis. Voces Kokoro: em_alex (español, hombre), bm_george (inglés británico, estilo J.A.R.V.I.S.)\nbackend = "auto"\nlanguage = "es"\ntts_backend = "kokoro"\nvoice_id = "em_alex"\nvoice_speed = 1.0\n`,
  };
}

function aplicarBloques(toml, nuevos) {
  const lineas = toml.split(/\r?\n/);
  const fuera = new Set(Object.keys(nuevos));
  const out = [];
  let saltando = false;
  for (const l of lineas) {
    const h = l.match(/^\s*\[([^\]]+)\]\s*$/);
    if (h) saltando = fuera.has(h[1].trim());
    if (!saltando) out.push(l);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n\n" + Object.values(nuevos).join("\n");
}

export async function sincronizar() {
  try { await fs.access(OJ); } catch { return "OpenJarvis no instalado"; }

  // 1) Skills del repo → ~/.openjarvis/skills/jarvis-<nombre>/SKILL.md
  const dirSkills = path.join(OJ, "skills");
  for (const origen of [path.join(RAIZ, "skills"), path.join(RAIZ, "memoria", "skills")]) {
    for (const c of await fs.readdir(origen, { withFileTypes: true }).catch(() => [])) {
      if (!c.isDirectory()) continue;
      const t = await fs.readFile(path.join(origen, c.name, "SKILL.md"), "utf8").catch(() => null);
      if (!t) continue;
      await fs.mkdir(path.join(dirSkills, `jarvis-${c.name}`), { recursive: true });
      await fs.writeFile(path.join(dirSkills, `jarvis-${c.name}`, "SKILL.md"), t);
    }
  }

  // 2) Personalidad
  await fs.copyFile(path.join(AQUI, "SOUL.md"), path.join(OJ, "SOUL.md")).catch(() => {});

  // 3) Shopify como servidor MCP (usa memoria/shopify.json de Jarvis)
  const servidores = [{ name: "shopify-thermocup", command: process.execPath, args: [path.join(AQUI, "mcp", "shopify-mcp.mjs")] }];
  await fs.writeFile(path.join(OJ, "mcp-servers.json"), JSON.stringify(servidores, null, 2));

  // 4) config.toml: añade/actualiza solo los bloques de voz y MCP
  const cfg = path.join(OJ, "config.toml");
  const actual = await fs.readFile(cfg, "utf8").catch(() => "");
  const nuevo = aplicarBloques(actual, bloques());
  if (nuevo !== actual) await fs.writeFile(cfg, nuevo);
  return "OpenJarvis sincronizado";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  console.log("  " + (await sincronizar()));
}
