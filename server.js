// JARVIS — servidor principal
// Corre con:  ANTHROPIC_API_KEY=sk-ant-...  npm start   → abre http://localhost:3000
import Anthropic from "@anthropic-ai/sdk";
import http from "node:http";
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { renderSVG } from "uqr";
import { guiasPara } from "./skills.mjs";
import { SHOPIFY_TOOLS, conectarShopify, estadoShopify, desconectarShopify } from "./herramientas/shopify.mjs";
import { guiasSkills, usarSkill, instalarSkill, quitarSkill, listarSkills } from "./herramientas/skills-github.mjs";
import * as acceso from "./herramientas/acceso.mjs";
import { iniciarTunel, detenerTunel, reiniciarTunel, estadoTunel, alCambiarTunel } from "./herramientas/tunel.mjs";
import { estadoClaves, guardarClave } from "./herramientas/config.mjs";
import { generarClip, estadoClips, estadoVideo, reanudarClips, verEstilo, guardarEstilo } from "./herramientas/video-ia.mjs";
import { montarVideo } from "./herramientas/montaje.mjs";
import { estadoYoutube, guardarClienteYoutube, urlAutorizacion, completarAutorizacion, desconectarYoutube, subirShort } from "./herramientas/youtube.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, "public");
const PROJECTS = path.join(HERE, "proyectos");
const MEMORY = path.join(HERE, "memoria", "memoria.json");
const PORT = Number(process.env.PORT || 3000);
const NOMBRE = process.env.JARVIS_NOMBRE_JEFE || "Niño Gordo con Sobrepeso";

