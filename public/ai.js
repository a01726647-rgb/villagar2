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
  const SPACE = { otros: 'un espacio interior', otro: 'un espacio interior', bano: 'un baño', cocina: 'una cocina', sala: 'una sala / estancia', comedor: 'un comedor',
    recamara: 'una recámara', exterior: 'una terraza / exterior', oficina: 'una oficina / sala de juntas' };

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
      if (it.where === 'muro' && space === 'cocina') {
        return `- Imagen ${n} = SALPICADERO DE COCINA: "${p.name}"${size(p)}. Ponlo solo en la pared entre la cubierta y las alacenas (o hasta 60 cm sobre la cubierta), como se instala en una cocina real. No toques muebles, aparatos, ventanas ni el resto de las paredes.`;
      }
      if (it.where === 'muro' && space !== 'bano') {
        // En oficinas, salas, recámaras, etc. el recubrimiento va en una pared de acento, no en todo el cuarto.
        return `- Imagen ${n} = PARED DE ACENTO: "${p.name}"${size(p)}. Recubre SOLO la pared principal (la más grande y visible de frente), de esquina a esquina y del piso al techo, como un muro decorativo. Las demás paredes se quedan como están. No toques techo, puertas, ventanas, pantallas, cuadros, apagadores ni muebles.`;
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

Reglas (muy importante):
- Es una EDICIÓN de la imagen 1: mismo encuadre, lente y posición de cámara, sin zoom ni recorte. Todo mueble, persona, lámpara y objeto queda en su lugar, tamaño y forma${objs ? ' (salvo los que se sustituyen).\n- Los productos de baño se ven realmente instalados: misma forma, color y acabado de su foto, tamaño real en proporción al cuarto, en la perspectiva de la cámara, apoyados o empotrados, con sombra de contacto, sin flotar ni verse recortados o pegados.' : '.'}
- Perspectiva: ubica las esquinas del cuarto (pared con pared, pared con piso y con techo). En el piso las juntas convergen al mismo punto de fuga que las líneas del cuarto; en cada pared siguen su plano y cambian de dirección justo en la esquina.
- Bordes limpios: el material llega exacto a cada esquina y borde, sin huecos, manchas ni bordes difusos. Zoclo recto entre pared y piso.
- Material real, no pintura: piezas individuales (losetas, tablas o paneles) con juntas finas, rectas y visibles, y una variación de tono muy ligera entre piezas, como en una instalación real; nunca una superficie lisa o borrosa. Copia el color, veteado, relieve y acabado de la foto del producto, pero úsala solo como muestra: no copies su fondo ni su luz.${medidas}
- Luz: las mismas fuentes, dirección, intensidad y temperatura de color de la imagen 1. El material nuevo es más claro cerca de ventanas y lámparas, tiene sombras suaves en esquinas y bajo los muebles, y refleja las luces del cuarto solo si su acabado es brillante.
- Debe parecer una FOTO REAL tomada con el mismo teléfono, no un render 3D: misma nitidez, grano, exposición y balance de blancos de la imagen 1. Sin colores saturados, superficies plásticas, brillo exagerado ni aspecto retocado. Lo que no se cambia queda idéntico a la imagen 1.
- Sin texto, marcas de agua ni marcos.`;
  }

  function toBlob(img, max, quality) {
    const b64 = toBase64(img, max, quality);
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/jpeg' });
  }

  /** Tamaño de salida para gpt-image-2: misma proporción que la foto, lado mayor 1024 (más barato), múltiplos de 16, entre 1:3 y 3:1. */
  function outSize(w, h) {
    let r = Math.min(3, Math.max(1 / 3, w / h));
    const W = r >= 1 ? 1024 : 1024 * r, H = r >= 1 ? 1024 / r : 1024;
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
