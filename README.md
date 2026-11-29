# ◉ J.A.R.V.I.S.

Tu asistente personal por voz, con interfaz HUD estilo Iron Man, impulsado por Claude (Opus 5.5).

## Qué puede hacer
- 🎙 **Conversación de voz manos libres**: toca el núcleo rojo y habla como con una persona. Responde al instante, y puedes **interrumpirlo** en cualquier momento solo hablando. Toca el núcleo otra vez para terminar.
- 🌐 **Investigar en internet** (solo con el cerebro de Claude).
- 🛠 **Crear programas, páginas web y tiendas** completas → aparecen en el panel *Proyectos* y se abren con un clic.
- 💼 **Diseñar negocios**: plan con nicho, oferta, precios, canales y plan de acción.
- 📅 **Agenda y tareas** ("Jarvis, agrega reunión con Carlos mañana a las 5").
- 🧠 **Memoria permanente** de tus metas y preferencias.

## 📱 Jarvis en el móvil (su PC no necesita micrófono)
1. Abra Jarvis en el PC → toque **AJUSTES** → cree su **contraseña**.
2. Jarvis abre solo un **enlace cifrado HTTPS** (aparece en AJUSTES con un código QR). Escanéelo con el móvil, entre con la contraseña y toque el núcleo para hablar. Funciona en casa y fuera de casa, mientras el PC tenga Jarvis abierto.
3. **Enlace fijo (recomendado, gratis):** cree una cuenta en [ngrok.com](https://dashboard.ngrok.com/signup), copie su *Authtoken* y péguelo en AJUSTES → *Enlace fijo*. Así el enlace no cambia nunca.
4. **Atajos de voz:** iPhone → app *Atajos* → nuevo atajo → *Abrir URL* con su enlace → llámelo **Jarvis** → diga **"Oye Siri, Jarvis"**. Android → abra el enlace en Chrome → menú ⋮ → *Instalar aplicación* → diga **"Hey Google, abre Jarvis"**. Los pasos detallados están en AJUSTES.

Seguridad: en el propio PC no pide contraseña; desde fuera todo la pide (se guarda cifrada con scrypt), la sesión dura 30 días, 5 intentos fallidos bloquean 15 minutos, ninguna web ajena puede darle órdenes y las páginas que crea Jarvis se abren aisladas. Para apagar el acceso móvil, ponga `JARVIS_TUNEL=no` en el archivo `.env`.

## 🛒 Modo dropshipping (ThermoCup)
- **Escucha sola**: al abrir Jarvis ya le está escuchando; solo hable. (La primera vez el navegador pide permiso de micrófono.)
- **Shopify real**: productos, pedidos, ventas y códigos de descuento de su tienda. Los productos nuevos se crean en **borrador** hasta que usted diga "publícalo".
  Para conectarlo, una sola vez (los pasos exactos están en **AJUSTES → Tienda Shopify**): en [dev.shopify.com](https://dev.shopify.com/dashboard), con la cuenta dueña de la tienda, abra su app → *Versions* → permisos `read_products,write_products,read_orders,write_discounts,read_publications,write_publications` → *Release*; active *Protected customer data → Customer data* (para leer pedidos); *Install app* en su tienda; y pegue el **Client ID** y el **Secret** en AJUSTES (tienda `mythermocupstore.myshopify.com`). Jarvis prueba los datos antes de guardarlos, avisa si falta algún permiso y renueva solo el token cada 24 h. Se guarda en `memoria/shopify.json` (nunca se sube a GitHub).
- **27 skills** en `skills/`: producto ganador, fichas de producto, shorts virales, vídeo con IA, plan orgánico 30 días, tienda que convierte, proveedores, marca y logo, SEO, emails, competencia, microinfluencers, análisis de ventas, atención al cliente, **estilo de vídeo, prompts de vídeo IA, fotos de producto con IA, voz en off, SEO de YouTube Shorts, crecimiento y monetización del canal, clipping con permiso, tendencias, precios y márgenes en CHF, mercado suizo (DE/FR/IT), campañas de temporada, reseñas reales y checklist de lanzamiento**.
- **Skills nuevas sin descargar nada**: dígale *"Jarvis, instala esta skill: <enlace de GitHub>"*. O pídaselas a Claude: las sube a este repo y Jarvis las recibe solo la próxima vez que lo abra.

## 🎬 Vídeo con IA y Shorts
- **Clips con IA** (`video_generar`): Google Veo 3.1, Kling O3 y Seedance 2.0 con una sola clave de [fal.ai](https://fal.ai), o Gemini Omni con una clave de Google AI Studio. Vertical 9:16, desde texto o desde la foto real del producto (para que salga idéntico), con primer y último fotograma. Se generan en segundo plano y Jarvis avisa en voz alta cuando están listos. Cuesta dinero: Jarvis confirma antes y hay un límite diario (`JARVIS_VIDEO_MAX_DIA`, 10 por defecto).
- **Estilo de la casa** (`video_estilo`): pásele sus vídeos de referencia o descríbale el estilo y lo aplicará a cada clip.
- **Montaje** (`video_montar`, con FFmpeg): une los clips en 1080×1920 a 30 fps, con subtítulos grandes, voz en off y música, y volumen listo para redes (-14 LUFS).
- **Subir a YouTube** (`youtube_subir`): conecte su canal una vez en AJUSTES → YouTube; sube en **privado** por defecto (o programado), marcando el contenido como sintético si es IA. Desde el móvil también puede abrir el vídeo y tocar **COMPARTIR** (TikTok, Instagram…) y **COPIAR TEXTO**.
- Las claves se ponen en **AJUSTES → Vídeo con IA** y se guardan en `.env` (nunca en GitHub).

## 🧠 OpenJarvis (opcional, motor local de Stanford)
Si quiere además el motor de [OpenJarvis](https://openjarvis.stanford.edu/): ejecute una sola vez `openjarvis/Instalar-OpenJarvis-Windows.bat` o `openjarvis/Instalar-OpenJarvis-Mac.command`.
Después, cada vez que abra Jarvis se le pasan solas las skills, la personalidad, la voz (Kokoro `em_alex`; `bm_george` para inglés británico) y Shopify como servidor MCP.

## Cómo abrirlo
- **Windows:** doble clic en **`Jarvis-Windows.bat`**.
- **Mac:** clic derecho en **`Jarvis-Mac.command`** → *Abrir* (solo la primera vez; luego doble clic).

La primera vez instala todo solo (Node.js y Ollama), descarga el cerebro (unos 2 GB) y deja un icono **Jarvis** en el escritorio.
Después, solo abra ese icono. No cierre la ventana negra mientras use a Jarvis.

## Cerebro
- **Gratis y suyo (por defecto):** funciona en su PC con Ollama, sin pagar, sin internet y sin depender de Claude.
- **Opcional, más inteligente:** si algún día quiere usar Claude, cree un archivo `.env` en esta carpeta con la línea
  `ANTHROPIC_API_KEY=su-clave` (se paga por uso). Para volver al gratis, borre ese archivo.
- ¿Quiere un cerebro más listo y tiene una PC potente? Agregue `JARVIS_MODELO_LOCAL=qwen2.5:7b` al archivo `.env` (ocupa unos 5 GB). Con tantas herramientas (Shopify, vídeo, YouTube), el cerebro pequeño de 3B a veces se lía; el de 7B o Claude las usan mucho mejor.
- El cerebro local trabaja con 16.000 tokens de memoria (`JARVIS_CONTEXTO_LOCAL`); bájelo a 8192 si su PC va justa de RAM.

## Para que la conversación sea lo más fluida posible
- Usa **audífonos**: así Jarvis no se escucha a sí mismo por los altavoces y puedes interrumpirlo sin problemas.
- Charla normal → Jarvis responde en modo rápido. Pedidos grandes (crear webs, tiendas, planes) → piensa más para hacerlo bien.
- **Modo turbo (opcional, de pago):** antes de `npm start` agrega `JARVIS_RAPIDO=1` (Mac/Linux: `export JARVIS_RAPIDO=1`, Windows: `$env:JARVIS_RAPIDO="1"`). Hace que hable hasta ~2.5 veces más rápido, pero cuesta el doble por uso.

## Ejemplos de órdenes
- "Jarvis, créame una tienda online de tenis con carrito de compras."
- "Busca 5 negocios de mi ciudad con páginas web viejas y hazle una nueva al primero."
- "Dame un negocio que pueda empezar con 500 dólares y hazme el plan."
- "¿Qué tengo pendiente hoy?"

## Modo superpoderes (Claude Code)
Si abres esta carpeta con **Claude Code**, el archivo `CLAUDE.md` lo convierte en Jarvis con acceso a todo:
terminal, edición de código, publicación, y conectores como **Shopify** para tiendas reales.

## Archivos
- `server.js` → el cerebro (Claude + herramientas)
- `public/index.html` → la interfaz HUD con el orbe · `public/ajustes.html` → móvil, contraseña y conexiones
- `herramientas/acceso.mjs` → contraseña y sesiones · `herramientas/tunel.mjs` → enlace HTTPS del móvil
- `proyectos/` → todo lo que Jarvis construye
- `memoria/` → agenda, recuerdos, contraseña y conexiones (nunca se sube a GitHub)