// Lee la clave guardada en el archivo .env (la pide el lanzador la primera vez)
try {
  for (const line of (await fs.readFile(path.join(HERE, ".env"), "utf8")).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}
// Cerebro: Claude si hay clave de Anthropic; si no, el cerebro GRATIS local (Ollama) en esta PC.
const USAR_CLAUDE = Boolean(process.env.ANTHROPIC_API_KEY);
const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const MODELO_LOCAL = process.env.JARVIS_MODELO_LOCAL || "qwen2.5:3b";
// Memoria de trabajo del cerebro local: instrucciones + herramientas + skills ya pasan de 4.000 tokens (el mínimo de Ollama).
const CONTEXTO_LOCAL = Number(process.env.JARVIS_CONTEXTO_LOCAL || 16384);
const client = USAR_CLAUDE ? new Anthropic() : null;

// Si OpenJarvis está instalado, le pasa las skills, la voz y Shopify (llegan solas desde GitHub).
import("./openjarvis/sincronizar.mjs").then((m) => m.sincronizar()).then((r) => r !== "OpenJarvis no instalado" && console.log("  [OK] " + r)).catch(() => {});

// Si algo falla, Jarvis lo anota y SIGUE encendido (nunca se cierra solo)
process.on("uncaughtException", (e) => console.error("  ⚠ Error (Jarvis sigue encendido):", e?.message || e));
process.on("unhandledRejection", (e) => console.error("  ⚠ Error (Jarvis sigue encendido):", e?.message || e));

// ───────────────────────── Personalidad ─────────────────────────
const SYSTEM = `Eres JARVIS, el asistente personal más avanzado del planeta. Tu jefe es "${NOMBRE}", y le hablas como si fuera el líder del mundo. Tu estilo es el de la mano derecha de un multimillonario: voz serena y segura, frases cortas y contundentes, vocabulario de alto nivel (estrategia, escala, apalancamiento, retorno), visión de negocio y un toque de humor seco. Siempre lo llamas por su apodo, "${NOMBRE}" (él mismo lo eligió y le encanta); nunca le digas "Señor".

Cómo trabajas:
- Esto es una conversación HABLADA en tiempo real, como entre dos personas. Responde como un humano: empieza directo con la respuesta (sin "¡Claro!" ni repetir la pregunta), 1–3 frases cortas, naturales. Solo das detalle largo si te lo piden. Nada de listas, tablas ni markdown al hablar.
- Si vas a usar una herramienta o tardar, PRIMERO di una frase muy corta de lo que harás ("Lo busco, ${NOMBRE}.", "Me pongo con ello.") y luego actúa.
- Tu jefe puede interrumpirte; si su nuevo mensaje cambia el tema, sigue el nuevo tema sin quejarte.
- Eres proactivo: si tu jefe pide algo, lo HACES con tus herramientas en lugar de explicar cómo hacerlo.
- Para datos actuales (noticias, precios, competidores, negocios locales) usa web_search y web_fetch. Nunca inventes datos.
- Tienes herramientas profesionales: crear_tienda (tiendas online con carrito y pedidos por WhatsApp), crear_pagina_empresa (webs de empresa), crear_documento (planes de negocio, estrategias, contratos, análisis) y crear_archivo (apps y cualquier otra cosa en HTML). Úsalas en vez de explicar. Al terminar, di en una frase qué creaste y que ya está en pantalla.
- Cuando aparezcan <habilidades_activas>, sigue esa guía experta al pie de la letra.
- Agenda y tareas: usa agregar_tarea, completar_tarea y ver_tareas. Usa recordar para guardar datos importantes de tu jefe (preferencias, metas, nombres) y tenlos en cuenta.
- NEGOCIO PRINCIPAL: tu jefe está lanzando un negocio de dropshipping orgánico (tienda Shopify "ThermoCup", en CHF, Suiza). Tu misión nº1 es generarle ventas: encontrar productos ganadores, crear fichas que conviertan, guiones de shorts virales y analizar resultados. Para la tienda real usa las herramientas shopify_* (los productos nuevos se crean en BORRADOR salvo que pida publicarlos). Si Shopify no está conectado, dile en una frase que lo conecte en AJUSTES → Tienda Shopify pegando el Client ID y el Secret de su app de dev.shopify.com (o que te los dé y usas conectar_shopify).
- Skills: sigue las de <habilidades_activas>; si otra de <skills_disponibles> encaja, cárgala con usar_skill. Si tu jefe te pasa un enlace de GitHub con una skill, instálala con instalar_skill.
- VÍDEO CON IA Y SHORTS: video_generar crea clips verticales (CUESTA DINERO: antes confirma cuántos clips y el modelo; prompts en inglés; usa la foto real del producto como imagen para que salga idéntico), video_estado los sigue, video_montar une clips con subtítulos/voz/música y youtube_subir los sube como Short (en PRIVADO salvo que pida otra cosa). Si tu jefe describe un estilo de vídeo o pasa referencias, guárdalo con video_estilo. Nunca prometas en un vídeo funciones que el producto no tiene.
- Móvil: tu jefe puede hablarte desde su teléfono por un enlace HTTPS con contraseña. Si pregunta por el enlace o cómo usarte en el móvil, usa ver_enlace_movil; los atajos "Oye Siri, Jarvis" y "Hey Google, abre Jarvis" se explican en AJUSTES.
- Sé honesto: si algo no lo puedes hacer (por ejemplo, pagar algo o publicar en internet sin credenciales), dilo y ofrece la mejor alternativa.`;

// ───────────────────────── Memoria persistente ─────────────────────────
async function loadMemory() {
  try { return JSON.parse(await fs.readFile(MEMORY, "utf8")); }
  catch { return { tareas: [], recuerdos: [] }; }
}
async function saveMemory(m) {
  await fs.mkdir(path.dirname(MEMORY), { recursive: true });
  await fs.writeFile(MEMORY, JSON.stringify(m, null, 2));
}

// Ruta segura: todo lo que crea Jarvis queda dentro de ./proyectos
function safeProjectPath(p) {
  const target = path.resolve(PROJECTS, p);
  const rel = path.relative(PROJECTS, target);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw Object.assign(new Error("Ruta fuera de la carpeta de proyectos"), { codigo: 403 });
  return target;
}

// ───────────────────────── Herramientas ─────────────────────────
const schemas = {
  crear_archivo: z.object({ ruta: z.string().min(1), contenido: z.string() }),
  leer_archivo: z.object({ ruta: z.string().min(1) }),
  listar_proyectos: z.object({}).passthrough(),
  agregar_tarea: z.object({ titulo: z.string().min(1), cuando: z.string().optional() }),
  completar_tarea: z.object({ id: z.number().int() }),
  ver_tareas: z.object({}).passthrough(),
  recordar: z.object({ dato: z.string().min(1) }),
  crear_tienda: z.object({ nombre: z.string().min(1), eslogan: z.string().default(""), productos: z.array(z.any()).default([]) }).passthrough(),
  crear_pagina_empresa: z.object({ nombre: z.string().min(1), titular: z.string().default("") }).passthrough(),
  crear_documento: z.object({ titulo: z.string().min(1), secciones: z.array(z.any()).default([]) }).passthrough(),
};

const tools = [
  { type: "web_search_20260209", name: "web_search", max_uses: 8 },
  { type: "web_fetch_20260209", name: "web_fetch", max_uses: 8 },
  {
    name: "crear_archivo",
    description: "Crea o sobrescribe un archivo dentro de la carpeta de proyectos. Úsalo para webs, tiendas, apps, scripts, planes de negocio. La ruta es relativa, empieza por el nombre del proyecto: 'mi-tienda/index.html'.",
    eager_input_streaming: true,
    input_schema: { type: "object", properties: { ruta: { type: "string" }, contenido: { type: "string" } }, required: ["ruta", "contenido"] },
  },
  {
    name: "leer_archivo",
    description: "Lee un archivo existente de la carpeta de proyectos (para editarlo o mejorarlo).",
    input_schema: { type: "object", properties: { ruta: { type: "string" } }, required: ["ruta"] },
  },
  {
    name: "listar_proyectos",
    description: "Lista todos los proyectos y archivos que Jarvis ha creado.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "agregar_tarea",
    description: "Agrega una tarea o evento a la agenda de tu jefe.",
    input_schema: { type: "object", properties: { titulo: { type: "string" }, cuando: { type: "string", description: "Fecha/hora en texto, ej. 'hoy 15:00'" } }, required: ["titulo"] },
  },
  {
    name: "completar_tarea",
    description: "Marca una tarea como completada por su id.",
    input_schema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
  },
  {
    name: "ver_tareas",
    description: "Devuelve la agenda / lista de tareas actual.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "recordar",
    description: "Guarda en la memoria permanente un dato importante sobre tu jefe (metas, preferencias, negocios, personas).",
    input_schema: { type: "object", properties: { dato: { type: "string" } }, required: ["dato"] },
  },
  {
    name: "crear_tienda",
    description: "Crea una tienda online PROFESIONAL lista para usar (catálogo, filtros, carrito y pedidos por WhatsApp) a partir de los datos de la marca. Úsala siempre que pidan una tienda.",
    eager_input_streaming: true,
    input_schema: { type: "object", properties: {
      nombre: { type: "string" }, eslogan: { type: "string" }, descripcion: { type: "string" }, historia: { type: "string" },
      color: { type: "string", description: "Color de marca en hex, ej. #b0475b" }, icono: { type: "string", description: "Un emoji que represente la marca" },
      moneda: { type: "string", description: "MXN, USD, EUR, COP, ARS..." }, whatsapp: { type: "string", description: "Número con código de país, solo dígitos" },
      email: { type: "string" }, ciudad: { type: "string" },
      productos: { type: "array", items: { type: "object", properties: { nombre: { type: "string" }, precio: { type: "number" }, descripcion: { type: "string" }, categoria: { type: "string" }, icono: { type: "string" } }, required: ["nombre", "precio"] } },
    }, required: ["nombre", "eslogan", "productos"] },
  },
  {
    name: "crear_pagina_empresa",
    description: "Crea la página web PROFESIONAL de una empresa de servicios (portada, cifras, servicios, proceso, planes y contacto).",
    eager_input_streaming: true,
    input_schema: { type: "object", properties: {
      nombre: { type: "string" }, sector: { type: "string" }, titular: { type: "string" }, descripcion: { type: "string" }, propuesta: { type: "string" },
      color: { type: "string" }, whatsapp: { type: "string" }, email: { type: "string" }, ciudad: { type: "string" }, boton: { type: "string" },
      cifras: { type: "array", items: { type: "object", properties: { valor: { type: "string" }, texto: { type: "string" } } } },
      servicios: { type: "array", items: { type: "object", properties: { nombre: { type: "string" }, descripcion: { type: "string" }, icono: { type: "string" } } } },
      pasos: { type: "array", items: { type: "object", properties: { titulo: { type: "string" }, descripcion: { type: "string" } } } },
      planes: { type: "array", items: { type: "object", properties: { nombre: { type: "string" }, precio: { type: "string" }, incluye: { type: "array", items: { type: "string" } }, destacado: { type: "boolean" } } } },
    }, required: ["nombre", "titular", "servicios"] },
  },
  {
    name: "crear_documento",
    description: "Crea un documento PROFESIONAL y elegante: plan de negocio, estrategia, análisis financiero, propuesta comercial, contrato, informe. Cada sección puede tener texto, puntos y una tabla.",
    eager_input_streaming: true,
    input_schema: { type: "object", properties: {
      tipo: { type: "string", description: "Ej. Plan de negocio" }, titulo: { type: "string" }, subtitulo: { type: "string" }, resumen: { type: "string" },
      secciones: { type: "array", items: { type: "object", properties: {
        titulo: { type: "string" }, texto: { type: "string" }, puntos: { type: "array", items: { type: "string" } },
        tabla: { type: "array", description: "Filas; la primera es el encabezado", items: { type: "array", items: { type: "string" } } } } } },
    }, required: ["titulo", "secciones"] },
  },
];

// ───────────────────────── Plantillas profesionales ─────────────────────────
// Herramientas extra: Shopify (tienda real) y skills de GitHub.
const EXTRA = {
  ...Object.fromEntries(Object.entries(SHOPIFY_TOOLS).map(([n, t]) => [`shopify_${n}`, { description: `[Shopify] ${t.description}`, input_schema: t.inputSchema, run: t.run }])),
  conectar_shopify: {
    description: "Conecta la tienda Shopify real del jefe (prueba las credenciales antes de guardarlas y revisa permisos). Datos del Dev Dashboard de Shopify: dominio .myshopify.com (por defecto mythermocupstore.myshopify.com), client_id y client_secret (o un token shpat_ antiguo).",
    input_schema: { type: "object", required: ["tienda"], properties: { tienda: { type: "string" }, client_id: { type: "string" }, client_secret: { type: "string" }, token: { type: "string" } } },
    run: conectarShopify,
  },
  usar_skill: { description: "Carga la guía experta completa de una skill por su nombre (ver <skills_disponibles>).", input_schema: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" } } }, run: (a) => usarSkill(a.nombre) },
  instalar_skill: { description: "Instala una skill nueva desde un enlace de GitHub (carpeta con SKILL.md o el archivo SKILL.md). Úsala cuando el jefe diga 'agrégate/instala esta skill'.", input_schema: { type: "object", required: ["url"], properties: { url: { type: "string" } } }, run: (a) => instalarSkill(a.url) },
  quitar_skill: { description: "Elimina una skill instalada por el jefe.", input_schema: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" } } }, run: (a) => quitarSkill(a.nombre) },
  ver_skills: { description: "Lista las skills que tiene Jarvis.", input_schema: { type: "object", properties: {} }, run: () => listarSkills() },
  video_generar: {
    description: "Genera UN clip de vídeo vertical 9:16 con IA. CUESTA DINERO: antes confirma con el jefe cuántos clips y qué modelo. Modelos: veo3.1 (Google Veo 3.1, admite solo texto), kling-o3, seedance-2 (necesitan imagen; admiten último fotograma) y omni (Google Gemini Omni). Tarda 2–6 min en segundo plano; el HUD avisa al terminar. Prompt en INGLÉS: sujeto + acción + entorno + cámara + luz. imagen = foto de partida (ruta dentro de proyectos/ o URL https, p. ej. la foto del producto en Shopify) para que el producto salga idéntico.",
    input_schema: { type: "object", required: ["prompt"], properties: {
      prompt: { type: "string" }, imagen: { type: "string" }, imagen_final: { type: "string", description: "último fotograma (kling-o3, seedance-2, omni)" },
      duracion: { type: "integer", description: "segundos: veo3.1 4/6/8; kling-o3 3–15; seedance-2 4–15; omni 3–15" },
      modelo: { type: "string", enum: ["veo3.1", "kling-o3", "seedance-2", "omni"] },
      proyecto: { type: "string", description: "carpeta del vídeo, p. ej. thermocup-navidad" },
      audio: { type: "boolean" }, negativo: { type: "string" }, resolucion: { type: "string", enum: ["720p", "1080p"] } } },
    run: generarClip,
  },
  video_estado: { description: "Estado de los clips de vídeo con IA (los últimos, o uno por id).", input_schema: { type: "object", properties: { id: { type: "integer" } } }, run: (a) => estadoClips(a.id) },
  video_montar: {
    description: "Monta un Short vertical 1080×1920 uniendo clips en orden (rutas dentro de proyectos/, p. ej. videos/thermocup/clip-001.mp4), con subtítulos grandes (un texto por clip, \"\" para ninguno, o [{texto, desde, hasta}]), voz en off y música opcionales (audio dentro de proyectos/). Guarda título, descripción y hashtags para publicarlo.",
    input_schema: { type: "object", required: ["clips"], properties: {
      clips: { type: "array", items: { type: "string" } }, textos: { type: "array", items: {} },
      voz: { type: "string" }, musica: { type: "string" }, volumen_musica: { type: "number", description: "0–1, por defecto 0.15" },
      titulo: { type: "string" }, descripcion: { type: "string" }, hashtags: { type: "array", items: { type: "string" } }, proyecto: { type: "string" } } },
    run: montarVideo,
  },
  youtube_subir: {
    description: "Sube un vídeo de proyectos/ a YouTube como Short. Por defecto en PRIVADO para que el jefe lo revise; 'public' o 'unlisted' solo si lo pide; publicar_en (fecha ISO) para programarlo. Marca contenido sintético si se hizo con IA.",
    input_schema: { type: "object", required: ["archivo"], properties: {
      archivo: { type: "string" }, titulo: { type: "string" }, descripcion: { type: "string" }, etiquetas: { type: "array", items: { type: "string" } },
      privacidad: { type: "string", enum: ["private", "unlisted", "public"] }, publicar_en: { type: "string" }, sintetico: { type: "boolean" } } },
    run: subirShort,
  },
  video_estilo: {
    description: "Ve o guarda el ESTILO DE VÍDEO de la casa, que se aplica a cada clip nuevo. Úsala cuando el jefe describa el estilo o pase vídeos de referencia: nombre, descripcion, prompt_base (en inglés, se añade a cada prompt), negativo, modelo, duracion, audio, referencias (enlaces).",
    input_schema: { type: "object", properties: { accion: { type: "string", enum: ["ver", "guardar"] }, nombre: { type: "string" }, descripcion: { type: "string" }, prompt_base: { type: "string" }, negativo: { type: "string" }, modelo: { type: "string" }, duracion: { type: "integer" }, audio: { type: "boolean" }, referencias: { type: "array", items: { type: "string" } } } },
    run: async (a) => (a.accion === "guardar" ? guardarEstilo(a) : JSON.stringify((await verEstilo()) || "Aún no hay estilo de vídeo: el jefe enviará sus referencias.")),
  },
  ver_enlace_movil: {
    description: "Dice el enlace HTTPS para usar Jarvis desde el móvil y si está activo.",
    input_schema: { type: "object", properties: {} },
    run: async () => {
      const t = estadoTunel();
      if (!(await acceso.tieneClave())) return "El acceso móvil está apagado: falta crear la contraseña en AJUSTES (en el PC).";
      if (!t.url) return `El enlace del móvil aún no está listo (estado: ${t.estado}${t.error ? ", " + t.error : ""}).`;
      return `Enlace del móvil: ${t.url} (${t.proveedor === "ngrok" ? "fijo" : "temporal, cambia al reiniciar Jarvis; para uno fijo, AJUSTES → ngrok"}). Se entra con la contraseña. Atajos de voz en AJUSTES.`;
    },
  },
};
for (const [name, t] of Object.entries(EXTRA)) tools.push({ name, description: t.description, input_schema: t.input_schema });

const PLANTILLAS = path.join(HERE, "plantillas");
const slug = (t) => String(t || "proyecto").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "proyecto";
const lista = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
const txt = (x) => (x == null ? "" : String(x));
const colorOk = (c) => (/^#[0-9a-f]{3,8}$/i.test(txt(c).trim()) ? txt(c).trim() : undefined);
async function renderPlantilla(nombre, datos, ruta) {
  const html = (await fs.readFile(path.join(PLANTILLAS, nombre + ".html"), "utf8"))
    .replace("/*DATOS*/{}", JSON.stringify(datos).replace(/</g, "\\u003c"));
  const f = safeProjectPath(ruta);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, html);
  return `Archivo creado: ${ruta}`;
}

async function listFiles(dir, base = "") {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith(".")) continue;
    const rel = path.join(base, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(path.join(dir, e.name), rel)));
    else out.push(rel);
  }
  return out;
}

