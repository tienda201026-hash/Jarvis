// JARVIS — skills en formato SKILL.md (estándar agentskills.io, el mismo de Claude y OpenJarvis).
// Dos lugares:
//   skills/          → vienen del repo de GitHub y se actualizan solas al abrir Jarvis.
//   memoria/skills/  → las que el jefe instala por voz ("Jarvis, instala esta skill: <url de GitHub>").
// Solo se descarga texto (SKILL.md): nunca se ejecuta código de terceros.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIR_REPO = path.join(RAIZ, "skills");
export const DIR_USUARIO = path.join(RAIZ, "memoria", "skills");

const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const slug = (t) => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "skill";

function parse(texto, carpeta) {
  const m = texto.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  const meta = {};
  if (m) for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^([A-Za-z_-]+)\s*:\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  const nombre = meta.name || carpeta;
  const claves = (meta.palabras_clave || meta.keywords || "").split(",").map((x) => norm(x.trim())).filter(Boolean);
  if (!claves.length) claves.push(...norm(nombre).split(/[-_\s]+/).filter((w) => w.length > 3));
  return { nombre, descripcion: meta.description || "", claves, cuerpo: (m ? m[2] : texto).trim() };
}

let cache = { t: 0, lista: [] };
export async function cargarSkills() {
  if (Date.now() - cache.t < 5000) return cache.lista;
  const lista = [];
  for (const [dir, origen] of [[DIR_REPO, "repo"], [DIR_USUARIO, "instalada"]]) {
    const carpetas = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const c of carpetas) {
      if (!c.isDirectory()) continue;
      const t = await fs.readFile(path.join(dir, c.name, "SKILL.md"), "utf8").catch(() => null);
      if (t) lista.push({ ...parse(t, c.name), origen, carpeta: c.name });
    }
  }
  cache = { t: Date.now(), lista };
  return lista;
}

/** Guías SKILL.md que aplican al pedido (máx. 2) + catálogo corto de todas. */
export async function guiasSkills(texto) {
  const lista = await cargarSkills();
  if (!lista.length) return "";
  const t = norm(texto);
  const activas = lista
    .map((s) => ({ s, n: s.claves.filter((k) => t.includes(k)).length + (t.includes(norm(s.nombre)) ? 5 : 0) }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => x.s);
  let out = "\n\n<skills_disponibles>\n" + lista.map((s) => `- ${s.nombre}: ${s.descripcion}`).join("\n") +
    "\n(Si una encaja y no está activa abajo, llama a usar_skill con su nombre.)\n</skills_disponibles>";
  if (activas.length) out += "\n<habilidades_activas>\n" + activas.map((s) => `### ${s.nombre}\n${s.cuerpo}`).join("\n\n") + "\n</habilidades_activas>";
  return out;
}

export async function usarSkill(nombre) {
  const s = (await cargarSkills()).find((x) => norm(x.nombre) === norm(nombre) || x.carpeta === slug(nombre));
  if (!s) throw new Error(`No tengo la skill "${nombre}".`);
  return `### ${s.nombre}\n${s.cuerpo}`;
}

/** Convierte cualquier enlace de GitHub en la URL "raw" de su SKILL.md. */
function urlsCandidatas(entrada) {
  let u = String(entrada).trim();
  if (/^[\w.-]+\/[\w.-]+(\/.*)?$/.test(u) && !u.startsWith("http")) u = "https://github.com/" + u;
  if (u.includes("raw.githubusercontent.com")) return [u.endsWith(".md") ? u : u.replace(/\/?$/, "/SKILL.md")];
  const m = u.match(/github\.com\/([^/]+)\/([^/#?]+)(?:\/(?:blob|tree)\/([^/]+)(\/[^#?]*)?)?/);
  if (!m) throw new Error("Eso no parece un enlace de GitHub.");
  const [, owner, repo, rama, ruta = ""] = m;
  const r = ruta.replace(/\/$/, "");
  const archivo = r.endsWith(".md") ? r : `${r}/SKILL.md`;
  const ramas = rama ? [rama] : ["main", "master"];
  return ramas.map((b) => `https://raw.githubusercontent.com/${owner}/${repo.replace(/\.git$/, "")}/${b}${archivo}`);
}

export async function instalarSkill(url) {
  let texto = null, origen = null;
  for (const u of urlsCandidatas(url)) {
    const r = await fetch(u, { headers: { "User-Agent": "jarvis" } }).catch(() => null);
    if (r?.ok) { texto = await r.text(); origen = u; break; }
  }
  if (!texto) throw new Error("No encontré un SKILL.md en ese enlace. Pásame la carpeta de la skill o el archivo SKILL.md.");
  if (texto.length > 200000) throw new Error("Ese SKILL.md es demasiado grande.");
  const s = parse(texto, "skill");
  const dir = path.join(DIR_USUARIO, slug(s.nombre));
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "SKILL.md"), texto);
  await fs.writeFile(path.join(dir, ".origen"), origen);
  cache.t = 0;
  return `Skill "${s.nombre}" instalada. ${s.descripcion}`;
}

export async function quitarSkill(nombre) {
  const s = (await cargarSkills()).find((x) => x.origen === "instalada" && (norm(x.nombre) === norm(nombre) || x.carpeta === slug(nombre)));
  if (!s) throw new Error(`No hay una skill instalada llamada "${nombre}" (las del repo se quitan desde GitHub).`);
  await fs.rm(path.join(DIR_USUARIO, s.carpeta), { recursive: true, force: true });
  cache.t = 0;
  return `Skill "${s.nombre}" eliminada.`;
}

export async function listarSkills() {
  const l = await cargarSkills();
  return l.length ? l.map((s) => `${s.nombre} (${s.origen}): ${s.descripcion}`).join("\n") : "No hay skills todavía.";
}
