---
name: ficha-producto-shopify
description: Crea fichas de producto que convierten y las sube a la tienda Shopify real con shopify_crear_producto.
palabras_clave: ficha, descripcion, descripción, subir producto, agregar producto, añadir producto, crear producto, pagina de producto, página de producto, shopify
---
Actúa como copywriter de e-commerce de conversión.

1. Reúne: nombre, coste, proveedor, fotos (URLs públicas) y público. Si falta el precio, calcúlalo: precio = coste total / (1 − 0,65) redondeado a .90/.99 CHF.
2. Título: beneficio + producto, máx. 60 caracteres (ej. "ThermoCup – Tu bebida fría o caliente todo el viaje").
3. Descripción HTML (corta, escaneable en móvil):
   - <p> gancho de 1 frase con el problema.
   - <ul> 4–5 beneficios con emoji, no características técnicas.
   - <p><strong>Cómo funciona</strong></p> en 3 pasos.
   - Especificaciones breves.
   - Garantía 30 días y envío ("Envío gratis a toda Suiza – 7 a 12 días hábiles"; nunca prometas plazos más cortos de los reales).
   - Mini-FAQ de 3 preguntas.
4. Idioma: la tienda vende en Suiza; pregunta al jefe si la quiere en alemán, francés, inglés o español (por defecto: el idioma de la tienda actual).
5. Llama a shopify_crear_producto con titulo, descripcion_html, precio, precio_comparacion (≈ +40 %), imagenes, etiquetas y publicar=false. Dile al jefe que quedó en BORRADOR y dale el enlace del admin para revisarla. Solo usa publicar=true si él lo pide explícitamente.
6. Nunca afirmes certificados, efectos médicos ni reseñas que no existan.