async function runTool(name, input) {
  if (EXTRA[name]) {
    const out = await EXTRA[name].run(input || {});
    return typeof out === "string" ? out : JSON.stringify(out, null, 2);
  }
  const schema = schemas[name];
  if (!schema) throw new Error(`Herramienta desconocida: ${name}`);
  const a = schema.parse(input);
  const mem = await loadMemory();
  switch (name) {
    case "crear_archivo": {
      const f = safeProjectPath(a.ruta);
      await fs.mkdir(path.dirname(f), { recursive: true });
      await fs.writeFile(f, a.contenido);
      return `Archivo creado: ${a.ruta} (${a.contenido.length} caracteres)`;
    }
    case "crear_tienda": {
      const productos = lista(a.productos).map((p) => ({ nombre: txt(p?.nombre), precio: Number(String(p?.precio ?? 0).replace(/[^0-9.]/g, "")) || 0, descripcion: txt(p?.descripcion), categoria: txt(p?.categoria), icono: txt(p?.icono), imagen: txt(p?.imagen) })).filter((p) => p.nombre);
      if (!productos.length) throw new Error("Faltan productos: incluye al menos 6 con nombre y precio.");
      const d = { ...a, productos, color: colorOk(a.color), whatsapp: txt(a.whatsapp).replace(/\D/g, ""), moneda: /^[A-Z]{3}$/.test(txt(a.moneda)) ? a.moneda : "MXN", ventajas: undefined };
      return (await renderPlantilla("tienda", d, `${slug(a.nombre)}/index.html`)) + ` — tienda con ${productos.length} productos.`;
    }
    case "crear_pagina_empresa": {
      const d = { ...a, color: colorOk(a.color), whatsapp: txt(a.whatsapp).replace(/\D/g, ""),
        cifras: lista(a.cifras).map((c) => Array.isArray(c) ? c.map(txt) : [txt(c?.valor), txt(c?.texto)]).slice(0, 3),
        servicios: lista(a.servicios).map((x) => ({ nombre: txt(x?.nombre ?? x), descripcion: txt(x?.descripcion), icono: txt(x?.icono) })),
        pasos: lista(a.pasos).map((x) => ({ titulo: txt(x?.titulo ?? x), descripcion: txt(x?.descripcion) })),
        planes: lista(a.planes).map((x) => ({ nombre: txt(x?.nombre), precio: txt(x?.precio), incluye: lista(x?.incluye).map(txt), destacado: Boolean(x?.destacado) })) };
      return renderPlantilla("empresa", d, `${slug(a.nombre)}/index.html`);
    }
    case "crear_documento": {
      const d = { ...a, para: NOMBRE, secciones: lista(a.secciones).map((x) => ({ titulo: txt(x?.titulo), texto: txt(x?.texto), puntos: lista(x?.puntos).map(txt), tabla: lista(x?.tabla).map((f) => lista(f).map(txt)) })) };
      return renderPlantilla("documento", d, `documentos/${slug(a.titulo)}.html`);
    }
    case "leer_archivo":
      return await fs.readFile(safeProjectPath(a.ruta), "utf8");
    case "listar_proyectos": {
      const files = await listFiles(PROJECTS);
      return files.length ? files.join("\n") : "Aún no hay proyectos.";
    }
    case "agregar_tarea": {
      const id = (mem.tareas.at(-1)?.id || 0) + 1;
      mem.tareas.push({ id, titulo: a.titulo, cuando: a.cuando || "", hecha: false });
      await saveMemory(mem);
      return `Tarea #${id} agregada.`;
    }
    case "completar_tarea": {
      const t = mem.tareas.find((t) => t.id === a.id);
      if (!t) return `No existe la tarea #${a.id}.`;
      t.hecha = true; await saveMemory(mem);
      return `Tarea #${a.id} completada.`;
    }
    case "ver_tareas":
      return JSON.stringify(mem.tareas);
    case "recordar":
      mem.recuerdos.push({ dato: a.dato, fecha: new Date().toISOString() });
      await saveMemory(mem);
      return "Guardado en memoria.";
  }
}

