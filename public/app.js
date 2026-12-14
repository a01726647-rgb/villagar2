'use strict';
/* Villagar · Remodela tu espacio
 * Paso 1: foto + tipo de espacio + medidas.
 * Paso 2: catálogo de Gilsa; los pisos y muros se proyectan en perspectiva sobre la foto
 *         y los muebles/accesorios se colocan como recortes que se pueden mover y escalar.
 * Paso 3: imagen final + cotización.
 */

const $ = (s) => document.querySelector(s);
const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const fmtNum = (n, d = 2) => n.toLocaleString('es-MX', { maximumFractionDigits: d });

const state = {
  photo: null,          // HTMLImageElement | HTMLCanvasElement
  sample: false,
  space: null,          // 'bano' | 'otros' (lo propone la detección de la foto; el cliente lo puede cambiar)
  roomType: null,       // en "Otros espacios": oficina | sala | comedor | recamara | cocina | exterior | otro
  dims: { l: 3, w: 2.5, h: 2.4 },
  catalog: null,
  cat: null,            // categoría activa
  layers: [],           // capas en la foto
  selected: null,       // capa seleccionada
  qty: {},              // cantidades editadas en el resumen (por id de capa)
  shade: 0.45,
  mode: 'piso',         // sección del catálogo: piso | muro | objeto
  marking: null,        // {layer, kind, points, prevQuad, isNew} mientras se marcan las 4 esquinas
  marked: {},           // área marcada por tipo (piso / muro), para reutilizarla al cambiar de producto
  segP: null,           // análisis automático de la foto (promesa) → { piso: [zonas], muro: [zonas] }
  seg: null,
};
let layerSeq = 1;

/* ---------- utilidades de imágenes ---------- */
const imgCache = new Map();
// Las fotos de productos viven en public/img (mismo origen), así el canvas puede recortarlas y exportar el resultado.
function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => { imgCache.delete(url); reject(new Error('No se pudo cargar ' + url)); };
      im.src = url;
    }));
  }
  return imgCache.get(url);
}
function canRead(canvas) {
  try { canvas.getContext('2d').getImageData(0, 0, 1, 1); return true; } catch { return false; }
}

/** Recorta el borde blanco de la foto del producto (las fotos de Gilsa son sobre fondo blanco). */
function trimWhite(img, removeBg) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  if (!canRead(c)) return c;
  const { width: W, height: H } = c;
  const data = ctx.getImageData(0, 0, W, H);
  const px = data.data;
  const isWhite = (i, t = 236) => px[i] > t && px[i + 1] > t && px[i + 2] > t;

  if (removeBg) {
    // Relleno desde los bordes: solo el blanco conectado al borde se vuelve transparente.
    const seen = new Uint8Array(W * H);
    const stack = [];
    for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x); }
    for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1); }
    while (stack.length) {
      const p = stack.pop();
      if (seen[p]) continue;
      seen[p] = 1;
      if (!isWhite(p * 4, 249)) continue;
      px[p * 4 + 3] = 0;
      const x = p % W, y = (p / W) | 0;
      if (x > 0) stack.push(p - 1); if (x < W - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - W); if (y < H - 1) stack.push(p + W);
    }
    // Suavizar el borde: píxeles opacos casi blancos junto a transparentes quedan semitransparentes.
    for (let p = 0; p < W * H; p++) {
      if (px[p * 4 + 3] === 0) continue;
      const x = p % W, y = (p / W) | 0;
      const nb = (x > 0 && !px[(p - 1) * 4 + 3]) || (x < W - 1 && !px[(p + 1) * 4 + 3]) ||
                 (y > 0 && !px[(p - W) * 4 + 3]) || (y < H - 1 && !px[(p + W) * 4 + 3]);
      if (nb) px[p * 4 + 3] = 150;
    }
    ctx.putImageData(data, 0, 0);
  }
  // Caja que contiene el producto.
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const keep = removeBg ? px[i + 3] > 0 : !isWhite(i);
    if (keep) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/* ---------- catálogo ---------- */
