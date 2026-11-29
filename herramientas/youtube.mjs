// JARVIS — YouTube: conectar el canal (OAuth de Google, una sola vez, desde el PC) y subir Shorts.
// Nunca se guarda la contraseña de Google: solo un permiso revocable (refresh token) en memoria/youtube.json.
// Por defecto los vídeos se suben en PRIVADO para que el jefe los revise; se puede pedir público o programado.
// Los vídeos hechos con IA se marcan como contenido sintético (lo exige YouTube si parece real).
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROYECTOS = path.join(RAIZ, "proyectos");
const CONF = process.env.JARVIS_YOUTUBE || path.join(RAIZ, "memoria", "youtube.json");
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = process.env.JARVIS_GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const API = process.env.JARVIS_YOUTUBE_API || "https://www.googleapis.com";
const PERMISOS = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];

async function leer() { try { return JSON.parse(await fs.readFile(CONF, "utf8")); } catch { return {}; } }
async function escribir(c) { await fs.mkdir(path.dirname(CONF), { recursive: true }); await fs.writeFile(CONF, JSON.stringify(c, null, 2)); }

export async function estadoYoutube() {
  const c = await leer();
  return { cliente: Boolean(c.client_id && c.client_secret), conectado: Boolean(c.refresh_token), canal: c.canal || null, desde: c.conectado || null, error: c.error || null };
}

export async function guardarClienteYoutube({ client_id, client_secret }) {
  const id = String(client_id || "").trim(), secreto = String(client_secret || "").trim();
  if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error("El Client ID de Google termina en .apps.googleusercontent.com: cópielo entero.");
  if (secreto.length < 10) throw new Error("Falta el Client secret.");
  await escribir({ client_id: id, client_secret: secreto }); // cambiar de cliente obliga a reconectar
  return "Cliente de Google guardado. Ahora pulse CONECTAR CON YOUTUBE.";
}

// ───────────────────────── Autorización (PKCE) ─────────────────────────
const pendientes = new Map(); // state → { verificador, redirect, creado }
export async function urlAutorizacion(redirect) {
  const c = await leer();
  if (!c.client_id) throw new Error("Primero guarde el Client ID y el Secret de Google (AJUSTES → YouTube).");
  for (const [k, v] of pendientes) if (Date.now() - v.creado > 15 * 60e3) pendientes.delete(k);
  const state = crypto.randomBytes(16).toString("base64url");
  const verificador = crypto.randomBytes(48).toString("base64url");
  const reto = crypto.createHash("sha256").update(verificador).digest("base64url");
  pendientes.set(state, { verificador, redirect, creado: Date.now() });
  const q = new URLSearchParams({ client_id: c.client_id, redirect_uri: redirect, response_type: "code", scope: PERMISOS.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state, code_challenge: reto, code_challenge_method: "S256" });
  return `${AUTH}?${q}`;
}

async function pedirToken(campos) {
  const r = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(campos) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error === "invalid_grant"
      ? "Google retiró el permiso de YouTube. Vuelva a conectar en AJUSTES (si su app de Google está en modo 'Testing', el permiso caduca cada 7 días: publíquela en producción)."
      : `Google: ${j.error_description || j.error || r.status}`);
    e.codigo = j.error;
    throw e;
  }
  return j;
}

export async function completarAutorizacion({ code, state, error }) {
  if (error) throw new Error(error === "access_denied" ? "Canceló el permiso en Google." : `Google: ${error}`);
  const p = pendientes.get(state);
  if (!p) throw new Error("Esta autorización caducó o no la empezó Jarvis. Vuelva a pulsar CONECTAR CON YOUTUBE.");
  pendientes.delete(state);
  const c = await leer();
  const j = await pedirToken({ client_id: c.client_id, client_secret: c.client_secret, code, code_verifier: p.verificador, grant_type: "authorization_code", redirect_uri: p.redirect });
  if (!j.refresh_token) throw new Error("Google no dio un permiso duradero. Quite el acceso de 'Jarvis' en myaccount.google.com → Seguridad → Apps de terceros y vuelva a conectar.");
  c.refresh_token = j.refresh_token;
  c.acceso = { token: j.access_token, vence: Date.now() + (j.expires_in - 120) * 1000 };
  const canal = await canalPropio(j.access_token);
  Object.assign(c, { canal, conectado: new Date().toISOString(), error: null });
  await escribir(c);
  return canal ? `YouTube conectado al canal "${canal.titulo}".` : "YouTube conectado (no encontré canal: cree uno en youtube.com antes de subir).";
}

async function canalPropio(token) {
  const r = await fetch(`${API}/youtube/v3/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  const it = j.items?.[0];
  return it ? { id: it.id, titulo: it.snippet?.title || "", url: `https://www.youtube.com/channel/${it.id}` } : null;
}

async function accesoValido() {
  const c = await leer();
  if (!c.refresh_token) throw new Error("YouTube no está conectado: AJUSTES → YouTube → CONECTAR CON YOUTUBE (en el PC).");
  if (c.acceso?.token && Date.now() < c.acceso.vence) return c.acceso.token;
  try {
    const j = await pedirToken({ client_id: c.client_id, client_secret: c.client_secret, refresh_token: c.refresh_token, grant_type: "refresh_token" });
    c.acceso = { token: j.access_token, vence: Date.now() + (j.expires_in - 120) * 1000 };
    c.error = null;
    await escribir(c);
    return j.access_token;
  } catch (e) {
    if (e.codigo === "invalid_grant") { delete c.refresh_token; delete c.acceso; c.error = e.message; await escribir(c); }
    throw e;
  }
}

export async function desconectarYoutube() {
  const c = await leer();
  if (c.refresh_token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: c.refresh_token }) }).catch(() => {});
  delete c.refresh_token; delete c.acceso; delete c.canal; delete c.conectado; delete c.error;
  await escribir(c);
  return "YouTube desconectado y permiso revocado en Google.";
}

