// JARVIS — herramientas de Shopify (Admin GraphQL). Las usan el Jarvis principal y el servidor MCP de OpenJarvis.
// Credenciales en memoria/shopify.json:
//   { "tienda": "mythermocupstore.myshopify.com", "client_id": "...", "client_secret": "..." }  ← app del Dev Dashboard (2026+)
//   o { "tienda": "...", "token": "shpat_..." }  ← app personalizada antigua
// Por seguridad, los productos nuevos se crean como BORRADOR salvo que se pida publicar.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API = "2026-10";
// Credenciales: memoria/shopify.json de la carpeta de Jarvis (nunca se sube a GitHub).
export const CONF_PATH = process.env.SHOPIFY_MCP_CONFIG || join(dirname(fileURLToPath(import.meta.url)), "..", "memoria", "shopify.json");
let cache = { token: null, vence: 0 };

function conf() {
  let c;
  try { c = JSON.parse(readFileSync(CONF_PATH, "utf8")); }
  catch { throw new Error("Shopify aún no está conectado. Dile a Jarvis: conecta mi tienda (necesita tienda, client_id y client_secret del Dev Dashboard de Shopify)."); }
  if (!c.tienda) throw new Error("Falta 'tienda' en shopify.json");
  c.tienda = c.tienda.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return c;
}

async function token(c) {
  if (c.token) return c.token;
  if (cache.token && Date.now() < cache.vence) return cache.token;
  if (!c.client_id || !c.client_secret) throw new Error("shopify.json necesita client_id y client_secret (o token).");
  const r = await fetch(`https://${c.tienda}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.client_id, client_secret: c.client_secret }),
  });
  if (!r.ok) throw new Error(`Shopify rechazó las credenciales (${r.status}): ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  cache = { token: j.access_token, vence: Date.now() + ((j.expires_in || 86400) - 300) * 1000 };
  return cache.token;
}

async function gql(query, variables = {}) {
  const c = conf();
  const r = await fetch(`https://${c.tienda}/admin/api/${API}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await token(c) },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) throw new Error(`Error de Shopify (${r.status}): ${JSON.stringify(j.errors || j).slice(0, 500)}`);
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


/** Guarda las credenciales y comprueba que funcionan. */
export async function conectarShopify({ tienda, client_id, client_secret, token: tok }) {
  const datos = { tienda: String(tienda).replace(/^https?:\/\//, "").replace(/\/.*$/, "") };
  if (!datos.tienda.includes(".")) datos.tienda += ".myshopify.com";
  if (tok) datos.token = tok; else Object.assign(datos, { client_id, client_secret });
  mkdirSync(dirname(CONF_PATH), { recursive: true });
  writeFileSync(CONF_PATH, JSON.stringify(datos, null, 2));
  cache = { token: null, vence: 0 };
  const info = await SHOPIFY_TOOLS.tienda_info.run({});
  return `Conectado a ${info.name} (${info.myshopifyDomain}, ${info.currencyCode}).`;
}
