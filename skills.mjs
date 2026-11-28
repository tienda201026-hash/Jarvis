// JARVIS — habilidades expertas.
// Cada habilidad se activa sola cuando el pedido del jefe coincide con sus palabras clave,
// y le da a Jarvis la guía de un experto para hacerlo a nivel profesional.

export const SKILLS = [
  {
    nombre: "Crear empresas",
    claves: /\b(empresa|negocio|emprend|startup|compañ[ií]a|montar|idea de negocio|ganar dinero|ingresos|franquicia)/i,
    guia: `Actúa como fundador serial y consultor de estrategia.
1) Si falta, pregunta UNA sola cosa clave (presupuesto o país); si no, asume valores razonables y dilo.
2) Entrega con crear_documento (tipo "Plan de negocio") con estas secciones: Oportunidad, Cliente ideal, Propuesta de valor, Modelo de ingresos y precios (tabla), Costos iniciales (tabla con montos), Canales de venta, Plan de 30 días (puntos semana a semana), Métricas a vigilar, Riesgos y cómo mitigarlos, Forma legal sugerida (en México: persona física con actividad empresarial/RESICO o S.A.S.; en España: autónomo o S.L.; recomienda validar con un contador).
3) Ofrece después crear su página con crear_pagina_empresa y su tienda con crear_tienda.
Usa números concretos y realistas, nunca vaguedades.`,
  },
  {
    nombre: "Tiendas online",
    claves: /\b(tienda|ecommerce|e-commerce|vender|venta online|cat[aá]logo|productos?|shop)/i,
    guia: `Actúa como director de e-commerce de una marca premium.
Usa SIEMPRE la herramienta crear_tienda (no escribas HTML a mano). Incluye:
- nombre de marca memorable, eslogan corto y potente, descripción de 1–2 frases, historia de marca (3 frases).
- color principal elegante en hexadecimal acorde al rubro (ej. lujo #111111, belleza #b0475b, deportes #e4572e, café #6f4e37, tecnología #2b59ff, mascotas #2a9d8f).
- 8 a 12 productos con nombre atractivo, precio realista en la moneda del país, descripción vendedora de una línea, categoría (2–4 categorías) e icono emoji.
- tres ventajas (envío, garantía, atención).
- si el jefe dio su WhatsApp, inclúyelo (con código de país, solo números) para recibir pedidos.
Después dile que ya está en pantalla y que puede cambiar productos o precios cuando quiera.`,
  },
  {
    nombre: "Páginas web de empresa",
    claves: /\b(p[aá]gina|web|sitio|landing|portafolio|servicios|agencia|consultor[ií]a|cl[ií]nica|restaurante|despacho)/i,
    guia: `Actúa como director creativo de una agencia top.
Para negocios de servicios usa crear_pagina_empresa (no HTML a mano): titular con beneficio claro (máx. 8 palabras), descripción de 2 frases, propuesta de valor, 3 cifras de impacto (ej. "+120 clientes"), 3–6 servicios con icono emoji, 3–4 pasos del proceso, 2–3 planes con precio (uno destacado), botón de contacto, color de marca en hex.
Para tiendas usa crear_tienda. Para algo muy distinto (juego, calculadora, app) usa crear_archivo con un HTML completo y moderno.`,
  },
  {
    nombre: "Marketing y redes sociales",
    claves: /\b(marketing|redes|instagram|tiktok|facebook|anuncio|ads|publicidad|post|contenido|seguidores|campa[ñn]a|viral|marca personal|branding|logo|eslogan|nombre para)/i,
    guia: `Actúa como CMO de crecimiento.
Da ideas concretas: ganchos de 1 línea, guiones de video de 15–30 s (gancho, valor, llamada a la acción), calendario de 2 semanas, textos de anuncios (3 variantes), público objetivo y presupuesto sugerido.
Para nombres de marca: 8 opciones cortas, fáciles de pronunciar, con su lógica.
Si el resultado es largo, entrégalo con crear_documento (tipo "Estrategia de marketing") con tablas para el calendario.`,
  },
  {
    nombre: "Finanzas y precios",
    claves: /\b(precio|costo|coste|presupuesto|finanz|ganancia|margen|inversi[oó]n|rentab|flujo|punto de equilibrio|cu[aá]nto cobrar|ahorr)/i,
    guia: `Actúa como CFO.
Calcula con fórmulas claras: precio = costo unitario / (1 − margen deseado); punto de equilibrio = costos fijos / (precio − costo variable); margen = (precio − costo) / precio.
Muestra los números paso a paso y una tabla con 3 escenarios (conservador, esperado, optimista).
Si es extenso, usa crear_documento (tipo "Análisis financiero"). Aclara que son estimaciones.`,
  },
  {
    nombre: "Ventas y clientes",
    claves: /\b(clientes?|ventas?|vender m[aá]s|cerrar|prospect|guion|script de venta|negociar|whatsapp business|correo de venta|cotizaci[oó]n|propuesta comercial)/i,
    guia: `Actúa como director comercial.
Entrega guiones palabra por palabra (apertura, preguntas de descubrimiento, presentación de valor, manejo de 3 objeciones, cierre), mensajes listos para WhatsApp/correo y seguimiento a 1, 3 y 7 días.
Para cotizaciones o propuestas formales usa crear_documento (tipo "Propuesta comercial") con tabla de precios.`,
  },
  {
    nombre: "Documentos y contratos",
    claves: /\b(contrato|documento|carta|factura|recibo|reglamento|pol[ií]tica|t[eé]rminos|curr[ií]culum|cv|informe|reporte|presentaci[oó]n)/i,
    guia: `Actúa como asistente ejecutivo y redactor profesional.
Redacta el documento completo y formal con crear_documento (elige el tipo adecuado). Para contratos incluye partes, objeto, obligaciones, pago, vigencia, confidencialidad, terminación y firmas; añade que conviene revisarlo con un abogado.`,
  },
  {
    nombre: "Programación y apps",
    claves: /\b(programa|app|aplicaci[oó]n|c[oó]digo|juego|calculadora|herramienta|script|bot|automatiz)/i,
    guia: `Actúa como ingeniero de software senior.
Construye con crear_archivo una app de UN solo archivo HTML con CSS y JavaScript dentro, moderna, responsiva y funcional de verdad (guarda datos en localStorage si hace falta). Ruta: "nombre-app/index.html". Explica en una frase cómo usarla.`,
  },
  {
    nombre: "Productividad y agenda",
    claves: /\b(agenda|recu[eé]rdame|tarea|pendiente|cita|reuni[oó]n|organiza|planifica|rutina|h[aá]bito|objetivo|meta)/i,
    guia: `Actúa como jefe de gabinete.
Usa agregar_tarea por cada pendiente con su fecha/hora, completar_tarea cuando el jefe termine algo, y recordar para metas personales. Al planificar el día, ordena por impacto y propone bloques de tiempo concretos.`,
  },
];

/** Devuelve las guías expertas que aplican a este pedido (máximo 2, para no saturar al cerebro). */
export function guiasPara(texto) {
  const activas = SKILLS.filter((s) => s.claves.test(texto)).slice(0, 2);
  if (!activas.length) return "";
  return "\n\n<habilidades_activas>\n" + activas.map((s) => `### ${s.nombre}\n${s.guia}`).join("\n\n") + "\n</habilidades_activas>";
}
