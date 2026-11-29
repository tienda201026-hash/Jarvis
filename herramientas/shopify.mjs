// JARVIS — herramientas de Shopify (Admin GraphQL). Las usan el Jarvis principal y el servidor MCP de OpenJarvis.
// Credenciales en memoria/shopify.json (nunca se sube a GitHub):
//   { "tienda": "mythermocupstore.myshopify.com", "client_id": "...", "client_secret": "..." }  ← app del Dev Dashboard (2026+)
//   o { "tienda": "...", "token": "shpat_..." }  ← app personalizada antigua
// Con client_id/secret se usa el "client credentials grant": token de 24 h que se renueva solo.
// Por seguridad, los productos nuevos se crean como BORRADOR salvo que se pida publicar.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "2026-10";
export const CONF_PATH = process.env.SHOPIFY_MCP_CONFIG || join(dirname(fileURLToPath(import.meta.url)), "..", "memoria", "shopify.json");
export const PERMISOS = ["read_products", "write_products", "read_orders", "write_discounts", "read_publications", "write_publications"];
let cache = { token: null, vence: 0, de: "" };

function conf() {
  let c;
  try { c = JSON.parse(readFileSync(CONF_PATH, "utf8")); }
  catch { throw new Error("Shopify aún no está conectado. Conéctelo en AJUSTES → Tienda Shopify (necesita el Client ID y el Secret de su app en dev.shopify.com)."); }
  if (!c.tienda) throw new Error("Falta 'tienda' en shopify.json");
  c.tienda = normalizarTienda(c.tienda);
  return c;
}

