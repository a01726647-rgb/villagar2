/* Villagar — «Combina tus productos GILSA».
 * 1) Lee los colores de la foto (en el navegador): paleta principal, luz y si los tonos son cálidos o fríos.
 * 2) Arma 4 propuestas con personalidad distinta (Elegante, Llamativa, En armonía con tu foto y Mejor precio)
 *    SOLO con productos reales del catálogo de Gilsa (catalog.json), usando sus filtros reales de color,
 *    acabado, forma y tipo para que piso, pared, muebles y grifería combinen entre sí.
 *    "Baño": piso + pared + lavabo/mueble, llave, sanitario, regadera, espejo y toallero.
 *    "Otros espacios": piso + pared.
 * 3) La IA muestra cada propuesta integrada en la foto original del cliente.
 * Usa funciones y estado de app.js (state, fmt, loadImage, niceName, isDiscontinued, …). */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);

  /* ---------- 1. Colores de la foto ---------- */
  function hsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510;
    const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    let h = 0;
    if (max !== min) {
      if (max === r) h = ((g - b) / (max - min)) % 6; else if (max === g) h = (b - r) / (max - min) + 2; else h = (r - g) / (max - min) + 4;
      h = (h * 60 + 360) % 360;
    }
    return [h, s, l];
  }
  function colorName(r, g, b) {
    const [h, s, l] = hsl(r, g, b);
    if (l > 0.84 && s < 0.4) return 'blanco';
    if (l < 0.15) return 'negro';
    if (s < 0.13) return l > 0.62 ? 'gris claro' : l > 0.32 ? 'gris' : 'gris oscuro';
    if (h < 18 || h >= 335) return l < 0.4 ? 'vino' : 'terracota';
    if (h < 48) return l < 0.42 ? 'café' : s < 0.5 ? 'beige' : 'arena';
    if (h < 68) return l < 0.42 ? 'olivo' : s > 0.45 ? 'amarillo' : 'beige';
    if (h < 165) return 'verde';
    if (h < 255) return 'azul';
    return 'morado';
  }
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  /** Colores principales con k-means sencillo (k = 5). */
  function palette(d, n) {
    const px = [];
    for (let i = 0; i < n; i += 4 * 3) px.push([d[i], d[i + 1], d[i + 2]]);
    let cs = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => px[Math.floor(f * (px.length - 1))].slice());
    let groups = [];
    for (let it = 0; it < 10; it++) {
      groups = cs.map(() => []);
      px.forEach((p) => {
        let bi = 0, bd = Infinity;
        cs.forEach((c, k) => { const dd = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (dd < bd) { bd = dd; bi = k; } });
        groups[bi].push(p);
      });
      cs = groups.map((g, k) => (g.length ? [0, 1, 2].map((j) => g.reduce((s, p) => s + p[j], 0) / g.length) : cs[k]));
    }
    return cs.map((c, k) => ({ rgb: c, hex: hex(c), name: colorName(...c), share: groups[k].length / px.length }))
      .filter((c) => c.share > 0.04).sort((a, b) => b.share - a.share);
  }
  function zone(d, W, y0, y1) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Math.floor(y0); y < Math.floor(y1); y++) for (let x = Math.floor(W * 0.15); x < Math.floor(W * 0.85); x++) {
      const i = (y * W + x) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
    }
    return [r / n, g / n, b / n];
  }
  function analyze(photo) {
    const W = 72, H = Math.max(18, Math.round(W * (photo.naturalHeight || photo.height) / (photo.naturalWidth || photo.width)));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(photo, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const all = zone(d, W, 0, H), walls = zone(d, W, H * 0.12, H * 0.6), floor = zone(d, W, H * 0.78, H);
    const lum = (0.299 * all[0] + 0.587 * all[1] + 0.114 * all[2]) / 255;
    const warmth = (all[0] - all[2]) / 255;
    const tone = warmth > 0.07 ? 'cálido' : warmth < -0.015 ? 'frío' : 'neutro';
    const pal = palette(d, d.length);
    const colorful = pal.some((p) => hsl(...p.rgb)[1] > 0.35 && p.share > 0.08);
    const wallName = colorName(...walls), floorName = colorName(...floor);
    const light = lum > 0.62 ? 'muy clara' : lum > 0.45 ? 'clara' : 'tenue';
    return {
      lum, warmth, tone, light: lum > 0.5, colorful, walls: wallName, floor: floorName, palette: pal.slice(0, 5),
      text: `Tu espacio tiene luz ${light} y tonos ${tone}s: paredes en tono ${wallName} y piso en tono ${floorName}${colorful ? ', con detalles de color' : ''}.`,
    };
  }

  /* ---------- 2. Paletas (con los colores reales de los filtros de Gilsa) ---------- */
  const LOOK = {
    marmol: /m[aá]rmol|marble|calacatt|carrara|statuar|arabesc|travert|onic|onyx|bianco|lux|silk|stone/i,
    madera: /madera|wood|roble|nogal|oak|legno|teca|pino|maple|cedro|walnut|parquet|duela|olmo|fresno/i,
    cemento: /cemento|concreto|cement|beton|urban|loft|ash|grafit|smoke|slate|pizarra/i,
  };
  const PAL = {
    marmolBlanco: { name: 'Mármol blanco y cromo', floor: { colors: ['Blanco', 'Gris'], look: 'marmol', finish: ['Pulido', 'Brillante', 'Satinado'], big: true },
      wall: { colors: ['Blanco'], look: 'marmol', finish: ['Brillante', 'Pulido', 'Mate'] }, metal: ['Cromo', 'Plata', 'Niquel'], fixture: ['Blanco'], wood: ['Blanco', 'Gris'],
      swatch: ['#f4f2ee', '#c9ccce', '#e6e8ea'] },
    marmolOro: { name: 'Mármol cálido y dorado', floor: { colors: ['Beige', 'Blanco'], look: 'marmol', finish: ['Pulido', 'Brillante', 'Satinado'], big: true },
      wall: { colors: ['Beige', 'Blanco'], look: 'marmol', finish: ['Mate', 'Satinado', 'Brillante'] }, metal: ['Oro', 'Latón', 'Bronce', 'Oro rosado'], fixture: ['Blanco', 'Beige'], wood: ['Café', 'Beige'],
      swatch: ['#efe4d0', '#c9a43a', '#7a5a3a'] },
    madera: { name: 'Madera natural', floor: { colors: ['Café', 'Beige'], look: 'madera', forma: 'Tablón' },
      wall: { colors: ['Blanco', 'Beige'], finish: ['Mate', 'Satinado'] }, metal: ['Negro', 'Cromo'], fixture: ['Blanco'], wood: ['Café', 'Beige'],
      swatch: ['#8a6242', '#efe9df', '#151515'] },
    cemento: { name: 'Gris contemporáneo', floor: { colors: ['Gris'], look: 'cemento', finish: ['Mate'], big: true },
      wall: { colors: ['Blanco', 'Gris'], finish: ['Mate', 'Satinado'] }, metal: ['Negro', 'Cromo', 'Gris'], fixture: ['Blanco', 'Gris'], wood: ['Gris', 'Blanco'],
      swatch: ['#8a8d8f', '#e9e9e6', '#151515'] },
    negroOro: { name: 'Contraste negro y dorado', floor: { colors: ['Negro', 'Gris'], look: 'marmol', big: true },
      wall: { colors: ['Blanco'], cats: ['brick', 'muro-ceramico', 'muro-porcelanico'], finish: ['Brillante'] }, metal: ['Oro', 'Latón', 'Bronce'], fixture: ['Blanco', 'Negro'], wood: ['Café', 'Gris'],
      swatch: ['#1d1d1d', '#f7f7f4', '#c9a43a'] },
    verde: { name: 'Acento verde', floor: { colors: ['Beige', 'Blanco'], look: 'marmol' },
      wall: { colors: ['Verde'], cats: ['brick', 'malla', 'muro-ceramico', 'muro-porcelanico'] }, metal: ['Oro', 'Latón', 'Bronce', 'Cromo'], fixture: ['Blanco'], wood: ['Café', 'Beige'],
      swatch: ['#4f7b5a', '#efe4d0', '#c9a43a'] },
    azul: { name: 'Acento azul', floor: { colors: ['Blanco', 'Gris'] },
      wall: { colors: ['Azul'], cats: ['brick', 'malla', 'muro-ceramico', 'muro-porcelanico'] }, metal: ['Cromo', 'Plata', 'Negro'], fixture: ['Blanco'], wood: ['Blanco', 'Gris'],
      swatch: ['#3a6ea5', '#f4f4f2', '#b9bcbf'] },
    piedra: { name: 'Piedra natural de acento', floor: { colors: ['Gris', 'Beige'], look: 'cemento', finish: ['Mate'], big: true },
      wall: { colors: ['Gris', 'Multicolor', 'Beige', 'Negro', 'Blanco', 'Bicolor'], cats: ['piedra-natural'] }, metal: ['Negro', 'Cromo'], fixture: ['Blanco'], wood: ['Café', 'Gris'],
      swatch: ['#8d8a84', '#c9b9a0', '#3b3b3b'] },
    maderaMuro: { name: 'Muro de madera', floor: { colors: ['Gris', 'Beige'], look: 'cemento', big: true },
      wall: { colors: ['Café', 'Beige'], cats: ['panel-wpc'] }, metal: ['Negro', 'Cromo'], fixture: ['Blanco'], wood: ['Café'],
      swatch: ['#7a5a3a', '#9a9a96', '#e9e6df'] },
    blancoCromo: { name: 'Blanco y cromo', floor: { colors: ['Blanco', 'Beige', 'Gris'] },
      wall: { colors: ['Blanco'] }, metal: ['Cromo'], fixture: ['Blanco'], wood: ['Blanco', 'Gris', 'Café'],
      swatch: ['#ffffff', '#d7d9db', '#9ba1a6'] },
  };

  /** Las 4 propuestas: cada una con su personalidad, su paleta (según la foto) y su nivel de precio. */
  function plan(a) {
    const warm = a.tone === 'cálido', cool = a.tone === 'frío';
    const elegant = warm ? 'marmolOro' : 'marmolBlanco';
    const room = state.space === 'bano' ? 'bano' : state.roomType || 'otro';
    // En oficinas, salas, recámaras… lo llamativo es un muro de piedra o de madera, no azulejo de color.
    const bold = room === 'bano' || room === 'cocina'
      ? (!a.light ? 'verde' : warm ? 'negroOro' : (/azul/.test(a.walls) ? 'verde' : 'azul'))
      : (warm ? 'maderaMuro' : 'piedra');
    const wallWord = room === 'bano' ? 'paredes' : room === 'cocina' ? 'salpicadero' : 'pared de acento';
    const harmony = warm || /café|beige|arena/.test(a.floor) ? 'madera' : cool ? 'cemento' : (elegant === 'marmolBlanco' ? 'cemento' : 'madera');
    return [
      { id: 'elegante', badge: 'Elegante', pal: elegant, q: 0.72,
        why: `Materiales tipo mármol en formato grande y metales ${warm ? 'dorados que realzan la calidez' : 'cromados que reflejan la luz'} de tu espacio: un acabado de hotel boutique.` },
      { id: 'llamativa', badge: 'Llamativa', pal: bold, q: 0.55,
        why: bold === 'negroOro' ? 'Un piso oscuro con paredes blancas brillantes y detalles dorados crea un contraste que no pasa desapercibido.'
          : bold === 'piedra' ? 'Una pared de acento en piedra natural con piso tipo concreto: textura y carácter, como en los corporativos y lobbies de diseño.'
          : bold === 'maderaMuro' ? 'Un muro de madera con piso gris tipo concreto: cálido, sobrio y muy usado en salas de juntas y estancias modernas.'
          : `Un ${wallWord} en ${bold === 'verde' ? 'verde' : 'azul'} con piso claro le da personalidad a tu espacio${a.light ? '' : ' y lo ilumina'}.` },
      { id: 'armonia', badge: 'En armonía con tu foto', pal: harmony, q: 0.45,
        why: `Sigue los tonos ${a.tone}s que ya tiene tu espacio (paredes ${a.walls}, piso ${a.floor}) para un cambio que se siente natural.` },
      { id: 'precio', badge: 'Mejor precio', pal: 'blancoCromo', q: 0.06,
        why: 'Los productos más accesibles de cada categoría que siguen combinando: blanco limpio y cromo, una base que nunca falla.' },
    ];
  }

  /* ---------- 3. Elegir productos reales ---------- */
  const PARTS = /cartucho|repuesto|refacci|adaptador|v[aá]lvula|manguera|empaque|cespol|contra |kit de inst|brazo|soporte|aumento|giratorio|ret?r[aá]ctil|zoclo|cenefa|list[oó]n|esquinero|pelda|escal[oó]n|nariz|sin asiento/i;
  const ROLES = [
    { id: 'lavabo', label: 'Lavabo', cat: 'lavabos', color: 'fixture', tipo: ['Sobre poner', 'Sobre cubierta'], sink: 'lavabo' },
    { id: 'mueble', label: 'Mueble con lavabo', cat: 'muebles-bano', color: 'wood', sink: 'mueble' },
    { id: 'llave', label: 'Llave de lavabo', cat: 'griferia-lavabo', color: 'metal', tipo: ['Monomando lavabo', 'Mezcladora lavabo'], brand: true },
    { id: 'sanitario', label: 'Sanitario', cat: 'sanitarios', color: 'fixture', tipo: ['Una pieza', 'Dos piezas'] },
    { id: 'regadera', label: 'Regadera', cat: 'griferia-regadera', color: 'metal', tipo: ['Regadera fija'], brand: true },
    { id: 'espejo', label: 'Espejo', cat: 'espejos', color: 'metal', optionalColor: true },
    { id: 'toallero', label: 'Toallero', cat: 'accesorios-bano', color: 'metal', tipo: ['Toallero'], brand: true },
  ];
  const attr = (p, k) => (p.attrs && p.attrs[k]) || '';
  const valid = (p) => p.price > 0 && !PARTS.test(p.name) && !(typeof isDiscontinued === 'function' && isDiscontinued(p));
  const pick = (list, q) => (list.length ? list[Math.min(list.length - 1, Math.floor(q * list.length))] : null);
  const ppm2 = (p) => (p.m2PerBox ? p.price / p.m2PerBox : p.price);
  function prefer(list, test) { const f = list.filter(test); return f.length ? f : list; }

  /** Piso o pared: categoría del espacio, color de la paleta, y de preferencia el "look" (mármol, madera…), acabado y formato. */
  function surface(kind, spec, q, avoid) {
    const room = state.space === 'otros' && typeof ROOM_CATS !== 'undefined' ? ROOM_CATS[state.roomType || 'otro'] : null;
    let cats = state.catalog.categories.filter((c) => c.kind === kind && c.spaces.includes(state.space) && (!room || room.includes(c.key))).map((c) => c.key);
    if (spec.cats && cats.some((k) => spec.cats.includes(k))) cats = cats.filter((k) => spec.cats.includes(k));
    const all = state.catalog.products.filter((p) => cats.includes(p.cat) && valid(p) && p.m2PerBox && p.id !== avoid);
    let list = all.filter((p) => spec.colors.includes(attr(p, 'color')));
    if (!list.length) list = all.filter((p) => ['Blanco', 'Beige', 'Gris'].includes(attr(p, 'color')));
    if (!list.length) list = all;
    if (!list.length) return null;
    // Fuera de baño y cocina: muros de formato grande, panel o piedra (el brick solo si la paleta lo pide).
    if (kind === 'muro' && room && state.roomType !== 'cocina') {
      list = prefer(list, (p) => p.cat !== 'brick' || (spec.cats || []).includes('brick'));
      list = prefer(list, (p) => p.cat !== 'muro-porcelanico' || (p.tile && Math.max(...p.tile.map(Number)) >= 60));
    }
    if (spec.look) list = prefer(list, (p) => LOOK[spec.look].test(p.name) || (spec.look === 'madera' && attr(p, 'forma') === 'Tablón'));
    if (spec.forma) list = prefer(list, (p) => attr(p, 'forma') === spec.forma);
    if (spec.finish) list = prefer(list, (p) => spec.finish.includes(attr(p, 'acabado')));
    if (spec.big) list = prefer(list, (p) => p.tile && Math.max(...p.tile.map(Number)) >= 60);
    if (kind === 'piso' && state.space === 'bano') list = prefer(list, (p) => !/Pulido/.test(attr(p, 'acabado')) || q > 0.6);
    return pick(list.sort((a, b) => ppm2(a) - ppm2(b)), q);
  }

  function objects(P, q, sink) {
    const roles = ROLES.filter((r) => !r.sink || r.sink === sink);
    const color = (p) => attr(p, 'color');
    const cands = (r) => {
      const all = state.catalog.products.filter((p) => p.cat === r.cat && valid(p) && (!r.tipo || r.tipo.includes(attr(p, 'tipo'))));
      let list = all.filter((p) => P[r.color].includes(color(p)));
      if (!list.length && r.optionalColor) list = all;
      return list.sort((a, b) => a.price - b.price);
    };
    // Grifería y accesorios: misma marca y mismo tono de metal para que se vean como un juego.
    const counts = {};
    roles.filter((r) => r.brand).forEach((r) => new Set(cands(r).map((p) => attr(p, 'marca')).filter(Boolean)).forEach((b) => (counts[b] = (counts[b] || 0) + 1)));
    const brand = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    let metal = '';
    const items = [];
    roles.forEach((r) => {
      let list = cands(r);
      if (r.brand && brand) list = prefer(list, (p) => attr(p, 'marca') === brand[0]);
      if (r.color === 'metal' && metal) list = prefer(list, (p) => color(p) === metal);
      const p = pick(list, q);
      if (!p) return;
      items.push({ role: r, product: p, qty: 1, cost: p.price });
      if (r.color === 'metal' && !metal && color(p)) metal = color(p);
    });
    return items;
  }

  function surfaceItem(kind, p) {
    const { l = 0, w = 0, h = 0 } = state.dims || {};
    const area = kind === 'piso' ? l * w : l * h; // misma área que usa la cotización
    const need = area * 1.1; // +10 % por cortes, como en la cotización
    const boxes = Math.max(1, Math.ceil(need / p.m2PerBox));
    return { role: { id: kind, label: kind === 'piso' ? 'Piso' : 'Pared' }, product: p, where: kind, qty: boxes,
      qtyText: `${boxes} ${boxes === 1 ? 'caja' : 'cajas'} · ${(boxes * p.m2PerBox).toFixed(1)} m²`, cost: boxes * p.price };
  }

  function buildCombo(spec) {
    const P = PAL[spec.pal];
    const items = [];
    const floor = surface('piso', P.floor, spec.q);
    if (floor) items.push(surfaceItem('piso', floor));
    const wall = surface('muro', P.wall, spec.q, floor && floor.id);
    if (wall) items.push(surfaceItem('muro', wall));
    if (state.space === 'bano') {
      const sink = spec.id === 'armonia' || spec.id === 'llamativa' ? 'mueble' : 'lavabo';
      items.push(...objects(P, spec.q, sink));
    }
    return { spec, P, items, total: items.reduce((s, x) => s + x.cost, 0), status: 'idle', url: '' };
  }

  /* ---------- 4. Interfaz ---------- */
  const SW = () => (typeof SWATCH !== 'undefined' ? SWATCH : {});
  const name = (p) => (typeof niceName === 'function' ? niceName(p) : p.name).replace(/^\d{3,}\s+/, '');
  let combos = [], analysis = null, forPhoto = -1, forSpace = '';

  function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function dot(c) { return c ? `<i class="dot" style="background:${SW()[c.toLowerCase()] || '#ccc'}"></i>` : ''; }
  const photoURL = () => (document.getElementById('photoPreview') || {}).src || '';

  function tiers() {
    const sorted = combos.map((c) => c.total).sort((a, b) => a - b);
    return (t) => ['$', '$$', '$$$', '$$$$'][Math.min(3, sorted.indexOf(t))];
  }

  function renderCombos() {
    const grid = $('#comboGrid');
    grid.innerHTML = '';
    const tier = tiers();
    const max = Math.max(...combos.map((c) => c.total));
    combos.forEach((c, i) => {
      const art = document.createElement('article');
      art.className = 'combo combo-' + c.spec.id;
      const img = c.status === 'ok' ? c.url : photoURL();
      const save = max - c.total;
      art.innerHTML = `
        <div class="combo-img ${c.status}">
          ${img ? `<img alt="Propuesta ${i + 1} integrada en tu foto" src="${img}">` : ''}
          <div class="combo-status">${c.status === 'busy' ? '<span class="spinner"></span> La IA está colocando esta combinación en tu foto…'
            : c.status === 'error' ? 'No se pudo crear la imagen. <button type="button" class="linkbtn retry">Reintentar</button>'
            : c.status === 'idle' ? (AI.enabled() ? 'Tu foto original' : 'Vista con IA no disponible') : ''}</div>
          <span class="combo-n">${esc(c.spec.badge)}</span>
          <span class="combo-tier" title="Nivel de precio">${tier(c.total)}</span>
        </div>
        <div class="combo-body">
          <div class="combo-title">
            <p class="combo-style">Propuesta ${i + 1}</p>
            <h4>${esc(c.P.name)}</h4>
            <div class="palette">${c.P.swatch.map((h) => `<i style="background:${h}"></i>`).join('')}</div>
            <p class="combo-why">${esc(c.spec.why)}</p>
          </div>
          <ul class="combo-list">${c.items.map((x) => {
            const a = x.product.attrs || {};
            return `<li class="crow">
              <a href="${esc(x.product.url)}" target="_blank" rel="noopener" class="cthumb" title="Ver en gilsa.com"><img loading="lazy" alt="" src="${esc(x.product.img)}"></a>
              <div class="cinfo"><span class="crole">${esc(x.role.label)}</span><b title="${esc(x.product.name)}">${esc(name(x.product))}</b>
                <small>SKU ${esc(x.product.sku || '—')}${a.marca ? ' · ' + esc(a.marca) : ''}</small>
                <small class="ccolor">${dot(a.color)}${esc([a.color, a.acabado].filter(Boolean).join(' · ') || 'Color según foto del producto')}</small>
                ${x.qtyText ? `<small>${esc(x.qtyText)} · ${fmt.format(x.product.price)} la caja</small>` : ''}</div>
              <span class="cprice">${fmt.format(x.cost)}</span></li>`;
          }).join('')}</ul>
          <div class="combo-total"><span>Total de la combinación <small>${c.items.length} productos · IVA incluido${save > 0 ? ` · ${fmt.format(save)} menos que la más cara` : ''}</small></span><b>${fmt.format(c.total)}</b></div>
          <div class="combo-actions">
            <button type="button" class="btn primary use">Usar esta combinación</button>
            ${c.status === 'ok' ? '<button type="button" class="btn big-view">Ver en grande</button>' : ''}
          </div>
        </div>`;
      art.querySelector('.use').onclick = () => useCombo(c);
      const r = art.querySelector('.retry'); if (r) r.onclick = () => runAI(c);
      const v = art.querySelector('.big-view'); if (v) v.onclick = () => openBig(c);
      grid.appendChild(art);
    });
    renderCompare();
  }

  function renderCompare() {
    const box = $('#comboCompare');
    if (combos.length < 2) { box.hidden = true; return; }
    const roles = [];
    combos.forEach((c) => c.items.forEach((x) => { if (!roles.some((r) => r.id === x.role.id)) roles.push(x.role); }));
    const rows = roles.map((r) => `<tr><th scope="row">${esc(r.label)}</th>${combos.map((c) => {
      const x = c.items.find((it) => it.role.id === r.id);
      return `<td>${x ? `<div class="cmp-cell"><img alt="" loading="lazy" src="${esc(x.product.img)}"><span>${esc(name(x.product))}<small>${fmt.format(x.cost)}</small></span></div>` : '<span class="muted">—</span>'}</td>`;
    }).join('')}</tr>`).join('');
    box.innerHTML = `<h4>Compara las propuestas</h4><div class="cmp-scroll"><table class="cmp">
      <thead><tr><th></th>${combos.map((c, i) => `<th scope="col">${esc(c.spec.badge)}<small>Propuesta ${i + 1} · ${esc(c.P.name)}</small></th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th scope="row">Total</th>${combos.map((c) => `<td><b>${fmt.format(c.total)}</b></td>`).join('')}</tr></tfoot></table></div>`;
    box.hidden = false;
  }

  function renderAnalysis() {
    const box = $('#comboAnalysis');
    box.innerHTML = `<div class="ca-text"><svg class="ic"><use href="#i-spark"/></svg><span>${esc(analysis.text)} Con esos colores armamos ${combos.length} propuestas de productos Gilsa: elegante, llamativa, en armonía con tu foto y la de mejor precio.</span></div>
      <div class="ca-pal" aria-label="Colores de tu foto">${analysis.palette.map((p) => `<span><i style="background:${p.hex}"></i>${esc(p.name)}</span>`).join('')}</div>`;
    box.hidden = false;
  }

  function openBig(c) {
    const d = $('#comboDialog');
    d.querySelector('img').src = c.url;
    d.querySelector('h4').textContent = `${c.spec.badge} · ${c.P.name}`;
    d.querySelector('.orig').src = photoURL();
    d.showModal ? d.showModal() : d.setAttribute('open', '');
  }

  const aiItemsOf = (c) => c.items.map((x) => ({ product: x.product, where: x.where || 'objeto' }));
  function runAI(c) {
    if (!AI.enabled()) return;
    c.status = 'busy'; renderCombos();
    AI.generate({ photo: state.photo, items: aiItemsOf(c), space: typeof roomSpace === 'function' ? roomSpace() : state.space, dims: state.dims, loadImage })
      .then((url) => { c.status = 'ok'; c.url = url; })
      .catch((e) => { c.status = 'error'; console.warn('IA combinación:', e); })
      .finally(() => { if (combos.includes(c)) renderCombos(); });
  }

  function create() {
    if (!state.photo || !state.catalog) return;
    analysis = analyze(state.photo);
    forPhoto = state.photoId; forSpace = state.space + '|' + state.roomType;
    const d = state.detected;
    if (d && d.label && !d.pending && d.type !== 'otro' && (state.space === 'bano') === (d.type === 'bano')) analysis.text = `Detectamos ${d.label.toLowerCase()}. ` + analysis.text;
    combos = plan(analysis).map(buildCombo).filter((c) => c.items.length >= 2);
    renderAnalysis();
    $('#comboBtn').innerHTML = '<svg class="ic"><use href="#i-spark"/></svg> Volver a crear';
    renderCombos();
    combos.forEach(runAI); // las 4 propuestas se crean al mismo tiempo
  }

  /** Pone los productos de la propuesta en la vista y en la cotización. */
  async function useCombo(c) {
    const surf = c.items.filter((x) => x.where);
    const objs = c.items.filter((x) => !x.where);
    if (aiMode()) {
      state.layers = state.layers.filter((l) => !(l.type === 'objeto' && objs.length) && !(l.type === 'superficie' && surf.some((x) => x.where === l.kind)));
      surf.forEach((x) => state.layers.push({ id: layerSeq++, type: 'superficie', kind: x.where, product: x.product, tile: null, quad: defaultQuad(x.where), regions: null, scale: 1 }));
      objs.forEach((x) => state.layers.push({ id: layerSeq++, type: 'objeto', product: x.product, x: 0.5, y: 0.62, w: defaultObjectWidth(x.product) }));
      state.selected = null;
      sortLayers();
      const sameSet = state.layers.length === c.items.length;
      if (c.status === 'ok' && sameSet) {
        // La imagen de la propuesta ya es la foto con estos productos: no se paga otra.
        const im = new Image();
        im.onload = () => {
          const job = { key: aiKey(), status: 'ok', url: c.url, img: im, error: '', layers: state.layers.map((l) => ({ ...l })), qty: { ...state.qty } };
          if (typeof aiCache !== 'undefined') aiCache.set(job.key, job);
          state.ai = job; state.view = 'ai';
          if (typeof addVersion === 'function') addVersion(job);
          updateAIStage(); render(); if (typeof showFinal === 'function') showFinal();
        };
        im.src = c.url;
      } else scheduleAI();
      renderLayers(); updateRunning();
    } else {
      for (const x of c.items) await applyProduct(x.product);
    }
    state.mode = objs.length ? 'objeto' : 'piso';
    renderModes(); renderTabs(); renderGrid();
    const stage = document.querySelector('.stage');
    window.scrollTo({ top: stage.getBoundingClientRect().top + window.scrollY - (document.querySelector('.site-header')?.offsetHeight || 0) - 12, behavior: 'smooth' });
    setHint(`Listo: usaste la propuesta «${c.P.name}». Puedes cambiar cualquier producto o tocar "Ver cotización".`);
  }

  /** Botón grande de arriba: crea las propuestas (si hace falta) y baja a verlas. */
  function goToCombos() {
    if (forPhoto !== state.photoId || forSpace !== state.space + '|' + state.roomType || !combos.length) create();
    const sec = $('#combos');
    window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - (document.querySelector('.site-header')?.offsetHeight || 0) - 12, behavior: 'smooth' });
  }

  /** Muestra la sección cuando hay foto y la limpia si cambió la foto o el tipo de espacio. */
  function sync() {
    const sec = $('#combos');
    if (!sec) return;
    const show = !!state.photo;
    sec.hidden = !show;
    const cta = $('#comboCta');
    if (cta) {
      cta.hidden = !show;
      const what = state.space === 'bano' ? 'piso, pared, lavabo, grifería, sanitario, regadera y accesorios'
        : state.roomType === 'cocina' ? 'piso y salpicadero' : 'piso y pared de acento';
      cta.querySelector('.cta-what').textContent = what;
    }
    $('#combosLead').textContent = state.space === 'bano'
      ? 'Leemos los colores y la luz de tu foto y armamos 4 propuestas completas —piso, pared, lavabo o mueble, llave, sanitario, regadera, espejo y toallero— que combinan entre sí. Todo es del catálogo real de Gilsa, con su foto, SKU y precio, y cada propuesta se muestra en tu foto.'
      : 'Leemos los colores y la luz de tu foto y armamos 4 propuestas de piso y pared de acento con materiales que de verdad se usan en ese tipo de espacio. Todo es del catálogo real de Gilsa, con su foto, SKU y precio, y cada propuesta se muestra en tu foto.';
    if ((forPhoto !== state.photoId || forSpace !== state.space + '|' + state.roomType) && combos.length) {
      combos = []; forPhoto = -1; forSpace = '';
      $('#comboGrid').innerHTML = ''; $('#comboCompare').hidden = true; $('#comboAnalysis').hidden = true;
      $('#comboBtn').innerHTML = '<svg class="ic"><use href="#i-spark"/></svg> Crear combinaciones';
    }
  }

  function init() {
    if (!$('#combos')) return;
    $('#comboBtn').onclick = create;
    const ctaBtn = $('#comboCtaBtn'); if (ctaBtn) ctaBtn.onclick = goToCombos;
    $('#comboDialog .close').onclick = () => $('#comboDialog').close();
    $('#comboDialog').addEventListener('click', (e) => { if (e.target.id === 'comboDialog') e.target.close(); });
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-step'] });
    document.querySelectorAll('#spaceChips button').forEach((b) => b.addEventListener('click', sync));
    sync();
  }
  window.COMBOS = { analyze, plan, buildCombo, create, sync, PAL };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
