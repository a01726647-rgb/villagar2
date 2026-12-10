# Villagar · Remodela tu espacio

Web app que ayuda a las personas a remodelar un interior con productos de [Gilsa](https://www.gilsa.com/):

1. **Tu espacio**: toman una foto (o la suben de la galería), eligen qué espacio es (baño, cocina, sala, recámara, exterior) y escriben sus medidas.
2. **Elige productos**: ven el catálogo de Gilsa filtrado según el espacio y, al elegir un producto, se muestra sobre su foto:
   - **Pisos y muros** se proyectan en perspectiva sobre el área marcada (se arrastran los 4 puntos para ajustarla al piso o a la pared real), con el tamaño real de la loseta y conservando la luz y sombras de la foto.
   - **Muebles, lavabos, sanitarios, espejos, grifería, tarjas, etc.** se recortan del fondo blanco y se pueden mover, escalar y voltear.
   - Al elegir otro producto de la misma categoría se reemplaza el anterior, para comparar opciones rápido.
3. **Resumen**: imagen final (descargable), lista de productos con cantidades editables y el **total en pesos**. Pisos y muros se calculan por m² (o por caja cuando el producto se vende por caja), con 10% opcional de desperdicio.

## Cómo correrla

Requiere Node.js 18 o más reciente (no hay dependencias que instalar).

```bash
npm start
```

Abrir http://localhost:3000. Para probar desde el celular en la misma red, abrir `http://IP-de-tu-computadora:3000`. Para usar la cámara del celular directamente, la app debe servirse por HTTPS (por ejemplo, desplegada en Render, Railway o Fly.io). Por HTTP normal, el botón "Tomar foto" sigue funcionando a través del selector de archivos del teléfono.

## Catálogo

`public/data/catalog.json` se genera leyendo las páginas públicas de categorías de gilsa.com (516 productos en 18 categorías). Para actualizar productos y precios:

```bash
npm run catalogo
```

Las categorías y en qué espacios aparecen se configuran al inicio de `scripts/build_catalog.py`.

Los precios son **de referencia**: pueden cambiar por promociones o existencias, y no incluyen instalación ni envío.

## Estructura

| Archivo | Qué hace |
| --- | --- |
| `server.js` | Servidor sin dependencias: sirve `public/` y hace de proxy para las imágenes de `www.gilsa.com/media` (gilsa.com no permite CORS, y sin el proxy el navegador no deja recortar ni exportar la imagen). |
| `public/index.html`, `styles.css` | Interfaz de los 3 pasos. |
| `public/app.js` | Lógica: catálogo, render en canvas (perspectiva con homografía, recorte de fondo blanco), interacción táctil y cotización. |
| `scripts/build_catalog.py` | Genera el catálogo desde gilsa.com. |

## Siguientes pasos posibles

- Render fotorrealista con un modelo de IA de edición de imágenes (inpainting) usando la foto y el producto elegido como referencia.
- Detección automática de piso y paredes en la foto para no tener que marcar los puntos.
- Guardar proyectos y enviar la cotización por correo o WhatsApp a un asesor.
