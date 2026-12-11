/* Vista generada con IA (OpenAI GPT Image) a través de un Worker que guarda la clave.
 * La app arma la petición (foto + fotos de productos + instrucción); el Worker solo le agrega la clave. */
(function () {

  function endpoint() {
    const c = window.VILLAGAR_CONFIG || {};
    return (c.aiEndpoint || '').trim();
  }

  function sizeOf(img) {
    return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
  }

  function toBase64(img, max, quality) {
    const { w, h } = sizeOf(img);
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality || 0.88).split(',')[1];
  }


  const fmtTile = (t) => (Array.isArray(t) ? t.map((x) => String(+x)).join(' × ') : String(t));
  const SPACE = { bano: 'un baño', cocina: 'una cocina', sala: 'una sala / comedor', recamara: 'una recámara', exterior: 'una terraza / exterior' };

  /** items: [{ product, where: 'piso'|'muro'|'objeto', img }] */
  function buildPrompt(items, space, dims) {
    const lines = items.map((it, i) => {
      const p = it.product;
      const n = i + 2;
      if (it.where === 'piso') {
        return `- Imagen ${n}: "${p.name}"${p.tile ? `, loseta de ${fmtTile(p.tile)} cm` : ''}. Úsala para reemplazar TODO el piso visible.`;
      }
      if (it.where === 'muro') {
        return `- Imagen ${n}: "${p.name}"${p.tile ? `, pieza de ${fmtTile(p.tile)} cm` : ''}. Úsala para recubrir las paredes (solo las paredes: no techo, puertas, ventanas ni muebles).`;
      }
      return `- Imagen ${n}: "${p.name}". Colócalo una sola vez, en el lugar más lógico del espacio, a escala real, sustituyendo el objeto equivalente si ya existe.`;
    });
    const medidas = dims && dims.l && dims.w ? ` El espacio mide aproximadamente ${dims.l} × ${dims.w} m${dims.h ? ` y ${dims.h} m de altura` : ''}; respeta el tamaño real de las piezas y sus juntas según esas medidas.` : '';
    return `Eres un visualizador profesional de remodelación de interiores.
La imagen 1 es la foto real de ${SPACE[space] || 'un espacio'} de un cliente. Edítala para mostrar cómo quedaría con estos productos de la tienda Gilsa:
${lines.join('\n')}

Reglas:
- Es una edición, no una foto nueva: mantén EXACTAMENTE el mismo encuadre y composición (sin zoom, sin recortar, sin mover ni girar la cámara); cada objeto debe quedar en la misma posición y tamaño que en la imagen 1.
- Conserva la perspectiva, la cámara, los muebles, las personas, las ventanas, las puertas, el techo y la iluminación de la imagen 1. Cambia solo lo indicado.
- Copia fielmente el color, el veteado, el acabado y el formato de cada producto de su foto de referencia.${medidas}
- Las losetas siguen la perspectiva del piso o la pared, con juntas finas y alineadas; integra sombras y reflejos de forma realista.
- Resultado fotorrealista, sin texto, sin marcas de agua y sin marcos.`;
  }

  function toBlob(img, max, quality) {
    const b64 = toBase64(img, max, quality);
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/jpeg' });
  }

  /** Tamaño de salida para gpt-image-2: misma proporción que la foto, lado mayor 1536, múltiplos de 16, entre 1:3 y 3:1. */
  function outSize(w, h) {
    let r = Math.min(3, Math.max(1 / 3, w / h));
    const W = r >= 1 ? 1536 : 1536 * r, H = r >= 1 ? 1536 / r : 1536;
    const q = (x) => Math.max(256, Math.round(x / 16) * 16);
    return q(W) + 'x' + q(H);
  }

  // Edición con OpenAI (GPT Image): la foto del cliente va primero y luego las fotos de los productos.
  async function generate({ photo, items, space, dims, loadImage }) {
    const url = endpoint();
    if (!url) throw new Error('IA no configurada');
    const fd = new FormData();
    fd.append('model', (window.VILLAGAR_CONFIG || {}).aiModel || 'gpt-image-2');
    fd.append('prompt', buildPrompt(items, space, dims));
    fd.append('image[]', toBlob(photo, 1536), 'espacio.jpg');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const img = it.img || await loadImage(it.product.img);
      fd.append('image[]', toBlob(img, 768, 0.85), `producto-${i + 1}.jpg`);
    }
    const { w, h } = sizeOf(photo);
    fd.append('size', outSize(w, h));
    fd.append('quality', (window.VILLAGAR_CONFIG || {}).aiQuality || 'medium');
    fd.append('output_format', 'jpeg');
    const r = await fetch(url, { method: 'POST', body: fd });
    let data = null;
    try { data = await r.json(); } catch { /* sin JSON */ }
    if (!r.ok) throw new Error((data && data.error && data.error.message) || `El servicio respondió ${r.status}`);
    const b64 = data && data.data && data.data[0] && data.data[0].b64_json;
    if (!b64) throw new Error('La IA no devolvió imagen');
    return 'data:image/jpeg;base64,' + b64;
  }

  window.AI = { enabled: () => !!endpoint(), generate, buildPrompt };
})();
