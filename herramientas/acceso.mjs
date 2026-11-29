// JARVIS — acceso seguro desde el móvil: contraseña, sesiones y protección de peticiones.
// - En el propio PC (http://localhost) no pide contraseña.
// - Desde fuera (túnel HTTPS) todo pide sesión; la contraseña se guarda cifrada con scrypt en memoria/acceso.json.
// - Freno a la fuerza bruta: pocos intentos fallidos por IP y en total.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVO = process.env.JARVIS_ACCESO || path.join(RAIZ, "memoria", "acceso.json");
export const COOKIE = "jarvis_sesion";
const DURACION_MS = 30 * 864e5; // la sesión del móvil dura 30 días desde el último uso
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

let datos = null;
async function cargar() {
  if (datos) return datos;
  try { datos = JSON.parse(await fs.readFile(ARCHIVO, "utf8")); } catch { datos = {}; }
  datos.sesiones ||= {};
  return datos;
}
let escribiendo = Promise.resolve();
function guardar() {
  escribiendo = escribiendo.then(async () => {
    await fs.mkdir(path.dirname(ARCHIVO), { recursive: true });
    const tmp = ARCHIVO + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(datos, null, 2));
    await fs.rename(tmp, ARCHIVO);
  }).catch((e) => console.error("  ⚠ No se pudo guardar el acceso:", e.message));
  return escribiendo;
}

const scrypt = (clave, sal) => new Promise((ok, mal) =>
  crypto.scrypt(String(clave).normalize("NFC"), sal, 64, SCRYPT, (e, k) => (e ? mal(e) : ok(k))));
const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

// ───────────────────────── Contraseña ─────────────────────────
export async function tieneClave() { return Boolean((await cargar()).clave?.hash); }

export function problemaClave(clave) {
  const c = String(clave || "");
  if (c.length < 8) return "La contraseña necesita al menos 8 caracteres (mejor 3–4 palabras).";
  if (c.length > 200) return "La contraseña es demasiado larga.";
  if (/^(.)\1+$/.test(c) || /^(12345678|password|contraseña|jarvis123|qwertyui)/i.test(c)) return "Esa contraseña es muy fácil de adivinar.";
  return null;
}

export async function fijarClave(nueva) {
  const p = problemaClave(nueva);
  if (p) throw new Error(p);
  const d = await cargar();
  const sal = crypto.randomBytes(16);
  d.clave = { hash: (await scrypt(nueva, sal)).toString("hex"), sal: sal.toString("hex"), algoritmo: "scrypt", creada: new Date().toISOString() };
  d.sesiones = {}; // al cambiar la contraseña se cierran todas las sesiones abiertas
  await guardar();
}

export async function comprobarClave(intento) {
  const d = await cargar();
  if (!d.clave?.hash) return false;
  const k = await scrypt(intento, Buffer.from(d.clave.sal, "hex"));
  const h = Buffer.from(d.clave.hash, "hex");
  return k.length === h.length && crypto.timingSafeEqual(k, h);
}