// ───────────────────────── Subida ─────────────────────────
function enProyectos(rel) {
  const f = path.resolve(PROYECTOS, String(rel).replace(/^\/?proyectos\//, ""));
  const r = path.relative(PROYECTOS, f);
  if (!r || r.startsWith("..") || path.isAbsolute(r)) throw new Error("El vídeo debe estar dentro de proyectos/.");
  return f;
}

/** Sube un vídeo vertical como Short. privacidad: private (por defecto) | unlisted | public. publicar_en: fecha ISO (programado). */
export async function subirShort({ archivo, titulo, descripcion, etiquetas, privacidad = "private", publicar_en, sintetico = true, categoria = "22" }) {
  const f = enProyectos(archivo);
  const datos = await fs.readFile(f).catch(() => { throw new Error(`No encuentro ${archivo} en proyectos/.`); });
  let pub = {};
  try { pub = JSON.parse(await fs.readFile(f.replace(/\.[^.]+$/, ".json"), "utf8")); } catch {}
  let t = String(titulo || pub.titulo || path.basename(f, path.extname(f))).replace(/[<>]/g, "").trim();
  if (!/#shorts/i.test(t) && t.length <= 92) t += " #Shorts";
  t = t.slice(0, 100);
  const tags = (Array.isArray(etiquetas) ? etiquetas : String(etiquetas || "").split(",")).map((x) => String(x).replace(/^#/, "").trim()).filter(Boolean);
  const hashtags = (pub.hashtags || []).join(" ");
  const desc = [descripcion || pub.descripcion || "", hashtags].filter(Boolean).join("\n\n").replace(/[<>]/g, "").slice(0, 4900);
  const estado = { privacyStatus: ["private", "unlisted", "public"].includes(privacidad) ? privacidad : "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: Boolean(sintetico) };
  if (publicar_en) {
    const cuando = new Date(publicar_en);
    if (isNaN(cuando) || cuando < Date.now() + 5 * 60e3) throw new Error("La fecha de publicación debe ser futura (formato ISO, ej. 2026-12-01T18:00:00+01:00).");
    estado.privacyStatus = "private"; // YouTube exige privado para programar
    estado.publishAt = cuando.toISOString();
  }
  let suma = 0; const tagsOk = tags.filter((x) => (suma += x.length + 1) <= 480);
  const meta = { snippet: { title: t, description: desc, tags: tagsOk, categoryId: String(categoria), defaultLanguage: "es" }, status: estado };

  const token = await accesoValido();
  const ini = await fetch(`${API}/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(datos.length), "X-Upload-Content-Type": "video/mp4" },
    body: JSON.stringify(meta),
  });
  if (!ini.ok) throw new Error(errorYoutube(ini.status, await ini.text()));
  const destino = ini.headers.get("location");
  if (!destino) throw new Error("YouTube no abrió la subida.");
  let r, intento = 0;
  while (true) {
    r = await fetch(destino, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "video/mp4" }, body: datos }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
    if (r.ok || ![0, 500, 502, 503, 504].includes(r.status) || ++intento > 3) break;
    await new Promise((x) => setTimeout(x, 2000 * 2 ** intento));
  }
  if (!r.ok) throw new Error(errorYoutube(r.status, await r.text()));
  const v = await r.json();
  const cuando = estado.publishAt ? `, se publicará el ${new Date(estado.publishAt).toLocaleString("es")}` : "";
  return `Subido a YouTube (${{ private: "privado", unlisted: "oculto", public: "público" }[estado.privacyStatus]}${cuando}): https://youtube.com/shorts/${v.id}` +
    (estado.privacyStatus === "private" && !estado.publishAt ? " — revíselo en YouTube Studio y hágalo público cuando quiera." : "");
}

function errorYoutube(status, texto) {
  let j = {}; try { j = JSON.parse(texto); } catch {}
  const razon = j.error?.errors?.[0]?.reason || "";
  if (/quotaExceeded|uploadLimitExceeded/.test(razon)) return "YouTube: límite de subidas de hoy alcanzado. Mañana se puede seguir.";
  if (/forbiddenPrivacySetting/.test(razon)) return "YouTube no permite esa privacidad con esta app (los proyectos sin verificar suben en privado).";
  if (/youtubeSignupRequired/.test(razon)) return "Su cuenta de Google aún no tiene canal de YouTube: créelo en youtube.com.";
  if (status === 401) return "YouTube rechazó el permiso: vuelva a conectar en AJUSTES.";
  return `YouTube (${status}): ${(j.error?.message || texto).slice(0, 300)}`;
}
