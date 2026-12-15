/* Villagar — «Prueba tus materiales».
 * Estudio a pantalla completa sobre la foto del cliente:
 *  - 3 propuestas de diseño (piso + paredes/techo) con productos reales de Gilsa, elegidas según los tonos de la foto
 *    y el tipo de espacio, cada una creada con la IA real (el mismo Worker y modelo que el visualizador).
 *  - Cambiar materiales: cada cambio crea "Mi combinación", que también se ve con IA en la misma foto.
 *  - Antes y después interactivo, y comparación lado a lado de dos propuestas.
 *  - Precio por m² de cada producto y costo de la remodelación (materiales, desperdicio, instalación).
 * Usa el estado y funciones de app.js (state, fmt, fmtNum, loadImage, niceName, pricePerM2, ROOM_CATS, roomSpace,
 * aiMode, aiCache, aiKey, aiErrorText, applyProduct, go, readDims, isDiscontinued). */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const dlg = $('#studio');
  if (!dlg) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  /* ---------- 1. Tonos de la foto ---------- */
  function zone(d, W, y0, y1) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Math.floor(y0); y < Math.floor(y1); y++) for (let x = Math.floor(W * 0.15); x < Math.floor(W * 0.85); x++) {
      const i = (y * W + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
    return [r / n, g / n, b / n];
  }
  function tones(photo) {
    try {
      const W = 64, H = Math.max(16, Math.round(W * (photo.naturalHeight || photo.height) / (photo.naturalWidth || photo.width)));
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(photo, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data, all = zone(d, W, 0, H);
      const lum = (0.299 * all[0] + 0.587 * all[1] + 0.114 * all[2]) / 255, warmth = (all[0] - all[2]) / 255;
      return { warm: warmth > 0.07, cool: warmth < -0.015, light: lum > 0.5 };
    } catch { return { warm: false, cool: false, light: true }; }
  }

  /* ---------- 2. Productos reales para cada propuesta ---------- */
  const LOOK = {
    marmol: /m[aá]rmol|marble|calacatt|carrara|statuar|arabesc|travert|onic|onyx|bianco|lux|silk|stone/i,
    madera: /madera|wood|roble|nogal|oak|legno|teca|pino|maple|cedro|walnut|parquet|duela|olmo|fresno/i,
    cemento: /cemento|concreto|cement|beton|urban|loft|ash|grafit|smoke|slate|pizarra/i,
  };
  const PARTS = /zoclo|cenefa|list[oó]n|esquinero|pelda|escal[oó]n|nariz|remate|moldura|perfil|adhesivo|boquilla/i;
  const attr = (p, k) => (p.attrs && p.attrs[k]) || '';
  const valid = (p) => p.price > 0 && p.m2PerBox > 0 && !PARTS.test(p.name) && !isDiscontinued(p);
  const big = (p) => p.tile && Math.max(...p.tile.map(Number)) >= 60;
  const prefer = (list, test) => { const f = list.filter(test); return f.length ? f : list; };
  const space = () => state.space || 'otros';
  const isKitchen = () => roomSpace() === 'cocina';
  const WALL_LABEL = () => (isKitchen() ? 'Salpicadero' : 'Paredes y techo');

  function catsFor(kind) {
    const fit = space() === 'otros' && ROOM_CATS[state.roomType || 'otro'];
    const cats = state.catalog.categories.filter((c) => c.kind === kind && c.spaces.includes(space()) && (!fit || fit.includes(c.key)));
    return cats.length ? cats : state.catalog.categories.filter((c) => c.kind === kind);
  }
  function pool(kind) {
    const keys = new Set(catsFor(kind).map((c) => c.key));
    return state.catalog.products.filter((p) => keys.has(p.cat) && valid(p));
  }
  function choose(kind, spec, q, used) {
    let list = pool(kind).filter((p) => !used.has(p.id));
    if (!list.length) return null;
    if (spec.cats) list = prefer(list, (p) => spec.cats.includes(p.cat));
    list = prefer(list, (p) => spec.colors.includes(attr(p, 'color')));
    // Fuera de baño y cocina, en paredes: formato grande (sin azulejo chico).
    if (kind === 'muro' && space() === 'otros' && !isKitchen()) list = prefer(list, (p) => p.cat !== 'muro-porcelanico' || big(p));
    if (spec.look) list = prefer(list, (p) => LOOK[spec.look].test(p.name) || (spec.look === 'madera' && attr(p, 'forma') === 'Tablón'));
    if (spec.finish) list = prefer(list, (p) => spec.finish.includes(attr(p, 'acabado')));
    if (spec.big) list = prefer(list, big);
    if (kind === 'piso' && space() === 'bano') list = prefer(list, (p) => !/Pulido/.test(attr(p, 'acabado')));
    list.sort((a, b) => pricePerM2(a) - pricePerM2(b));
    const p = list[Math.min(list.length - 1, Math.floor(q * list.length))];
    used.add(p.id);
    return p;
  }

  function proposals() {
    const t = tones(state.photo), used = new Set();
    const warm = t.warm;
    const plan = [
      { id: 'elegante', name: 'Elegante', q: 0.72,
        why: warm ? 'Tipo mármol en tonos cálidos y formato grande: luminoso y de hotel boutique, en armonía con la luz cálida de tu foto.'
          : 'Tipo mármol blanco y gris en formato grande: refleja la luz y hace que el espacio se vea más amplio.',
        piso: { colors: warm ? ['Beige', 'Blanco'] : ['Blanco', 'Gris'], look: 'marmol', finish: ['Pulido', 'Brillante', 'Satinado'], big: true },
        muro: { colors: warm ? ['Beige', 'Blanco'] : ['Blanco'], look: 'marmol', finish: ['Mate', 'Satinado', 'Brillante'] } },
      { id: 'armonia', name: 'En armonía con tu foto', q: 0.45,
        why: warm ? 'Piso tipo madera con paredes claras: sigue los tonos cálidos que ya tiene tu espacio, para un cambio natural.'
          : 'Piso gris tipo concreto con paredes claras y mate: contemporáneo y sobrio, acorde a los tonos fríos de tu espacio.',
        piso: warm ? { colors: ['Café', 'Beige'], look: 'madera' } : { colors: ['Gris'], look: 'cemento', finish: ['Mate'], big: true },
        muro: { colors: warm ? ['Blanco', 'Beige'] : ['Blanco', 'Gris'], finish: ['Mate', 'Satinado'] } },
      { id: 'precio', name: 'Mejor precio', q: 0.04,
        why: 'Los materiales más accesibles que siguen combinando entre sí: tonos claros y neutros, una base que nunca falla.',
        piso: { colors: ['Blanco', 'Beige', 'Gris'] },
        muro: { colors: ['Blanco'] } },
    ];
    return plan.map((s) => ({
      id: s.id, name: s.name, why: s.why, custom: false, status: 'idle', url: '', error: '',
      items: { piso: choose('piso', s.piso, s.q, used), muro: choose('muro', s.muro, s.q, used) },
    }));
  }

  /* ---------- 3. Costo ---------- */
  function area(kind) {
    const { l, w, h } = state.dims;
    if (kind === 'piso') return l * w;
    return isKitchen() ? l * h : 2 * (l + w) * h + l * w;
  }
  function installRate(p, kind) {
    const c = (window.VILLAGAR_CONFIG || {}).install;
    if (!c) return 0;
    if ((c.m2 || {})[p.cat] != null) return c.m2[p.cat];
    if (kind === 'muro') return c.muro || 0;
    return (big(p) ? c.pisoGranFormato : c.piso) || 0;
  }
  let withInstall = true;
  function cost(look) {
    const rows = ['piso', 'muro'].filter((k) => look.items[k]).map((k) => {
      const p = look.items[k], m2 = area(k);
      const boxes = Math.ceil((m2 * 1.1) / p.m2PerBox);
      return { kind: k, p, m2, boxes, ppm2: pricePerM2(p), materials: boxes * p.price, install: m2 * installRate(p, k) };
    });
    const materials = rows.reduce((s, r) => s + r.materials, 0);
    const install = withInstall ? rows.reduce((s, r) => s + r.install, 0) : 0;
    const m2 = rows.reduce((s, r) => s + r.m2, 0);
    return { rows, materials, install, total: materials + install, perM2: m2 ? (materials + install) / m2 : 0 };
  }

  /* ---------- 4. IA real ---------- */
  const itemsOf = (look) => ['piso', 'muro'].filter((k) => look.items[k]).map((k) => ({ product: look.items[k], where: k }));
  // Misma llave que app.js: si el cliente usa la propuesta, la cotización reutiliza esta foto sin pagar otra.
  const keyOf = (look) => state.photoId + '|' + itemsOf(look).map((i) => i.where + ':' + i.product.id).join(',') + '|' + state.space;
  function generate(look) {
    if (look.status === 'busy' || look.status === 'ok') return;
    if (!aiMode()) { look.status = 'error'; look.error = 'La visualización con IA no está disponible en este momento.'; draw(); return; }
    const key = keyOf(look), hit = aiCache.get(key);
    if (hit && hit.status === 'ok') { look.status = 'ok'; look.url = hit.url; draw(); return; }
    look.status = 'busy'; look.error = ''; look.started = Date.now(); draw();
    AI.generate({ photo: state.photo, items: itemsOf(look), space: roomSpace(), dims: state.dims, loadImage })
      .then((url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res([url, im]); im.onerror = rej; im.src = url; }))
      .then(([url, im]) => {
        look.status = 'ok'; look.url = url;
        if (!aiCache.has(key)) aiCache.set(key, { key, status: 'ok', url, img: im, error: '', layers: [], qty: {} });
      })
      .catch((e) => { look.status = 'error'; look.error = aiErrorText(e); console.warn('IA:', e); })
      .finally(draw);
  }

  /* ---------- 5. Estado del estudio ---------- */
  const S = { photoId: null, looks: [], active: 0, view: 'ba', pos: 50, a: 0, b: 1, picker: null, query: '', cat: '', before: '', ratio: 1.5, n: 0 };
  const active = () => S.looks[S.active];

  function beforeURL() {
    const ph = state.photo, w = ph.naturalWidth || ph.width, h = ph.naturalHeight || ph.height, s = Math.min(1, 1400 / Math.max(w, h));
    S.ratio = w / h;
    try {
      const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(ph, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.88);
    } catch { return ph.src || ''; }
  }

  function open() {
    if (!state.catalog || !state.photo) return false;
    if (S.photoId !== state.photoId || S.space !== roomSpace() || !S.looks.length) {
      S.photoId = state.photoId; S.space = roomSpace(); S.before = beforeURL();
      S.looks = proposals(); S.active = 0; S.n = 0; S.view = 'ba'; S.picker = null;
      // Si el cliente ya eligió piso o pared en el visualizador, también aparece su combinación.
      const mine = {};
      state.layers.forEach((l) => { if (l.type === 'superficie' && l.product && !mine[l.kind]) mine[l.kind] = l.product; });
      if (mine.piso || mine.muro) S.looks.push({ id: 'actual', name: 'Tu selección actual', why: 'Los materiales que elegiste en el visualizador.', custom: true, status: 'idle', url: '', error: '', items: mine });
    }
    if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; }
    document.documentElement.classList.add('studio-on');
    draw();
    S.looks.filter((l) => !l.custom).forEach(generate); // las 3 propuestas se crean con IA al abrir
    return true;
  }
  function close() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', () => document.documentElement.classList.remove('studio-on'));

  /* ---------- 6. Pintar ---------- */
  function thumb(look) {
    if (look.status === 'ok') return `<img src="${look.url}" alt="">`;
    const sw = ['piso', 'muro'].filter((k) => look.items[k]).map((k) => `<img src="${esc(look.items[k].img)}" alt="">`).join('');
    return `<span class="st-sw">${sw}</span>${look.status === 'busy' ? '<span class="st-spin" aria-hidden="true"></span>' : ''}`;
  }
  function stateText(look) {
    if (look.status === 'busy') return 'Creando con IA…';
    if (look.status === 'error') return 'No se pudo crear';
    if (look.status === 'ok') return 'Lista';
    return 'Sin foto aún';
  }
  function drawLooks() {
    $('#stLooks').innerHTML = S.looks.map((l, i) => `
      <button type="button" class="st-look${i === S.active ? ' on' : ''}" data-i="${i}" aria-pressed="${i === S.active}">
        <span class="st-thumb">${thumb(l)}</span>
        <span class="st-lname">${esc(l.name)}</span>
        <span class="st-lmeta"><b>${fmt.format(cost(l).total)}</b> · ${stateText(l)}</span>
      </button>`).join('');
  }
  function pane(look, label) {
    if (!look) return `<div class="st-img"><img src="${S.before}" alt="Tu foto original"><span class="tag tag-l">${esc(label || 'Antes')}</span></div>`;
    const body = look.status === 'ok'
      ? `<img src="${look.url}" alt="Tu espacio con ${esc(look.name)}">`
      : `<img src="${S.before}" alt="" class="dim">${overlay(look)}`;
    return `<div class="st-img">${body}<span class="tag tag-r">${esc(look.name)}</span></div>`;
  }
  function overlay(look) {
    if (look.status === 'busy') {
      const what = itemsOf(look).map((i) => niceName(i.product)).join(' y ');
      return `<div class="st-over"><span class="st-spin big" aria-hidden="true"></span><p><b>La IA está instalando los materiales en tu foto</b><br>${esc(what)} · unos 15 segundos</p></div>`;
    }
    if (look.status === 'error') return `<div class="st-over"><p>${esc(look.error)}</p><button type="button" class="btn light" data-gen="${S.looks.indexOf(look)}">↻ Intentar de nuevo</button></div>`;
    return `<div class="st-over"><p><b>${esc(look.name)}</b><br>Mira estos materiales instalados en tu propia foto.</p><button type="button" class="btn light big" data-gen="${S.looks.indexOf(look)}">✦ Ver en mi foto con IA</button></div>`;
  }
  function drawStage() {
    const look = active(), st = $('#stStage');
    $('#stViewBA').setAttribute('aria-pressed', S.view === 'ba');
    $('#stViewAB').setAttribute('aria-pressed', S.view === 'ab');
    if (S.view === 'ab') {
      const opts = (sel) => `<option value="-1"${sel === -1 ? ' selected' : ''}>Foto original</option>` +
        S.looks.map((l, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(l.name)} · ${fmt.format(cost(l).total)}</option>`).join('');
      st.innerHTML = `<div class="st-ab">
        <figure><select id="stA" aria-label="Propuesta de la izquierda">${opts(S.a)}</select>${pane(S.looks[S.a], 'Foto original')}</figure>
        <figure><select id="stB" aria-label="Propuesta de la derecha">${opts(S.b)}</select>${pane(S.looks[S.b], 'Foto original')}</figure>
      </div>`;
      st.querySelectorAll('.st-img').forEach((e) => (e.style.aspectRatio = S.ratio));
      return;
    }
    if (look.status === 'ok') {
      st.innerHTML = `<div class="compare st-ba" style="--pos:${S.pos}%;aspect-ratio:${S.ratio}">
        <img src="${look.url}" alt="Tu espacio con ${esc(look.name)}">
        <div class="compare-before"><img src="${S.before}" alt="Tu espacio antes"></div>
        <span class="tag tag-l">Antes</span><span class="tag tag-r">Después</span>
        <input type="range" min="0" max="100" value="${S.pos}" aria-label="Deslizar para comparar antes y después" id="stRange">
        <span class="compare-handle" aria-hidden="true"></span>
      </div>`;
    } else {
      st.innerHTML = `<div class="st-img solo" style="aspect-ratio:${S.ratio}"><img src="${S.before}" alt="" class="dim">${overlay(look)}</div>`;
    }
  }
  function matRow(kind, p) {
    const label = kind === 'piso' ? 'Piso' : WALL_LABEL();
    if (!p) return `<div class="st-mat empty"><span class="st-k">${label}</span><button type="button" class="btn tiny" data-pick="${kind}">+ Elegir</button></div>`;
    return `<div class="st-mat">
      <img src="${esc(p.img)}" alt="" loading="lazy">
      <div class="st-minfo">
        <span class="st-k">${label}</span>
        <a href="${esc(p.url)}" target="_blank" rel="noopener" class="st-mname">${esc(niceName(p))}</a>
        <span class="muted small">${esc([attr(p, 'color'), attr(p, 'acabado'), p.formato ? p.formato.replace(/x/i, ' × ') + ' cm' : ''].filter(Boolean).join(' · '))} · SKU ${esc(p.sku)}</span>
        <span class="st-ppm"><b>${fmt.format(pricePerM2(p))}</b> / m² <small class="muted">(${fmt.format(p.price)} la caja de ${fmtNum(p.m2PerBox)} m²)</small></span>
      </div>
      <button type="button" class="btn tiny" data-pick="${kind}" aria-expanded="${S.picker === kind}">Cambiar</button>
    </div>`;
  }
  function drawPanel() {
    const look = active(), c = cost(look), { l, w, h } = state.dims;
    $('#stName').textContent = look.name;
    $('#stWhy').textContent = look.why || '';
    $('#stMats').innerHTML = matRow('piso', look.items.piso) + matRow('muro', look.items.muro);
    $('#stCost').innerHTML = `
      <div class="st-dims">
        <label>Largo <input type="number" id="stL" min="0.5" max="30" step="0.1" value="${l}" inputmode="decimal"> m</label>
        <label>Ancho <input type="number" id="stW" min="0.5" max="30" step="0.1" value="${w}" inputmode="decimal"> m</label>
        <label>Alto <input type="number" id="stH" min="1.8" max="6" step="0.1" value="${h}" inputmode="decimal"> m</label>
      </div>
      <table class="st-table"><tbody>
        ${c.rows.map((r) => `<tr><td>${r.kind === 'piso' ? 'Piso' : WALL_LABEL()}<small>${fmtNum(r.m2, 1)} m² × ${fmt.format(r.ppm2)} · ${r.boxes} cajas (+10% desperdicio)</small></td><td>${fmt.format(r.materials)}</td></tr>`).join('')}
        <tr><td><label class="check"><input type="checkbox" id="stInst"${withInstall ? ' checked' : ''}> Instalación aproximada</label></td><td>${withInstall ? fmt.format(c.install) : '—'}</td></tr>
      </tbody><tfoot><tr><td>Total estimado <small>IVA incluido · ${fmt.format(c.perM2)} por m² remodelado</small></td><td>${fmt.format(c.total)}</td></tr></tfoot></table>`;
    const gen = $('#stGen');
    gen.hidden = look.status === 'ok' || look.status === 'busy';
    gen.textContent = look.status === 'error' ? '↻ Intentar de nuevo con IA' : '✦ Ver en mi foto con IA';
    drawPicker();
  }
  function drawPicker() {
    const box = $('#stPicker');
    box.hidden = !S.picker;
    if (!S.picker) return;
    const kind = S.picker, cats = catsFor(kind), q = norm(S.query);
    let list = pool(kind).filter((p) => (!S.cat || p.cat === S.cat) && (!q || norm(p.name + ' ' + Object.values(p.attrs || {}).join(' ')).includes(q)));
    const total = list.length;
    list = list.sort((a, b) => pricePerM2(a) - pricePerM2(b)).slice(0, 60);
    const cur = active().items[kind];
    box.innerHTML = `
      <div class="st-phead"><b>${kind === 'piso' ? 'Elige un piso' : 'Elige el recubrimiento de ' + WALL_LABEL().toLowerCase()}</b>
        <button type="button" class="btn tiny" id="stPickClose">Listo</button></div>
      <input type="search" id="stQ" placeholder="Buscar (mármol, madera, gris, mate…)" value="${esc(S.query)}" aria-label="Buscar materiales">
      <div class="st-chips"><button type="button" data-cat="" class="${S.cat ? '' : 'on'}">Todos</button>${cats.map((c) => `<button type="button" data-cat="${esc(c.key)}" class="${S.cat === c.key ? 'on' : ''}">${esc(c.label || c.name || c.key)}</button>`).join('')}</div>
      <p class="muted small">${total} productos · de menor a mayor precio por m²</p>
      <div class="st-opts">${list.map((p) => `
        <button type="button" class="st-opt${cur && cur.id === p.id ? ' on' : ''}" data-pid="${esc(p.id)}">
          <img src="${esc(p.img)}" alt="" loading="lazy"><span class="st-oname">${esc(niceName(p))}</span><span class="st-oprice">${fmt.format(pricePerM2(p))} / m²</span>
        </button>`).join('') || '<p class="muted">Sin resultados.</p>'}</div>`;
  }
  function draw() {
    if (!dlg.open || !S.looks.length) return;
    $('#stRoom').textContent = ROOM_NAME[roomSpace()] || 'Tu espacio';
    drawLooks(); drawStage(); drawPanel();
  }
  const ROOM_NAME = { bano: 'Baño', cocina: 'Cocina', sala: 'Sala / estancia', comedor: 'Comedor', recamara: 'Recámara', oficina: 'Oficina / sala de juntas', exterior: 'Terraza / exterior', otro: 'Espacio interior' };

  /* ---------- 7. Acciones ---------- */
  function pickProduct(p) {
    const kind = S.picker, look = active();
    if (look.custom && look.status !== 'ok' && look.status !== 'busy') {
      look.items = { ...look.items, [kind]: p }; look.status = 'idle'; look.url = ''; look.error = '';
    } else {
      S.n += 1;
      S.looks.push({ id: 'mia' + S.n, name: 'Mi combinación' + (S.n > 1 ? ' ' + S.n : ''), why: 'Tu propia combinación de materiales. Compárala con las propuestas.',
        custom: true, status: 'idle', url: '', error: '', items: { ...look.items, [kind]: p } });
      if (S.looks.length > 8) S.looks.splice(3, 1); // se conservan las 3 propuestas
      S.active = S.looks.length - 1;
    }
    S.view = 'ba';
    draw();
  }
  async function useLook() {
    const look = active(), btn = $('#stUse');
    if (!look.items.piso && !look.items.muro) return;
    btn.disabled = true;
    try {
      state.layers.filter((l) => l.type === 'superficie').forEach((l) => delete state.qty[l.id]);
      state.layers = state.layers.filter((l) => l.type !== 'superficie');
      state.selected = null;
      for (const k of ['piso', 'muro']) if (look.items[k]) await applyProduct(look.items[k]);
      // La foto de la IA ya existe: la cotización la reutiliza (misma llave), sin crear otra.
      const hit = look.status === 'ok' && aiCache.get(keyOf(look));
      if (hit) { hit.layers = state.layers.map((l) => ({ ...l })); hit.qty = { ...state.qty }; aiCache.set(aiKey(), hit); }
      close();
      go(3);
    } finally { btn.disabled = false; }
  }

  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-gen]');
    if (!t) return;
    if (t.id === 'stClose') return close();
    if (t.dataset.i != null && t.classList.contains('st-look')) { S.active = +t.dataset.i; S.view = 'ba'; S.picker = null; return draw(); }
    if (t.dataset.gen != null) { const l = S.looks[+t.dataset.gen]; if (l) { if (l.status === 'error') l.status = 'idle'; generate(l); } return; }
    if (t.id === 'stGen') { const l = active(); if (l.status === 'error') l.status = 'idle'; return generate(l); }
    if (t.id === 'stViewBA') { S.view = 'ba'; return drawStage(); }
    if (t.id === 'stViewAB') {
      S.view = 'ab';
      const ok = S.looks.map((l, i) => (l.status === 'ok' ? i : -1)).filter((i) => i >= 0);
      S.a = S.active; S.b = ok.find((i) => i !== S.active) ?? (S.active === 0 ? 1 : 0);
      return drawStage();
    }
    if (t.dataset.pick) { S.picker = S.picker === t.dataset.pick ? null : t.dataset.pick; S.query = ''; S.cat = ''; drawPanel(); if (S.picker) $('#stPicker').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    if (t.id === 'stPickClose') { S.picker = null; return drawPanel(); }
    if (t.dataset.cat != null && t.closest('.st-chips')) { S.cat = t.dataset.cat; return drawPicker(); }
    if (t.dataset.pid) { const p = state.catalog.products.find((x) => String(x.id) === t.dataset.pid); if (p) pickProduct(p); return; }
    if (t.id === 'stUse') return useLook();
  });
  dlg.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'stRange') { S.pos = +t.value; t.closest('.compare').style.setProperty('--pos', S.pos + '%'); }
    else if (t.id === 'stQ') { S.query = t.value; clearTimeout(S.qt); S.qt = setTimeout(() => { drawPicker(); const q = $('#stQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 200); }
  });
  dlg.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'stA') { S.a = +t.value; drawStage(); }
    else if (t.id === 'stB') { S.b = +t.value; drawStage(); }
    else if (t.id === 'stInst') { withInstall = t.checked; drawLooks(); drawPanel(); }
    else if (['stL', 'stW', 'stH'].includes(t.id)) {
      const v = parseFloat(t.value);
      if (!(v > 0)) return;
      const f = { stL: 'dimL', stW: 'dimW', stH: 'dimH' }[t.id];
      const inp = document.getElementById(f); if (inp) inp.value = v;
      if (typeof readDims === 'function') readDims(); else state.dims[{ stL: 'l', stW: 'w', stH: 'h' }[t.id]] = v;
      state.dimsByUser = true;
      drawLooks(); drawPanel();
    }
  });

  /* ---------- 8. Cómo se abre ---------- */
  let pending = false;
  function request() {
    if (state.photo && document.body.dataset.step !== '1') { open(); return; }
    if (state.photo && $('#toStep2')) { pending = true; $('#toStep2').click(); return; }
    pending = true;
    const note = $('#studioNote'); if (note) note.hidden = false;
    const tool = document.getElementById('disenar');
    if (tool) tool.scrollIntoView({ behavior: 'smooth' });
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-studio-open]');
    if (!t) return;
    e.preventDefault();
    request();
  });
  // Al llegar al paso 2 después de pedir el estudio desde la portada, se abre solo.
  new MutationObserver(() => {
    if (pending && document.body.dataset.step === '2' && state.photo) {
      pending = false;
      const note = $('#studioNote'); if (note) note.hidden = true;
      setTimeout(open, 150);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['data-step'] });

  window.STUDIO = { open, close };
})();