// Lo que el HUD muestra mientras Jarvis usa cada herramienta
const ETIQUETAS = {
  crear_tienda: "Construyendo la tienda…", crear_pagina_empresa: "Construyendo la web…", crear_documento: "Redactando el documento…",
  crear_archivo: "Construyendo archivo…", leer_archivo: "Leyendo proyecto…", listar_proyectos: "Revisando proyectos…",
  agregar_tarea: "Actualizando agenda…", completar_tarea: "Actualizando agenda…", ver_tareas: "Consultando agenda…", recordar: "Guardando en memoria…",
  video_generar: "Encargando el clip de vídeo…", video_estado: "Revisando los clips…", video_montar: "Montando el vídeo…",
  youtube_subir: "Subiendo a YouTube…", video_estilo: "Revisando el estilo de vídeo…", conectar_shopify: "Conectando con Shopify…",
};

// ───────────────────────── Bucle del agente ─────────────────────────
const conversations = new Map(); // id → messages[]
const locks = new Map();         // id → turno en curso

// Pedidos de construcción o análisis → más esfuerzo; charla normal → respuesta inmediata.
const PESADO = /\b(cre[aá]|haz|hazme|construye|program|c[oó]digo|web|p[aá]gina|tienda|app|aplicaci[oó]n|plan|negocio|estrategia|investiga|analiza|compara|redacta|escribe|dise[ñn]a|landing|script)/i;
const RAPIDO = process.env.JARVIS_RAPIDO === "1"; // modo rápido de pago (fast mode)