async function loadCatalog() {
  const res = await fetch('data/catalog.json');
  state.catalog = await res.json();
  const byKey = {};
  state.catalog.categories.forEach((c) => (byKey[c.key] = c));
  state.catalog.byKey = byKey;
  // Cifra de la portada: cuántos pisos y recubrimientos hay en el catálogo (redondeado hacia abajo).
  const nSurf = state.catalog.products.filter((p) => byKey[p.cat] && byKey[p.cat].kind !== 'objeto').length;
  const stat = document.getElementById('statSurfaces');
  if (stat && nSurf >= 100) stat.textContent = '+' + (Math.floor(nSurf / 100) * 100).toLocaleString('es-MX');
  const d = new Date(state.catalog.updated + 'T12:00:00');
  $('#catalogSource').innerHTML = `Productos y precios de referencia tomados de <a href="${state.catalog.source}" target="_blank" rel="noopener">gilsa.com</a> el ${d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
}
const catOf = (p) => state.catalog.byKey[p.cat];

function spaceCategories() {
  const all = $('#allCats').checked || !state.space;
  // Productos de baño (lavabos, sanitarios, grifería…) solo en "Baño"; pisos y paredes en todos los espacios.
  const fit = state.space === 'otros' && ROOM_CATS[state.roomType];
  return state.catalog.categories.filter((c) => (c.kind !== 'objeto' || state.space === 'bano') && (all || (c.spaces.includes(state.space) && (!fit || fit.includes(c.key)))));
}
/** Qué pisos y recubrimientos se usan de verdad en cada tipo de espacio (nada de mosaico de alberca o azulejo de baño en una oficina). */
const ROOM_CATS = {
  oficina: ['piso-porcelanico', 'piso-gres', 'vinilico-spc', 'laminados', 'madera-ingenieria', 'panel-wpc', 'piedra-natural', 'muro-porcelanico', 'brick'],
  sala: ['piso-porcelanico', 'piso-gres', 'vinilico-spc', 'laminados', 'madera-ingenieria', 'panel-wpc', 'piedra-natural', 'muro-porcelanico', 'brick'],
  comedor: ['piso-porcelanico', 'piso-gres', 'vinilico-spc', 'laminados', 'madera-ingenieria', 'panel-wpc', 'piedra-natural', 'muro-porcelanico', 'brick'],
  recamara: ['laminados', 'madera-ingenieria', 'vinilico-spc', 'piso-porcelanico', 'piso-gres', 'panel-wpc', 'piedra-natural', 'brick'],
  cocina: ['piso-porcelanico', 'piso-gres', 'piso-ceramico', 'vinilico-spc', 'vinilico-pvc', 'brick', 'malla', 'muro-ceramico', 'muro-porcelanico'],
  exterior: ['pavers', 'deck', 'piso-gres', 'piso-porcelanico', 'piedra-natural', 'brick'],
  otro: ['piso-porcelanico', 'piso-gres', 'piso-ceramico', 'vinilico-spc', 'vinilico-pvc', 'laminados', 'madera-ingenieria', 'panel-wpc', 'piedra-natural', 'muro-porcelanico', 'brick'],
};
/** Lo que se le dice a la IA: el baño, o el tipo de espacio detectado. */
const roomSpace = () => (state.space === 'bano' ? 'bano' : state.roomType || 'otro');

function visibleCategories() {
  const ofMode = (cats) => cats.filter((c) => c.kind === state.mode);
  const cats = ofMode(spaceCategories());
  return cats.length ? cats : ofMode(state.catalog.categories);
}
const KIND_LABEL = { piso: 'Piso', muro: 'Pared' };
/** Con IA configurada, la vista la hace la IA: sin manchas, sin marcar esquinas. */
const aiMode = () => !!(window.AI && AI.enabled());
// La detección automática por zonas dejaba manchas en fotos reales: sin IA se marcan las 4 esquinas a mano.
const USE_AUTO_SEG = false;

function renderModes() {
  const bath = state.space === 'bano';
  if (!bath && state.mode === 'objeto') state.mode = 'piso';
  $('#modeTabs').classList.toggle('three', bath);
  document.querySelectorAll('#modeTabs button').forEach((b) => {
    if (b.dataset.mode === 'objeto') b.hidden = !bath;
    const on = b.dataset.mode === state.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}
function setMode(mode) {
  state.mode = mode;
  $('#search').value = '';
  renderModes(); renderTabs(); renderGrid();
  const existing = state.layers.find((l) => l.type === 'superficie' && l.kind === mode);
  if (existing) { state.selected = existing; renderLayers(); render(); }
  if (aiMode()) updateAIStage();
  else if (!state.marking) {
    setHint(mode === 'objeto'
      ? 'Toca un producto de baño para ponerlo en tu foto. Después lo puedes mover y cambiar de tamaño.'
      : `Toca un ${mode === 'piso' ? 'piso' : 'recubrimiento'} para verlo en tu ${mode === 'piso' ? 'piso' : 'pared'}.`);
  }
}

function renderTabs() {
  const cats = visibleCategories();
  if (!cats.find((c) => c.key === state.cat)) state.cat = cats[0]?.key;
  const tabs = $('#catTabs');
  tabs.innerHTML = '';
  cats.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = c.label;
    b.className = c.key === state.cat ? 'on' : '';
    b.onclick = () => { state.cat = c.key; $('#search').value = ''; renderTabs(); renderGrid(); };
    tabs.appendChild(b);
  });
}

function unitLabel(p) {
  const kind = catOf(p).kind;
  if (kind === 'objeto') return 'pieza';
  return p.m2PerBox ? `caja (${fmtNum(p.m2PerBox)} m²)` : 'm²';
}

/** Precio por m² de pisos y muros (si se vende por caja, se divide entre los m² de la caja). */
function pricePerM2(p) {
  if (catOf(p).kind === 'objeto') return null;
  return p.m2PerBox ? p.price / p.m2PerBox : p.price;
}
function priceHTML(p) {
  const m2 = pricePerM2(p);
  if (m2 == null) return `<div class="price">${fmt.format(p.price)} <small>/ pieza</small></div>`;
  const box = p.m2PerBox ? `<div class="box muted">${fmt.format(p.price)} la caja de ${fmtNum(p.m2PerBox)} m²</div>` : '';
  return `<div class="price">${fmt.format(m2)} <small>/ m²</small></div>${box}`;
}

/** Medidas del producto tal como las publica Gilsa (ej. "30 × 45 cm"). */
function sizeText(p) {
  const f = p.formato || (p.tile ? p.tile.join('x') : '');
  if (!f) return '';
  const t = f.replace(/\s*x\s*/gi, ' × ');
  return /[a-z]/i.test(t.replace(/×/g, '')) ? t : t + ' cm';
}

const NAME_SMALL = new Set(['de', 'del', 'la', 'el', 'para', 'con', 'sin', 'y', 'en', 'a', 'al', 'por']);
const NAME_KEEP_UP = new Set(['WPC', 'SPC', 'PVC', 'LED', 'II', 'III', 'IV', 'XL', 'CR']);
/** Nombre para mostrar: los nombres que vienen en mayúsculas del sistema de Gilsa ("208 PISO PORCELANICO 59.6X120 SANTORINI BONE MATE 1.43 M2")
 * se limpian a "Santorini Bone Mate": sin códigos, medidas ni abreviaturas. El nombre original se sigue usando para la IA. */
function niceName(p) {
  const n = String(p.name || '').replace(/\s+/g, ' ').trim();
  if (!(n === n.toUpperCase() && /[A-Z]{3}/.test(n))) return n;
  let s = ' ' + n + ' ';
  s = s.replace(/^\s*(DES\s+)?(\d{1,4}[\s-]+)?([A-Z]{0,3}-?\d{3,}[\w-]*\s+)*(\d{1,4}\s+\d{5,}\s+)?/, ' ');
  s = s.replace(/^\s*(\d{1,4}\s+)?([A-Z]{1,3}-\d+\s+)?/, ' ');
  s = s.replace(/\b(PISO|MURO)\s+(PORCELANICO|CERAMICO|DE GRES|GRES)\b/g, ' ').replace(/\bDECORADO\s+MALLA\b/g, ' ').replace(/\bPANEL WPC\b/g, ' Panel WPC ');
  s = s.replace(/\(\s*\d+(\.\d+)?\s*X\s*\d+(\.\d+)?\s*\)/g, ' ');
  s = s.replace(/\b\d+(\.\d+)?\s*X\s*\d+(\.\d+)?(\s*X\s*\d+(\.\d+)?)?\s*(NR|R|CM|MM)?\b/g, ' ');
  s = s.replace(/\b\d+(\.\d+)?\s*M2\b/g, ' ').replace(/\b\d+\s*CAJAS?\b.*$/g, ' ').replace(/\b(PZAS?|PZ|V\d+|\d+\s*MM|\d+\.\d+)\b/g, ' ');
  s = s.replace(/^\s*(DESCONTINUADO|DES)\b(\s+\d+)?/, ' ');
  const ABBR = { CR: 'CROMO', CRO: 'CROMO', LAV: 'LAVABO', MEZC: 'MEZCLADORA', MEZCL: 'MEZCLADORA', MONOM: 'MONOMANDO', MONO: 'MONOMANDO', TOA: 'TOALLERO',
    AX: 'AXOR', UNIV: 'UNIVERSAL', UNIVER: 'UNIVERSAL', UNI: 'UNIVERSAL', CEP: 'CEPILLADO', MT: 'MATE', PU: 'PULIDO', NGO: 'NEGRO', PC: 'CROMO PULIDO', LAVABADO: 'LAVABO', TERMOSTADO: 'TERMOSTATO' };
  s = s.replace(/\bC\/(?=[A-Z])/g, 'CON ').replace(/\bS\/(?=[A-Z])/g, 'SIN ').replace(/\//g, ' / ');
  s = s.replace(/\b[A-Z]+\b/g, (w) => ABBR[w] || w).replace(/ \/ /g, '/');
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return n;
  return s.split(' ').map((w, i) => {
    if (NAME_KEEP_UP.has(w)) return w;
    const lw = w.toLowerCase();
    if (i > 0 && NAME_SMALL.has(lw)) return lw;
    if (/\d/.test(w)) return w;
    return lw.charAt(0).toUpperCase() + lw.slice(1);
  }).join(' ').replace(/\bO\.novo\b/i, 'O.Novo');
}
/** Productos que Gilsa marca como descontinuados ("DES 140-…", "DESCONTINUADO …"): no se ofrecen. */
const isDiscontinued = (p) => /^\s*(DES\s+\d|DESCONTINUADO\b)/i.test(p.name || '');

/* ---------- filtros del catálogo (datos reales de los filtros de gilsa.com) ---------- */
const FILTERS = [['tipo', 'Tipo de producto'], ['material', 'Material'], ['acabado', 'Acabado'], ['estilo', 'Estilo'], ['marca', 'Marca'], ['forma', 'Forma']];
const SWATCH = {
  blanco: '#ffffff', negro: '#151515', gris: '#8a8d8f', beige: '#dcc9a6', 'café': '#6b4a2f', cromo: 'linear-gradient(135deg,#fdfdfd,#9ba1a6 55%,#e9ecee)',
  plata: 'linear-gradient(135deg,#f2f2f2,#b9bcbf)', niquel: 'linear-gradient(135deg,#ece8df,#a9a397)', oro: 'linear-gradient(135deg,#f3dc8a,#b8892b)',
  'latón': 'linear-gradient(135deg,#e6d38a,#a8913a)', bronce: 'linear-gradient(135deg,#b78a5a,#6e4a2a)', cobre: 'linear-gradient(135deg,#e0a27a,#9a5530)',
  'oro rosado': 'linear-gradient(135deg,#f1c9bd,#c2877a)', titanio: '#7d7c78', acero: 'linear-gradient(135deg,#e3e6e8,#8f969c)', antracita: '#383e42',
  azul: '#3a6ea5', verde: '#4f7b5a', morado: '#6d4c8d', rojo: '#a83a32', naranja: '#e07b39', multicolor: 'conic-gradient(#d65,#ec4,#5b7,#48c,#a5c,#d65)',
  bicolor: 'linear-gradient(90deg,#fff 50%,#222 50%)',
};
const emptyFilters = () => ({ colors: new Set(), tipo: '', material: '', acabado: '', estilo: '', marca: '', forma: '', min: '', max: '', sort: '' });
state.filters = emptyFilters();
let filterBase = '', filterOpts = '';

/** Estilo sugerido por Villagar a partir del color y material reales del producto. */
function estiloOf(p) {
  const a = p.attrs || {}, c = (a.color || '').toLowerCase(), m = (a.material || '').toLowerCase();
  if (/oro|lat[oó]n|bronce|cobre/.test(c)) return 'Lujo cálido';
  if (/negro|antracita/.test(c)) return 'Moderno oscuro';
  if (/cromo|plata|n[ií]quel|acero|titanio/.test(c)) return 'Contemporáneo';
  if (/caf[eé]|beige/.test(c) || /madera|laminado/.test(m)) return 'Natural';
  if (/blanco/.test(c)) return 'Clásico luminoso';
  if (/gris/.test(c)) return 'Minimalista';
  return c ? 'Colorido' : '';
}
const attrOf = (p, k) => (k === 'estilo' ? estiloOf(p) : (p.attrs && p.attrs[k]) || '');
const unitPrice = (p) => { const m2 = pricePerM2(p); return m2 == null ? p.price : m2; };
function activeFilters() {
  const f = state.filters;
  return f.colors.size + FILTERS.filter(([k]) => f[k]).length + (f.min !== '' ? 1 : 0) + (f.max !== '' ? 1 : 0);
}
function applyFilters(list) {
  const f = state.filters;
  let out = list.filter((p) => (!f.colors.size || f.colors.has(attrOf(p, 'color')))
    && FILTERS.every(([k]) => !f[k] || attrOf(p, k) === f[k])
    && (f.min === '' || unitPrice(p) >= +f.min) && (f.max === '' || unitPrice(p) <= +f.max));
  if (f.sort === 'asc') out = out.slice().sort((a, b) => unitPrice(a) - unitPrice(b));
  if (f.sort === 'desc') out = out.slice().sort((a, b) => unitPrice(b) - unitPrice(a));
  return out;
}
function countBy(list, k) {
  const m = new Map();
  list.forEach((p) => { const v = attrOf(p, k); if (v) m.set(v, (m.get(v) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
/** Arma el panel de filtros con los valores que existen en la lista actual (nada inventado). */
function renderFilters(list) {
  const f = state.filters, box = $('#filters');
  box.innerHTML = '';
  const colors = countBy(list, 'color');
  if (colors.length) {
    const g = document.createElement('div'); g.className = 'fgroup';
    g.innerHTML = '<span class="flabel">Color</span><div class="swatches"></div>';
    colors.forEach(([v, n]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sw' + (f.colors.has(v) ? ' on' : '');
      b.setAttribute('aria-pressed', f.colors.has(v));
      b.innerHTML = `<i style="background:${SWATCH[v.toLowerCase()] || '#ccc'}"></i><span></span><small>${n}</small>`;
      b.querySelector('span').textContent = v;
      b.onclick = () => { f.colors.has(v) ? f.colors.delete(v) : f.colors.add(v); b.classList.toggle('on'); b.setAttribute('aria-pressed', f.colors.has(v)); renderGrid(); };
      g.lastChild.appendChild(b);
    });
    box.appendChild(g);
  }
  const selects = document.createElement('div'); selects.className = 'fselects';
  FILTERS.forEach(([k, label]) => {
    const vals = countBy(list, k);
    if (!vals.length || (vals.length === 1 && !f[k])) return;
    const l = document.createElement('label'); l.className = 'fsel';
    l.innerHTML = `<span class="flabel">${label}${k === 'estilo' ? ' <small>(sugerido)</small>' : ''}</span><select><option value="">Todos</option></select>`;
    const sel = l.querySelector('select');
    vals.forEach(([v, n]) => sel.add(new Option(`${v} (${n})`, v)));
    sel.value = f[k];
    sel.onchange = () => { f[k] = sel.value; renderGrid(); };
    selects.appendChild(l);
  });
  const prices = list.map(unitPrice).filter((x) => x > 0);
  if (prices.length) {
    const lo = Math.floor(Math.min(...prices)), hi = Math.ceil(Math.max(...prices));
    const l = document.createElement('div'); l.className = 'fsel fprice';
    l.innerHTML = `<span class="flabel">Rango de precio <small>(MXN ${state.mode === 'objeto' ? 'por pieza' : 'por m²'})</small></span>
      <div class="range2"><input type="number" inputmode="numeric" min="0" placeholder="Mín. ${fmtNum(lo, 0)}" aria-label="Precio mínimo"><span>–</span><input type="number" inputmode="numeric" min="0" placeholder="Máx. ${fmtNum(hi, 0)}" aria-label="Precio máximo"></div>`;
    const [a, b] = l.querySelectorAll('input');
    a.value = f.min; b.value = f.max;
    a.oninput = () => { f.min = a.value; renderGrid(); };
    b.oninput = () => { f.max = b.value; renderGrid(); };
    selects.appendChild(l);
  }
  box.appendChild(selects);
}
function clearFilters() {
  const sort = state.filters.sort;
  state.filters = emptyFilters();
  state.filters.sort = sort;
  filterOpts = '';
  renderGrid();
}

function baseList() {
  const q = $('#search').value.trim().toLowerCase();
  const allowed = new Set((q ? spaceCategories().filter((c) => c.kind === state.mode) : visibleCategories()).map((c) => c.key));
  let list = state.catalog.products.filter((p) => allowed.has(p.cat) && !isDiscontinued(p));
  if (q) list = list.filter((p) => (p.name + ' ' + niceName(p) + ' ' + catOf(p).label + ' ' + Object.values(p.attrs || {}).join(' ')).toLowerCase().includes(q));
  else list = list.filter((p) => p.cat === state.cat);
  return list;
}

function renderGrid() {
  const q = $('#search').value.trim().toLowerCase();
  const base = baseList();
  // Al cambiar de categoría o de sección los filtros empiezan limpios; al buscar se conservan.
  const key = state.mode + '|' + (q ? '*' : state.cat);
  if (key !== filterBase) { const sort = state.filters.sort; state.filters = emptyFilters(); state.filters.sort = sort; filterBase = key; filterOpts = ''; }
  if (filterOpts !== key + '|' + q) { renderFilters(base); filterOpts = key + '|' + q; }
  const list = applyFilters(base);
  const n = activeFilters();
  $('#filterCount').textContent = n ? n : '';
  $('#clearFilters').hidden = !n;
  $('#resultCount').textContent = `${list.length} ${list.length === 1 ? 'producto' : 'productos'}${n ? ' con estos filtros' : ''}`;
  const picked = new Set(state.layers.map((l) => l.product.id));
  const grid = $('#productGrid');
  grid.innerHTML = '';
  if (!list.length) {
    grid.innerHTML = '<div class="empty muted"><p>No encontramos productos con estos filtros.</p><button type="button" class="btn tiny">Limpiar filtros</button></div>';
    grid.querySelector('button').onclick = clearFilters;
    return;
  }
  const frag = document.createDocumentFragment();
  list.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'prod' + (picked.has(p.id) ? ' picked' : '');
    b.title = p.name;
    const a = p.attrs || {};
    const tags = [a.color, a.acabado].filter(Boolean).join(' · ');
    const dot = a.color ? `<i class="dot" style="background:${SWATCH[a.color.toLowerCase()] || '#ccc'}"></i>` : '';
    b.innerHTML = `<img loading="lazy" alt="" src="${p.img}"><div class="info"><div class="pname"></div>${tags ? `<div class="ptags">${dot}<span></span></div>` : ''}${sizeText(p) ? `<div class="psize">${sizeText(p)}</div>` : ''}${priceHTML(p)}</div>`;
    b.querySelector('.pname').textContent = niceName(p);
    if (tags) b.querySelector('.ptags span').textContent = tags;
    b.onclick = () => applyProduct(p);
    frag.appendChild(b);
  });
  grid.appendChild(frag);
}

/* ---------- capas ---------- */
const canvas = $('#canvas');
const ctx = canvas.getContext('2d');

function defaultQuad(kind) {
  if (state.sample) {
    return kind === 'piso'
      ? [[0.25, 0.6], [0.75, 0.6], [1, 1], [0, 1]]
      : [[0.25, 0.16], [0.75, 0.16], [0.75, 0.6], [0.25, 0.6]];
  }
  return kind === 'piso'
    ? [[0.15, 0.7], [0.85, 0.7], [1, 1], [0, 1]]
    : [[0.15, 0.08], [0.85, 0.08], [0.85, 0.66], [0.15, 0.66]];
}

function surfaceSize(kind) {
  const { l, w, h } = state.dims;
  return kind === 'piso' ? [l, w] : [l, h];
}

async function applyProduct(p) {
  const kind = catOf(p).kind;
  setHint('Cargando ' + niceName(p) + '…');
  let img;
  try { img = await loadImage(p.img); } catch (e) { setHint('No se pudo cargar la imagen del producto.'); return; }

  if (kind === 'objeto' && aiMode()) {
    // La IA coloca el producto: uno por categoría (otro lavabo sustituye al anterior para comparar).
    let layer = state.layers.find((l) => l.type === 'objeto' && l.product.cat === p.cat);
    if (layer) layer.product = p;
    else {
      layer = { id: layerSeq++, type: 'objeto', product: p, src: img, img, x: 0.5, y: 0.62, w: defaultObjectWidth(p) };
      state.layers.push(layer);
    }
    state.selected = layer;
    sortLayers(); renderLayers(); renderGrid(); updateRunning();
    scheduleAI();
  } else if (kind === 'objeto') {
    const cut = trimWhite(img, true);
    const sel = state.selected;
    // Si hay un objeto seleccionado de la misma categoría, lo reemplazamos (para comparar opciones).
    if (sel && sel.type === 'objeto' && sel.product.cat === p.cat) {
      Object.assign(sel, { product: p, src: img, img: sel.keepBg ? trimWhite(img, false) : cut });
    } else {
      const layer = { id: layerSeq++, type: 'objeto', product: p, src: img, img: cut, x: 0.5, y: 0.62, w: defaultObjectWidth(p) };
      placeObject(layer);
      state.layers.push(layer);
      state.selected = layer;
    }
    setHint('Arrastra el producto para moverlo. Usa el control de tamaño o el punto de la esquina para escalarlo.');
  } else if (aiMode()) {
    let layer = state.layers.find((l) => l.type === 'superficie' && l.kind === kind);
    if (layer) layer.product = p;
    else {
      layer = { id: layerSeq++, type: 'superficie', kind, product: p, tile: null, quad: defaultQuad(kind), regions: null, scale: 1 };
      state.layers.push(layer);
    }
    state.selected = layer;
    sortLayers(); renderLayers(); renderGrid(); updateRunning();
    scheduleAI();
    return;
  } else {
    const tile = trimWhite(img, false);
    if (state.marking && state.marking.kind === kind) {
      // Cambió de producto mientras marca el área: solo actualizamos el producto.
      Object.assign(state.marking.layer, { product: p, tile });
      sortLayers(); render(); renderLayers(); renderGrid(); updateRunning();
      return;
    }
    // Si estaba marcando otra superficie, la dejamos con un área aproximada en vez de perderla.
    if (state.marking) finishWithSuggested();
    let layer = state.selected && state.selected.kind === kind ? state.selected : state.layers.find((l) => l.kind === kind);
    if (layer) {
      layer.product = p; layer.tile = tile;
      state.selected = layer;
      setHint(`Listo: así se ve en tu ${kind === 'piso' ? 'piso' : 'pared'}. Toca otro producto para comparar, o "Marcar de nuevo" si el área no coincide.`);
    } else {
      const known = state.marked[kind] || (state.sample ? defaultQuad(kind) : null);
      let regions = null;
      if (!known && state.segP) {
        setHint(`Buscando ${kind === 'piso' ? 'el piso' : 'las paredes'} en tu foto…`);
        const seg = await state.segP;
        regions = seg && seg[kind] && seg[kind].length ? seg[kind] : null;
      }
      // Mientras esperábamos, pudo haberse creado la capa (doble toque).
      layer = state.layers.find((l) => l.type === 'superficie' && l.kind === kind);
      if (layer) {
        Object.assign(layer, { product: p, tile });
      } else {
        layer = { id: layerSeq++, type: 'superficie', kind, product: p, tile, quad: known ? known.map((q) => q.slice()) : defaultQuad(kind), regions, scale: 1 };
        state.layers.push(layer);
      }
      state.selected = layer;
      const where = kind === 'piso' ? 'tu piso' : 'tus paredes';
      if (regions) setHint(`Listo: lo pusimos en ${where} automáticamente. Toca otros productos para comparar.`);
      else if (known || layer.regions) setHint(`Listo: así se ve en ${where}. Toca otro producto para comparar.`);
      else {
        startMarking(layer, true);
        if (state.segP) setHint(`No logramos encontrar ${kind === 'piso' ? 'el piso' : 'la pared'} en tu foto. Toca sus 4 esquinas para colocarlo.`);
      }
    }
  }
  sortLayers();
  render(); renderLayers(); renderGrid(); updateRunning();
  if (window.innerWidth < 900) canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------- marcar el piso o la pared en la foto ---------- */
function startMarking(layer, isNew = false) {
  state.marking = { layer, kind: layer.kind, points: [], prevQuad: layer.quad.map((q) => q.slice()), prevRegions: layer.regions || null, isNew };
  state.selected = layer;
  updateMarkingUI();
  render(); renderLayers();
  canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function updateMarkingUI() {
  const m = state.marking;
  const bar = $('#markBar');
  bar.hidden = !m;
  canvas.classList.toggle('marking', !!m);
  if (!m) return;
  const what = m.kind === 'piso' ? 'tu piso' : 'la pared';
  const n = m.points.length;
  $('#markText').innerHTML = `<b>Toca las 4 esquinas de ${what}</b> en la foto (en cualquier orden). <span class="count">${n} de 4</span>`;
  $('#markUndo').disabled = !n;
  setHint(m.kind === 'piso'
    ? 'Marca donde el piso toca las paredes o los muebles. Si algo tapa una esquina, márcala donde estaría.'
    : 'Marca las esquinas de la parte de la pared que quieres cubrir (por ejemplo, de techo a piso).');
}
/** Ordena 4 puntos como sup-izq, sup-der, inf-der, inf-izq (para mapear la loseta en perspectiva). */
function orderQuad(pts) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  const sorted = pts.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let start = 0;
  sorted.forEach((p, i) => { if (p[0] + p[1] < sorted[start][0] + sorted[start][1]) start = i; });
  return sorted.slice(start).concat(sorted.slice(0, start));
}
function addMarkPoint(pt) {
  const m = state.marking;
  m.points.push(pt);
  if (m.points.length === 4) {
    const quad = orderQuad(m.points);
    Object.assign(m.layer, { quad, regions: null });
    state.marked[m.kind] = quad.map((q) => q.slice());
    state.marking = null;
    updateMarkingUI();
    setHint(`¡Listo! Así se ve en tu ${m.kind === 'piso' ? 'piso' : 'pared'}. Toca otros productos para comparar; puedes ajustar las esquinas arrastrando los puntos.`);
    renderLayers(); updateRunning();
  } else updateMarkingUI();
  render();
}
function finishWithSuggested() {
  const m = state.marking;
  if (!m) return;
  if (m.isNew) Object.assign(m.layer, { quad: defaultQuad(m.kind), regions: null });
  else Object.assign(m.layer, { quad: m.prevQuad, regions: m.prevRegions });
  state.marking = null;
  updateMarkingUI();
  setHint('Usamos un área aproximada. Arrastra los 4 puntos para ajustarla a tu foto.');
  render(); renderLayers(); updateRunning();
}
function cancelMarking() {
  const m = state.marking;
  if (!m) return;
  state.marking = null;
  if (m.isNew) { removeLayer(m.layer); } else { Object.assign(m.layer, { quad: m.prevQuad, regions: m.prevRegions }); render(); renderLayers(); }
  updateMarkingUI();
}

/** Coloca un producto nuevo donde tendría sentido: espejos y accesorios en la pared, muebles sobre el piso. */
function placeObject(layer) {
  const seg = state.seg;
  if (!seg || !canvas.width) return;
  const onWall = ['espejos', 'accesorios-bano', 'griferia-regadera', 'paneles-acusticos'].includes(layer.product.cat);
  const others = state.layers.filter((l) => l.type === 'objeto').length;
  const hN = layer.w * canvas.width * (layer.img.height / layer.img.width) / canvas.height;
  const wall = seg.muro[0], floor = seg.piso[0];
  if (onWall && wall) {
    const q = wall.quad, top = (q[0][1] + q[1][1]) / 2, bottom = (q[2][1] + q[3][1]) / 2;
    layer.x = Math.min(0.85, Math.max(0.15, (q[0][0] + q[1][0]) / 2 + (others % 3 - 1) * 0.18));
    layer.y = Math.max(hN / 2, Math.max(0, top) + (Math.min(1, bottom) - Math.max(0, top)) * 0.32);
  } else if (floor) {
    const q = floor.quad, far = Math.max(0, q[0][1]);
    const base = far + (1 - far) * 0.22; // apoyado un poco delante de la pared del fondo
    layer.x = Math.min(0.85, Math.max(0.15, 0.5 + (others % 3 - 1) * 0.25));
    layer.y = Math.min(1 - hN / 2, base - hN / 2);
  }
}

function defaultObjectWidth(p) {
  return ({ 'muebles-bano': 0.3, sanitarios: 0.2, lavabos: 0.22, espejos: 0.22, tarjas: 0.28, 'paneles-acusticos': 0.1,
    'griferia-lavabo': 0.08, 'griferia-cocina': 0.1, 'griferia-regadera': 0.12, 'accesorios-bano': 0.08 })[p.cat] || 0.2;
}

function sortLayers() {
  const order = (l) => (l.type === 'objeto' ? 2 : l.kind === 'muro' ? 1 : 0);
  state.layers.sort((a, b) => order(a) - order(b));
}

function removeLayer(layer) {
  if (aiMode()) setTimeout(scheduleAI, 0);
  if (state.marking && state.marking.layer === layer) { state.marking = null; updateMarkingUI(); }
  state.layers = state.layers.filter((l) => l !== layer);
  if (state.selected === layer) state.selected = null;
  delete state.qty[layer.id];
  render(); renderLayers(); renderGrid(); updateRunning();
}

function duplicateSurface(layer) {
  const copy = { ...layer, id: layerSeq++, quad: layer.quad.map(([x, y]) => [Math.min(1, x + 0.05), y]), regions: null, _tex: null };
  state.layers.push(copy); sortLayers();
  startMarking(copy, true);
  updateRunning();
}

function renderLayers() {
  const box = $('#layers');
  box.innerHTML = '';
  state.layers.slice().reverse().forEach((l) => {
    const row = document.createElement('div');
    row.className = 'layer' + (l === state.selected ? ' sel' : '');
    const what = l.type === 'objeto' ? catOf(l.product).label : KIND_LABEL[l.kind];
    row.innerHTML = `<img alt="" src="${l.product.img}"><div class="name"></div><div class="actions"></div>`;
    row.querySelector('.name').innerHTML = `<small>${what}${sizeText(l.product) ? ' · ' + sizeText(l.product) : ''}</small>`;
    row.querySelector('.name').prepend(document.createTextNode(niceName(l.product)));
    const actions = row.querySelector('.actions');
    if (aiMode()) {
      // la IA coloca el producto: no hay nada que ajustar a mano
    } else if (l.type === 'objeto') {
      const r = document.createElement('input');
      r.type = 'range'; r.min = 3; r.max = 80; r.value = Math.round(l.w * 100); r.title = 'Tamaño';
      r.oninput = () => { l.w = r.value / 100; render(); };
      r.onclick = (e) => e.stopPropagation();
      actions.appendChild(r);
      actions.appendChild(button('↔', 'Voltear', () => { l.flip = !l.flip; render(); }));
      actions.appendChild(button(l.keepBg ? 'Quitar fondo' : 'Con fondo', 'Si el recorte se ve mal (piezas blancas), muestra la foto con su fondo blanco',
        () => { l.keepBg = !l.keepBg; l.img = trimWhite(l.src, !l.keepBg); render(); renderLayers(); }));
    } else {
      const r = document.createElement('input');
      r.type = 'range'; r.min = 40; r.max = 250; r.value = Math.round((l.scale || 1) * 100);
      r.title = 'Tamaño de la loseta en la foto';
      r.oninput = () => { l.scale = r.value / 100; render(); };
      r.onclick = (e) => e.stopPropagation();
      const lab = document.createElement('label');
      lab.className = 'scale'; lab.textContent = 'Loseta';
      lab.appendChild(r);
      actions.appendChild(lab);
      actions.appendChild(button(l.regions ? 'Ajustar a mano' : 'Marcar de nuevo', 'Tocar las 4 esquinas en la foto', () => startMarking(l)));
      actions.appendChild(button(l.kind === 'muro' ? '+ Otra pared' : '+ Otra zona', 'Usar el mismo producto en otra zona de la foto', () => duplicateSurface(l)));
    }
    actions.appendChild(button('Quitar', 'Quitar de la foto', () => removeLayer(l)));
    row.onclick = () => { state.selected = l; renderLayers(); render(); };
    box.appendChild(row);
  });
}
function button(text, title, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn tiny'; b.textContent = text; b.title = title;
  b.onclick = (e) => { e.stopPropagation(); fn(); };
  return b;
}
function setHint(t) { $('#hint').textContent = t; }

/* ---------- render ---------- */
function setupCanvas() {
  const src = state.photo;
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  const scale = Math.min(1, 1600 / Math.max(w, h));
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  // Capa de sombreado: la foto en escala de grises, para conservar luz y sombras sobre el material nuevo.
  const g = document.createElement('canvas');
  g.width = canvas.width; g.height = canvas.height;
  const gx = g.getContext('2d');
  gx.filter = 'grayscale(1) contrast(1.1)';
  gx.drawImage(src, 0, 0, g.width, g.height);
  state.shadeLayer = g;
}

function render(opts = {}) {
  if (!state.photo) return;
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (aiMode()) {
    const ai = state.ai;
    const img = ai && ai.status === 'ok' && ai.key === aiKey() && ai.img;
    ctx.drawImage((!opts.original && img) || state.photo, 0, 0, W, H);
    if (!opts.original) updateMini();
    return;
  }
  ctx.drawImage(state.photo, 0, 0, W, H);
  const m = state.marking;
  for (const l of state.layers) {
    if (m && m.layer === l) continue; // se dibuja cuando termine de marcar
    if (l.type === 'superficie') drawSurface(l);
    else drawObject(l);
  }
  if (m) drawMarking(m);
  else if (!opts.clean && state.selected) drawSelection(state.selected);
  if (!opts.clean) updateMini();
}

function drawMarking(m) {
  const W = canvas.width, H = canvas.height, hs = handleSize();
  const pts = m.points.map(([x, y]) => [x * W, y * H]);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, W, H);
  if (pts.length > 1) {
    ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (pts.length >= 3) { ctx.closePath(); ctx.fillStyle = 'rgba(45,212,191,0.25)'; ctx.fill(); }
    ctx.lineWidth = hs / 3; ctx.strokeStyle = '#2dd4bf'; ctx.setLineDash([hs, hs / 1.5]); ctx.stroke(); ctx.setLineDash([]);
  }
  pts.forEach(([x, y], i) => {
    dot(x, y, hs * 1.1);
    ctx.fillStyle = '#0f766e'; ctx.font = `bold ${hs * 1.2}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), x, y + 1);
  });
  ctx.restore();
}

