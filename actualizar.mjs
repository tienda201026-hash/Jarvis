// JARVIS — actualizador automático.
// Cada vez que Jarvis se abre, mira si hay una versión nueva en GitHub y la aplica sola.
// Nunca toca: memoria/, proyectos/, node_modules/, .env ni los lanzadores.
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.join(HERE, "package.json");
const VERSION = path.join(HERE, ".version");
const API = process.env.JARVIS_GH_API || "https://api.github.com";
const CODELOAD = process.env.JARVIS_GH_CODELOAD || "https://codeload.github.com";
const PROTEGIDO = /^(memoria|proyectos|node_modules)(\/|$)|^\.env$|^\.version$|^\.acceso-creado$|^Jarvis-(Windows\.bat|Mac\.command)$/;

const leer = (h, a, n) => h.subarray(a, a + n).toString("utf8").replace(/\0[\s\S]*$/, "");
async function bajar(url, headers = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": "jarvis-actualizador", ...headers }, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  } finally { clearTimeout(t); }
}

try {
  const pkgAntes = await fs.readFile(PKG, "utf8");
  const { repo, rama = "main" } = JSON.parse(pkgAntes).jarvis || {};
  if (!repo) process.exit(0); // todavía sin GitHub configurado

  const sha = (await (await bajar(`${API}/repos/${repo}/commits/${rama}`, { Accept: "application/vnd.github.sha" })).text()).trim();
  const actual = (await fs.readFile(VERSION, "utf8").catch(() => "")).trim();
  if (!/^[0-9a-f]{7,40}$/.test(sha)) throw new Error("respuesta inesperada");
  if (sha === actual) { console.log("  [OK] Jarvis está al día."); process.exit(0); }

  console.log("  Instalando la versión nueva de Jarvis...");
  const tar = zlib.gunzipSync(Buffer.from(await (await bajar(`${CODELOAD}/${repo}/tar.gz/${sha}`)).arrayBuffer()));

  // Leer el .tar (formato estándar) y escribir cada archivo
  let off = 0, n = 0, nombreLargo = null;
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    let nombre = nombreLargo ?? leer(h, 0, 100);
    const prefijo = leer(h, 345, 155);
    if (!nombreLargo && prefijo) nombre = prefijo + "/" + nombre;
    nombreLargo = null;
    const tam = parseInt(leer(h, 124, 12).trim() || "0", 8);
    const tipo = String.fromCharCode(h[156] || 48);
    const datos = tar.subarray(off + 512, off + 512 + tam);
    off += 512 + Math.ceil(tam / 512) * 512;

    if (tipo === "L") { nombreLargo = leer(datos, 0, datos.length); continue; }
    if (tipo === "x") { const m = datos.toString("utf8").match(/\d+ path=([^\n]+)\n/); if (m) nombreLargo = m[1]; continue; }
    if (tipo === "g") continue;

    const rel = nombre.split("/").slice(1).join("/"); // quita la carpeta raíz "repo-sha/"
    if (!rel || rel.split("/").includes("..") || PROTEGIDO.test(rel)) continue;
    const destino = path.join(HERE, rel);
    if (tipo === "5") { await fs.mkdir(destino, { recursive: true }); continue; }
    if (tipo === "0" || tipo === "\0" || tipo === "7") {
      await fs.mkdir(path.dirname(destino), { recursive: true });
      await fs.writeFile(destino, datos);
      n++;
    }
  }

  if ((await fs.readFile(PKG, "utf8")) !== pkgAntes) {
    console.log("  Instalando componentes nuevos...");
    execSync("npm install --silent --no-fund --no-audit", { cwd: HERE, stdio: "inherit" });
  }
  await fs.writeFile(VERSION, sha);
  console.log(`  [OK] Jarvis actualizado (${n} archivos).`);
} catch (e) {
  console.log(`  (No se pudo buscar actualizaciones ahora: ${e.message}. Jarvis abre con la versión que tiene.)`);
}