/** Acepta "mythermocupstore", "mythermocupstore.myshopify.com", https://… o admin.shopify.com/store/… */
export function normalizarTienda(entrada) {
  let t = String(entrada || "").trim().toLowerCase();
  const admin = t.match(/admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/);
  if (admin) return `${admin[1]}.myshopify.com`;
  t = t.replace(/^https?:\/\//, "").replace(/[/?#].*$/, "");
  if (!t) throw new Error("Falta la tienda (ej. mythermocupstore.myshopify.com).");
  if (!t.includes(".")) t += ".myshopify.com";
  if (!/^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(t)) throw new Error("Ese dominio de tienda no es válido.");
  return t;
}

/** Traduce los errores de Shopify (vienen como páginas HTML) a algo que se entienda. */
function explicar(status, cuerpo, tienda) {
  const t = (String(cuerpo).match(/<title>([^<]*)<\/title>/i)?.[1] || String(cuerpo)).replace(/\s+/g, " ").trim().slice(0, 200);
  if (/store unavailable|there.?s nothing here|not found/i.test(t) || status === 404) return `No encuentro la tienda ${tienda}. Use su dominio .myshopify.com (Shopify → Configuración → Dominios).`;
  if (/application_cannot_be_found/i.test(t)) return "Ese Client ID no existe. Cópielo de dev.shopify.com → su app → Settings → Client ID.";
  if (/shop_not_permitted/i.test(t)) return "La app y la tienda no están en la misma organización de Shopify. Cree la app en dev.shopify.com entrando con la cuenta dueña de la tienda ThermoCup, e instálela en esa tienda.";
  if (/not.?installed|app_not_installed|uninstall/i.test(t)) return "La app aún no está instalada en la tienda: dev.shopify.com → su app → Install app → elija su tienda.";
  if (/invalid_client|invalid.*secret|unauthorized|invalid_request/i.test(t) || status === 401) return "El Client secret no es correcto. Cópielo de dev.shopify.com → su app → Settings → Secret (botón de copiar).";
  return `Shopify rechazó la conexión (${status}): ${t}`;
}

async function pedirToken(c) {
  let r;
  try {
    r = await fetch(`https://${c.tienda}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.client_id, client_secret: c.client_secret }),
      redirect: "follow",
    });
  } catch (e) { throw new Error(`No pude contactar con ${c.tienda}: ${e.cause?.code || e.message}. ¿Hay internet y el dominio es correcto?`); }
  const texto = await r.text();
  if (!r.ok) throw new Error(explicar(r.status, texto, c.tienda));
  let j; try { j = JSON.parse(texto); } catch { throw new Error(explicar(r.status, texto, c.tienda)); }
  if (!j.access_token) throw new Error("Shopify no devolvió un token: " + texto.slice(0, 200));
  return j;
}

async function token(c) {
  if (c.token) return c.token;
  if (!c.client_id || !c.client_secret) throw new Error("shopify.json necesita client_id y client_secret (o token).");
  const de = `${c.tienda}|${c.client_id}`;
  if (cache.token && cache.de === de && Date.now() < cache.vence) return cache.token;
  const j = await pedirToken(c);
  cache = { token: j.access_token, vence: Date.now() + ((j.expires_in || 86399) - 300) * 1000, de };
  return cache.token;
}

async function gql(query, variables = {}, c = conf()) {
  const r = await fetch(`https://${c.tienda}/admin/api/${API}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await token(c) },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !c.token) cache = { token: null, vence: 0, de: "" }; // token caducado o revocado: se pedirá otro
  if (!r.ok || j.errors) {
    const txt = JSON.stringify(j.errors || j);
    if (/protected customer data|not approved to access/i.test(txt)) throw new Error("Shopify pide activar 'Protected customer data' para leer pedidos: dev.shopify.com → su app → Settings → Access requests → Protected customer data → Manage → marque Customer data → Save.");
    if (/access denied|ACCESS_DENIED|merchant approval/i.test(txt)) throw new Error("A la app le falta un permiso para esto. Añádalo en dev.shopify.com → su app → Versions (nueva versión) y apruébelo en la tienda. " + txt.slice(0, 200));
    throw new Error(`Error de Shopify (${r.status}): ${txt.slice(0, 500)}`);
  }
  return j.data;
}

// Un producto ACTIVO solo se ve en la web si está publicado en el canal "Online Store".
async function publicarEnTienda(id) {
  const pubs = (await gql(`{ publications(first: 20) { nodes { id catalog { title } } } }`)).publications.nodes;
  const tienda = pubs.find((x) => /online store|tienda online/i.test(x.catalog?.title || ""));
  if (!tienda) return;
  const d = await gql(`mutation($id:ID!,$p:[PublicationInput!]!){ publishablePublish(id:$id, input:$p){ userErrors{ field message } } }`,
    { id, p: [{ publicationId: tienda.id }] });
  userErr(d.publishablePublish.userErrors);
}

const userErr = (e) => { if (e?.length) throw new Error(e.map((x) => x.message).join("; ")); };

// ───────────────────────── Herramientas ─────────────────────────
export const SHOPIFY_TOOLS = {
  tienda_info: {
    description: "Datos básicos de la tienda Shopify (nombre, moneda, plan, dominio).",
    inputSchema: { type: "object", properties: {} },
    run: async () => (await gql(`{ shop { name currencyCode myshopifyDomain primaryDomain { url } plan { publicDisplayName } ianaTimezone } }`)).shop,
  },

  listar_productos: {
    description: "Lista productos de la tienda. 'busqueda' usa la sintaxis de Shopify (ej. 'title:*termo*', 'status:active').",
    inputSchema: { type: "object", properties: { busqueda: { type: "string" }, limite: { type: "integer", default: 20 } } },
    run: async ({ busqueda = "", limite = 20 }) => {
      const d = await gql(`query($n:Int!,$q:String){ products(first:$n, query:$q, sortKey:UPDATED_AT, reverse:true){ nodes{
        id title handle status totalInventory onlineStoreUrl
        priceRangeV2{ minVariantPrice{ amount currencyCode } }
        featuredMedia{ preview{ image{ url } } } } } }`, { n: Math.min(limite, 100), q: busqueda || null });
      return d.products.nodes;
    },
  },

  crear_producto: {
    description: "Crea un producto (por defecto en BORRADOR para revisarlo antes de publicar). Precio en la moneda de la tienda.",
    inputSchema: {
      type: "object", required: ["titulo", "precio"],
      properties: {
        titulo: { type: "string" }, descripcion_html: { type: "string" },
        precio: { type: "number" }, precio_comparacion: { type: "number", description: "Precio tachado (antes)" },
        imagenes: { type: "array", items: { type: "string" }, description: "URLs públicas de imágenes" },
        etiquetas: { type: "array", items: { type: "string" } },
        tipo: { type: "string" }, proveedor: { type: "string" },
        publicar: { type: "boolean", default: false, description: "true = ACTIVO en la tienda" },
      },
    },
    run: async (a) => {
      const media = (a.imagenes || []).map((u) => ({ originalSource: u, mediaContentType: "IMAGE", alt: a.titulo }));
      const d = await gql(`mutation($p:ProductCreateInput!,$m:[CreateMediaInput!]){ productCreate(product:$p, media:$m){
        product{ id handle status variants(first:1){ nodes{ id } } } userErrors{ field message } } }`, {
        p: { title: a.titulo, descriptionHtml: a.descripcion_html || "", tags: a.etiquetas || [], productType: a.tipo || "",
             vendor: a.proveedor || undefined, status: a.publicar ? "ACTIVE" : "DRAFT" },
        m: media.length ? media : null,
      });
      userErr(d.productCreate.userErrors);
      const p = d.productCreate.product;
      const v = await gql(`mutation($id:ID!,$v:[ProductVariantsBulkInput!]!){ productVariantsBulkUpdate(productId:$id, variants:$v){
        userErrors{ field message } } }`, {
        id: p.id, // Dropshipping: sin control de stock, así nunca sale "agotado".
        v: [{ id: p.variants.nodes[0].id, price: String(a.precio), compareAtPrice: a.precio_comparacion ? String(a.precio_comparacion) : null,
              inventoryItem: { tracked: false }, inventoryPolicy: "CONTINUE" }],
      });
      userErr(v.productVariantsBulkUpdate.userErrors);
      if (a.publicar) await publicarEnTienda(p.id);
      return { id: p.id, handle: p.handle, estado: p.status, admin: `https://${conf().tienda}/admin/products/${p.id.split("/").pop()}` };
    },
  },

  actualizar_producto: {
    description: "Cambia título, descripción, etiquetas o estado (ACTIVE, DRAFT, ARCHIVED) de un producto existente. Usa el id de listar_productos.",
    inputSchema: { type: "object", required: ["id"], properties: {
      id: { type: "string" }, titulo: { type: "string" }, descripcion_html: { type: "string" },
      etiquetas: { type: "array", items: { type: "string" } }, estado: { type: "string", enum: ["ACTIVE", "DRAFT", "ARCHIVED"] } } },
    run: async (a) => {
      const p = { id: a.id };
      if (a.titulo) p.title = a.titulo;
      if (a.descripcion_html) p.descriptionHtml = a.descripcion_html;
      if (a.etiquetas) p.tags = a.etiquetas;
      if (a.estado) p.status = a.estado;
      const d = await gql(`mutation($p:ProductUpdateInput!){ productUpdate(product:$p){ product{ id title status } userErrors{ field message } } }`, { p });
      userErr(d.productUpdate.userErrors);
      if (a.estado === "ACTIVE") await publicarEnTienda(a.id);
      return d.productUpdate.product;
    },
  },

  pedidos_recientes: {
    description: "Últimos pedidos con total, estado de pago y envío.",
    inputSchema: { type: "object", properties: { limite: { type: "integer", default: 10 } } },
    run: async ({ limite = 10 }) => (await gql(`query($n:Int!){ orders(first:$n, sortKey:CREATED_AT, reverse:true){ nodes{
      name createdAt displayFinancialStatus displayFulfillmentStatus
      totalPriceSet{ shopMoney{ amount currencyCode } }
      lineItems(first:5){ nodes{ title quantity } } } } }`, { n: Math.min(limite, 50) })).orders.nodes,
  },

  resumen_ventas: {
    description: "Resumen de ventas de los últimos N días: pedidos, ingresos, ticket medio y productos más vendidos.",
    inputSchema: { type: "object", properties: { dias: { type: "integer", default: 7 } } },
    run: async ({ dias = 7 }) => {
      const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
      let cursor = null, pedidos = [], moneda = "";
      for (let i = 0; i < 10; i++) {
        const d = await gql(`query($c:String,$q:String){ orders(first:250, after:$c, query:$q){ pageInfo{ hasNextPage endCursor } nodes{
          totalPriceSet{ shopMoney{ amount currencyCode } } lineItems(first:20){ nodes{ title quantity } } } } }`,
          { c: cursor, q: `created_at:>=${desde} -status:cancelled` });
        pedidos.push(...d.orders.nodes);
        if (!d.orders.pageInfo.hasNextPage) break;
        cursor = d.orders.pageInfo.endCursor;
      }
      const top = {};
      let total = 0;
      for (const o of pedidos) {
        total += Number(o.totalPriceSet.shopMoney.amount); moneda = o.totalPriceSet.shopMoney.currencyCode;
        for (const li of o.lineItems.nodes) top[li.title] = (top[li.title] || 0) + li.quantity;
      }
      return {
        desde, pedidos: pedidos.length, ingresos: +total.toFixed(2), moneda,
        ticket_medio: pedidos.length ? +(total / pedidos.length).toFixed(2) : 0,
        top_productos: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, q]) => ({ producto: t, unidades: q })),
      };
    },
  },

  crear_descuento: {
    description: "Crea un código de descuento porcentual (ej. BIENVENIDA10).",
    inputSchema: { type: "object", required: ["codigo", "porcentaje"], properties: {
      codigo: { type: "string" }, porcentaje: { type: "number", description: "1-100" }, dias_validez: { type: "integer", default: 30 } } },
    run: async ({ codigo, porcentaje, dias_validez = 30 }) => {
      const d = await gql(`mutation($d:DiscountCodeBasicInput!){ discountCodeBasicCreate(basicCodeDiscount:$d){
        codeDiscountNode{ id } userErrors{ field message } } }`, { d: {
        title: codigo, code: codigo, startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + dias_validez * 864e5).toISOString(),
        context: { all: "ALL" }, customerGets: { value: { percentage: porcentaje / 100 }, items: { all: true } },
      } });
      userErr(d.discountCodeBasicCreate.userErrors);
      return { codigo, porcentaje, id: d.discountCodeBasicCreate.codeDiscountNode.id };
    },
  },
};



