// JARVIS — vídeo con IA. Genera clips verticales con:
//   • fal.ai (FAL_KEY): Google Veo 3.1, Kling O3 y Seedance 2.0 con una sola clave.
//   • Google AI Studio (GEMINI_API_KEY): Gemini Omni Flash (sucesor de Veo en la API de Gemini).
// Los trabajos se guardan en memoria/videos.json y los clips en proyectos/videos/<proyecto>/.
// El "estilo de la casa" (memoria/estilo-video.json) se aplica a cada clip: lo define el jefe con sus referencias.
// Cada clip cuesta dinero: hay un límite diario (JARVIS_VIDEO_MAX_DIA, por defecto 10).
import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROYECTOS = path.join(RAIZ, "proyectos");
const TRABAJOS = process.env.JARVIS_VIDEOS || path.join(RAIZ, "memoria", "videos.json");
const ESTILO = process.env.JARVIS_ESTILO_VIDEO || path.join(RAIZ, "memoria", "estilo-video.json");
const FAL = process.env.JARVIS_FAL_URL || "https://queue.fal.run";
const GOOGLE = process.env.JARVIS_GOOGLE_URL || "https://generativelanguage.googleapis.com/v1beta";

const rango = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const MODELOS = {
  "veo3.1": { proveedor: "fal", nombre: "Google Veo 3.1", t2v: "fal-ai/veo3.1", i2v: "fal-ai/veo3.1/image-to-video", necesitaImagen: false, duraciones: [4, 6, 8], dur: (s) => `${s}s`, ratio: true, final: false, negativo: true, resoluciones: ["720p", "1080p"] },
  "kling-o3": { proveedor: "fal", nombre: "Kling O3", i2v: "fal-ai/kling-video/o3/standard/image-to-video", necesitaImagen: true, duraciones: rango(3, 15), dur: String, ratio: false, final: true, negativo: false, resoluciones: [] },
  "seedance-2": { proveedor: "fal", nombre: "Seedance 2.0", i2v: "bytedance/seedance-2.0/us/image-to-video", necesitaImagen: true, duraciones: rango(4, 15), dur: String, ratio: true, final: true, negativo: false, resoluciones: ["480p", "720p", "1080p"] },
  "omni": { proveedor: "google", nombre: "Gemini Omni Flash", modelo: "gemini-omni-1.2-flash", necesitaImagen: false, duraciones: rango(3, 15), ratio: true, final: true, negativo: false, resoluciones: ["720p", "1080p"] },
};
const CLAVE = { fal: "FAL_KEY", google: "GEMINI_API_KEY" };
const disponible = (m) => Boolean(process.env[CLAVE[MODELOS[m].proveedor]]);
const MIME_IMG = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const slug = (t) => String(t || "video").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";

// ───────────────────────── Estado guardado ─────────────────────────
let datos = null;
async function cargar() {
  if (datos) return datos;
  try { datos = JSON.parse(await fs.readFile(TRABAJOS, "utf8")); } catch { datos = {}; }
  datos.trabajos ||= [];
  return datos;
}
let cola = Promise.resolve();
function guardar() {
  cola = cola.then(async () => {
    await fs.mkdir(path.dirname(TRABAJOS), { recursive: true });
    await fs.writeFile(TRABAJOS + ".tmp", JSON.stringify(datos, null, 2));
    await fs.rename(TRABAJOS + ".tmp", TRABAJOS);
  }).catch((e) => console.error("  ⚠ No se pudo guardar videos.json:", e.message));
  return cola;
}

export async function verEstilo() {
  try { return JSON.parse(await fs.readFile(ESTILO, "utf8")); } catch { return null; }
}
export async function guardarEstilo(e) {
  const limpio = {
    nombre: String(e.nombre || "Estilo de la casa").slice(0, 80),
    descripcion: String(e.descripcion || "").slice(0, 2000),
    prompt_base: String(e.prompt_base || "").slice(0, 1500),
    negativo: String(e.negativo || "").slice(0, 500),
    modelo: MODELOS[e.modelo] ? e.modelo : undefined,
    duracion: Number(e.duracion) || undefined,
    audio: e.audio === undefined ? undefined : Boolean(e.audio),
    referencias: Array.isArray(e.referencias) ? e.referencias.map(String).slice(0, 20) : [],
    actualizado: new Date().toISOString(),
  };
  await fs.mkdir(path.dirname(ESTILO), { recursive: true });
  await fs.writeFile(ESTILO, JSON.stringify(limpio, null, 2));
  return `Estilo "${limpio.nombre}" guardado: se aplicará a cada clip nuevo.`;
}

