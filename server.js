// JARVIS — servidor principal
// Corre con:  ANTHROPIC_API_KEY=sk-ant-...  npm start   → abre http://localhost:3000
import Anthropic from "@anthropic-ai/sdk";
import http from "node:http";
import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { guiasPara } from "./skills.mjs";
import { SHOPIFY_TOOLS, conectarShopify } from "./herramientas/shopify.mjs";
import { guiasSkills, usarSkill, instalarSkill, quitarSkill, listarSkills } from "./herramientas/skills-github.mjs";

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
- NEGOCIO PRINCIPAL: tu jefe está lanzando un negocio de dropshipping orgánico (tienda Shopify "ThermoCup", en CHF, Suiza). Tu misión nº1 es generarle ventas: encontrar productos ganadores, crear fichas que conviertan, guiones de shorts virales y analizar resultados. Para la tienda real usa las herramientas shopify_* (los productos nuevos se crean en BORRADOR salvo que pida publicarlos). Si Shopify no está conectado, explícale en una frase que necesitas el client_id y client_secret de una app del Dev Dashboard de Shopify y usa conectar_shopify.
- Skills: sigue las de <habilidades_activas>; si otra de <skills_disponibles> encaja, cárgala con usar_skill. Si tu jefe te pasa un enlace de GitHub con una skill, instálala con instalar_skill.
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
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Ruta fuera de la carpeta de proyectos");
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
    description: "Conecta la tienda Shopify real del jefe. Datos del Dev Dashboard de Shopify: dominio .myshopify.com, client_id y client_secret (o un token shpat_ antiguo).",
    input_schema: { type: "object", required: ["tienda"], properties: { tienda: { type: "string" }, client_id: { type: "string" }, client_secret: { type: "string" }, token: { type: "string" } } },
    run: conectarShopify,
  },
  usar_skill: { description: "Carga la guía experta completa de una skill por su nombre (ver <skills_disponibles>).", input_schema: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" } } }, run: (a) => usarSkill(a.nombre) },
  instalar_skill: { description: "Instala una skill nueva desde un enlace de GitHub (carpeta con SKILL.md o el archivo SKILL.md). Úsala cuando el jefe diga 'agrégate/instala esta skill'.", input_schema: { type: "object", required: ["url"], properties: { url: { type: "string" } } }, run: (a) => instalarSkill(a.url) },
  quitar_skill: { description: "Elimina una skill instalada por el jefe.", input_schema: { type: "object", required: ["nombre"], properties: { nombre: { type: "string" } } }, run: (a) => quitarSkill(a.nombre) },
  ver_skills: { description: "Lista las skills que tiene Jarvis.", input_schema: { type: "object", properties: {} }, run: () => listarSkills() },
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
        if (b.type === "tool_use") send("status", { crear_tienda: "Construyendo la tienda…", crear_pagina_empresa: "Construyendo la web…", crear_documento: "Redactando el documento…", crear_archivo: "Construyendo archivo…", leer_archivo: "Leyendo proyecto…", listar_proyectos: "Revisando proyectos…", agregar_tarea: "Actualizando agenda…", completar_tarea: "Actualizando agenda…", ver_tareas: "Consultando agenda…", recordar: "Guardando en memoria…" }[b.name] || "Ejecutando…");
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
- No tienes búsqueda web. Si te piden noticias o precios de hoy, dilo con elegancia y da lo que sepas.`;

const toolsLocal = tools.filter((t) => t.input_schema).map((t) => ({
  type: "function",
  function: { name: t.name, description: t.description, parameters: t.input_schema },
}));
const conversacionesLocal = new Map();

async function jarvisTurnLocal(convId, userText, send, signal) {
  const messages = conversacionesLocal.get(convId) || [];
  conversacionesLocal.set(convId, messages);
  const startLen = messages.length;
  const mem = await loadMemory();
  const contexto = `[Hora: ${new Date().toLocaleString("es-MX")}. Memoria de tu jefe: ${JSON.stringify(mem.recuerdos.map((r) => r.dato))}. Tareas pendientes: ${JSON.stringify(mem.tareas.filter((t) => !t.hecha))}]`;
  messages.push({ role: "user", content: `${userText}\n\n${contexto}${guiasPara(userText)}${await guiasSkills(userText)}` });
  try {
    for (let step = 0; step < 8; step++) {
      let res;
      try {
        res = await fetch(`${OLLAMA}/api/chat`, {
          method: "POST", signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: MODELO_LOCAL, stream: true, keep_alive: "30m", messages: [{ role: "system", content: SYSTEM_LOCAL }, ...messages.slice(-24)], tools: toolsLocal }),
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
        send("status", { crear_tienda: "Construyendo la tienda…", crear_pagina_empresa: "Construyendo la web…", crear_documento: "Redactando el documento…", crear_archivo: "Construyendo archivo…", agregar_tarea: "Actualizando agenda…", completar_tarea: "Actualizando agenda…", ver_tareas: "Consultando agenda…", recordar: "Guardando en memoria…" }[name] || "Ejecutando…");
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
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".md": "text/plain; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

async function serveFile(res, file) {
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404); res.end("No encontrado"); }
}

async function readBody(req) {
  let b = ""; for await (const c of req) b += c; return JSON.parse(b || "{}");
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === "POST" && url.pathname === "/api/chat") {
      const { mensaje, conversacion = "principal" } = await readBody(req);
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.flushHeaders();
      const ac = new AbortController();
      res.on("close", () => { if (!res.writableEnded) ac.abort(); }); // tu jefe interrumpió
      const send = (type, data) => { if (!ac.signal.aborted) res.write(`data: ${JSON.stringify({ type, data })}\n\n`); };
      const prev = locks.get(conversacion) || Promise.resolve();
      let release; const mine = new Promise((r) => (release = r));
      locks.set(conversacion, prev.then(() => mine));
      await prev; // espera a que el turno interrumpido termine de limpiarse
      try { await (USAR_CLAUDE ? jarvisTurn : jarvisTurnLocal)(conversacion, String(mensaje || ""), send, ac.signal); }
      catch (e) {
        if (e instanceof Anthropic.AuthenticationError) { console.error("  ⚠ Clave de Anthropic inválida."); send("error", "Su clave de Anthropic no es válida, Señor. Borre el archivo .env de la carpeta de Jarvis y ábralo de nuevo para ingresarla."); }
        else { console.error(e); send("error", e.message); }
      }
      finally { release(); }
      send("done", ""); return res.end();
    }
    if (url.pathname === "/api/estado") {
      const mem = await loadMemory();
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ...mem, nombre: NOMBRE, proyectos: await listFiles(PROJECTS) }));
    }
    if (req.method === "POST" && url.pathname === "/api/reiniciar") {
      const c = (await readBody(req)).conversacion || "principal";
      conversations.delete(c); conversacionesLocal.delete(c);
      res.writeHead(200); return res.end("ok");
    }
    if (url.pathname.startsWith("/proyectos/")) {
      return serveFile(res, safeProjectPath(decodeURIComponent(url.pathname.slice("/proyectos/".length))));
    }
    const p = path.resolve(PUBLIC, "." + (url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname)));
    if (!p.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    return serveFile(res, p);
  } catch (e) { res.writeHead(500); res.end(e.message); }
}).on("error", (e) => {
  if (e.code === "EADDRINUSE") console.log(`\n  ◉ JARVIS ya estaba encendido → http://localhost:${PORT}\n`);
  else throw e;
}).listen(PORT, () => console.log(`\n  ◉ JARVIS en línea → http://localhost:${PORT}\n  Desde su celular u otra PC (misma WiFi): ${Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => `http://${i.address}:${PORT}`).join("  ") || "—"}\n  Cerebro: ${USAR_CLAUDE ? "Claude (por internet)" : `local gratis (${MODELO_LOCAL})`}\n  (No cierre esta ventana mientras use a Jarvis)\n`));