function buildTexture(layer, widthFrac = 1) {
  const [mw0, mh0] = surfaceSize(layer.kind);
  const k = 1 / (layer.scale || 1); // escala > 1 = losetas más grandes en la foto
  const mw = Math.max(0.3, mw0 * widthFrac) * k, mh = mh0 * k;
  const fallback = layer.kind === 'piso' ? [60, 60] : [30, 60];
  let [ta, tb] = layer.product.tile || fallback;
  // Orientación: el lado largo de la loseta a lo largo del ancho de la superficie (formato horizontal).
  let tw = Math.max(ta, tb), th = Math.min(ta, tb);
  const tileImg = layer.tile;
  const imgLandscape = tileImg.width >= tileImg.height;
  const pxPerCm = Math.min(2048 / (mw * 100), 2048 / (mh * 100), 6);
  const T = document.createElement('canvas');
  T.width = Math.max(64, Math.round(mw * 100 * pxPerCm));
  T.height = Math.max(64, Math.round(mh * 100 * pxPerCm));
  const t = T.getContext('2d');
  t.fillStyle = '#d9d6d0'; // color de la junta
  t.fillRect(0, 0, T.width, T.height);
  const sw = tw * pxPerCm, sh = th * pxPerCm;
  const gap = Math.max(1, Math.round(0.25 * pxPerCm));
  const piece = document.createElement('canvas');
  piece.width = Math.max(1, Math.round(sw)); piece.height = Math.max(1, Math.round(sh));
  const pc = piece.getContext('2d');
  if (imgLandscape) pc.drawImage(tileImg, 0, 0, piece.width, piece.height);
  else { pc.translate(piece.width, 0); pc.rotate(Math.PI / 2); pc.drawImage(tileImg, 0, 0, piece.height, piece.width); }
  // Colocación cuatrapeada (50%) para formatos alargados, como se instalan normalmente.
  const offset = tw / th >= 2 ? sw / 2 : 0;
  for (let row = 0, y = 0; y < T.height; row++, y += sh) {
    const shift = row % 2 ? -offset : 0;
    for (let x = shift; x < T.width; x += sw) {
      t.drawImage(piece, x + gap / 2, y + gap / 2, sw - gap, sh - gap);
    }
  }
  return T;
}

