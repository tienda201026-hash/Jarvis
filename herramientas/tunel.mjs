// JARVIS — túnel HTTPS para usar Jarvis desde el móvil (con micrófono) estando en casa o fuera.
// - Sin cuenta: Cloudflare "Quick Tunnel" → enlace https://xxxx.trycloudflare.com (cambia en cada arranque).
// - Con NGROK_AUTHTOKEN en .env: ngrok → enlace FIJO https://xxxx.ngrok-free.app (ideal para "Oye Siri, Jarvis").
// Los programas se descargan solos (oficiales, sin permisos de administrador) en %LOCALAPPDATA%\Jarvis\bin.
// JARVIS_TUNEL=no en .env lo desactiva; JARVIS_TUNEL=cloudflare o =ngrok fuerza uno.
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WIN = process.platform === "win32";
export const BIN = process.env.JARVIS_BIN || (WIN ? path.join(process.env.LOCALAPPDATA || os.homedir(), "Jarvis", "bin") : path.join(os.homedir(), ".jarvis", "bin"));
const PID = path.join(RAIZ, "memoria", "tunel.pid");
const ARQ = !WIN && process.arch === "arm64" ? "arm64" : "amd64";
const SO = WIN ? "windows" : process.platform === "darwin" ? "darwin" : "linux";
const CF = "https://github.com/cloudflare/cloudflared/releases/latest/download";
const NG = "https://bin.equinox.io/c/bNyj1mQVY4c";
const PROGRAMAS = {
  cloudflare: { exe: "cloudflared" + (WIN ? ".exe" : ""), url: SO === "darwin" ? `${CF}/cloudflared-darwin-${ARQ}.tgz` : `${CF}/cloudflared-${SO}-${ARQ}${WIN ? ".exe" : ""}` },
  ngrok: { exe: "ngrok" + (WIN ? ".exe" : ""), url: `${NG}/ngrok-v3-stable-${SO}-${ARQ}.${SO === "linux" ? "tgz" : "zip"}` },
};

const estado = { proveedor: null, estado: "apagado", url: null, error: null, desde: null, descarga: null };
const oyentes = new Set();
let hijo = null, parado = true, intento = 0, temporizador = null, puerto = 3000;

function cambiar(p) {
  const antes = estado.url;
  Object.assign(estado, p);
  for (const f of oyentes) { try { f({ ...estado }, antes); } catch {} }
}
export const estadoTunel = () => ({ ...estado });
export const alCambiarTunel = (f) => oyentes.add(f);

export function proveedorElegido() {
  const p = String(process.env.JARVIS_TUNEL || "").toLowerCase().trim();
  if (["no", "0", "off", "ninguno", "apagado", "false"].includes(p)) return null;
  if (p === "cloudflare" || p === "ngrok") return p;
  return process.env.NGROK_AUTHTOKEN ? "ngrok" : "cloudflare";
}

// ───────────────────────── Descarga de los programas oficiales ─────────────────────────
const preparando = {};
export function asegurarPrograma(prov) { return (preparando[prov] ||= instalar(prov).finally(() => delete preparando[prov])); }

async function instalar(prov) {
  const { exe, url } = PROGRAMAS[prov];
  const destino = path.join(BIN, exe);
  try { if ((await fs.stat(destino)).size > 1e6) return destino; } catch {}
  await fs.mkdir(BIN, { recursive: true });
  const archivo = /\.(zip|tgz)$/.test(url) ? path.join(BIN, `${prov}-descarga${path.extname(url)}`) : destino;
  await descargar(url, archivo, prov);
  if (archivo !== destino) {
    const r = spawnSync("tar", ["-xf", archivo, "-C", BIN], { windowsHide: true });
    if (r.status !== 0 && WIN) spawnSync("powershell", ["-NoProfile", "-Command", `Expand-Archive -Force -LiteralPath '${archivo}' -DestinationPath '${BIN}'`], { windowsHide: true });
    await fs.rm(archivo, { force: true });
  }
  if (!WIN) await fs.chmod(destino, 0o755);
  if ((await fs.stat(destino).catch(() => ({ size: 0 }))).size < 1e6) throw new Error("el programa descargado está incompleto");
  return destino;
}

async function descargar(url, destino, nombre) {
  const r = await fetch(url, { headers: { "User-Agent": "jarvis" }, redirect: "follow" });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const tmp = destino + ".parcial";
  const out = createWriteStream(tmp);
  let n = 0, siguiente = 0.25;
  console.log(`  Descargando ${nombre} (${total ? Math.round(total / 1048576) + " MB, " : ""}solo la primera vez)...`);
  for await (const trozo of r.body) {
    n += trozo.length;
    if (!out.write(trozo)) await once(out, "drain");
    if (total && n / total >= siguiente) { cambiar({ descarga: Math.round((n / total) * 100) }); siguiente += 0.25; }
  }
  await new Promise((ok, mal) => out.end((e) => (e ? mal(e) : ok())));
  if (n < 1e6 || (total && n < total)) { await fs.rm(tmp, { force: true }); throw new Error("descarga incompleta"); }
  await fs.rename(tmp, destino);
  cambiar({ descarga: null });
}