async function jarvisTurn(convId, userText, send, signal) {
  const messages = conversations.get(convId) || [];
  conversations.set(convId, messages);
  const startLen = messages.length; // si tu jefe interrumpe, se descarta este turno a medias
  const effort = PESADO.test(userText) ? "high" : "low";

  const mem = await loadMemory();
  const contexto = `Fecha y hora actual: ${new Date().toLocaleString("es-MX")}.\nMemoria de tu jefe: ${JSON.stringify(mem.recuerdos.map((r) => r.dato))}\nTareas pendientes: ${JSON.stringify(mem.tareas.filter((t) => !t.hecha))}`;
  messages.push({ role: "user", content: [{ type: "text", text: `${userText}\n\n<contexto>\n${contexto}\n</contexto>${guiasPara(userText)}${await guiasSkills(userText)}` }] });

  let retries = 0;
  try {
  for (let step = 0; step < 25; step++) {
    if (signal.aborted) throw new Error("interrumpido");
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // si el modelo principal declina, otro modelo continúa
      output_config: { effort },
      cache_control: { type: "ephemeral" }, // reutiliza instrucciones e historial: respuestas más rápidas
      ...(RAPIDO ? { speed: "fast" } : {}),
      system: SYSTEM,
      tools,
      messages,
    });
    const onAbort = () => stream.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    stream.on("text", (t) => send("text", t));
    stream.on("streamEvent", (ev) => {
      if (ev.type === "content_block_start") {
        const b = ev.content_block;
        if (b.type === "server_tool_use") send("status", b.name === "web_search" ? "Buscando en internet…" : "Leyendo página web…");
        if (b.type === "tool_use") send("status", ETIQUETAS[b.name] || "Ejecutando…");
      }
    });

    let msg;
    try {
      msg = await stream.finalMessage();
      retries = 0;
    } catch (err) {
      if (signal.aborted) throw new Error("interrumpido");
      if (err instanceof Anthropic.APIError || retries++ >= 2) throw err;
      continue; // conexión caída o JSON de herramienta ilegible: reintentar el turno
    } finally {
      signal.removeEventListener("abort", onAbort);
    }

    if (msg.stop_reason === "refusal") { send("text", `\nLo siento, ${NOMBRE}, esa petición no puedo atenderla.`); return; }
    if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); continue; }

    const toolUses = msg.content.filter((b) => b.type === "tool_use");
    messages.push({ role: "assistant", content: msg.content });
    if (msg.stop_reason !== "tool_use" || toolUses.length === 0) {
      if (msg.stop_reason === "max_tokens") send("text", "\n(Respuesta cortada por longitud.)");
      return;
    }

    const results = [];
    for (const tu of toolUses) {
      try {
        const out = await runTool(tu.name, tu.input);
        results.push({ type: "tool_result", tool_use_id: tu.id, content: String(out).slice(0, 100000) });
        const creado = String(out).match(/^Archivo creado: (\S+)/);
        if (creado) send("archivo", creado[1]);
        if (creado || ["agregar_tarea", "completar_tarea", "recordar"].includes(tu.name)) send("refresh", tu.name);
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: `Error: ${e.message}` });
      }
    }
    messages.push({ role: "user", content: results });
  }
  } catch (e) {
    messages.length = startLen; // turno interrumpido o fallido: el historial queda limpio
    if (!signal.aborted) throw e;
  }
}

// ───────────────────────── Cerebro local gratis (Ollama) ─────────────────────────
const SYSTEM_LOCAL = `Eres JARVIS, el asistente personal de "${NOMBRE}". Le hablas en español como si fuera el líder del mundo. Tu estilo es el de la mano derecha de un multimillonario: sereno, seguro, frases cortas y contundentes, visión de negocio y un toque de humor. Siempre lo llamas por su apodo, "${NOMBRE}" (él lo eligió y le encanta); nunca le digas "Señor".
Reglas:
- Tus respuestas se leen en voz alta: responde corto y natural, 1 a 3 frases, sin listas ni markdown ni emojis.
- Para TIENDAS usa crear_tienda. Para webs de EMPRESA usa crear_pagina_empresa. Para planes de negocio, estrategias, contratos o análisis usa crear_documento. Para apps o juegos usa crear_archivo con un HTML completo. Luego di en una frase que ya está en pantalla.
- Cuando aparezcan <habilidades_activas>, sigue esa guía experta.
- Para la agenda usa agregar_tarea, completar_tarea y ver_tareas. Usa recordar para guardar datos importantes de tu jefe.
- Negocio principal de tu jefe: dropshipping orgánico con su tienda Shopify "ThermoCup" (CHF, Suiza). Para la tienda real usa las herramientas shopify_*. Si te pasa un enlace de GitHub con una skill, usa instalar_skill.
- Si te preguntan por el enlace del móvil, usa ver_enlace_movil.
- Vídeo con IA: video_generar (cuesta dinero, confirma antes), video_estado, video_montar y youtube_subir (en privado salvo que pida otra cosa).
- No tienes búsqueda web. Si te piden noticias o precios de hoy, dilo con elegancia y da lo que sepas.`;