// Homografía del cuadrado unitario a un cuadrilátero (para perspectiva).
function homography(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
}

function drawTriangle(g, img, s0, s1, s2, d0, d1, d2) {
  const ctx = g;
  // Expandir ligeramente el triángulo destino para evitar costuras.
  const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3;
  const grow = (p) => { const vx = p[0] - cx, vy = p[1] - cy, len = Math.hypot(vx, vy) || 1; return [p[0] + vx / len * 0.7, p[1] + vy / len * 0.7]; };
  const [e0, e1, e2] = [grow(d0), grow(d1), grow(d2)];
  ctx.save();
  ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.lineTo(e2[0], e2[1]); ctx.closePath(); ctx.clip();
  const den = s0[0] * (s2[1] - s1[1]) - s1[0] * s2[1] + s2[0] * s1[1] + (s1[0] - s2[0]) * s0[1];
  if (Math.abs(den) < 1e-9) { ctx.restore(); return; }
  const m11 = -(s0[1] * (d2[0] - d1[0]) - s1[1] * d2[0] + s2[1] * d1[0] + (s1[1] - s2[1]) * d0[0]) / den;
  const m12 = (s1[1] * d2[1] + s0[1] * (d1[1] - d2[1]) - s2[1] * d1[1] + (s2[1] - s1[1]) * d0[1]) / den;
  const m21 = (s0[0] * (d2[0] - d1[0]) - s1[0] * d2[0] + s2[0] * d1[0] + (s1[0] - s2[0]) * d0[0]) / den;
  const m22 = -(s1[0] * d2[1] + s0[0] * (d1[1] - d2[1]) - s2[0] * d1[1] + (s2[0] - s1[0]) * d0[1]) / den;
  const dx = (s0[0] * (s2[1] * d1[0] - s1[1] * d2[0]) + s0[1] * (s1[0] * d2[0] - s2[0] * d1[0]) + (s2[0] * s1[1] - s1[0] * s2[1]) * d0[0]) / den;
  const dy = (s0[0] * (s2[1] * d1[1] - s1[1] * d2[1]) + s0[1] * (s1[0] * d2[1] - s2[0] * d1[1]) + (s2[0] * s1[1] - s1[0] * s2[1]) * d0[1]) / den;
  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function surfaceRegions(l) {
  return l.regions || [{ quad: l.quad, mask: null, widthFrac: 1 }];
}
let offscreen = null;
function drawSurface(l) {
  const W = canvas.width, H = canvas.height;
  l._tex = l._tex || [];
  surfaceRegions(l).forEach((r, i) => {
    const { l: dl, w: dw, h: dh } = state.dims;
    const key = [l.product.id, l.scale || 1, dl, dw, dh, r.widthFrac].join('|');
    if (!l._tex[i] || l._tex[i].key !== key) l._tex[i] = { key, tex: buildTexture(l, r.widthFrac) };
    if (!r.mask) { paintRegion(ctx, l._tex[i].tex, r.quad, true); return; }
    // Zona detectada: se pinta aparte y se recorta con su máscara (los muebles quedan intactos).
    if (!offscreen) offscreen = document.createElement('canvas');
    if (offscreen.width !== W || offscreen.height !== H) { offscreen.width = W; offscreen.height = H; }
    const g = offscreen.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    paintRegion(g, l._tex[i].tex, r.quad, false);
    shadeOffscreen(g);
    g.globalCompositeOperation = 'destination-in';
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    // La máscara viene de una rejilla de 128×128: se difumina para que la orilla no se vea escalonada.
    g.filter = `blur(${Math.max(1, W / 260).toFixed(1)}px)`;
    g.drawImage(r.mask, 0, 0, W, H);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(offscreen, 0, 0);
  });
}

function paintRegion(g, T, quadN, clipToQuad) {
  const W = canvas.width, H = canvas.height;
  const q = quadN.map(([x, y]) => [x * W, y * H]);
  const map = homography(q);
  const N = 14;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
    const s00 = [u0 * T.width, v0 * T.height], s10 = [u1 * T.width, v0 * T.height];
    const s01 = [u0 * T.width, v1 * T.height], s11 = [u1 * T.width, v1 * T.height];
    const d00 = map(u0, v0), d10 = map(u1, v0), d01 = map(u0, v1), d11 = map(u1, v1);
    drawTriangle(g, T, s00, s10, s11, d00, d10, d11);
    drawTriangle(g, T, s00, s11, s01, d00, d11, d01);
  }
  // Conservar iluminación de la foto original (en el lienzo aparte se hace en shadeOffscreen).
  if (clipToQuad && state.shade > 0 && state.shadeLayer) {
    g.save();
    g.beginPath(); q.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
    shadeBlend(g, state.shadeLayer);
    g.restore();
  }
}
function shadeBlend(g, shade) {
  const W = canvas.width, H = canvas.height;
  g.globalCompositeOperation = 'soft-light';
  g.globalAlpha = state.shade;
  g.drawImage(shade, 0, 0, W, H);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = state.shade * 0.35;
  g.drawImage(shade, 0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}
/** Sombreado en el lienzo aparte: solo donde ya hay loseta (fuera de ella no debe pintar nada). */
let shadeTmp = null;
function shadeOffscreen(g) {
  if (!(state.shade > 0 && state.shadeLayer)) return;
  const W = canvas.width, H = canvas.height;
  if (!shadeTmp) shadeTmp = document.createElement('canvas');
  if (shadeTmp.width !== W || shadeTmp.height !== H) { shadeTmp.width = W; shadeTmp.height = H; }
  const t = shadeTmp.getContext('2d');
  t.globalCompositeOperation = 'source-over';
  t.clearRect(0, 0, W, H);
  t.drawImage(state.shadeLayer, 0, 0, W, H);
  t.globalCompositeOperation = 'destination-in';
  t.drawImage(g.canvas, 0, 0);
  t.globalCompositeOperation = 'source-over';
  shadeBlend(g, shadeTmp);
}

function objectRect(l) {
  const W = canvas.width, H = canvas.height;
  const w = l.w * W, h = w * (l.img.height / l.img.width);
  return { x: l.x * W - w / 2, y: l.y * H - h / 2, w, h };
}

function drawObject(l) {
  const r = objectRect(l);
  ctx.save();
  // Sombra de contacto suave.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.filter = 'blur(' + Math.max(2, r.w * 0.04) + 'px)';
  ctx.beginPath(); ctx.ellipse(r.x + r.w / 2, r.y + r.h, r.w * 0.45, Math.max(3, r.h * 0.04), 0, 0, Math.PI * 2); ctx.fill();
  ctx.filter = 'none';
  if (l.flip) { ctx.translate(r.x + r.w, r.y); ctx.scale(-1, 1); ctx.drawImage(l.img, 0, 0, r.w, r.h); }
  else ctx.drawImage(l.img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

function handleSize() { return canvas.width / (canvas.getBoundingClientRect().width || canvas.width) * 11; }

function drawSelection(l) {
  const W = canvas.width, H = canvas.height, hs = handleSize();
  ctx.save();
  ctx.lineWidth = hs / 4;
  ctx.strokeStyle = '#2dd4bf';
  ctx.setLineDash([hs, hs / 1.5]);
  if (l.type === 'superficie' && l.regions) {
    ctx.restore();
    return;
  }
  if (l.type === 'superficie') {
    ctx.beginPath(); l.quad.forEach(([x, y], k) => (k ? ctx.lineTo(x * W, y * H) : ctx.moveTo(x * W, y * H))); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
    l.quad.forEach(([x, y]) => dot(x * W, y * H, hs));
  } else {
    const r = objectRect(l);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([]);
    dot(r.x + r.w, r.y + r.h, hs);
  }
  ctx.restore();
}
function dot(x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = r / 3; ctx.strokeStyle = '#0f766e'; ctx.stroke();
}

/* ---------- interacción con el lienzo ---------- */
function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
}
function inPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function hitSurface(l, x, y) {
  if (!l.regions) return inPoly([x, y], l.quad);
  return l.regions.some((r) => {
    if (!r.alpha) r.alpha = r.mask.getContext('2d').getImageData(0, 0, r.mask.width, r.mask.height).data;
    const mx = Math.min(r.mask.width - 1, Math.max(0, Math.floor(x * r.mask.width)));
    const my = Math.min(r.mask.height - 1, Math.max(0, Math.floor(y * r.mask.height)));
    return r.alpha[(my * r.mask.width + mx) * 4 + 3] > 0;
  });
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!state.photo || aiMode()) return;
  const p = toCanvas(e), W = canvas.width, H = canvas.height, tol = handleSize() * 1.8;
  if (state.marking) {
    e.preventDefault();
    addMarkPoint([Math.max(0, Math.min(1, p[0] / W)), Math.max(0, Math.min(1, p[1] / H))]);
    return;
  }
  const sel = state.selected;
  // 1) Puntos de la capa seleccionada.
  if (sel && sel.type === 'superficie' && !sel.regions) {
    const k = sel.quad.findIndex(([x, y]) => Math.hypot(x * W - p[0], y * H - p[1]) < tol);
    if (k >= 0) drag = { mode: 'corner', layer: sel, k };
  } else if (sel && sel.type === 'objeto') {
    const r = objectRect(sel);
    if (Math.hypot(r.x + r.w - p[0], r.y + r.h - p[1]) < tol) drag = { mode: 'scale', layer: sel, cx: r.x + r.w / 2 };
  }
  // 2) Objetos (de arriba hacia abajo), luego superficies.
  if (!drag) {
    for (const l of state.layers.slice().reverse()) {
      if (l.type === 'objeto') {
        const r = objectRect(l);
        if (p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h) { drag = { mode: 'move', layer: l, ox: p[0] - l.x * W, oy: p[1] - l.y * H }; break; }
      } else if (hitSurface(l, p[0] / W, p[1] / H)) {
        drag = { mode: 'none', layer: l }; break;
      }
    }
  }
  if (drag) {
    if (state.selected !== drag.layer) { state.selected = drag.layer; renderLayers(); }
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  } else if (state.selected) { state.selected = null; renderLayers(); }
  render();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = toCanvas(e), W = canvas.width, H = canvas.height;
  const clamp = (v) => Math.max(-0.2, Math.min(1.2, v));
  if (drag.mode === 'corner') {
    drag.layer.quad[drag.k] = [clamp(p[0] / W), clamp(p[1] / H)];
    state.marked[drag.layer.kind] = drag.layer.quad.map((q) => q.slice());
  }
  else if (drag.mode === 'move') { drag.layer.x = (p[0] - drag.ox) / W; drag.layer.y = (p[1] - drag.oy) / H; }
  else if (drag.mode === 'scale') { drag.layer.w = Math.max(0.03, Math.min(1.2, 2 * Math.abs(p[0] - drag.cx) / W)); }
  else return;
  render();
});
const endDrag = () => {
  if (drag && drag.mode === 'scale') renderLayers();
  drag = null; canvas.style.cursor = 'grab';
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

/* ---------- cotización ---------- */
function defaultQty(l) {
  if (l.type === 'objeto') return 1;
  const sameKind = state.layers.filter((x) => x.type === 'superficie' && x.kind === l.kind);
  const [a, b] = surfaceSize(l.kind);
  const area = a * b;
  // Si hay varias zonas del mismo tipo, por omisión se reparte el área de la pared/piso por zona.
  return l.kind === 'piso' ? area / sameKind.length : area;
}

/** Costo aproximado de instalación por m² (pisos y paredes) o por pieza (productos de baño), desde config.js. */
function installRate(p, l) {
  const c = (window.VILLAGAR_CONFIG || {}).install;
  if (!c) return 0;
  if (l.type === 'objeto') return (c.pieza || {})[p.cat] ?? c.piezaDefault ?? 0;
  if ((c.m2 || {})[p.cat] != null) return c.m2[p.cat];
  if (l.kind === 'muro') return c.muro || 0;
  const big = p.tile && Math.max(...p.tile.map(Number)) >= 60;
  return (big ? c.pisoGranFormato : c.piso) || 0;
}
const wantInstall = () => !!($('#installChk') && $('#installChk').checked && (window.VILLAGAR_CONFIG || {}).install);

function lines() {
  const waste = $('#wasteChk').checked ? 1.1 : 1;
  return state.layers.map((l) => {
    const p = l.product;
    const qty = state.qty[l.id] ?? +defaultQty(l).toFixed(2);
    let units, unitPrice = p.price, unitText, subtotal;
    if (l.type === 'objeto') {
      units = qty; unitText = qty === 1 ? 'pieza' : 'piezas';
      subtotal = qty * p.price;
    } else if (p.m2PerBox) {
      units = Math.ceil(qty * waste / p.m2PerBox);
      unitText = `cajas de ${fmtNum(p.m2PerBox)} m²`;
      subtotal = units * p.price;
    } else {
      units = qty * waste; unitText = 'm²';
      subtotal = units * p.price;
    }
    const rate = installRate(p, l);
    const install = (l.type === 'objeto' ? units : qty) * rate;
    return { l, p, qty, units, unitPrice, unitText, subtotal, rate, install };
  });
}
/** Total de materiales e instalación (si está activada) de una lista de líneas. */
function totals(ls) {
  const materials = ls.reduce((s, x) => s + x.subtotal, 0);
  const install = wantInstall() ? ls.reduce((s, x) => s + x.install, 0) : 0;
  return { materials, install, total: materials + install };
}

function updateRunning() {
  const ls = lines();
  const total = totals(ls).materials;
  $('#runningTotal').textContent = ls.length ? `${ls.length} producto${ls.length > 1 ? 's' : ''} · ${fmt.format(total)}` : 'Aún no eliges productos';
}

function renderSummary() {
  render({ clean: true, original: true });
  let url = '';
  try { url = canvas.toDataURL('image/jpeg', 0.9); } catch { url = ''; }
  render();
  state.montage = url;
  startAI();
  showFinal();

  const spaceName = { otros: 'Otro espacio', bano: 'Baño', cocina: 'Cocina', sala: 'Sala / comedor', recamara: 'Recámara', exterior: 'Terraza / exterior' }[state.space] || '';
  const { l, w, h } = state.dims;
  $('#summaryMeta').textContent = `${spaceName} · ${fmtNum(l)} × ${fmtNum(w)} m, altura ${fmtNum(h)} m · piso ${fmtNum(l * w)} m²`;

  const tbody = $('#summaryTable tbody');
  tbody.innerHTML = '';
  const ls = lines();
  if (!ls.length) tbody.innerHTML = '<tr><td colspan="4" class="muted">No has elegido productos todavía.</td></tr>';
  ls.forEach((x) => {
    const tr = document.createElement('tr');
    const isSurf = x.l.type === 'superficie';
    const label = isSurf ? KIND_LABEL[x.l.kind] : catOf(x.p).label;
    tr.innerHTML = `
      <td><div class="pcell"><img alt="" src="${x.p.img}"><div><a target="_blank" rel="noopener"></a><small>${label}${sizeText(x.p) ? ' · ' + sizeText(x.p) : ''} · SKU ${x.p.sku}</small></div></div></td>
      <td><input type="number" min="0" step="${isSurf ? 0.1 : 1}" value="${x.qty}"> ${isSurf ? 'm²' : ''}
          ${isSurf ? `<br><small class="muted">${x.p.m2PerBox ? x.units + ' ' + x.unitText : fmtNum(x.units) + ' m² a comprar'}</small>` : ''}</td>
      <td>${isSurf ? `${fmt.format(pricePerM2(x.p))}<br><small class="muted">/ m²${x.p.m2PerBox ? ` · ${fmt.format(x.unitPrice)} la caja` : ''}</small>` : `${fmt.format(x.unitPrice)}<br><small class="muted">/ ${unitLabel(x.p)}</small>`}</td>
      <td>${fmt.format(x.subtotal)}</td>`;
    const a = tr.querySelector('a'); a.href = x.p.url; a.textContent = niceName(x.p); a.title = x.p.name;
    const inp = tr.querySelector('input');
    inp.onchange = () => { state.qty[x.l.id] = Math.max(0, parseFloat(inp.value) || 0); renderSummaryTableOnly(); };
    tbody.appendChild(tr);
  });
  const t = totals(ls);
  if (t.install > 0) {
    const tr = document.createElement('tr');
    tr.className = 'install-row';
    const parts = ls.filter((x) => x.install > 0).map((x) => x.l.type === 'objeto'
      ? `${catOf(x.p).label}: ${x.units} × ${fmt.format(x.rate)}`
      : `${KIND_LABEL[x.l.kind]}: ${fmtNum(x.qty)} m² × ${fmt.format(x.rate)}`);
    tr.innerHTML = `<td colspan="3"><b>Instalación aproximada</b> <small class="muted">(mano de obra)</small><br><small class="muted"></small></td><td>${fmt.format(t.install)}</td>`;
    tr.querySelector('small:last-child').textContent = parts.join(' · ');
    tbody.appendChild(tr);
  }
  $('#grandTotal').textContent = fmt.format(t.total);
  updateWhatsApp(ls, t, spaceName);
  renderCompare();
  $('#priceNote').textContent = `Precios de referencia publicados en gilsa.com (${state.catalog.updated}), en pesos mexicanos con IVA. ` +
    (t.install > 0 ? 'La instalación es un estimado de mano de obra; no incluye adhesivo, boquilla, retiro del material anterior ni envío. ' : 'No incluye instalación ni envío. ') +
    'Confirma precio, existencia y promociones directamente con Gilsa antes de comprar.';
}
const waNumber = () => String(((window.VILLAGAR_CONFIG || {}).company || {}).whatsapp || '').replace(/\D/g, '');
/** Botón "Enviar cotización por WhatsApp": prepara el mensaje con la lista de productos y el total.
 * Antes de abrir WhatsApp se piden nombre y teléfono (ver sendLead). */
function updateWhatsApp(ls, t, spaceName) {
  const btn = $('#waBtn');
  btn.hidden = !waNumber() || !ls.length;
  if (btn.hidden) { $('#leadForm').hidden = true; return; }
  const { l, w, h } = state.dims;
  const items = ls.map((x) => {
    const qty = x.l.type === 'objeto' ? `${x.units} ${x.unitText}`
      : x.p.m2PerBox ? `${x.units} ${x.unitText}` : `${fmtNum(x.units)} m²`;
    return `• ${niceName(x.p)} (SKU ${x.p.sku}): ${qty} · ${fmt.format(x.subtotal)}`;
  });
  const totalsTxt = t.install > 0
    ? `Materiales: ${fmt.format(t.materials)}\nInstalación aproximada: ${fmt.format(t.install)}\nTotal estimado: ${fmt.format(t.total)} (con IVA, sin envío)`
    : `Total estimado: ${fmt.format(t.total)} (con IVA, sin instalación ni envío)`;
  state.waBody = `${spaceName} de ${fmtNum(l)} × ${fmtNum(w)} m, altura ${fmtNum(h)} m\n\n${items.join('\n')}\n\n${totalsTxt}`;
}
function openLeadForm() {
  const f = $('#leadForm');
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('villagar-lead') || '{}'); } catch { /* sin datos guardados */ }
  if (!$('#leadName').value && saved.name) $('#leadName').value = saved.name;
  if (!$('#leadPhone').value && saved.phone) $('#leadPhone').value = saved.phone;
  $('#leadError').hidden = true; $('#leadDone').hidden = true;
  f.hidden = false;
  f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => ($('#leadName').value ? $('#leadPhone') : $('#leadName')).focus({ preventScroll: true }), 350);
}
function sendLead(e) {
  e.preventDefault();
  const name = $('#leadName').value.trim().replace(/\s+/g, ' ');
  const phone = $('#leadPhone').value.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
  const err = $('#leadError');
  if (name.length < 2) { err.textContent = 'Escribe tu nombre.'; err.hidden = false; $('#leadName').focus(); return; }
  if (phone.length !== 10) { err.textContent = 'Escribe tu teléfono a 10 dígitos (por ejemplo 81 1234 5678).'; err.hidden = false; $('#leadPhone').focus(); return; }
  try { localStorage.setItem('villagar-lead', JSON.stringify({ name, phone })); } catch { /* modo privado */ }
  const msg = `Hola, soy ${name} (tel. ${phone}). Me interesa esta cotización de Villagar:\n${state.waBody || ''}`;
  window.open(`https://wa.me/${waNumber()}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  $('#leadForm').hidden = true;
  const done = $('#leadDone');
  done.textContent = `¡Gracias, ${name.split(' ')[0]}! Se abrió WhatsApp con tu cotización: solo toca "Enviar". Si no se abrió, escríbenos al ${((window.VILLAGAR_CONFIG || {}).company || {}).whatsappLabel || waNumber()}.`;
  done.hidden = false;
}
function renderSummaryTableOnly() {
  renderSummary(); updateRunning();
}

/* ---------- vista con IA ---------- */
function aiItems() {
  const seen = new Set(), items = [];
  state.layers.forEach((l) => {
    if (!l.product) return;
    const where = l.type === 'superficie' ? l.kind : 'objeto';
    const k = where + ':' + l.product.id;
    if (seen.has(k)) return; seen.add(k);
    items.push({ product: l.product, where });
  });
  // pisos y muros primero: son lo que más cambia la foto
  const order = { piso: 0, muro: 1, objeto: 2 };
  return items.sort((a, b) => order[a.where] - order[b.where]).slice(0, 8);
}

function aiKey() {
  return state.photoId + '|' + aiItems().map((i) => i.where + ':' + i.product.id).join(',') + '|' + state.space;
}

/** Explica el error de la IA con palabras de cliente. */
function aiErrorText(e) {
  const m = String((e && e.message) || e || '');
  // Sin saldo en la cuenta de OpenAI: al cliente no se le muestra el mensaje técnico en inglés.
  if (/credits|quota|billing|insufficient/i.test(m)) return 'La foto con IA no está disponible en este momento. Puedes seguir eligiendo productos y ver tu cotización; vuelve a intentar más tarde.';
  if (/429|Demasiadas/i.test(m)) return 'Hay muchas personas creando fotos en este momento. Espera un minuto y vuelve a intentar.';
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'No hay conexión con el servicio. Revisa tu internet y vuelve a intentar.';
  if (/demasiado grande|413/i.test(m)) return 'Tu foto es muy pesada. Prueba con otra foto o tómala de nuevo.';
  if (/safety|moderation|rechaz/i.test(m)) return 'La IA no pudo procesar esta foto. Prueba con otra foto del espacio, sin personas.';
  return 'La IA no respondió esta vez (' + m.slice(0, 80) + '). Vuelve a intentar.';
}

// Fotos ya creadas (por combinación de productos): volver a una combinación no cuesta otra foto.
const aiCache = new Map();
state.versions = [];

/** Pide la imagen a la IA solo si cambió la foto o los productos. Devuelve el trabajo (compartido entre pasos 2 y 3). */
function startAI() {
  if (!aiMode() || !state.photo) { state.view = 'montaje'; return null; }
  const items = aiItems();
  if (!items.length) { state.view = 'montaje'; return null; }
  const key = aiKey();
  if (state.ai && state.ai.key === key && state.ai.status !== 'error') return state.ai;
  const cached = aiCache.get(key);
  if (cached) { state.ai = cached; state.view = 'ai'; showFinal(); updateAIStage(); return cached; }
  const job = { key, status: 'busy', url: '', error: '', img: null,
    layers: state.layers.map((l) => ({ ...l })), qty: { ...state.qty } };
  state.ai = job; state.view = 'ai';
  AI.generate({ photo: state.photo, items, space: roomSpace(), dims: state.dims, loadImage })
    .then((url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res([url, im]); im.onerror = rej; im.src = url; }))
    .then(([url, im]) => { job.status = 'ok'; job.url = url; job.img = im; aiCache.set(key, job); addVersion(job); })
    .catch((e) => { job.status = 'error'; job.error = aiErrorText(e); console.warn('IA:', e); })
    .finally(() => {
      if (state.ai === job) { showFinal(); updateAIStage(); }
      if (document.body.dataset.step === '3') renderCompare();
    });
  updateAIStage();
  return job;
}
function retryAI() {
  if (!state.ai || state.ai.status !== 'error') return;
  startAI(); showFinal();
}

/* ---------- versiones: cada foto creada se guarda para compararla ---------- */
function addVersion(job) {
  if (state.versions.some((v) => v.job === job)) return;
  state.versions.push({ job, n: (state.versions.at(-1)?.n || 0) + 1 });
  if (state.versions.length > 8) state.versions.shift();
  renderVersions();
}
function restoreVersion(v) {
  state.layers = v.job.layers.map((l) => ({ ...l }));
  state.qty = { ...v.job.qty };
  state.selected = null;
  state.ai = v.job; state.view = 'ai';
  renderLayers(); renderGrid(); updateRunning(); updateAIStage(); showFinal();
  if (document.body.dataset.step === '3') renderSummary();
}
/** Total de una versión (materiales + instalación si está activada), con sus productos y cantidades. */
function versionTotal(v) {
  const keep = [state.layers, state.qty];
  state.layers = v.job.layers; state.qty = v.job.qty;
  try { return totals(lines()).total; } finally { [state.layers, state.qty] = keep; }
}
function versionNames(v) {
  return v.job.layers.map((l) => niceName(l.product)).filter((x, i, a) => a.indexOf(x) === i);
}
function renderVersions() {
  const box = $('#versions'), list = $('#vlist');
  box.hidden = state.versions.length < 1 || !aiMode();
  list.innerHTML = '';
  state.versions.forEach((v) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vthumb' + (state.ai === v.job ? ' on' : '');
    b.title = versionNames(v).join(' + ');
    b.innerHTML = `<img alt="" src="${v.job.url}"><span>Versión ${v.n}</span>`;
    b.onclick = () => restoreVersion(v);
    list.appendChild(b);
  });
}
function renderCompare() {
  const sec = $('#compareVersions'), grid = $('#cvGrid');
  sec.hidden = state.versions.length < 2;
  grid.innerHTML = '';
  if (sec.hidden) return;
  state.versions.forEach((v) => {
    const on = state.ai === v.job;
    const card = document.createElement('figure');
    card.className = 'cv' + (on ? ' on' : '');
    card.innerHTML = `<img alt="" src="${v.job.url}"><figcaption><b>Versión ${v.n}</b><ul></ul><div class="cv-total">${fmt.format(versionTotal(v))}</div></figcaption>`;
    const ul = card.querySelector('ul');
    versionNames(v).forEach((n) => { const li = document.createElement('li'); li.textContent = n; ul.appendChild(li); });
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn tiny' + (on ? ' primary' : '');
    btn.textContent = on ? 'Es la que estás viendo' : 'Elegir esta';
    btn.disabled = on;
    btn.onclick = () => restoreVersion(v);
    card.querySelector('figcaption').appendChild(btn);
    grid.appendChild(card);
  });
}

/* ---------- celular: vista mini de la foto mientras se recorre el catálogo ---------- */
let stageVisible = true;
function updateMini() {
  const mini = $('#miniPreview');
  if (!mini) return;
  const show = document.body.dataset.step === '2' && window.innerWidth < 960 && !stageVisible && !!state.photo && state.layers.length > 0;
  mini.hidden = !show;
  if (!show) return;
  const mc = $('#miniCanvas');
  const w = 168, h = Math.max(60, Math.round(w * canvas.height / (canvas.width || 1)));
  if (mc.height !== h) mc.height = h;
  mc.getContext('2d').drawImage(canvas, 0, 0, w, h);
  const ai = state.ai, cur = aiMode() && ai && ai.key === aiKey();
  const busy = aiMode() && (!!(cur && ai.status === 'busy') || $('.canvas-wrap').classList.contains('busy'));
  mini.classList.toggle('busy', busy);
  mini.classList.toggle('err', !!(cur && ai.status === 'error'));
  $('#miniLabel').textContent = busy ? 'Creando tu foto…' : cur && ai.status === 'error' ? 'No se pudo · reintentar' : cur && ai.status === 'ok' ? '✨ Lista · ver' : 'Ver mi foto';
}

let aiTimer = 0;
/** Paso 2: espera un momento por si el cliente sigue tocando productos, y luego pide la vista. */
function scheduleAI() {
  clearTimeout(aiTimer);
  if (!aiMode()) return;
  if (!aiItems().length) { updateAIStage(); render(); return; }
  $('.canvas-wrap').classList.add('busy');
  setHint('Preparando tu vista…');
  updateMini();
  aiTimer = setTimeout(startAI, 1200);
}

function updateAIStage() {
  if (!aiMode()) return;
  const ai = state.ai, cur = ai && ai.key === aiKey();
  const busy = !!(cur && ai.status === 'busy');
  $('.canvas-wrap').classList.toggle('busy', busy);
  const hint = $('#hint');
  hint.classList.toggle('busy', busy);
  if (!aiItems().length) setHint(state.space === 'bano'
    ? 'Elige un piso, una pared o un producto de baño y la IA lo pondrá en tu foto, con la perspectiva correcta.'
    : 'Elige un piso o una pared y la IA lo pondrá en tu foto, con la perspectiva correcta.');
  else if (busy) setHint('Creando tu foto con IA… suele tardar entre 20 y 45 segundos.');
  else if (cur && ai.status === 'ok') setHint('✨ Listo. Toca otro producto para comparar o toca "Ver cotización".');
  else if (cur && ai.status === 'error') setHint('No se pudo crear la foto. ' + ai.error);
  $('#aiRetry').hidden = !(cur && ai.status === 'error');
  renderVersions();
  render();
}

function showFinal() {
  const ai = state.ai;
  const useAI = state.view === 'ai' && ai && ai.status === 'ok';
  const url = useAI ? ai.url : state.montage;
  state.finalImage = url;
  $('#finalImage').src = url || '';
  $('#finalImage').hidden = !url;
  $('#downloadBtn').disabled = !url;
  const st = $('#aiStatus'), tg = $('#aiToggle');
  const active = !!(ai && window.AI && AI.enabled() && state.view !== 'off');
  $('#finalWrap').classList.toggle('busy', !!(active && ai.status === 'busy' && state.view === 'ai'));
  st.hidden = !active; tg.hidden = !(ai && ai.status === 'ok');
  $('#aiRetry2').hidden = !(active && ai.status === 'error');
  if (!active) { $('#aiNote').hidden = true; return; }
  if (ai.status === 'busy') { st.className = 'seg-status busy'; st.textContent = 'Creando la foto con IA… suele tardar entre 20 y 45 segundos.'; }
  else if (ai.status === 'ok') { st.className = 'seg-status ok'; st.textContent = useAI ? '✨ Vista generada con IA (imagen ilustrativa).' : 'Estás viendo tu foto original.'; }
  else { st.className = 'seg-status warn'; st.textContent = 'No se pudo crear la foto. ' + ai.error; }
  tg.textContent = useAI ? 'Ver foto original' : 'Ver foto con IA ✨';
  $('#aiNote').hidden = false;
}

/* ---------- pasos ---------- */
function go(step) {
  [1, 2, 3].forEach((n) => ($('#step' + n).hidden = n !== step));
  document.querySelectorAll('#steps li').forEach((li) => li.classList.toggle('active', +li.dataset.step === step));
  document.body.dataset.step = step; // la presentación oculta las secciones informativas fuera del paso 1
  const tool = document.getElementById('disenar');
  if (tool) window.scrollTo(0, tool.getBoundingClientRect().top + window.scrollY - (document.querySelector('.site-header')?.offsetHeight || 0));
  else window.scrollTo(0, 0);
  if (step === 2) {
    $('#shadeLabel').hidden = aiMode();
    renderModes(); renderTabs(); renderGrid(); render(); renderLayers(); updateRunning();
    if (aiMode()) { if (aiItems().length) startAI(); updateAIStage(); }
  }
  else if (state.marking) finishWithSuggested(); // si se va sin marcar, usamos el área aproximada en vez de perder el producto
  if (step === 3) renderSummary();
  updateMini();
}

function readDims() {
  state.dims = { l: parseFloat($('#dimL').value) || 0, w: parseFloat($('#dimW').value) || 0, h: parseFloat($('#dimH').value) || 0 };
  const { l, w, h } = state.dims;
  $('#areaInfo').textContent = l && w ? `Piso: ${fmtNum(l * w)} m² · Pared principal (largo × alto): ${fmtNum(l * h)} m² · Todas las paredes: ${fmtNum(2 * (l + w) * h)} m²` : '';

}

/** Busca piso y paredes en cuanto se carga la foto, para que al elegir un producto ya estén listos. */
/* ---------- ¿qué espacio es la foto? (baño, oficina, sala…) ---------- */
function updateRoomNote() {
  const box = $('#roomDetect'), d = state.detected;
  $('#roomTypeWrap').hidden = state.space !== 'otros';
  if (!d || d.pending) { box.hidden = !(d && d.pending); box.className = 'room-detect small busy'; box.textContent = 'Revisando qué espacio es tu foto…'; return; }
  box.hidden = false;
  const seen = d.found.length ? ` (vemos ${d.found.join(', ')})` : '';
  const wrong = state.space === 'bano' && d.type !== 'bano' && d.type !== 'otro';
  box.className = 'room-detect small' + (wrong ? ' warn' : ' ok');
  box.textContent = wrong
    ? `Tu foto parece ${d.label.toLowerCase()}${seen}, no un baño. Elige "Otros espacios" para no ver lavabos ni sanitarios.`
    : d.type === 'otro' ? 'Elige el tipo de espacio de tu foto.' : `Detectamos: ${d.label}${seen}.`;
}
function detectRoom(img, sample) {
  state.detected = null;
  if (typeof SEG === 'undefined' || !SEG.roomType) return;
  const id = state.photoId;
  state.detected = { pending: true }; updateRoomNote();
  const src = img instanceof HTMLCanvasElement ? img : img;
  SEG.roomType(src).then((r) => {
    if (state.photoId !== id) return;
    state.detected = r;
    if (!state.roomByUser && r.type !== 'bano') state.roomType = r.type;
    if (!state.spaceByUser) {
      const want = r.type === 'bano' ? 'bano' : r.type === 'otro' ? null : 'otros';
      if (want) document.querySelector(`#spaceChips button[data-space="${want}"]`).click();
    }
    $('#roomType').value = state.roomType || 'otro';
    updateRoomNote();
  }).catch((e) => { console.warn('Detección de espacio:', e); if (state.photoId === id) { state.detected = null; updateRoomNote(); $('#roomDetect').hidden = true; } });
}

