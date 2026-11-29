// JARVIS — montaje de Shorts con FFmpeg: une clips en vertical 1080×1920 a 30 fps, subtítulos grandes,
// voz en off y música opcionales, y volumen normalizado para redes (-14 LUFS).
// Guarda junto al vídeo un .json con título, descripción y hashtags (para compartir o subir a YouTube).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROYECTOS = path.join(RAIZ, "proyectos");
const slug = (t) => String(t || "short").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "short";

// ───────────────────────── Encontrar FFmpeg ─────────────────────────
let ffCache = null;
export function buscarFfmpeg() {
  if (ffCache) return ffCache;
  const prueba = (exe) => exe && spawnSync(exe, ["-version"], { windowsHide: true }).status === 0;
  const candidatos = [process.env.FFMPEG_PATH, "ffmpeg"];
  if (process.platform === "win32") {
    const paquetes = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Packages");
    try {
      for (const p of readdirSync(paquetes).filter((n) => /ffmpeg/i.test(n))) {
        for (const sub of readdirSync(path.join(paquetes, p))) candidatos.push(path.join(paquetes, p, sub, "bin", "ffmpeg.exe"));
      }
    } catch {}
    candidatos.push("C:\\ffmpeg\\bin\\ffmpeg.exe");
  } else candidatos.push("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg");
  for (const c of candidatos) {
    if (c && (c === "ffmpeg" || existsSync(c)) && prueba(c)) {
      const probe = c === "ffmpeg" ? "ffprobe" : path.join(path.dirname(c), "ffprobe" + (process.platform === "win32" ? ".exe" : ""));
      return (ffCache = { ffmpeg: c, ffprobe: probe });
    }
  }
  throw new Error(process.platform === "win32" ? "Falta FFmpeg. Instálelo sin administrador con:  winget install Gyan.FFmpeg  y reinicie Jarvis." : "Falta FFmpeg (brew install ffmpeg).");
}

function ejecutar(exe, args, cwd) {
  return new Promise((ok, mal) => {
    const p = spawn(exe, args, { cwd, windowsHide: true });
    let err = "", out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err = (err + d).slice(-8000)));
    p.on("error", mal);
    p.on("close", (c) => (c === 0 ? ok(out) : mal(new Error(err.trim().split(/\r?\n/).slice(-4).join(" | ") || `FFmpeg terminó con código ${c}`))));
  });
}

