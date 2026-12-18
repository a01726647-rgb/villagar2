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

  // Iluminación de techo: la lámpara existente casi nunca combina con un techo nuevo.
  // temp: casas cálida (3000 K); oficinas neutra (4000 K).
  const LIGHTS = {
    keep: { name: 'Dejar la actual', desc: 'Tus lámparas se quedan como están.' },
    quitar: { name: 'Quitar la lámpara', desc: 'Se retira y el techo queda limpio.',
      prompt: 'Retira por completo la lámpara o plafón de techo existente y su base; ese tramo del techo queda continuo con el mismo acabado que el resto, sin huecos ni marcas. La luz general del cuarto se mantiene.' },
    empotrados: { name: 'Spots LED empotrados', desc: 'Discretos, al ras del techo. Luz pareja.',
      prompt: 'Retira la lámpara o plafón de techo existente y en su lugar instala spots LED empotrados redondos y pequeños (8–9 cm de diámetro, marco delgado blanco o negro mate según el techo), al ras del techo, en una retícula alineada y simétrica con el cuarto (4 a 6 piezas según el tamaño), separados entre sí 1–1.2 m. Cada spot se ve como una luz suave {temp} sobre el piso y las paredes, sin sobreexponer.' },
    lineal: { name: 'Lámpara lineal suspendida', desc: 'Elegante sobre mesas y escritorios.',
      prompt: 'Retira la lámpara o plafón de techo existente y en su lugar instala una lámpara lineal LED suspendida, delgada (perfil de aluminio negro mate de 4–5 cm, 1.2–1.5 m de largo), colgada con dos cables finos, centrada y alineada con el eje largo de la mesa principal (o del cuarto si no hay mesa), a unos 75 cm sobre la mesa. Da luz {temp} hacia abajo, uniforme sobre la mesa, y un poco de luz suave hacia el techo.' },
    riel: { name: 'Riel magnético con spots', desc: 'Moderno y dirigible.',
      prompt: 'Retira la lámpara o plafón de techo existente y en su lugar instala un riel magnético delgado negro mate empotrado al ras del techo, recto y paralelo a la pared más larga, con 4–5 spots cilíndricos pequeños dirigidos hacia las paredes y la zona principal. Luz {temp} con círculos suaves de luz en las paredes.' },
    colgante: { name: 'Lámpara colgante de diseño', desc: 'Una pieza protagonista, cálida.',
      prompt: 'Retira la lámpara o plafón de techo existente y en su lugar instala una lámpara colgante de diseño, sencilla y elegante (pantalla de metal mate o vidrio opalino, 40–50 cm de diámetro, en un tono que combine con los acabados nuevos), centrada sobre la mesa o zona principal, colgada a la altura correcta. Luz {temp} que ilumina la mesa y se difunde suavemente.' },
    indirecta: { name: 'Luz indirecta perimetral', desc: 'Ambiente de hotel, muy acogedor.',
      prompt: 'Retira la lámpara o plafón de techo existente; en su lugar el techo queda limpio con 2–4 spots LED pequeños empotrados, y agrega una tira LED oculta en una ceja o foso de tablaroca a lo largo del perímetro del techo, que baña las paredes con un degradado suave de luz {temp}. Todo bien integrado y simétrico.' },
  };
  const REC_LIGHT = { oficina: 'lineal', bano: 'empotrados', cocina: 'empotrados', comedor: 'colgante', sala: 'indirecta', recamara: 'indirecta', otros: 'empotrados', otro: 'empotrados', exterior: 'keep' };
  function lightPrompt(light, space) {
    const L = LIGHTS[light];
    if (!L || !L.prompt) return '';
    const temp = space === 'oficina' ? 'blanca neutra (4000 K)' : 'cálida (3000 K)';
    return `- ILUMINACIÓN: ${L.prompt.replace('{temp}', temp)} La luminaria nueva se ve realmente instalada y a escala real, en la perspectiva de la cámara, integrada con el acabado del techo, elegante y proporcionada al espacio. No cambies ventanas ni otras luces.`;
  }

  /** items: [{ product, where: 'piso'|'muro'|'objeto', img }]; light: clave de LIGHTS */
  function buildPrompt(items, space, dims, light) {
    const lp = lightPrompt(light, space);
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
      if (it.where === 'muro') {
        return `- Imagen ${n} = PAREDES Y TECHO: "${p.name}"${size(p)}. Recubre TODAS las paredes visibles Y TAMBIÉN EL TECHO completo, de esquina a esquina y del piso hasta el techo, con piezas reales siguiendo el plano de cada superficie (en el techo las juntas siguen su perspectiva hacia el fondo). ${lp ? 'Rejillas' : 'Lámparas, rejillas, plafones'}, puertas, ventanas, pantallas, cuadros, apagadores y muebles quedan igual, encima del recubrimiento.`;
      }
      const how = OBJ[p.cat] || 'Colócalo una sola vez, en el lugar más lógico del baño.';
      return `- Imagen ${n} = ${(OBJ_NAME[p.cat] || 'PRODUCTO').toUpperCase()}: "${p.name}"${p.formato ? ` (medidas ${p.formato})` : ''}. ${how}`;
    });
    const objs = items.some((it) => it.where === 'objeto');
    const medidas = dims && dims.l && dims.w ? `\n- El cuarto mide aprox. ${dims.l} × ${dims.w} m${dims.h ? ` y ${dims.h} m de alto` : ''}: calcula cuántas piezas caben y dibújalas a ese tamaño real, con juntas finas y rectas.` : '';
    return `Eres un fotógrafo y visualizador profesional de remodelación de interiores.
La imagen 1 es la foto real de ${SPACE[space] || 'un espacio interior'} de un cliente. Edítala para mostrar cómo quedaría instalado con estos productos de la tienda Gilsa:
${lines.join('\n')}${lp ? '\n' + lp : ''}

Reglas (muy importante):
- Es una EDICIÓN de la imagen 1: mismo encuadre, lente y posición de cámara, sin zoom ni recorte. Todo mueble, persona${lp ? '' : ', lámpara'} y objeto queda en su lugar, tamaño y forma${lp ? ' (la lámpara de techo cambia como se indica en ILUMINACIÓN)' : ''}${objs ? ' (salvo los que se sustituyen).\n- Los productos de baño se ven realmente instalados: misma forma, color y acabado de su foto, tamaño real en proporción al cuarto, en la perspectiva de la cámara, apoyados o empotrados, con sombra de contacto, sin flotar ni verse recortados o pegados.' : '.'}
- Perspectiva: ubica las esquinas del cuarto (pared con pared, pared con piso y con techo). En el piso las juntas convergen al mismo punto de fuga que las líneas del cuarto; en cada pared siguen su plano y cambian de dirección justo en la esquina.
- Bordes limpios: el material llega exacto a cada esquina y borde, sin huecos, manchas ni bordes difusos. Zoclo recto entre pared y piso.
- Material real, no pintura: piezas individuales (losetas, tablas o paneles) con juntas finas, rectas y visibles, y una variación de tono muy ligera entre piezas, como en una instalación real; nunca una superficie lisa o borrosa. Copia el color, veteado, relieve y acabado de la foto del producto, pero úsala solo como muestra: no copies su fondo ni su luz.${medidas}
- Luz: ${lp ? 'la luz de ventanas igual que en la imagen 1; la luz artificial sale de la luminaria nueva, con una exposición general parecida a la imagen 1.' : 'las mismas fuentes, dirección, intensidad y temperatura de color de la imagen 1.'} El material nuevo es más claro cerca de ventanas y lámparas, tiene sombras suaves en esquinas y bajo los muebles, y refleja las luces del cuarto solo si su acabado es brillante.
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
  async function generate({ photo, items, space, dims, light, loadImage }) {
    const url = endpoint();
    if (!url) throw new Error('IA no configurada');
    const fd = new FormData();
    fd.append('model', (window.VILLAGAR_CONFIG || {}).aiModel || 'gpt-image-2');
    fd.append('prompt', buildPrompt(items, space, dims, light));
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
    if (!r.ok) { const err = new Error((data && data.error && data.error.message) || `El servicio respondió ${r.status}`); err.status = r.status; throw err; }
    const b64 = data && data.data && data.data[0] && data.data[0].b64_json;
    if (!b64) throw new Error('La IA no devolvió imagen');
    return 'data:image/jpeg;base64,' + b64;
  }

  window.AI = { enabled: () => !!endpoint(), generate, buildPrompt, LIGHTS, REC_LIGHT };
})();