// ───────────────────────── Utilidades ─────────────────────────
function rutaProyecto(rel) {
  const f = path.resolve(PROYECTOS, String(rel).replace(/^\/?proyectos\//, ""));
  const r = path.relative(PROYECTOS, f);
  if (!r || r.startsWith("..") || path.isAbsolute(r)) throw new Error("La imagen debe estar dentro de la carpeta proyectos/ (o ser un enlace https).");
  return f;
}
/** Imagen → data URI (o la URL tal cual si es https y el proveedor la acepta). */
async function imagenComo(entrada, permitirUrl) {
  if (!entrada) return null;
  const s = String(entrada).trim();
  if (/^https:\/\//i.test(s)) {
    if (permitirUrl) return { url: s };
    const r = await fetch(s);
    if (!r.ok) throw new Error(`No pude descargar la imagen (${r.status}).`);
    const tipo = (r.headers.get("content-type") || "image/jpeg").split(";")[0];
    return { mime: tipo, base64: Buffer.from(await r.arrayBuffer()).toString("base64") };
  }
  const f = rutaProyecto(s);
  const mime = MIME_IMG[path.extname(f).toLowerCase()];
  if (!mime) throw new Error("La imagen debe ser PNG, JPG o WEBP.");
  const b = await fs.readFile(f).catch(() => { throw new Error(`No encuentro la imagen ${s} en proyectos/.`); });
  if (b.length > 8 * 1048576) throw new Error("La imagen pesa más de 8 MB: redúzcala un poco.");
  return { mime, base64: b.toString("base64") };
}
const comoUrl = (img) => img?.url || (img ? `data:${img.mime};base64,${img.base64}` : undefined);
const cercana = (lista, n) => lista.reduce((a, b) => (Math.abs(b - n) <= Math.abs(a - n) ? b : a), lista[0]); // en empate, la más larga
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function bajarVideo(url, destino, cabeceras = {}) {
  const r = await fetch(url, { headers: cabeceras, redirect: "follow" });
  if (!r.ok) throw new Error(`No pude descargar el vídeo (${r.status}).`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length < 10_000) throw new Error("El vídeo descargado está vacío o incompleto.");
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, b);
}

// ───────────────────────── fal.ai (cola asíncrona) ─────────────────────────
async function falPedir(url, opciones = {}) {
  const r = await fetch(url, { ...opciones, headers: { Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json", ...(opciones.headers || {}) } });
  const texto = await r.text();
  let j = {}; try { j = JSON.parse(texto); } catch {}
  if (r.status === 401 || r.status === 403) throw new Error("fal.ai rechazó la clave (FAL_KEY). Revísela en AJUSTES → Vídeo con IA.");
  if (r.status === 402 || /balance|credit|payment/i.test(texto) && !r.ok) throw new Error("fal.ai: sin saldo. Recargue en fal.ai → Billing.");
  if (!r.ok) throw new Error(`fal.ai (${r.status}): ${(j.detail ? JSON.stringify(j.detail) : texto).slice(0, 300)}`);
  return j;
}

async function falEnviar(t, m, img, imgFinal) {
  const entrada = { prompt: t.prompt };
  if (img) entrada.image_url = comoUrl(img);
  if (imgFinal && m.final) entrada.end_image_url = comoUrl(imgFinal);
  entrada.duration = m.dur(t.duracion);
  if (m.ratio) entrada.aspect_ratio = "9:16";
  if (m.resoluciones.includes(t.resolucion)) entrada.resolution = t.resolucion;
  if (m.negativo && t.negativo) entrada.negative_prompt = t.negativo;
  entrada.generate_audio = t.audio;
  const endpoint = img ? m.i2v : m.t2v;
  if (!endpoint) throw new Error(`${m.nombre} necesita una imagen de partida (foto del producto o primer fotograma).`);
  const j = await falPedir(`${FAL}/${endpoint}`, { method: "POST", body: JSON.stringify(entrada) });
  if (!j.status_url || !j.response_url) throw new Error("fal.ai no devolvió el trabajo en cola.");
  Object.assign(t, { remoto: { id: j.request_id, estado: j.status_url, resultado: j.response_url } });
}

async function falEsperar(t) {
  const limite = Date.now() + 30 * 60e3;
  while (Date.now() < limite) {
    const s = await falPedir(t.remoto.estado);
    if (s.status === "COMPLETED") {
      if (s.error) throw new Error(`fal.ai: ${String(s.error).slice(0, 300)}`);
      const r = await falPedir(t.remoto.resultado);
      const url = r.video?.url || r.videos?.[0]?.url;
      if (!url) throw new Error("fal.ai terminó pero no devolvió vídeo: " + JSON.stringify(r).slice(0, 200));
      return url;
    }
    t.estado = s.status === "IN_PROGRESS" ? "generando" : "en_cola";
    await esperar(6000);
  }
  throw new Error("fal.ai tardó más de 30 minutos; inténtelo de nuevo.");
}

// ───────────────────────── Google Gemini Omni (respuesta directa) ─────────────────────────
function postLargo(url, cuerpo, cabeceras) { // fetch corta a los 5 min; la generación puede tardar más
  return new Promise((ok, mal) => {
    const req = (url.startsWith("http:") ? http : https).request(url, { method: "POST", headers: { "Content-Type": "application/json", ...cabeceras }, timeout: 20 * 60e3 }, (res) => {
      const trozos = [];
      res.on("data", (c) => trozos.push(c));
      res.on("end", () => ok({ status: res.statusCode, texto: Buffer.concat(trozos).toString("utf8") }));
    });
    req.on("timeout", () => req.destroy(new Error("Google tardó demasiado")));
    req.on("error", mal);
    req.end(JSON.stringify(cuerpo));
  });
}

async function googleGenerar(t, m, img, imgFinal) {
  const partes = [];
  for (const i of [img, imgFinal && m.final ? imgFinal : null]) if (i) partes.push({ type: "image", data: i.base64, mime_type: i.mime });
  const duracion = imgFinal ? Math.min(t.duracion, 10) : t.duracion; // con primer y último fotograma: máx. 10 s
  const negativo = t.negativo ? ` Avoid: ${t.negativo}.` : "";
  partes.push({ type: "text", text: t.prompt + negativo });
  const cuerpo = { model: m.modelo, input: partes.length === 1 ? partes[0].text : partes, response_format: { type: "video", aspect_ratio: "9:16", duration: `${duracion}s`, resolution: m.resoluciones.includes(t.resolucion) ? t.resolucion : "720p" } };
  const r = await postLargo(`${GOOGLE}/interactions`, cuerpo, { "x-goog-api-key": process.env.GEMINI_API_KEY });
  let j = {}; try { j = JSON.parse(r.texto); } catch {}
  if (r.status === 400 && /API key/i.test(r.texto) || r.status === 401 || r.status === 403) throw new Error("Google rechazó la clave (GEMINI_API_KEY) o falta activar la facturación para vídeo en AI Studio.");
  if (r.status === 429) throw new Error("Google: límite de uso alcanzado; inténtelo en un rato.");
  if (r.status >= 300) throw new Error(`Google (${r.status}): ${(j.error?.message || r.texto).slice(0, 300)}`);
  for (const paso of j.steps || []) for (const c of paso.content || []) {
    if (c.type === "video" && c.data) return { base64: c.data };
    if (c.type === "video" && c.uri) return { url: c.uri };
  }
  if (j.output_video?.uri) return { url: j.output_video.uri };
  throw new Error("Google no devolvió vídeo (puede que el filtro de seguridad lo bloquease): " + r.texto.slice(0, 200));
}

// ───────────────────────── Trabajos ─────────────────────────
async function procesar(t) {
  const m = MODELOS[t.modelo];
  const destino = path.join(PROYECTOS, t.archivo);
  try {
    if (m.proveedor === "fal") {
      if (!t.remoto) {
        const img = await imagenComo(t.imagen, true), fin = await imagenComo(t.imagen_final, true);
        await falEnviar(t, m, img, fin);
        t.estado = "en_cola"; await guardar();
      }
      await bajarVideo(await falEsperar(t), destino);
    } else {
      t.estado = "generando"; await guardar();
      const img = await imagenComo(t.imagen, false), fin = await imagenComo(t.imagen_final, false);
      const v = await googleGenerar(t, m, img, fin);
      if (v.base64) { await fs.mkdir(path.dirname(destino), { recursive: true }); await fs.writeFile(destino, Buffer.from(v.base64, "base64")); }
      else await bajarVideo(v.url, destino, { "x-goog-api-key": process.env.GEMINI_API_KEY });
    }
    Object.assign(t, { estado: "listo", terminado: new Date().toISOString(), error: undefined });
    console.log(`  🎬 Clip #${t.id} listo → proyectos/${t.archivo}`);
  } catch (e) {
    Object.assign(t, { estado: "error", error: e.message, terminado: new Date().toISOString() });
    console.log(`  ⚠ Clip #${t.id}: ${e.message}`);
  }
  await guardar();
}

export async function generarClip(a) {
  const estilo = (await verEstilo()) || {};
  let modelo = a.modelo || estilo.modelo || (process.env.FAL_KEY ? "veo3.1" : process.env.GEMINI_API_KEY ? "omni" : null);
  if (!modelo) throw new Error("Falta una clave de vídeo: añada FAL_KEY (fal.ai) o GEMINI_API_KEY (Google) en AJUSTES → Vídeo con IA.");
  if (!MODELOS[modelo]) throw new Error(`Modelo desconocido. Opciones: ${Object.keys(MODELOS).join(", ")}.`);
  if (!disponible(modelo)) throw new Error(`${MODELOS[modelo].nombre} necesita la clave ${CLAVE[MODELOS[modelo].proveedor]} (AJUSTES → Vídeo con IA).`);
  const m = MODELOS[modelo];
  const prompt = [String(a.prompt || "").trim(), estilo.prompt_base].filter(Boolean).join(" ");
  if (prompt.length < 10) throw new Error("Describa el plano (sujeto, acción, cámara, luz).");
  if (!a.imagen && m.necesitaImagen) throw new Error(`${m.nombre} necesita una imagen de partida; use veo3.1 u omni para vídeo solo con texto.`);

  const d = await cargar();
  const hoy = new Date().toDateString();
  const deHoy = d.trabajos.filter((t) => new Date(t.creado).toDateString() === hoy).length;
  const max = Number(process.env.JARVIS_VIDEO_MAX_DIA || 10);
  if (deHoy >= max) throw new Error(`Límite diario de ${max} clips alcanzado (para controlar el gasto). Súbalo con JARVIS_VIDEO_MAX_DIA en el .env.`);

  const id = (d.trabajos.at(-1)?.id || 0) + 1;
  const proyecto = slug(a.proyecto || "clips");
  const t = {
    id, modelo, proveedor: m.proveedor, proyecto, prompt,
    negativo: [a.negativo, estilo.negativo].filter(Boolean).join(", "),
    imagen: a.imagen || null, imagen_final: a.imagen_final || null,
    duracion: cercana(m.duraciones, Number(a.duracion) || estilo.duracion || 6),
    resolucion: a.resolucion || "720p", audio: a.audio ?? estilo.audio ?? true,
    archivo: `videos/${proyecto}/clip-${String(id).padStart(3, "0")}.mp4`,
    estado: "enviando", creado: new Date().toISOString(),
  };
  if (a.imagen) await imagenComo(a.imagen, true); // valida ruta/formato antes de gastar
  d.trabajos.push(t);
  await guardar();
  procesar(t); // sigue en segundo plano; el HUD avisa cuando esté listo
  return `Clip #${id} en marcha con ${m.nombre} (${t.duracion} s, 9:16${t.imagen ? ", desde imagen" : ""}). Tarda unos 2–6 minutos; le aviso cuando esté listo en proyectos/${t.archivo}.`;
}

/** Al abrir Jarvis: retoma los clips de fal.ai que quedaron a medias. */
export async function reanudarClips() {
  const d = await cargar();
  for (const t of d.trabajos) {
    if (!["enviando", "en_cola", "generando"].includes(t.estado)) continue;
    if (t.proveedor === "fal" && t.remoto && process.env.FAL_KEY) procesar(t);
    else Object.assign(t, { estado: "error", error: "Se interrumpió al cerrar Jarvis; vuelva a pedirlo." });
  }
  await guardar();
}

export async function estadoClips(id) {
  const d = await cargar();
  const lista = id ? d.trabajos.filter((t) => t.id === Number(id)) : d.trabajos.slice(-10);
  if (!lista.length) return id ? `No existe el clip #${id}.` : "Aún no hay clips.";
  return lista.map((t) => `#${t.id} ${t.estado}${t.estado === "listo" ? ` → ${t.archivo}` : ""}${t.error ? ` (${t.error})` : ""} · ${MODELOS[t.modelo]?.nombre || t.modelo} · ${t.prompt.slice(0, 70)}`).join("\n");
}

export async function estadoVideo() {
  const d = await cargar();
  const hoy = new Date().toDateString();
  return {
    claves: { fal: Boolean(process.env.FAL_KEY), google: Boolean(process.env.GEMINI_API_KEY) },
    modelos: Object.entries(MODELOS).map(([id, m]) => ({ id, nombre: m.nombre, disponible: disponible(id), soloImagen: m.necesitaImagen, finalFrame: m.final, duraciones: m.duraciones })),
    estilo: await verEstilo(),
    hoy: d.trabajos.filter((t) => new Date(t.creado).toDateString() === hoy).length,
    limite: Number(process.env.JARVIS_VIDEO_MAX_DIA || 10),
    trabajos: d.trabajos.slice(-10).map(({ id, estado, archivo, modelo, error, creado }) => ({ id, estado, archivo, modelo, error, creado })),
  };
}