async function analizar(ffprobe, archivo) {
  const j = JSON.parse(await ejecutar(ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_type,duration", "-of", "json", archivo]));
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error(`${path.basename(archivo)} no tiene vídeo.`);
  const dur = Number(v.duration) || Number(j.format?.duration);
  if (!(dur > 0.2)) throw new Error(`${path.basename(archivo)} está vacío.`);
  return { dur: Math.round(dur * 1000) / 1000, audio: j.streams.some((s) => s.codec_type === "audio") };
}

function enProyectos(rel, que = "archivo") {
  const f = path.resolve(PROYECTOS, String(rel).replace(/^\/?proyectos\//, ""));
  const r = path.relative(PROYECTOS, f);
  if (!r || r.startsWith("..") || path.isAbsolute(r)) throw new Error(`El ${que} debe estar dentro de proyectos/.`);
  if (!existsSync(f)) throw new Error(`No encuentro ${rel} en proyectos/.`);
  return f;
}

// ───────────────────────── Subtítulos (ASS: grandes, blancos con borde, estilo Shorts) ─────────────────────────
const tiempo = (s) => { const t = Math.max(0, s); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = (t % 60).toFixed(2).padStart(5, "0"); return `${h}:${String(m).padStart(2, "0")}:${x}`; };
const textoAss = (t) => String(t).replace(/\\/g, "＼").replace(/[{}]/g, "").replace(/\r?\n/g, "\\N").trim();
function crearAss(lineas) {
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Short,Arial Black,76,&H00FFFFFF,&H000000FF,&H00000000,&H78000000,-1,0,0,0,100,100,0,0,1,7,3,2,90,90,520,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lineas.map((l) => `Dialogue: 0,${tiempo(l.desde)},${tiempo(l.hasta)},Short,,0,0,0,,${textoAss(l.texto)}`).join("\n")}
`;
}

// ───────────────────────── Montaje ─────────────────────────
/**
 * clips: rutas dentro de proyectos/ (en orden). textos: un texto por clip (string) o [{texto, desde, hasta}] en segundos.
 * voz / musica: audio dentro de proyectos/ (opcional). Devuelve "Archivo creado: …" para que el HUD lo muestre.
 */
export async function montarVideo({ clips = [], textos = [], voz, musica, volumen_musica = 0.15, titulo, descripcion, hashtags, proyecto }) {
  const lista = (Array.isArray(clips) ? clips : [clips]).filter(Boolean);
  if (!lista.length) throw new Error("Indique los clips a unir (rutas dentro de proyectos/, en orden).");
  if (lista.length > 30) throw new Error("Máximo 30 clips por vídeo.");
  const { ffmpeg, ffprobe } = buscarFfmpeg();
  const archivos = lista.map((c) => enProyectos(c, "clip"));
  const info = [];
  for (const f of archivos) info.push(await analizar(ffprobe, f));
  const total = Math.round(info.reduce((a, i) => a + i.dur, 0) * 1000) / 1000;
  if (total > 180) throw new Error(`El vídeo dura ${Math.round(total)} s: un Short admite como máximo 180 s.`);

  // Subtítulos: un texto por clip, o con tiempos propios
  let subs = [];
  if (Array.isArray(textos) && textos.length) {
    if (textos.every((x) => typeof x === "string")) {
      let t0 = 0;
      subs = textos.slice(0, info.length).map((tx, i) => { const l = { texto: tx, desde: t0, hasta: t0 + info[i].dur }; t0 += info[i].dur; return l; }).filter((l) => l.texto.trim());
    } else subs = textos.filter((l) => l?.texto && Number(l.hasta) > Number(l.desde)).map((l) => ({ texto: l.texto, desde: Number(l.desde), hasta: Math.min(Number(l.hasta), total) }));
  }

  const carpeta = path.join(PROYECTOS, "videos", slug(proyecto || titulo || "shorts"));
  await fs.mkdir(carpeta, { recursive: true });
  const d = new Date(), p2 = (x) => String(x).padStart(2, "0");
  const nombre = `${slug(titulo || "short")}-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.mp4`;
  const salida = path.join(carpeta, nombre);
  const tmp = await fs.mkdtemp(path.join(carpeta, ".montaje-"));
  try {
    const args = ["-y", "-hide_banner"];
    archivos.forEach((f) => args.push("-i", f));
    let n = archivos.length;
    const iVoz = voz ? n++ : -1;
    if (voz) args.push("-i", enProyectos(voz, "audio de voz"));
    const iMus = musica ? n++ : -1;
    if (musica) args.push("-stream_loop", "-1", "-i", enProyectos(musica, "audio de música"));

    const f = [];
    info.forEach((x, i) => {
      f.push(`[${i}:v]trim=0:${x.dur},setpts=PTS-STARTPTS,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p[v${i}]`);
      f.push(x.audio
        ? `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${x.dur},apad=whole_dur=${x.dur},asetpts=PTS-STARTPTS[a${i}]`
        : `aevalsrc=0:c=stereo:s=48000:d=${x.dur}[a${i}]`);
    });
    f.push(`${info.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${info.length}:v=1:a=1[vc][ac]`);
    if (subs.length) { await fs.writeFile(path.join(tmp, "subs.ass"), crearAss(subs), "utf8"); f.push(`[vc]subtitles=subs.ass[vout]`); }
    else f.push(`[vc]null[vout]`);
    const mezcla = [`[ac]volume=${voz ? 0.35 : 1}[ab]`];
    const entradas = ["[ab]"];
    if (voz) { mezcla.push(`[${iVoz}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[av]`); entradas.push("[av]"); }
    if (musica) { mezcla.push(`[${iMus}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${total},volume=${Math.min(1, Math.max(0, Number(volumen_musica) || 0.15))}[am]`); entradas.push("[am]"); }
    f.push(...mezcla);
    f.push(entradas.length > 1 ? `${entradas.join("")}amix=inputs=${entradas.length}:duration=first:dropout_transition=0:normalize=0[amx]` : `[ab]anull[amx]`);
    f.push(`[amx]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);

    args.push("-filter_complex", f.join(";"), "-map", "[vout]", "-map", "[aout]", "-t", String(total),
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", "30",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", salida);
    await ejecutar(ffmpeg, args, tmp); // en la carpeta temporal: así subs.ass no necesita rutas con escapes
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }

  const rel = path.relative(PROYECTOS, salida).split(path.sep).join("/");
  if (titulo || descripcion || hashtags) {
    const tags = (Array.isArray(hashtags) ? hashtags : String(hashtags || "").split(/[\s,]+/)).filter(Boolean).map((h) => (h.startsWith("#") ? h : "#" + h));
    await fs.writeFile(salida.replace(/\.mp4$/, ".json"), JSON.stringify({ titulo: titulo || "", descripcion: descripcion || "", hashtags: tags, duracion: total }, null, 2));
  }
  return `Archivo creado: ${rel} (${Math.round(total)} s, 1080×1920, ${info.length} clips${subs.length ? ", con subtítulos" : ""}${voz ? ", voz" : ""}${musica ? ", música" : ""}).`;
}