// ───────────────────────── Procesos ─────────────────────────
function esNuestro(pid) {
  try {
    if (WIN) return /"(cloudflared|ngrok)\.exe"/i.test(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }));
    return /cloudflared|ngrok/i.test(execFileSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" }));
  } catch { return false; }
}
async function cerrarHuerfano() { // un túnel que quedó abierto si Jarvis se cerró de golpe
  try {
    const { pid } = JSON.parse(await fs.readFile(PID, "utf8"));
    if (Number.isInteger(pid) && esNuestro(pid)) process.kill(pid);
  } catch {}
  await fs.rm(PID, { force: true }).catch(() => {});
}

const urlCloudflare = (texto) => (texto.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi) || []).find((u) => !/\/\/api\./i.test(u)) || null;
function urlNgrok(texto) {
  for (const l of texto.split(/\r?\n/)) {
    if (!l.startsWith("{")) continue;
    try { const j = JSON.parse(l); if (j.url && /started tunnel/i.test(j.msg || "")) return j.url; } catch {}
  }
  return null;
}
function errorDe(prov, texto) {
  if (prov === "ngrok") {
    for (const l of texto.split(/\r?\n/)) {
      if (!l.startsWith("{")) continue;
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (!/eror|crit/.test(j.lvl || "")) continue;
      const e = String(j.err || j.msg || "");
      if (/4018|authtoken|authentication failed/i.test(e)) return "El token de ngrok no es válido. Cópielo otra vez de dashboard.ngrok.com → Your Authtoken.";
      if (/ERR_NGROK_108|simultaneous/i.test(e)) return "Ya hay otro ngrok abierto con su cuenta. Ciérrelo y reinicie Jarvis.";
      if (/ERR_NGROK_(313|314|315|319)|domain/i.test(e)) return "Ese dominio de ngrok no es de su cuenta. Borre NGROK_DOMAIN del .env para usar el suyo.";
      return "ngrok: " + e.slice(0, 200);
    }
    return null;
  }
  if (/failed to request quick tunnel|429 Too Many Requests/i.test(texto)) return "Cloudflare no entregó un enlace ahora mismo; lo reintento solo.";
  return null;
}

export async function iniciarTunel(p) {
  puerto = p; parado = false; intento = 0;
  const prov = proveedorElegido();
  if (!prov) return cambiar({ proveedor: null, estado: "desactivado", url: null, error: null });
  await cerrarHuerfano();
  return arrancar(prov);
}

async function arrancar(prov) {
  clearTimeout(temporizador);
  cambiar({ proveedor: prov, estado: "preparando", url: null, error: null });
  let bin;
  try { bin = await asegurarPrograma(prov); }
  catch (e) { cambiar({ estado: "error", error: `No pude descargar ${prov === "ngrok" ? "ngrok" : "Cloudflare"}: ${e.message}` }); return reintentar(prov); }
  if (parado) return;
  const destino = `http://127.0.0.1:${puerto}`;
  const args = prov === "cloudflare"
    ? ["tunnel", "--no-autoupdate", "--url", destino]
    : ["http", destino, "--log", "stdout", "--log-format", "json", ...(process.env.NGROK_DOMAIN ? ["--url", process.env.NGROK_DOMAIN] : [])];
  cambiar({ estado: "conectando" });
  const p = spawn(bin, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env } });
  hijo = p;
  fs.mkdir(path.dirname(PID), { recursive: true }).then(() => fs.writeFile(PID, JSON.stringify({ pid: p.pid, prov }))).catch(() => {});
  let log = "";
  const leer = (b) => {
    const t = b.toString();
    log = (log + t).slice(-6000);
    const url = prov === "cloudflare" ? urlCloudflare(t) : urlNgrok(t);
    if (url && url !== estado.url) { intento = 0; cambiar({ estado: "activo", url, error: null, desde: new Date().toISOString() }); }
    const e = errorDe(prov, t);
    if (e) cambiar({ error: e });
  };
  p.stdout.on("data", leer);
  p.stderr.on("data", leer);
  p.on("error", (e) => cambiar({ estado: "error", error: e.message }));
  p.on("exit", (codigo) => {
    if (hijo === p) hijo = null;
    fs.rm(PID, { force: true }).catch(() => {});
    if (parado) return cambiar({ estado: "apagado", url: null });
    cambiar({ estado: "error", url: null, error: estado.error || `El túnel se cerró (código ${codigo}); lo vuelvo a abrir.` });
    reintentar(prov);
  });
}

function reintentar(prov) {
  if (parado) return;
  const espera = [5, 15, 30, 60, 120][Math.min(intento++, 4)] * 1000;
  temporizador = setTimeout(() => arrancar(proveedorElegido() || prov), espera);
}

export function detenerTunel() {
  parado = true;
  clearTimeout(temporizador);
  if (hijo) { try { hijo.kill(); } catch {} }
}

export async function reiniciarTunel() {
  detenerTunel();
  await new Promise((r) => setTimeout(r, 1200));
  return iniciarTunel(puerto);
}

export const _interno = { urlCloudflare, urlNgrok, errorDe, PROGRAMAS };