function analyzePhoto(img, sample) {
  state.seg = null;
  state.layers.forEach((l) => { if (l.type === 'superficie') l.regions = null; });
  const status = $('#segStatus');
  if (sample || typeof SEG === 'undefined' || aiMode() || !USE_AUTO_SEG) { state.segP = null; status.hidden = true; return; }
  status.hidden = false;
  status.className = 'seg-status busy';
  status.textContent = 'Analizando tu foto para encontrar el piso y las paredes…';
  const p = SEG.analyze(img).then((r) => {
    if (state.segP !== p) return r;
    state.seg = r;
    const found = [r.piso.length && 'el piso', r.muro.length && (r.muro.length > 1 ? 'las paredes' : 'la pared')].filter(Boolean);
    status.className = 'seg-status ' + (found.length ? 'ok' : 'warn');
    status.textContent = found.length
      ? `Listo: encontramos ${found.join(' y ')}. Al elegir un producto se colocará solo.`
      : 'No encontramos piso ni paredes claros en esta foto. Al elegir un producto te pediremos marcar las esquinas.';
    return r;
  }).catch((e) => {
    console.warn('Análisis de la foto', e);
    if (state.segP === p) { status.className = 'seg-status warn'; status.textContent = 'No pudimos analizar la foto automáticamente; podrás marcar el piso o la pared a mano.'; }
    return null;
  });
  state.segP = p;
}

