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
  const SPACE = { otros: 'un espacio interior', bano: 'un baño', cocina: 'una cocina', sala: 'una sala / comedor', recamara: 'una recámara', exterior: 'una terraza / exterior' };

  // Dónde y cómo va cada producto de baño (por categoría del catálogo).
  const OBJ_NAME = { lavabos: 'lavabo', sanitarios: 'sanitario', asientos: 'asiento de sanitario', 'muebles-bano': 'mueble de baño', botiquines: 'botiquín', espejos: 'espejo', 'griferia-lavabo': 'llave de lavabo', 'griferia-regadera': 'regadera', 'griferia-tina': 'grifería de tina', tinas: 'tina', 'accesorios-bano': 'accesorio de baño', complementos: 'complemento de grifería' };
  const OBJ = {
    lavabos: 'Si ya hay un lavabo, sustitúyelo por este en el mismo lugar (si es de sobreponer, va apoyado sobre la cubierta del mueble existente); si no, ponlo contra una pared, a 80–85 cm del piso.',
    sanitarios: 'Si ya hay un sanitario (WC), sustitúyelo por este en el mismo lugar; si no, ponlo en el piso, pegado a una pared.',
    asientos: 'Cambia el asiento y la tapa del sanitario existente por este.',
    'muebles-bano': 'Si ya hay un mueble o lavabo, sustitúyelo por este en el mismo lugar; si no, ponlo contra una pared, apoyado o flotado según su diseño.',
    botiquines: 'Cuélgalo en la pared sobre el lavabo (sustituye el espejo o botiquín existente si lo hay).',
    espejos: 'Cuélgalo en la pared, centrado sobre el lavabo (sustituye el espejo existente si lo hay).',
    'griferia-lavabo': 'Sustituye la llave del lavabo por esta; si no se ve un lavabo, colócala donde iría.',
    'griferia-regadera': 'Sustituye la regadera / llaves de la ducha por esta; si no se ve la ducha, ponla en la pared de la zona de ducha.',
    'griferia-tina': 'Sustituye la llave de la tina por esta.',
    tinas: 'Si hay tina, sustitúyela por esta; si no, ponla contra la pared más larga libre.',
    'accesorios-bano': 'Instálalo en la pared donde se usa normalmente (toallero junto a la ducha o lavabo, portarrollo junto al sanitario, etc.).',
    complementos: 'Instálalo donde corresponde (brazo de regadera, contra del lavabo, etc.). Si es una pieza oculta, no cambies nada más.',
  };

  /** items: [{ product, where: 'piso'|'muro'|'objeto', img }] */
  function buildPrompt(items, space, dims) {
    const size = (p) => (p.formato ? ` (formato ${p.formato.replace(/x/i, ' × ')} cm)` : p.tile ? ` (formato ${fmtTile(p.tile)} cm)` : '');
    const lines = items.map((it, i) => {
      const p = it.product;
      const n = i + 2;
      if (it.where === 'piso') {
        return `- Imagen ${n} = PISO: "${p.name}"${size(p)}. Cubre TODO el piso visible, de pared a pared y hasta debajo de muebles y sillas.`;
      }
      if (it.where === 'muro') {
        return `- Imagen ${n} = PAREDES: "${p.name}"${size(p)}. Recubre TODAS las paredes visibles, de esquina a esquina y del zoclo hasta el techo. No toques techo, puertas, ventanas, pantallas, apagadores ni muebles.`;
      }
      const how = OBJ[p.cat] || 'Colócalo una sola vez, en el lugar más lógico del baño.';
      return `- Imagen ${n} = ${(OBJ_NAME[p.cat] || 'PRODUCTO').toUpperCase()}: "${p.name}"${p.formato ? ` (medidas ${p.formato})` : ''}. ${how}`;
    });
    const objs = items.some((it) => it.where === 'objeto');
    const medidas = dims && dims.l && dims.w ? `\n- El cuarto mide aprox. ${dims.l} × ${dims.w} m${dims.h ? ` y ${dims.h} m de alto` : ''}: calcula cuántas piezas caben y dibújalas a ese tamaño real, con juntas finas y rectas.` : '';
    return `Eres un fotógrafo y visualizador profesional de remodelación de interiores.
La imagen 1 es la foto real de ${SPACE[space] || 'un espacio interior'} de un cliente. Edítala para mostrar cómo quedaría instalado con estos productos de la tienda Gilsa:
${lines.join('\n')}

Cómo hacerlo (muy importante):
- Es una EDICIÓN de la imagen 1, no una foto nueva: mismo encuadre, mismo lente y misma posición de cámara, sin zoom ni recorte. Cada mueble, silla, persona, lámpara, pantalla y objeto queda exactamente en su lugar, tamaño y forma${objs ? ' (salvo los que se sustituyen por productos de la lista).\n- Los productos de baño de la lista van integrados de forma realista: con la misma forma, color y acabado de su foto, bien apoyados o empotrados, con sombra de contacto, sin flotar y a su tamaño real.' : '.'}
- Perspectiva: primero identifica las esquinas del cuarto (donde se juntan dos paredes, y donde la pared se junta con el piso y con el techo). Las juntas de las losetas deben seguir esa geometría: en el piso convergen hacia el mismo punto de fuga que las líneas del cuarto; en cada pared siguen el plano de esa pared y cambian de dirección exactamente en la esquina.
- Esquinas limpias: el recubrimiento llega justo a cada esquina y a cada borde, sin huecos, manchas, bordes difusos ni material encimado sobre otra superficie. Conserva o agrega un zoclo recto entre pared y piso.
- Copia fielmente el color, el veteado, el relieve y el acabado de cada producto de su foto de referencia.${medidas}
- Mantén la iluminación original: las mismas luces, sombras de los muebles sobre el piso nuevo y reflejos suaves según el acabado (mate o brillante).
- Resultado fotorrealista, como una foto profesional de catálogo. Sin texto, sin marcas de agua, sin marcos.`;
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