// ───────────────────────── Sesiones ─────────────────────────
function leerCookie(req) {
  for (const parte of String(req.headers.cookie || "").split(";")) {
    const [k, ...v] = parte.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return null;
}

export async function crearSesion(req) {
  const d = await cargar();
  const token = crypto.randomBytes(32).toString("base64url");
  const ahora = Date.now();
  for (const [k, s] of Object.entries(d.sesiones)) if (ahora - s.vista > DURACION_MS) delete d.sesiones[k];
  d.sesiones[sha(token)] = { creada: ahora, vista: ahora, equipo: String(req.headers["user-agent"] || "").slice(0, 120) };
  await guardar();
  return token;
}

export async function sesionValida(req) {
  const token = leerCookie(req);
  if (!token) return false;
  const d = await cargar();
  const s = d.sesiones[sha(token)];
  if (!s) return false;
  const ahora = Date.now();
  if (ahora - s.vista > DURACION_MS) { delete d.sesiones[sha(token)]; await guardar(); return false; }
  if (ahora - s.vista > 10 * 60e3) { s.vista = ahora; guardar(); } // renueva sin escribir en cada petición
  return true;
}

export async function cerrarSesion(req) {
  const token = leerCookie(req);
  if (!token) return;
  const d = await cargar();
  if (d.sesiones[sha(token)]) { delete d.sesiones[sha(token)]; await guardar(); }
}

export async function cerrarTodas() { const d = await cargar(); d.sesiones = {}; await guardar(); }
export async function numeroSesiones() { return Object.keys((await cargar()).sesiones).length; }

export const esHttps = (req) => String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" || /"scheme":"https"/.test(String(req.headers["cf-visitor"] || ""));
export function cookieSesion(token, req) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DURACION_MS / 1000}${esHttps(req) ? "; Secure" : ""}`;
}
export function cookieBorrada(req) { return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${esHttps(req) ? "; Secure" : ""}`; }

// ───────────────────────── ¿Quién llama? ─────────────────────────
// Cabeceras que añaden los túneles (Cloudflare, ngrok) o cualquier proxy: si aparecen, la petición viene de fuera.
const DE_PROXY = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded", "x-real-ip", "cf-connecting-ip", "cf-ray", "cf-visitor", "true-client-ip"];
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** true solo si la petición sale del propio PC directamente (no a través del túnel). */
export function esLocal(req) {
  if (!LOOPBACK.has(req.socket?.remoteAddress || "")) return false;
  if (DE_PROXY.some((h) => req.headers[h] !== undefined) || Object.keys(req.headers).some((h) => h.startsWith("ngrok-"))) return false;
  // Host también debe ser localhost: frena el "DNS rebinding" de webs maliciosas.
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(String(req.headers.host || ""));
}

export function ipCliente(req) {
  const cf = req.headers["cf-connecting-ip"];
  if (cf) return String(cf).trim();
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((x) => x.trim()).filter(Boolean);
  return xff.at(-1) || req.socket?.remoteAddress || "?"; // el último lo pone el túnel, no el cliente
}

/** Freno anti-CSRF: una web ajena no puede mandar órdenes a Jarvis aunque esté abierta en el mismo navegador. */
export function mismoOrigen(req) {
  const sitio = req.headers["sec-fetch-site"];
  if (sitio && sitio !== "same-origin" && sitio !== "none") return false;
  const origen = req.headers.origin;
  if (origen === undefined) return true; // curl / apps sin navegador
  try { return new URL(origen).host.toLowerCase() === String(req.headers.host || "").toLowerCase(); } catch { return false; }
}

// ───────────────────────── Intentos de contraseña ─────────────────────────
const fallosIp = new Map(); // ip → [tiempos]
let fallosTotales = [];
const VENTANA = 15 * 60e3, MAX_IP = 5, MAX_TOTAL = 30, VENTANA_TOTAL = 60 * 60e3;

export function esperaParaIntentar(ip) {
  const ahora = Date.now();
  const lista = (fallosIp.get(ip) || []).filter((t) => ahora - t < VENTANA);
  fallosIp.set(ip, lista);
  fallosTotales = fallosTotales.filter((t) => ahora - t < VENTANA_TOTAL);
  if (lista.length >= MAX_IP) return Math.ceil((VENTANA - (ahora - lista[0])) / 60e3);
  if (fallosTotales.length >= MAX_TOTAL) return Math.ceil((VENTANA_TOTAL - (ahora - fallosTotales[0])) / 60e3);
  return 0;
}
export function anotarFallo(ip) {
  const t = Date.now();
  fallosIp.set(ip, [...(fallosIp.get(ip) || []), t]);
  fallosTotales.push(t);
}
export function anotarExito(ip) { fallosIp.delete(ip); }
