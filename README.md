# ◉ J.A.R.V.I.S.

Tu asistente personal por voz, con interfaz HUD estilo Iron Man, impulsado por Claude (Opus 5.5).

## Qué puede hacer
- 🎙 **Conversación de voz manos libres**: toca el núcleo rojo y habla como con una persona. Responde al instante, y puedes **interrumpirlo** en cualquier momento solo hablando. Toca el núcleo otra vez para terminar.
- 🌐 **Investigar en internet** (solo con el cerebro de Claude).
- 🛠 **Crear programas, páginas web y tiendas** completas → aparecen en el panel *Proyectos* y se abren con un clic.
- 💼 **Diseñar negocios**: plan con nicho, oferta, precios, canales y plan de acción.
- 📅 **Agenda y tareas** ("Jarvis, agrega reunión con Carlos mañana a las 5").
- 🧠 **Memoria permanente** de tus metas y preferencias.

## Cómo abrirlo
- **Windows:** doble clic en **`Jarvis-Windows.bat`**.
- **Mac:** clic derecho en **`Jarvis-Mac.command`** → *Abrir* (solo la primera vez; luego doble clic).

La primera vez instala todo solo (Node.js y Ollama), descarga el cerebro (unos 2 GB) y deja un icono **Jarvis** en el escritorio.
Después, solo abra ese icono. No cierre la ventana negra mientras use a Jarvis.

## Cerebro
- **Gratis y suyo (por defecto):** funciona en su PC con Ollama, sin pagar, sin internet y sin depender de Claude.
- **Opcional, más inteligente:** si algún día quiere usar Claude, cree un archivo `.env` en esta carpeta con la línea
  `ANTHROPIC_API_KEY=su-clave` (se paga por uso). Para volver al gratis, borre ese archivo.
- ¿Quiere un cerebro más listo y tiene una PC potente? Agregue `JARVIS_MODELO_LOCAL=qwen2.5:7b` al archivo `.env` (ocupa unos 5 GB).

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
- `public/index.html` → la interfaz HUD con el orbe
- `proyectos/` → todo lo que Jarvis construye
- `memoria/memoria.json` → agenda y recuerdos