function setPhoto(img, sample) {
  state.photo = img; state.sample = sample; state.photoId = (state.photoId || 0) + 1; state.ai = null;
  const prev = $('#photoPreview');
  prev.src = img instanceof HTMLCanvasElement ? img.toDataURL('image/jpeg', 0.85) : img.src;
  prev.hidden = false; $('#photoEmpty').hidden = true;
  state.marked = {};
  analyzePhoto(img, sample);
  state.spaceByUser = !!state.spaceByUser && !!state.space; // si ya eligió, respetamos su elección
  detectRoom(img, sample);
  state.layers.forEach((l) => { if (l.type === 'superficie') l.quad = defaultQuad(l.kind); });
  setupCanvas();
}

function photoError(msg) {
  $('#step1Error').hidden = !msg;
  $('#step1Error').textContent = msg || '';
}
const DROP_HELP = 'No pudimos leer la foto que arrastraste (WhatsApp y otras páginas a veces no dejan pasar la imagen). ' +
  'Haz clic derecho sobre la foto, elige "Copiar imagen" y aquí presiona Ctrl+V (⌘V en Mac). También puedes guardarla y usar "Subir de la galería".';

function loadPhotoFile(f) {
  if (!f) return;
  // Algunos archivos (p. ej. de WhatsApp) llegan sin tipo: si no dice que es otra cosa, intentamos abrirlo.
  if (f.type && !/^image\//.test(f.type)) { photoError('Ese archivo no es una imagen. Usa una foto JPG, PNG o similar.'); return; }
  photoError('');
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => setPhoto(img, false);
  img.onerror = () => photoError('No pudimos abrir esa imagen. Prueba con otra foto (JPG o PNG).');
  img.src = url;
}
function onFile(e) { loadPhotoFile(e.target.files[0]); e.target.value = ''; }

/** Cuando se arrastra una imagen desde otra página (WhatsApp Web, Google, etc.) llega una URL, no un archivo. */
function imageUrlFromDrop(dt) {
  const uri = (dt.getData('text/uri-list') || '').split('\n').map((x) => x.trim()).find((x) => x && !x.startsWith('#'));
  const html = dt.getData('text/html');
  const m = html && html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return (m && m[1]) || uri || '';
}
async function loadPhotoFromUrl(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) throw new Error('no es imagen');
    loadPhotoFile(new File([blob], 'foto', { type: blob.type }));
  } catch {
    photoError(DROP_HELP);
  }
}