// ───────────────────────── Conexión ─────────────────────────
const tienePermiso = (lista, p) => lista.includes(p) || (p.startsWith("read_") && lista.includes("write_" + p.slice(5)));

async function revisar(c) {
  const d = await gql(`{ shop { name currencyCode myshopifyDomain } currentAppInstallation { accessScopes { handle } } }`, {}, c);
  const permisos = d.currentAppInstallation.accessScopes.map((s) => s.handle);
  return { nombre: d.shop.name, dominio: d.shop.myshopifyDomain, moneda: d.shop.currencyCode, permisos, faltan: PERMISOS.filter((p) => !tienePermiso(permisos, p)) };
}

const resumen = (r) => `Conectado a ${r.nombre} (${r.dominio}, ${r.moneda}).` + (r.faltan.length
  ? ` Faltan permisos: ${r.faltan.join(", ")}. Añádalos en dev.shopify.com → su app → Versions → nueva versión → Release, y apruébelos en la tienda.`
  : " Todos los permisos que Jarvis necesita están activos.");

/** Prueba las credenciales y, SOLO si funcionan, las guarda. */
export async function conectarShopify({ tienda, client_id, client_secret, token: tok }) {
  const c = { tienda: normalizarTienda(tienda || "mythermocupstore.myshopify.com") };
  if (tok) c.token = String(tok).trim();
  else {
    c.client_id = String(client_id || "").trim();
    c.client_secret = String(client_secret || "").trim();
    if (!c.client_id || !c.client_secret) throw new Error("Faltan el Client ID y el Secret (dev.shopify.com → su app → Settings).");
  }
  cache = { token: null, vence: 0, de: "" };
  const r = await revisar(c);
  c.tienda = normalizarTienda(r.dominio); // guarda siempre el dominio .myshopify.com real
  mkdirSync(dirname(CONF_PATH), { recursive: true });
  writeFileSync(CONF_PATH, JSON.stringify({ ...c, nombre: r.nombre, conectado: new Date().toISOString() }, null, 2));
  return resumen(r);
}

/** Estado sin secretos (para AJUSTES). Con probar=true comprueba en vivo y lista permisos. */
export async function estadoShopify(probar = false) {
  let c;
  try { c = JSON.parse(readFileSync(CONF_PATH, "utf8")); } catch { return { conectado: false, tienda: "mythermocupstore.myshopify.com" }; }
  const base = { conectado: true, tienda: c.tienda, nombre: c.nombre || "", desde: c.conectado || "", metodo: c.token ? "token" : "client_credentials", clientId: c.client_id ? "…" + c.client_id.slice(-4) : "" };
  if (!probar) return base;
  try { const r = await revisar(conf()); return { ...base, ok: true, ...r, mensaje: resumen(r) }; }
  catch (e) { return { ...base, ok: false, error: e.message }; }
}

export function desconectarShopify() {
  rmSync(CONF_PATH, { force: true });
  cache = { token: null, vence: 0, de: "" };
  return "Shopify desconectado de Jarvis. (La app sigue instalada en la tienda; puede desinstalarla en Shopify → Apps.)";
}
