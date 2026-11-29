// JARVIS — claves de servicios externos guardadas en el archivo .env (nunca se sube a GitHub).
// Solo se pueden cambiar las claves de esta lista, y nunca se devuelven completas al navegador.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV = path.join(RAIZ, ".env");

export const CLAVES = {
  NGROK_AUTHTOKEN: "ngrok (enlace fijo para el móvil)",
  FAL_KEY: "fal.ai (vídeo con IA: Veo 3.1, Kling, Seedance)",
  GEMINI_API_KEY: "Google AI Studio (vídeo con IA: Gemini Omni)",
};

export function estadoClaves() {
  return Object.fromEntries(Object.entries(CLAVES).map(([k, desc]) => {
    const v = process.env[k] || "";
    return [k, { descripcion: desc, configurada: Boolean(v), final: v ? "…" + v.slice(-4) : "" }];
  }));
}

export async function guardarClave(nombre, valor) {
  if (!CLAVES[nombre]) throw new Error("Esa clave no se puede cambiar desde aquí.");
  const v = String(valor ?? "").trim().replace(/^["']|["']$/g, "");
  if (/[\r\n]/.test(v) || v.length > 600) throw new Error("Clave no válida.");
  let lineas = [];
  try { lineas = (await fs.readFile(ENV, "utf8")).split(/\r?\n/); } catch {}
  lineas = lineas.filter((l) => !new RegExp(`^\\s*${nombre}\\s*=`).test(l));
  while (lineas.length && !lineas.at(-1).trim()) lineas.pop();
  if (v) lineas.push(`${nombre}=${v}`);
  await fs.writeFile(ENV, lineas.join("\n") + "\n");
  if (v) process.env[nombre] = v; else delete process.env[nombre];
}
