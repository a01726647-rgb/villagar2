/* Villagar — «Combina tus productos GILSA».
 * 1) Analiza los colores de la foto del baño (en el navegador).
 * 2) Arma 3–4 combinaciones SOLO con productos reales del catálogo de Gilsa (catalog.json),
 *    usando sus filtros reales de color, acabado y marca para que armonicen.
 * 3) La IA muestra cada combinación integrada en la foto original del cliente.
 * Usa las funciones y el estado de app.js (state, catOf, fmt, loadImage, …). */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);

  /* ---------- 1. Análisis de color de la foto ---------- */
  function colorName(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510, s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    let h = 0;
    if (max !== min) {
      if (max === r) h = ((g - b) / (max - min)) % 6; else if (max === g) h = (b - r) / (max - min) + 2; else h = (r - g) / (max - min) + 4;
      h = (h * 60 + 360) % 360;
    }
    if (l > 0.86 && s < 0.35) return 'blanco';
    if (l < 0.16) return 'negro';
    if (s < 0.12) return l > 0.6 ? 'gris claro' : 'gris';
    if (h < 50 || h >= 330) return l < 0.45 ? 'café' : (s < 0.45 ? 'beige' : (h < 20 || h >= 330 ? 'terracota' : 'beige'));
    if (h < 70) return l < 0.45 ? 'café' : (s > 0.45 ? 'amarillo' : 'beige');
    if (h < 170) return 'verde';
    if (h < 260) return 'azul';
    return 'morado';
  }
  function zone(data, W, y0, y1) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Math.floor(y0); y < Math.floor(y1); y++) for (let x = Math.floor(W * 0.15); x < Math.floor(W * 0.85); x++) {
      const i = (y * W + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    return [r / n, g / n, b / n];
  }
  function analyze(photo) {
    const W = 64, H = Math.max(16, Math.round(64 * (photo.naturalHeight || photo.height) / (photo.naturalWidth || photo.width)));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(photo, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const all = zone(d, W, 0, H), walls = zone(d, W, H * 0.15, H * 0.6), floor = zone(d, W, H * 0.75, H);
    const lum = (0.299 * all[0] + 0.587 * all[1] + 0.114 * all[2]) / 255;
    const warmth = (all[0] - all[2]) / 255; // + cálido, − frío
    const tone = warmth > 0.07 ? 'cálido' : warmth < -0.02 ? 'frío' : 'neutro';
    return {
      lum, warmth, tone, light: lum > 0.5,
      walls: colorName(...walls), floor: colorName(...floor),
      text: `Tu baño tiene una luz ${lum > 0.62 ? 'muy clara' : lum > 0.45 ? 'clara' : 'tenue'} y tonos ${tone}s: paredes en tono ${colorName(...walls)} y piso en tono ${colorName(...floor)}.`,
    };
  }

  /* ---------- 2. Combinaciones con productos reales ---------- */
  // Cada estilo se define con los colores reales que usa Gilsa en sus filtros.
  const THEMES = [
    { id: 'blanco-cromo', name: 'Blanco y cromo', style: 'Clásico luminoso', q: 0.3, sink: 'lavabo',
      metal: ['Cromo', 'Plata', 'Niquel'], fixture: ['Blanco'], wood: ['Blanco', 'Gris'],
      score: (a) => (a.light ? 2 : 0) + (a.tone === 'frío' ? 1.5 : a.tone === 'neutro' ? 1 : 0.3),
      why: (a) => `El blanco brillante y el cromo reflejan la luz y combinan con cualquier tono; ideal para que tu baño se vea ${a.light ? 'aún más' : 'más'} amplio y limpio.` },
    { id: 'negro', name: 'Negro mate', style: 'Moderno y contrastado', q: 0.5, sink: 'lavabo',
      metal: ['Negro', 'Antracita'], fixture: ['Blanco', 'Negro'], wood: ['Gris', 'Café', 'Blanco'], acabado: 'Mate',
      score: (a) => (a.light ? 1.6 : 0.8) + (a.tone === 'cálido' ? 0.4 : 1),
      why: (a) => `El negro mate contrasta con tus paredes en tono ${a.walls} y le da un aire moderno y elegante sin perder luminosidad.` },
    { id: 'dorado', name: 'Dorado cálido', style: 'Elegante y cálido', q: 0.55, sink: 'lavabo',
      metal: ['Oro', 'Latón', 'Bronce', 'Oro rosado', 'Cobre'], fixture: ['Blanco', 'Beige'], wood: ['Café', 'Beige', 'Blanco'],
      score: (a) => (a.tone === 'cálido' ? 2.4 : a.tone === 'neutro' ? 1 : 0.2) + (/beige|café|amarillo|terracota/.test(a.walls + a.floor) ? 0.8 : 0),
      why: (a) => `Los metales dorados resaltan los tonos ${a.tone === 'cálido' ? 'cálidos' : 'neutros'} de tu baño (${a.walls} y ${a.floor}) con un toque de lujo.` },
    { id: 'natural', name: 'Madera natural', style: 'Cálido y relajado', q: 0.45, sink: 'mueble',
      metal: ['Cromo', 'Niquel', 'Acero', 'Titanio'], fixture: ['Blanco', 'Beige'], wood: ['Café', 'Beige'],
      score: (a) => (a.tone === 'cálido' ? 1.8 : 1) + (/café|beige/.test(a.floor) ? 1 : 0),
      why: (a) => `La madera en el mueble aporta calidez y armoniza con el piso en tono ${a.floor}; los metales claros mantienen el equilibrio.` },
    { id: 'gris', name: 'Gris contemporáneo', style: 'Minimalista', q: 0.4, sink: 'mueble',
      metal: ['Gris', 'Titanio', 'Acero', 'Niquel', 'Cromo'], fixture: ['Blanco', 'Gris'], wood: ['Gris', 'Blanco'],
      score: (a) => (a.tone === 'frío' ? 2 : a.tone === 'neutro' ? 1.4 : 0.4) + (/gris|blanco/.test(a.walls) ? 0.6 : 0),
      why: (a) => `Los grises y metales satinados crean un ambiente sereno que va con tus paredes en tono ${a.walls}.` },
  ];
  // "tipo" es la subcategoría real de Gilsa. Los muebles de Gilsa son combos (mueble + lavabo):
  // unas propuestas cambian el mueble completo y otras ponen un lavabo de sobreponer en tu cubierta.
  const ROLES = [
    { id: 'lavabo', label: 'Lavabo', cat: 'lavabos', color: 'fixture', tipo: ['Sobre poner', 'Sobre cubierta'], sink: 'lavabo' },
    { id: 'mueble', label: 'Mueble con lavabo', cat: 'muebles-bano', color: 'wood', sink: 'mueble' },
    { id: 'llave', label: 'Llave de lavabo', cat: 'griferia-lavabo', color: 'metal', tipo: ['Monomando lavabo', 'Mezcladora lavabo'], brand: true },
    { id: 'sanitario', label: 'Sanitario', cat: 'sanitarios', color: 'fixture', tipo: ['Una pieza', 'Dos piezas'] },
    { id: 'regadera', label: 'Regadera', cat: 'griferia-regadera', color: 'metal', tipo: ['Regadera fija'], brand: true },
    { id: 'monomando', label: 'Mezcladora de regadera', cat: 'griferia-regadera', color: 'metal', tipo: ['Monomando regadera'], brand: true },
    { id: 'espejo', label: 'Espejo', cat: 'espejos', color: 'metal', optionalColor: true },
    { id: 'toallero', label: 'Toallero', cat: 'accesorios-bano', color: 'metal', tipo: ['Toallero'], brand: true },
    { id: 'portapapel', label: 'Portapapel', cat: 'accesorios-bano', color: 'metal', tipo: ['Porta papel'], brand: true },
  ];
  const PARTS = /cartucho|repuesto|refacci|adaptador|v[aá]lvula|manguera|empaque|cespol|contra |kit de inst|brazo|soporte|aumento|giratorio|ret?r[aá]ctil/i;
  const color = (p) => (p.attrs && p.attrs.color) || '';
  const brand = (p) => (p.attrs && p.attrs.marca) || '';

  function candidates(role, theme) {
    const all = state.catalog.products.filter((p) => p.cat === role.cat && p.price > 0 && !PARTS.test(p.name)
      && (!role.tipo || role.tipo.includes((p.attrs || {}).tipo)));
    let list = all.filter((p) => theme[role.color].includes(color(p)));
    if (theme.acabado && role.color === 'metal') {
      const mate = list.filter((p) => p.attrs && p.attrs.acabado === theme.acabado);
      if (mate.length) list = mate;
    }
    if (!list.length && role.optionalColor) list = all;
    return list.sort((a, b) => a.price - b.price);
  }
  const pick = (list, q) => (list.length ? list[Math.min(list.length - 1, Math.floor(q * list.length))] : null);

  function buildCombo(theme) {
    // Misma marca en grifería y accesorios para que el diseño coincida.
    const counts = {};
    const roles = ROLES.filter((r) => !r.sink || r.sink === theme.sink);
    roles.filter((r) => r.brand).forEach((r) => {
      const seen = new Set(candidates(r, theme).map(brand).filter(Boolean));
      seen.forEach((b) => (counts[b] = (counts[b] || 0) + 1));
    });
    const topBrand = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const items = [];
    let metal = '';
    roles.forEach((r) => {
      let list = candidates(r, theme);
      if (r.color === 'metal' && metal) {
        const same = list.filter((p) => color(p) === metal); // mismo tono de metal en toda la combinación
        if (same.length) list = same;
      }
      if (r.brand && topBrand) {
        const same = list.filter((p) => brand(p) === topBrand[0]);
        if (same.length) list = same;
      }
      const p = pick(list, theme.q);
      if (p) {
        items.push({ role: r, product: p });
        if (r.color === 'metal' && !metal && color(p)) metal = color(p);
      }
    });
    return { theme, items, total: items.reduce((s, x) => s + x.product.price, 0), status: 'idle', url: '' };
  }

  /* ---------- 3. Interfaz ---------- */
  const SW = () => (typeof SWATCH !== 'undefined' ? SWATCH : {});
  let combos = [], analysis = null, forPhoto = -1;

  function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function dot(c) { return c ? `<i class="dot" style="background:${SW()[c.toLowerCase()] || '#ccc'}"></i>` : ''; }

  function renderCombos() {
    const grid = $('#comboGrid');
    grid.innerHTML = '';
    combos.forEach((c, i) => {
      const art = document.createElement('article');
      art.className = 'combo';
      const pal = [...new Set(c.items.map((x) => color(x.product)).filter(Boolean))].slice(0, 5);
      const img = c.status === 'ok' ? c.url : (document.getElementById('photoPreview') || {}).src || '';
      art.innerHTML = `
        <div class="combo-img ${c.status}">
          ${img ? `<img alt="Propuesta ${i + 1} integrada en tu baño" src="${img}">` : ''}
          <div class="combo-status">${c.status === 'busy' ? '<span class="spinner"></span> La IA está integrando la combinación en tu foto…'
            : c.status === 'error' ? `No se pudo generar la imagen. <button type="button" class="linkbtn retry">Reintentar</button>`
            : c.status === 'idle' ? (AI.enabled() ? 'Tu foto original' : 'Vista con IA no disponible') : ''}</div>
          <span class="combo-n">Propuesta ${i + 1}</span>
        </div>
        <div class="combo-body">
          <div class="combo-title">
            <h4>${esc(c.theme.name)}</h4>
            <p class="combo-style">${esc(c.theme.style)}</p>
            <div class="palette">${pal.map((p) => `<span title="${esc(p)}">${dot(p)}${esc(p)}</span>`).join('')}</div>
            <p class="combo-why">${esc(c.theme.why(analysis))}</p>
          </div>
          <ul class="combo-list">${c.items.map((x) => {
            const a = x.product.attrs || {};
            return `<li class="crow">
              <a href="${esc(x.product.url)}" target="_blank" rel="noopener" class="cthumb" title="Ver en gilsa.com"><img loading="lazy" alt="" src="${esc(x.product.img)}"></a>
              <div class="cinfo"><span class="crole">${esc(x.role.label)}</span><b>${esc(x.product.name)}</b>
                <small>SKU ${esc(x.product.sku || '—')}${a.marca ? ' · ' + esc(a.marca) : ''}</small>
                <small class="ccolor">${dot(a.color)}${esc([a.color, a.acabado].filter(Boolean).join(' · ') || 'Color según foto del producto')}</small></div>
              <span class="cprice">${fmt.format(x.product.price)}</span></li>`;
          }).join('')}</ul>
          <div class="combo-total"><span>Total de la combinación <small>(${c.items.length} productos, IVA incluido)</small></span><b>${fmt.format(c.total)}</b></div>
          <div class="combo-actions">
            <button type="button" class="btn primary use">Usar esta combinación</button>
            ${c.status === 'ok' ? '<button type="button" class="btn big-view">Ver en grande</button>' : ''}
          </div>
        </div>`;
      art.querySelector('.use').onclick = () => useCombo(c);
      const r = art.querySelector('.retry'); if (r) r.onclick = () => runAI(c);
      const v = art.querySelector('.big-view'); if (v) v.onclick = () => openBig(c, i);
      grid.appendChild(art);
    });
    renderCompare();
  }

  function renderCompare() {
    const box = $('#comboCompare');
    if (combos.length < 2) { box.hidden = true; return; }
    const used = ROLES.filter((r) => combos.some((c) => c.items.some((it) => it.role === r)));
    const rows = used.map((r) => `<tr><th scope="row">${esc(r.label)}</th>${combos.map((c) => {
      const x = c.items.find((it) => it.role === r);
      return `<td>${x ? `<div class="cmp-cell"><img alt="" loading="lazy" src="${esc(x.product.img)}"><span>${esc(x.product.name)}<small>${fmt.format(x.product.price)}</small></span></div>` : '<span class="muted">—</span>'}</td>`;
    }).join('')}</tr>`).join('');
    box.innerHTML = `<h4>Compara las propuestas</h4><div class="cmp-scroll"><table class="cmp">
      <thead><tr><th></th>${combos.map((c, i) => `<th scope="col">Propuesta ${i + 1}<small>${esc(c.theme.name)}</small></th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th scope="row">Total</th>${combos.map((c) => `<td><b>${fmt.format(c.total)}</b></td>`).join('')}</tr></tfoot></table></div>`;
    box.hidden = false;
  }

  function openBig(c, i) {
    const d = $('#comboDialog');
    d.querySelector('img').src = c.url;
    d.querySelector('h4').textContent = `Propuesta ${i + 1} · ${c.theme.name}`;
    d.querySelector('.orig').src = (document.getElementById('photoPreview') || {}).src || '';
    d.showModal ? d.showModal() : d.setAttribute('open', '');
  }

  function runAI(c) {
    if (!AI.enabled()) return;
    c.status = 'busy'; renderCombos();
    const items = c.items.map((x) => ({ product: x.product, where: 'objeto' }));
    AI.generate({ photo: state.photo, items, space: 'bano', dims: state.dims, loadImage })
      .then((url) => { c.status = 'ok'; c.url = url; })
      .catch((e) => { c.status = 'error'; console.warn('IA combinación:', e); })
      .finally(() => { if (combos.includes(c)) renderCombos(); });
  }

  function create() {
    if (!state.photo) return;
    analysis = analyze(state.photo);
    forPhoto = state.photoId;
    combos = THEMES.map((t) => ({ t, s: t.score(analysis) })).sort((a, b) => b.s - a.s).slice(0, 4)
      .map(({ t }) => buildCombo(t)).filter((c) => c.items.length >= 4);
    $('#comboAnalysis').innerHTML = `<svg class="ic"><use href="#i-spark"/></svg><span>${esc(analysis.text)} Estas son ${combos.length} combinaciones de productos Gilsa que armonizan con tu espacio.</span>`;
    $('#comboAnalysis').hidden = false;
    $('#comboBtn').innerHTML = '<svg class="ic"><use href="#i-spark"/></svg> Volver a generar';
    renderCombos();
    combos.forEach(runAI); // las 3–4 propuestas se generan al mismo tiempo
  }

  /** Pone los productos de la combinación en la vista y en la cotización. */
  async function useCombo(c) {
    state.layers = state.layers.filter((l) => l.type !== 'objeto');
    state.selected = null;
    for (const x of c.items) {
      if (aiMode()) {
        state.layers.push({ id: layerSeq++, type: 'objeto', product: x.product, x: 0.5, y: 0.62, w: defaultObjectWidth(x.product) });
      } else {
        await applyProduct(x.product);
      }
    }
    if (aiMode()) {
      sortLayers();
      const onlyObjects = !state.layers.some((l) => l.type === 'superficie');
      if (c.status === 'ok' && onlyObjects) {
        // La imagen de la propuesta ya es la vista con estos productos: no hace falta pedirla otra vez.
        const im = new Image();
        im.onload = () => { state.ai = { key: aiKey(), status: 'ok', url: c.url, img: im, error: '' }; state.view = 'ai'; updateAIStage(); render(); };
        im.src = c.url;
      } else scheduleAI();
      renderLayers(); updateRunning();
    }
    state.mode = 'objeto';
    renderModes(); renderTabs(); renderGrid();
    const stage = document.querySelector('.stage');
    window.scrollTo({ top: stage.getBoundingClientRect().top + window.scrollY - (document.querySelector('.site-header')?.offsetHeight || 0) - 12, behavior: 'smooth' });
    setHint(`Listo: usaste la combinación «${c.theme.name}». Puedes cambiar cualquier producto o tocar "Ver cotización".`);
  }

  /** Muestra la sección solo en "Baño" y la limpia si cambió la foto. */
  function sync() {
    const sec = $('#combos');
    if (!sec) return;
    sec.hidden = state.space !== 'bano' || !state.photo;
    if (forPhoto !== state.photoId && combos.length) {
      combos = []; forPhoto = -1;
      $('#comboGrid').innerHTML = ''; $('#comboCompare').hidden = true; $('#comboAnalysis').hidden = true;
      $('#comboBtn').innerHTML = '<svg class="ic"><use href="#i-spark"/></svg> Crear combinaciones';
    }
  }

  function init() {
    if (!$('#combos')) return;
    $('#comboBtn').onclick = create;
    $('#comboDialog .close').onclick = () => $('#comboDialog').close();
    $('#comboDialog').addEventListener('click', (e) => { if (e.target.id === 'comboDialog') e.target.close(); });
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-step'] });
    document.querySelectorAll('#spaceChips button').forEach((b) => b.addEventListener('click', sync));
    sync();
  }
  window.COMBOS = { analyze, buildCombo, THEMES, create, sync };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