/** Arrastrar y soltar (o pegar) una foto en el paso 1. */
function setupDrop() {
  const box = $('#photoDrop');
  const isDrag = (e) => e.dataTransfer && [...e.dataTransfer.types].some((t) => t === 'Files' || t === 'text/uri-list' || t === 'text/html');
  const onStep1 = () => !$('#step1').hidden;
  let depth = 0;
  document.addEventListener('dragenter', (e) => {
    if (!isDrag(e) || !onStep1()) return;
    depth++; box.classList.add('dragover');
  });
  document.addEventListener('dragleave', (e) => {
    if (!isDrag(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) box.classList.remove('dragover');
  });
  document.addEventListener('dragover', (e) => { if (isDrag(e) && onStep1()) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!isDrag(e) || !onStep1()) return;
    e.preventDefault(); // evita que el navegador abra la imagen en otra pestaña
    depth = 0; box.classList.remove('dragover');
    const dt = e.dataTransfer;
    const file = [...dt.files].find((f) => !f.type || f.type.startsWith('image/')) || dt.files[0];
    if (file) return loadPhotoFile(file);
    const url = imageUrlFromDrop(dt);
    if (url) return loadPhotoFromUrl(url);
    photoError(DROP_HELP);
  });
  // Pegar una imagen copiada (WhatsApp: clic derecho → Copiar imagen, luego Ctrl+V / ⌘V).
  document.addEventListener('paste', (e) => {
    if (!onStep1() || !e.clipboardData) return;
    const item = [...e.clipboardData.items].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (item) { e.preventDefault(); loadPhotoFile(item.getAsFile()); return; }
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return; // pegar texto en las medidas
    const html = e.clipboardData.getData('text/html');
    const m = html && html.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m) { e.preventDefault(); loadPhotoFromUrl(m[1]); }
  });
  // Tocar el recuadro también abre el selector de archivos.
  box.addEventListener('click', () => $('#fileInput').click());
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); } });
}

