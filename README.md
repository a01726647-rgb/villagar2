# Villagar · Remodela tu espacio

Web app que ayuda a las personas a remodelar un interior con productos de [Gilsa](https://www.gilsa.com/):

1. **Tu espacio**: toman una foto (o la suben de la galería), eligen qué espacio es (baño, cocina, sala, recámara, exterior) y escriben sus medidas.
2. **Elige productos**: el catálogo se divide en **Piso**, **Pared** y **Muebles y más**, filtrado según el espacio. Al elegir un producto se ve sobre su foto, **sin que el cliente tenga que hacer nada**:
   - En cuanto se sube la foto, la app la analiza en el navegador con un modelo de visión (SegFormer, ADE20K) y encuentra **el piso y cada pared**, dejando fuera muebles, tinas, ventanas, etc.
   - **Pisos y muros** se colocan solos en esas zonas, en perspectiva, con el tamaño real de la loseta y conservando la luz y sombras de la foto. Si la foto no deja ver el piso o la pared, se piden sus 4 esquinas como respaldo (también se puede "Ajustar a mano").
   - **Muebles, lavabos, sanitarios, espejos, grifería, tarjas, etc.** se recortan del fondo blanco y se colocan solos (espejos y accesorios en la pared, muebles sobre el piso); se pueden mover, escalar y voltear.
   - Al elegir otro producto de la misma categoría se reemplaza el anterior, para comparar opciones rápido.
3. **Resumen**: imagen final (descargable), lista de productos con cantidades editables y el **total en pesos**. Pisos y muros se calculan por m² (o por caja cuando el producto se vende por caja), con 10% opcional de desperdicio.

## Publicada en GitHub Pages

La app es un sitio estático (todo vive en `public/`), así que se publica con GitHub Pages:

1. En el repositorio: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Cada push a `main` publica la app con el workflow `.github/workflows/pages.yml` (también se puede correr a mano desde la pestaña **Actions**).
3. Queda en **https://a01726647-rgb.github.io/villagar2/**

## Cómo correrla en tu computadora

Requiere Node.js 18 o más reciente (no hay dependencias que instalar).

```bash
npm start
```

Abrir http://localhost:3000. Para probar desde el celular en la misma red, abrir `http://IP-de-tu-computadora:3000`. En GitHub Pages (HTTPS), el botón "Tomar foto" abre directo la cámara del celular.

## Catálogo

`public/data/catalog.json` y las fotos de `public/img/` se generan leyendo las páginas públicas de categorías de gilsa.com (516 productos en 18 categorías). Las fotos se guardan en el proyecto porque gilsa.com no permite que otros sitios lean sus imágenes desde el navegador (CORS), y la app las necesita para recortarlas y exportar la imagen final. Para actualizar productos y precios:

```bash
npm run catalogo
```

Las categorías y en qué espacios aparecen se configuran al inicio de `scripts/build_catalog.py`.

Los precios son **de referencia**: pueden cambiar por promociones o existencias, y no incluyen instalación ni envío.

## Estructura

| Archivo | Qué hace |
| --- | --- |
| `server.js` | Servidor estático mínimo para probar en local. |
| `.github/workflows/pages.yml` | Publica `public/` en GitHub Pages. |
| `public/index.html`, `styles.css` | Interfaz de los 3 pasos. |
| `public/app.js` | Lógica: catálogo, render en canvas (perspectiva con homografía, máscaras de piso/pared, recorte de fondo blanco), interacción táctil y cotización. |
| `public/segment.js` | Detección automática de piso y paredes (SegFormer-B0 con onnxruntime-web, todo en el navegador). |
| `public/vendor/` | Motor onnxruntime-web (MIT) y el modelo SegFormer. **El modelo solo permite uso no comercial**: ver `public/vendor/models/README.md`. |
| `scripts/build_catalog.py` | Genera el catálogo desde gilsa.com. |

## Siguientes pasos posibles

- Render fotorrealista con un modelo de IA de edición de imágenes (inpainting) usando la foto y el producto elegido como referencia.
- Cambiar el modelo SegFormer por uno con licencia comercial antes de usar la app en un negocio.
- Guardar proyectos y enviar la cotización por correo o WhatsApp a un asesor.

## Foto con IA generativa (Nano Banana / Gemini)

En el resumen, la app puede pedir a la IA una foto fotorrealista del espacio con los productos elegidos. Mientras llega, se ve el montaje rápido, que también se usa si la IA falla. El precio siempre lo calcula la app.

1. Publica el Worker de la carpeta [`worker/`](worker/README.md). Ahí se guarda tu clave de Gemini en secreto.
2. Pon su URL en `public/config.js` → `aiEndpoint`.
3. Para probarla en local: `GEMINI_API_KEY=tu-clave npm start`. `server.js` sirve `/api/ai` y activa la IA solo.