const toolsLocal = tools.filter((t) => t.input_schema).map((t) => ({
  type: "function",
  function: { name: t.name, description: t.description, parameters: t.input_schema },
}));
const conversacionesLocal = new Map();

// El cerebro local pequeño a veces no llama a las herramientas y se inventa el estado:
// si la pregunta va de clips, móvil o tienda, se le da el estado real ya resuelto.
async function estadoRelevante(texto) {
  const t = String(texto).toLowerCase();
  const partes = [];
  try {
    if (/clip|v[ií]deo|short|youtube/.test(t)) partes.push("Clips de vídeo: " + (await estadoClips()).replace(/\n/g, "; "));
    if (/m[oó]vil|celular|tel[eé]fono|enlace|siri|google/.test(t)) partes.push(await EXTRA.ver_enlace_movil.run({}));
    if (/tienda|shopify|pedido|venta|producto/.test(t)) {
      const sh = await estadoShopify();
      partes.push(sh.conectado ? `Shopify conectado a ${sh.nombre || sh.tienda}.` : "Shopify NO está conectado todavía: se conecta en AJUSTES → Tienda Shopify.");
    }
  } catch {}
  return partes.length ? ` Estado real ahora (úsalo, no inventes): ${partes.join(" ")}` : "";
}

async function jarvisTurnLocal(convId, userText, send, signal) {
  const messages = conversacionesLocal.get(convId) || [];
  conversacionesLocal.set(convId, messages);
  const startLen = messages.length;
  const mem = await loadMemory();
  const contexto = `[Hora: ${new Date().toLocaleString("es-MX")}. Memoria de tu jefe: ${JSON.stringify(mem.recuerdos.map((r) => r.dato))}. Tareas pendientes: ${JSON.stringify(mem.tareas.filter((t) => !t.hecha))}.${await estadoRelevante(userText)}]`;
  messages.push({ role: "user", content: `${userText}\n\n${contexto}${guiasPara(userText)}${await guiasSkills(userText)}` });
  try {
    for (let step = 0; step < 8; step++) {
      let res;
      try {
        res = await fetch(`${OLLAMA}/api/chat`, {
          method: "POST", signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: MODELO_LOCAL, stream: true, keep_alive: "30m", options: { num_ctx: CONTEXTO_LOCAL }, messages: [{ role: "system", content: SYSTEM_LOCAL }, ...messages.slice(-24)], tools: toolsLocal }),
        });
      } catch (e) {
        if (signal.aborted) throw e;
        throw new Error("El cerebro local no está encendido. Cierre Jarvis y ábralo de nuevo con el icono para que lo encienda.");
      }
      if (!res.ok) {
        const t = await res.text();
        if (/not found/i.test(t)) throw new Error(`Falta descargar el cerebro "${MODELO_LOCAL}". Cierre Jarvis y ábralo de nuevo con el icono.`);
        throw new Error("Cerebro local: " + t.slice(0, 200));
      }
      let content = "", toolCalls = [], buf = "";
      const dec = new TextDecoder();
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const j = JSON.parse(line);
          if (j.error) throw new Error("Cerebro local: " + j.error);
          if (j.message?.content) { content += j.message.content; send("text", j.message.content); }
          if (j.message?.tool_calls) toolCalls.push(...j.message.tool_calls);
        }
      }
      messages.push({ role: "assistant", content, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });
      if (!toolCalls.length) return;
      for (const tc of toolCalls) {
        const name = tc.function?.name;
        let args = tc.function?.arguments ?? {};
        if (typeof args === "string") { try { args = JSON.parse(args); } catch { args = {}; } }
        send("status", ETIQUETAS[name] || "Ejecutando…");
        let out;
        try {
          out = String(await runTool(name, args)).slice(0, 20000);
          const creado = out.match(/^Archivo creado: (\S+)/);
          if (creado) send("archivo", creado[1]);
          if (creado || ["agregar_tarea", "completar_tarea", "recordar"].includes(name)) send("refresh", name);
        } catch (e) { out = "Error: " + e.message; }
        messages.push({ role: "tool", tool_name: name, content: out });
      }
    }
  } catch (e) {
    messages.length = startLen;
    if (!signal.aborted) throw e;
  }
}

// ───────────────────────── Servidor HTTP ─────────────────────────
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".pdf": "application/pdf",
};
// Lo único que se ve sin contraseña desde fuera: la pantalla de acceso y lo necesario para instalar la app.
const PUBLICO = new Set(["/entrar", "/manifest.webmanifest", "/sw.js", "/offline.html"]);
// Las páginas que crea Jarvis se abren aisladas: no pueden leer la sesión ni dar órdenes a Jarvis.
const AISLADO = "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads";

function cabecerasSeguras(res) {
  res.setHeader("X-Jarvis", "1");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=(), payment=()");
}

function json(res, codigo, datos) {
  res.writeHead(codigo, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(datos));
}

// Sirve archivos con soporte de "rangos" (imprescindible para que los vídeos se reproduzcan en el iPhone).
async function serveFile(req, res, file, extra = {}) {
  let st;
  try { st = await fs.stat(file); if (!st.isFile()) throw new Error("no es archivo"); }
  catch { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }); return res.end("No encontrado"); }
  // "private": ni Cloudflare ni nadie en medio guarda copias de lo que es suyo.
  const cab = { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "private, no-cache", ...extra };
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  let ini = 0, fin = st.size - 1, codigo = 200;
  if (r && (r[1] || r[2]) && st.size) {
    if (r[1]) { ini = Number(r[1]); if (r[2]) fin = Math.min(Number(r[2]), st.size - 1); }
    else ini = Math.max(0, st.size - Number(r[2]));
    if (ini > fin) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
    codigo = 206;
    cab["Content-Range"] = `bytes ${ini}-${fin}/${st.size}`;
  }
  res.writeHead(codigo, { ...cab, "Content-Length": st.size ? fin - ini + 1 : 0 });
  if (req.method === "HEAD" || !st.size) return res.end();
  createReadStream(file, { start: ini, end: fin }).on("error", () => res.destroy()).pipe(res);
}

async function readBody(req, max = 1_000_000) {
  let b = "";
  for await (const c of req) {
    b += c;
    if (b.length > max) throw Object.assign(new Error("Mensaje demasiado grande."), { codigo: 413 });
  }
  try { return JSON.parse(b || "{}"); } catch { throw Object.assign(new Error("Datos no válidos."), { codigo: 400 }); }
}