/** Foto de ejemplo dibujada en código (una habitación vacía en perspectiva). */
function sampleRoom() {
  const c = document.createElement('canvas');
  c.width = 1400; c.height = 933;
  const g = c.getContext('2d');
  const W = c.width, H = c.height;
  const bl = [0.25 * W, 0.6 * H], br = [0.75 * W, 0.6 * H], tl = [0.25 * W, 0.16 * H], tr = [0.75 * W, 0.16 * H];
  const poly = (pts, fill) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
  const grad = (x0, y0, x1, y1, a, b) => { const k = g.createLinearGradient(x0, y0, x1, y1); k.addColorStop(0, a); k.addColorStop(1, b); return k; };
  poly([[0, 0], [W, 0], tr, tl], grad(0, 0, 0, tl[1], '#e9e6e1', '#dcd8d1'));                 // techo
  poly([[0, 0], tl, bl, [0, H]], grad(0, 0, tl[0], 0, '#bdb7ae', '#d3cec6'));                // pared izq.
  poly([[W, 0], tr, br, [W, H]], grad(W, 0, tr[0], 0, '#b5afa6', '#cfcac2'));                // pared der.
  poly([tl, tr, br, bl], grad(0, tl[1], 0, bl[1], '#e4e0d9', '#d6d1c9'));                    // pared fondo
  poly([bl, br, [W, H], [0, H]], grad(0, bl[1], 0, H, '#a39a8d', '#7d7468'));                // piso
  // ventana
  g.fillStyle = '#f7f9fb'; g.fillRect(0.06 * W, 0.24 * H, 0.1 * W, 0.3 * H);
  g.strokeStyle = '#8d877e'; g.lineWidth = 6; g.strokeRect(0.06 * W, 0.24 * H, 0.1 * W, 0.3 * H);
  // luz
  const light = g.createRadialGradient(W * 0.5, H * 0.2, 10, W * 0.5, H * 0.35, W * 0.7);
  light.addColorStop(0, 'rgba(255,250,235,0.35)'); light.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = light; g.fillRect(0, 0, W, H);
  return c;
}

let downloads = null;
function init() {
  readDims();
  if (window.claude && typeof window.claude.use === 'function') {
    // Visor de Claude: no permite imprimir; la descarga se muestra solo si el visor la habilita.
    $('#printBtn').hidden = true;
    $('#downloadBtn').hidden = true;
    window.claude.use('downloads').then((d) => { downloads = d; $('#downloadBtn').hidden = !d; }).catch(() => {});
  }
  $('#cameraInput').onchange = onFile;
  $('#fileInput').onchange = onFile;
  setupDrop();
  if (typeof SEG !== 'undefined' && !aiMode() && USE_AUTO_SEG) setTimeout(() => SEG.warmup(), 1500); // descarga el modelo mientras llenan el paso 1
  $('#sampleBtn').onclick = () => setPhoto(sampleRoom(), true);
  document.querySelectorAll('#spaceChips button').forEach((b) => {
    b.onclick = (e) => {
      if (e && e.isTrusted) state.spaceByUser = true; // ya no lo cambia la detección automática
      state.space = b.dataset.space;
      document.querySelectorAll('#spaceChips button').forEach((x) => x.classList.toggle('on', x === b));
      state.cat = null;
      if (state.space === 'otros' && !state.roomType) state.roomType = 'otro';
      $('#roomType').value = state.roomType || 'otro';
      updateRoomNote();
      if (state.space !== 'bano') {
        // "Otros espacios" solo lleva pisos y paredes: quitamos los productos de baño que hubiera.
        const had = state.layers.some((l) => l.type === 'objeto');
        state.layers = state.layers.filter((l) => l.type !== 'objeto');
        if (state.selected && state.selected.type === 'objeto') state.selected = null;
        if (had) { renderLayers(); updateRunning(); render(); }
      }
      renderModes();
      if (state.catalog) { renderTabs(); renderGrid(); }
    };
  });
  $('#roomType').onchange = (e) => { state.roomType = e.target.value; state.roomByUser = true; state.cat = null; updateRoomNote(); if (state.catalog) { renderTabs(); renderGrid(); } if (window.COMBOS) COMBOS.sync(); };
  ['#dimL', '#dimW', '#dimH'].forEach((s) => ($(s).oninput = readDims));
  $('#toStep2').onclick = () => {
    const errs = [];
    if (!state.photo) errs.push('agrega una foto');
    if (!state.space) errs.push('elige el tipo de espacio');
    if (!(state.dims.l > 0 && state.dims.w > 0 && state.dims.h > 0)) errs.push('escribe las medidas');
    $('#step1Error').hidden = !errs.length;
    $('#step1Error').textContent = errs.length ? 'Antes de continuar, ' + errs.join(', ') + '.' : '';
    if (!errs.length) go(2);
  };
  $('#search').oninput = renderGrid;
  $('#filterToggle').onclick = () => {
    const open = $('#filters').hidden;
    $('#filters').hidden = !open; $('#filterToggle').setAttribute('aria-expanded', open);
  };
  $('#sortSel').onchange = (e) => { state.filters.sort = e.target.value; renderGrid(); };
  $('#clearFilters').onclick = clearFilters;
  document.querySelectorAll('#modeTabs button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('#markUndo').onclick = () => { if (state.marking) { state.marking.points.pop(); updateMarkingUI(); render(); } };
  $('#markSkip').onclick = finishWithSuggested;
  $('#markCancel').onclick = cancelMarking;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.marking) cancelMarking(); });
  $('#allCats').onchange = () => { renderTabs(); renderGrid(); };
  $('#shadeRange').oninput = (e) => { state.shade = e.target.value / 100; render(); };
  $('#back1').onclick = () => go(1);
  $('#toStep3').onclick = () => go(3);
  $('#back2').onclick = () => go(2);
  $('#aiToggle').onclick = () => { state.view = state.view === 'ai' ? 'montaje' : 'ai'; showFinal(); };
  $('#wasteChk').onchange = renderSummaryTableOnly;
  $('#installChk').onchange = renderSummaryTableOnly;
  $('#aiRetry').onclick = retryAI;
  $('#aiRetry2').onclick = retryAI;
  $('#waBtn').onclick = openLeadForm;
  $('#leadForm').onsubmit = sendLead;
  $('#leadCancel').onclick = () => { $('#leadForm').hidden = true; };
  $('#miniPreview').onclick = () => {
    if (state.ai && state.ai.status === 'error' && state.ai.key === aiKey()) retryAI();
    $('.canvas-wrap').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => { stageVisible = en.isIntersecting; updateMini(); }, { threshold: 0.25 }).observe($('.canvas-wrap'));
  }
  $('#printBtn').onclick = () => window.print();
  $('#downloadBtn').onclick = async () => {
    if (!state.finalImage) return;
    if (downloads) {
      // Dentro del visor de Claude las descargas pasan por su capacidad "downloads".
      try {
        const blob = await (await fetch(state.finalImage)).blob();
        await downloads.save({ filename: 'mi-remodelacion.jpg', data: blob });
      } catch (e) {
        if (e && e.code !== 'declined') $('#downloadBtn').textContent = 'Mantén presionada la imagen para guardarla';
      }
      return;
    }
    const a = document.createElement('a'); a.href = state.finalImage; a.download = 'mi-remodelacion.jpg'; a.click();
  };
  document.querySelectorAll('#steps li').forEach((li) => (li.onclick = () => {
    const n = +li.dataset.step;
    if (n === 1 || (state.photo && state.space)) go(n);
  }));
  window.addEventListener('resize', () => render());
}

loadCatalog().then(init).catch((e) => {
  document.body.insertAdjacentHTML('afterbegin', `<p class="error" style="padding:1rem">No se pudo cargar el catálogo: ${e.message}</p>`);
});
