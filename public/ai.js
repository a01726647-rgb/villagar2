/* Vista generada con IA (Nano Banana / Gemini) a través de un Worker que guarda la clave.
 * La app arma la petición de Gemini (foto + fotos de productos + instrucción); el Worker solo le agrega la clave. */
(function () {
  const RATIOS = ['1:1', '3:4', '4:3', '2:3', '3:2', '4:5', '5:4', '9:16', '16:9', '21:9'];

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

  function nearestRatio(w, h) {
    const r = w / h;
    const dist = (s) => { const [x, y] = s.split(':').map(Number); return Math.abs(Math.log(r / (x / y))); };
    return RATIOS.reduce((a, b) => (dist(b) < dist(a) ? b : a));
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
- Conserva exactamente el encuadre, la perspectiva, la cámara, los muebles, las personas, las ventanas, las puertas, el techo y la iluminación de la imagen 1. Cambia solo lo indicado.
- Copia fielmente el color, el veteado, el acabado y el formato de cada producto de su foto de referencia.${medidas}
- Las losetas siguen la perspectiva del piso o la pared, con juntas finas y alineadas; integra sombras y reflejos de forma realista.
- Resultado fotorrealista, sin texto, sin marcas de agua y sin marcos.`;
  }

  async function generate({ photo, items, space, dims, loadImage }) {
    const url = endpoint();
    if (!url) throw new Error('IA no configurada');
    const parts = [{ text: buildPrompt(items, space, dims) }, { inline_data: { mime_type: 'image/jpeg', data: toBase64(photo, 1536) } }];
    for (const it of items) {
      const img = it.img || await loadImage(it.product.img);
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: toBase64(img, 640, 0.85) } });
    }
    const { w, h } = sizeOf(photo);
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: nearestRatio(w, h) } },
    };
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let data = null;
    try { data = await r.json(); } catch { /* sin JSON */ }
    if (!r.ok) {
      const msg = (data && data.error && data.error.message) || `El servicio respondió ${r.status}`;
      throw new Error(msg);
    }
    const cand = data && data.candidates && data.candidates[0];
    const out = cand && cand.content && (cand.content.parts || []).find((p) => p.inlineData || p.inline_data);
    if (!out) {
      const why = (cand && cand.finishReason) || (data && data.promptFeedback && data.promptFeedback.blockReason) || 'sin imagen';
      throw new Error('La IA no devolvió imagen (' + why + ')');
    }
    const d = out.inlineData || out.inline_data;
    return `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`;
  }

  window.AI = { enabled: () => !!endpoint(), generate, buildPrompt };
})();