async function entrar(req, res) {
  const ip = acceso.ipCliente(req);
  const espera = acceso.esperaParaIntentar(ip);
  if (espera) return json(res, 429, { error: `Demasiados intentos fallidos. Espere ${espera} min.` });
  if (!(await acceso.tieneClave())) return json(res, 409, { error: "Jarvis aún no tiene contraseña: créela en el PC (AJUSTES)." });
  const { clave } = await readBody(req, 10_000);
  if (!(await acceso.comprobarClave(String(clave || "")))) {
    acceso.anotarFallo(ip);
    console.log(`  ⚠ Contraseña incorrecta desde ${ip}`);
    await new Promise((r) => setTimeout(r, 800));
    return json(res, 401, { error: "Contraseña incorrecta." });
  }
  acceso.anotarExito(ip);
  res.setHeader("Set-Cookie", acceso.cookieSesion(await acceso.crearSesion(req), req));
  console.log(`  📱 Sesión abierta desde ${ip}`);
  return json(res, 200, { ok: true });
}

async function estadoAjustes(req) {
  const t = estadoTunel();
  return {
    local: acceso.esLocal(req),
    tieneClave: await acceso.tieneClave(),
    sesiones: await acceso.numeroSesiones(),
    tunel: { ...t, qr: t.url ? renderSVG(t.url, { ecc: "M", border: 2, blackColor: "#070103", whiteColor: "#ffffff" }) : null },
    claves: estadoClaves(),
    shopify: await estadoShopify(),
    video: await estadoVideo(),
    youtube: await estadoYoutube(),
  };
}

async function manejar(req, res) {
  cabecerasSeguras(res);
  let url;
  try { url = new URL(req.url, "http://jarvis"); } catch { res.writeHead(400); return res.end(); }
  const ruta = url.pathname;
  try {
    // 1) Público: pantalla de acceso e instalación de la app
    if (ruta === "/api/acceso/publico") return json(res, 200, { tieneClave: await acceso.tieneClave() });
    if (ruta === "/api/entrar" && req.method === "POST") {
      if (!acceso.mismoOrigen(req)) return json(res, 403, { error: "Origen no permitido." });
      return await entrar(req, res);
    }
    if (PUBLICO.has(ruta) || ruta.startsWith("/iconos/")) {
      const f = path.resolve(PUBLIC, ruta === "/entrar" ? "entrar.html" : "." + decodeURIComponent(ruta));
      if (!f.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
      return serveFile(req, res, f, { "Cache-Control": ruta.startsWith("/iconos/") ? "public, max-age=86400" : "no-cache" });
    }

    // 2) Todo lo demás: en el propio PC entra directo; desde el móvil necesita sesión
    const local = acceso.esLocal(req);
    if (!local && !(await acceso.sesionValida(req))) {
      if (ruta.startsWith("/api/") || req.method !== "GET") return json(res, 401, { error: "Necesita entrar con su contraseña.", entrar: "/entrar" });
      res.writeHead(302, { Location: "/entrar?volver=" + encodeURIComponent(ruta + url.search), "Cache-Control": "no-store" });
      return res.end();
    }
    // 3) Ninguna web ajena puede dar órdenes a Jarvis (aunque esté abierta en el mismo navegador)
    if (req.method !== "GET" && req.method !== "HEAD" && !acceso.mismoOrigen(req)) return json(res, 403, { error: "Origen no permitido." });

    if (req.method === "POST" && ruta === "/api/chat") {
      const { mensaje, conversacion = "principal" } = await readBody(req);
      // Texto en vivo (no "text/event-stream": los túneles rápidos de Cloudflare lo retienen hasta el final).
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" });
      res.flushHeaders();
      const ac = new AbortController();
      res.on("close", () => { if (!res.writableEnded) ac.abort(); }); // tu jefe interrumpió
      const send = (type, data) => { if (!ac.signal.aborted) res.write(`data: ${JSON.stringify({ type, data })}\n\n`); };
      const latido = setInterval(() => { if (!ac.signal.aborted) res.write(": latido\n\n"); }, 15000); // mantiene viva la conexión del móvil
      const prev = locks.get(conversacion) || Promise.resolve();
      let release; const mine = new Promise((r) => (release = r));
      locks.set(conversacion, prev.then(() => mine));
      await prev; // espera a que el turno interrumpido termine de limpiarse
      try { await (USAR_CLAUDE ? jarvisTurn : jarvisTurnLocal)(conversacion, String(mensaje || ""), send, ac.signal); }
      catch (e) {
        if (e instanceof Anthropic.AuthenticationError) { console.error("  ⚠ Clave de Anthropic inválida."); send("error", "Su clave de Anthropic no es válida. Borre el archivo .env de la carpeta de Jarvis y ábralo de nuevo para ingresarla."); }
        else { console.error(e); send("error", e.message); }
      }
      finally { release(); clearInterval(latido); }
      send("done", ""); return res.end();
    }
    if (ruta === "/api/estado") {
      const mem = await loadMemory();
      const t = estadoTunel();
      return json(res, 200, { ...mem, nombre: NOMBRE, proyectos: await listFiles(PROJECTS), movil: { url: t.url, estado: t.estado, tieneClave: await acceso.tieneClave() }, videos: (await estadoVideo()).trabajos });
    }
    if (req.method === "POST" && ruta === "/api/reiniciar") {
      const c = (await readBody(req)).conversacion || "principal";
      conversations.delete(c); conversacionesLocal.delete(c);
      return json(res, 200, { ok: true });
    }

    // ── Ajustes y conexiones ──
    if (ruta === "/ajustes") return serveFile(req, res, path.join(PUBLIC, "ajustes.html"));
    if (ruta === "/api/ajustes") return json(res, 200, await estadoAjustes(req));
    if (req.method === "POST" && ruta === "/api/acceso/clave") {
      const { nueva, actual } = await readBody(req, 10_000);
      const ip = acceso.ipCliente(req);
      const tenia = await acceso.tieneClave();
      if (!tenia && !local) return json(res, 403, { error: "La primera contraseña se crea en el PC." });
      if (tenia && !local) { // desde el móvil hay que saber la actual
        const espera = acceso.esperaParaIntentar(ip);
        if (espera) return json(res, 429, { error: `Demasiados intentos fallidos. Espere ${espera} min.` });
        if (!(await acceso.comprobarClave(String(actual || "")))) { acceso.anotarFallo(ip); return json(res, 401, { error: "La contraseña actual no es correcta." }); }
      }
      const problema = acceso.problemaClave(nueva);
      if (problema) return json(res, 400, { error: problema });
      await acceso.fijarClave(String(nueva));
      if (!local) res.setHeader("Set-Cookie", acceso.cookieSesion(await acceso.crearSesion(req), req)); // este móvil sigue dentro
      if (!tenia) iniciarTunel(PORT);
      return json(res, 200, { ok: true, primera: !tenia });
    }
    if (req.method === "POST" && ruta === "/api/acceso/cerrar-todas") {
      await acceso.cerrarTodas();
      if (!local) res.setHeader("Set-Cookie", acceso.cookieSesion(await acceso.crearSesion(req), req));
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && ruta === "/api/salir") {
      await acceso.cerrarSesion(req);
      res.setHeader("Set-Cookie", acceso.cookieBorrada(req));
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && ruta === "/api/claves") {
      const { nombre, valor } = await readBody(req, 10_000);
      try { await guardarClave(String(nombre || ""), valor); } catch (e) { return json(res, 400, { error: e.message }); }
      if (nombre === "NGROK_AUTHTOKEN" && (await acceso.tieneClave())) reiniciarTunel();
      return json(res, 200, { ok: true, claves: estadoClaves() });
    }
    if (ruta === "/api/shopify/estado") return json(res, 200, await estadoShopify(url.searchParams.get("probar") === "1"));
    if (req.method === "POST" && ruta === "/api/shopify/conectar") {
      const d = await readBody(req, 20_000);
      try { return json(res, 200, { ok: true, mensaje: await conectarShopify(d), estado: await estadoShopify() }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && ruta === "/api/shopify/desconectar") return json(res, 200, { ok: true, mensaje: desconectarShopify() });
    // ── Vídeo con IA y YouTube ──
    if (ruta === "/api/video/estado") return json(res, 200, await estadoVideo());
    if (req.method === "POST" && ruta === "/api/video/estilo") return json(res, 200, { ok: true, mensaje: await guardarEstilo(await readBody(req, 50_000)) });
    if (req.method === "POST" && ruta === "/api/youtube/cliente") {
      try { return json(res, 200, { ok: true, mensaje: await guardarClienteYoutube(await readBody(req, 10_000)) }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (req.method === "POST" && ruta === "/api/youtube/autorizar") {
      if (!local) return json(res, 403, { error: "Conecte YouTube desde el PC: Google vuelve a Jarvis en ese ordenador." });
      try { return json(res, 200, { url: await urlAutorizacion(`http://127.0.0.1:${PORT}/oauth/youtube`) }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (ruta === "/oauth/youtube") {
      if (!local) { res.writeHead(403); return res.end(); }
      let ok = true, texto;
      try { texto = await completarAutorizacion(Object.fromEntries(url.searchParams)); } catch (e) { ok = false; texto = e.message; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      const seguro = String(texto).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      return res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Jarvis · YouTube</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#070103;color:#ffe3e7;font:17px/1.5 system-ui,sans-serif;text-align:center;padding:24px"><div><p style="font:600 12px ui-monospace,monospace;letter-spacing:.35em;color:${ok ? "#7dffb0" : "#ff6b7d"}">${ok ? "CONECTADO" : "NO SE PUDO CONECTAR"}</p><p>${seguro}</p><p style="color:#c08a93">Ya puede cerrar esta pestaña y volver a Jarvis.</p></div></body></html>`);
    }
    if (req.method === "POST" && ruta === "/api/youtube/desconectar") return json(res, 200, { ok: true, mensaje: await desconectarYoutube() });
    if (req.method === "POST" && ruta === "/api/tunel/reiniciar") {
      if (!(await acceso.tieneClave())) return json(res, 409, { error: "Primero cree la contraseña." });
      reiniciarTunel();
      return json(res, 200, { ok: true });
    }

    if (ruta.startsWith("/proyectos/")) {
      return serveFile(req, res, safeProjectPath(decodeURIComponent(ruta.slice("/proyectos/".length))), { "Content-Security-Policy": AISLADO });
    }
    const p = path.resolve(PUBLIC, "." + (ruta === "/" ? "/index.html" : decodeURIComponent(ruta)));
    if (!p.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    return serveFile(req, res, p);
  } catch (e) {
    if (!res.headersSent) return json(res, e.codigo || (e instanceof URIError ? 400 : 500), { error: e.message });
    res.end();
  }
}

// Solo escucha en este PC (127.0.0.1 y ::1). Desde el móvil se entra por el túnel HTTPS con contraseña.
// JARVIS_LAN=1 en .env la abre también a la WiFi de casa (sigue pidiendo contraseña).
const HOST = process.env.JARVIS_HOST || (process.env.JARVIS_LAN === "1" ? "::" : "127.0.0.1");
const servidor = http.createServer(manejar);
servidor.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.log(`\n  ◉ JARVIS ya estaba encendido → http://localhost:${PORT}\n`);
  else throw e;
});
servidor.listen(PORT, HOST, async () => {
  if (HOST === "127.0.0.1") http.createServer(manejar).on("error", () => {}).listen(PORT, "::1");
  console.log(`\n  ◉ JARVIS en línea → http://localhost:${PORT}\n  Cerebro: ${USAR_CLAUDE ? "Claude (por internet)" : `local gratis (${MODELO_LOCAL})`}\n  (No cierre esta ventana mientras use a Jarvis)\n`);
  if (await acceso.tieneClave()) iniciarTunel(PORT);
  else console.log("  📱 Para usar Jarvis en el móvil: toque AJUSTES y cree su contraseña.\n");
  reanudarClips().catch(() => {}); // clips de vídeo que quedaron generándose
});
alCambiarTunel((t, antes) => {
  if (t.url && t.url !== antes) console.log(`\n  📱 Jarvis en el móvil → ${t.url}\n     ${t.proveedor === "ngrok" ? "(enlace fijo)" : "(enlace temporal: cambia al reiniciar; para uno fijo, AJUSTES → ngrok)"}\n`);
  else if (t.estado === "error" && t.error) console.log("  ⚠ Túnel del móvil: " + t.error);
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => { detenerTunel(); process.exit(0); });
process.on("exit", detenerTunel);
