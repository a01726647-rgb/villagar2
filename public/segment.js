'use strict';
/* Detección automática de piso y paredes en la foto del cliente.
 * Usa SegFormer-B0 entrenado con ADE20K (150 clases de escenas: pared, piso, techo, muebles…),
 * que corre en el navegador con onnxruntime-web. El modelo y el motor viven en public/vendor,
 * así que no depende de servidores externos ni de cuentas de pago.
 *
 * Resultado: para el piso y para cada pared visible, una zona con
 *   quad: 4 esquinas (sup-izq, sup-der, inf-der, inf-izq) normalizadas 0..1 para la perspectiva
 *   mask: canvas pequeño cuyo canal alfa marca los píxeles de esa superficie (los muebles quedan fuera)
 *   widthFrac: qué fracción del ancho de la pared principal ocupa (para la escala de la loseta)
 */
const SEG = (() => {
  const BASE = 'vendor/';
  const MODEL = BASE + 'models/Xenova/segformer-b0-finetuned-ade-512-512/onnx/model_quantized.onnx';
  const WALL = 0, FLOOR = 3, CEILING = 5;
  const SIZE = 512;
  let sessionP = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve;
      s.onerror = () => reject(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }

  function session() {
    if (!sessionP) {
      sessionP = (async () => {
        if (!window.ort) await loadScript(BASE + 'ort/ort.wasm.min.js');
        ort.env.wasm.wasmPaths = new URL(BASE + 'ort/', location.href).href;
        ort.env.wasm.numThreads = 1; // GitHub Pages no permite hilos (sin cross-origin isolation)
        return ort.InferenceSession.create(MODEL, { executionProviders: ['wasm'] });
      })();
      sessionP.catch(() => { sessionP = null; });
    }
    return sessionP;
  }

  /** Clase (0..149) de cada celda de una rejilla de 128×128 sobre la foto.
   * Se guarda por foto: detectar el tipo de espacio y buscar piso/paredes usan el mismo análisis. */
  const memo = new WeakMap();
  function classify(src) {
    if (!memo.has(src)) {
      const p = classifyNow(src);
      p.catch(() => memo.delete(src));
      memo.set(src, p);
    }
    return memo.get(src);
  }
  async function classifyNow(src) {
    const c = document.createElement('canvas');
    c.width = SIZE; c.height = SIZE;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, SIZE, SIZE);
    const px = g.getImageData(0, 0, SIZE, SIZE).data;
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    const N = SIZE * SIZE, data = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 3; k++) data[k * N + i] = (px[i * 4 + k] / 255 - mean[k]) / std[k];
    }
    const sess = await session();
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, SIZE, SIZE]) });
    const t = out[sess.outputNames[0]];
    const [, C, h, w] = t.dims;
    const L = t.data, M = w * h, lab = new Uint8Array(M);
    for (let i = 0; i < M; i++) {
      let best = 0, bv = -Infinity;
      for (let k = 0; k < C; k++) { const v = L[k * M + i]; if (v > bv) { bv = v; best = k; } }
      lab[i] = best;
    }
    return { w, h, lab };
  }

  /** Componentes conexas de una clase; descarta manchas pequeñas. */
  function components(seg, cls, minFrac) {
    const { w, h, lab } = seg, seen = new Uint8Array(w * h), out = [];
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || lab[s] !== cls) continue;
      const pix = [], stack = [s]; seen[s] = 1;
      while (stack.length) {
        const p = stack.pop(); pix.push(p);
        const x = p % w, y = (p / w) | 0;
        const nb = [x > 0 && p - 1, x < w - 1 && p + 1, y > 0 && p - w, y < h - 1 && p + w];
        for (const q of nb) if (q !== false && !seen[q] && lab[q] === cls) { seen[q] = 1; stack.push(q); }
      }
      if (pix.length >= minFrac * w * h) out.push(pix);
    }
    return out;
  }

  /** Recta y = a + b·x ajustada con mínimos cuadrados; `keep` descarta puntos tapados por muebles. */
  function fitLine(pts, keep) {
    let use = pts;
    let a = 0, b = 0;
    for (let it = 0; it < 4; it++) {
      const n = use.length;
      if (n < 2) break;
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const [x, y] of use) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
      const den = n * sxx - sx * sx;
      b = den ? (n * sxy - sx * sy) / den : 0;
      a = (sy - b * sx) / n;
      if (!keep) break;
      const next = pts.filter(([x, y]) => keep(y, a + b * x));
      if (next.length < Math.max(3, pts.length * 0.3) || next.length === use.length) break;
      use = next;
    }
    return { a, b, at: (x) => a + b * x };
  }

  function maskCanvas(seg, pix) {
    const c = document.createElement('canvas');
    c.width = seg.w; c.height = seg.h;
    const g = c.getContext('2d');
    const img = g.createImageData(seg.w, seg.h);
    for (const p of pix) img.data[p * 4 + 3] = 255;
    g.putImageData(img, 0, 0);
    return c;
  }

  /** Piso: borde lejano horizontal y lados que convergen hacia el horizonte (cámara de frente).
   *  La forma exacta (paredes, muebles) la da la máscara; el cuadrilátero solo da la perspectiva. */
  function floorRegion(seg, comps) {
    const { w, h } = seg;
    const pix = comps.flat();
    const top = new Array(w).fill(Infinity);
    let yb = 0;
    for (const p of pix) { const x = p % w, y = (p / w) | 0; if (y < top[x]) top[x] = y; if (y > yb) yb = y; }
    yb += 1;
    const cols = [];
    for (let x = 0; x < w; x++) if (top[x] !== Infinity) cols.push(x);
    if (cols.length < w * 0.15) return null;
    const x0 = cols[0], x1 = cols[cols.length - 1] + 1;
    const ytop = Math.min(...cols.map((x) => top[x])); // el cuadrilátero debe cubrir toda la máscara
    if (yb - ytop < h * 0.06) return null;
    const horizon = Math.min(ytop - (yb - ytop) * 0.6, h * 0.4);
    const vx = (x0 + x1) / 2;
    const t = (yb - horizon) / Math.max(1e-3, ytop - horizon);
    const quad = [[x0, ytop], [x1, ytop], [vx + (x1 - vx) * t, yb], [vx + (x0 - vx) * t, yb]].map(([x, y]) => [x / w, y / h]);
    return { quad, mask: maskCanvas(seg, pix), widthFrac: 1 };
  }

  /** Techo: como el piso pero al revés (la orilla lejana es la de abajo, junto a las paredes). */
  function ceilingRegion(seg, comps) {
    const { w, h } = seg;
    const pix = comps.flat();
    const bot = new Array(w).fill(-1);
    let yt = h;
    for (const p of pix) { const x = p % w, y = (p / w) | 0; if (y > bot[x]) bot[x] = y; if (y < yt) yt = y; }
    const cols = [];
    for (let x = 0; x < w; x++) if (bot[x] >= 0) cols.push(x);
    if (cols.length < w * 0.15) return null;
    const x0 = cols[0], x1 = cols[cols.length - 1] + 1;
    const yb = Math.max(...cols.map((x) => bot[x])) + 1; // el cuadrilátero debe cubrir toda la máscara
    if (yb - yt < h * 0.04) return null;
    const horizon = Math.max(yb + (yb - yt) * 0.6, h * 0.6);
    const vx = (x0 + x1) / 2;
    const t = (horizon - yt) / Math.max(1e-3, horizon - yb);
    const quad = [[vx + (x0 - vx) * t, yt], [vx + (x1 - vx) * t, yt], [x1, yb], [x0, yb]].map(([x, y]) => [x / w, y / h]);
    return { quad, mask: maskCanvas(seg, pix), widthFrac: 1 };
  }

  /** Paredes: cada plano se separa por los quiebres de la línea pared-techo (esquinas del cuarto).
   *  La perspectiva solo se toma de orillas confiables: donde la pared toca el techo o el piso. */
  function wallRegions(seg, comps) {
    const { w, h, lab } = seg, regions = [];
    for (const pix of comps) {
      const top = new Array(w).fill(Infinity), bottom = new Array(w).fill(-1);
      for (const p of pix) { const x = p % w, y = (p / w) | 0; if (y < top[x]) top[x] = y; if (y > bottom[x]) bottom[x] = y; }
      const cols = [];
      for (let x = 0; x < w; x++) if (top[x] !== Infinity) cols.push(x);
      if (cols.length < 6) continue;
      const topOk = (x) => top[x] > 0 && lab[(top[x] - 1) * w + x] === CEILING;
      const botOk = (x) => bottom[x] < h - 1 && lab[(bottom[x] + 1) * w + x] === FLOOR;
      const pieces = [];
      const split = (lo, hi) => {
        const xs = cols.filter((x) => x >= lo && x <= hi);
        const good = xs.filter(topOk);
        if (good.length >= Math.max(8, xs.length * 0.5)) {
          const line = fitLine(good.map((x) => [x, top[x]]));
          let worst = -1, wx = -1;
          for (const x of good) { const r = Math.abs(top[x] - line.at(x)); if (r > worst) { worst = r; wx = x; } }
          if (worst > h * 0.035 && wx - lo > 8 && hi - wx > 8) { split(lo, wx); split(wx + 1, hi); return; }
        }
        if (xs.length) pieces.push([xs[0], xs[xs.length - 1]]);
      };
      split(cols[0], cols[cols.length - 1]);
      for (const [x0, x1] of pieces) {
        const xs = cols.filter((x) => x >= x0 && x <= x1);
        const piecePix = pix.filter((p) => { const x = p % w; return x >= x0 && x <= x1; });
        if (piecePix.length < w * h * 0.01) continue;
        const enough = (n) => n >= Math.max(5, xs.length * 0.3);
        const tg = xs.filter(topOk), bg = xs.filter(botOk);
        let tl = enough(tg.length) ? fitLine(tg.map((x) => [x, top[x]])) : null;
        let bl = enough(bg.length) ? fitLine(bg.map((x) => [x, bottom[x]]), (y, fy) => y >= fy - h * 0.02) : null;
        // Orilla que no se ve: recta simétrica a la otra (o horizontal), pegada al extremo de la pared.
        const slopeT = tl ? tl.b : bl ? -bl.b : 0;
        const slopeB = bl ? bl.b : -slopeT;
        if (!tl) { const c = Math.min(...xs.map((x) => top[x] - slopeT * x)); tl = { at: (x) => c + slopeT * x }; }
        if (!bl) { const c = Math.max(...xs.map((x) => bottom[x] + 1 - slopeB * x)); bl = { at: (x) => c + slopeB * x }; }
        // Recorre las rectas lo necesario para que el cuadrilátero cubra toda la máscara de esta pared.
        const up = Math.max(0, ...xs.map((x) => tl.at(x) - top[x]));
        const down = Math.max(0, ...xs.map((x) => bottom[x] + 1 - bl.at(x)));
        const tl0 = tl, bl0 = bl;
        tl = { at: (x) => tl0.at(x) - up };
        bl = { at: (x) => bl0.at(x) + down };
        const X1 = x1 + 1;
        const quad = [[x0, tl.at(x0)], [X1, tl.at(X1)], [X1, bl.at(X1)], [x0, bl.at(x0)]]
          .map(([x, y]) => [x / w, Math.max(-0.5 * h, Math.min(1.5 * h, y)) / h]);
        if (quad[3][1] - quad[0][1] < 0.05 || quad[2][1] - quad[1][1] < 0.05) continue;
        regions.push({ quad, mask: maskCanvas(seg, piecePix), px: X1 - x0 });
      }
    }
    const widest = Math.max(1, ...regions.map((r) => r.px));
    regions.forEach((r) => { r.widthFrac = r.px / widest; delete r.px; });
    return regions.sort((a, b) => b.widthFrac - a.widthFrac);
  }

  // Muebles de baño que el modelo reconoce (clases de ADE20K): sirven para poner el producto nuevo
  // justo donde está el actual (un sanitario nuevo va donde está el sanitario de la foto).
  const FIXTURES = { toilet: [65], sink: [47], mirror: [27], cabinet: [10, 44], bathtub: [37], shower: [145] };

  /** Caja (0..1) del objeto más grande de cada tipo, con su máscara. */
  function fixtures(seg) {
    const out = {};
    for (const [name, classes] of Object.entries(FIXTURES)) {
      let best = null;
      for (const cls of classes) for (const pix of components(seg, cls, 0.002)) if (!best || pix.length > best.length) best = pix;
      if (!best) continue;
      let x0 = seg.w, y0 = seg.h, x1 = 0, y1 = 0;
      for (const p of best) { const x = p % seg.w, y = (p / seg.w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      out[name] = { x: x0 / seg.w, y: y0 / seg.h, w: (x1 + 1 - x0) / seg.w, h: (y1 + 1 - y0) / seg.h, frac: best.length / seg.lab.length };
    }
    return out;
  }

  /** Línea donde la pared toca el piso, por columna (0..1), para apoyar muebles y estimar la escala. */
  function floorLine(seg) {
    const { w, h, lab } = seg, ys = new Array(w).fill(null);
    for (let x = 0; x < w; x++) for (let y = 1; y < h; y++) if (lab[y * w + x] === FLOOR && lab[(y - 1) * w + x] !== FLOOR) { ys[x] = y / h; break; }
    return ys;
  }

  /** Medidas aproximadas del cuarto con una sola foto (cámara de celular, lente normal).
   * Cada punto donde el piso toca la pared (o un mueble) se proyecta al piso en 3D:
   *   profundidad Z = f·hc / (y − horizonte),  lateral X = (x − cx)·Z / f
   * hc (altura de la cámara) se supone de 1.4 m; si se ve el techo, la proporción piso/techo da el alto del cuarto.
   * El horizonte sale del punto de fuga de las líneas piso-pared laterales (si no, el centro de la foto).
   * Luego tomamos el rectángulo más chico que contiene esos puntos (girando 0–85°) → largo y ancho. */
  function medidas(seg, aspect, focal35) {
    const { w, h, lab } = seg, A = aspect || 4 / 3, cx = A / 2;
    // Distancia focal en unidades de alto de foto: del EXIF (35 mm equivalentes) o la cámara normal de un celular (≈ 26 mm).
    let f = (focal35 > 8 && focal35 < 200 ? focal35 : 26) * Math.hypot(A, 1) / 43.27;
    const floorY = floorLine(seg), ceilY = new Array(w).fill(null);
    for (let x = 0; x < w; x++) {
      if (lab[x] !== CEILING) continue;
      let y = 0; while (y < h - 1 && lab[(y + 1) * w + x] === CEILING) y++;
      if (y < h - 2 && lab[(y + 1) * w + x] === WALL) ceilY[x] = (y + 1) / h;
    }
    const pts = [];
    for (let x = 0; x < w; x++) { const y = floorY[x]; if (y != null && y > 0.05 && y < 0.97) pts.push([(x + 0.5) / w * A, y]); }
    if (pts.length < w * 0.12) return null;
    // Horizonte: rectas por los lados izquierdo y derecho de la línea del piso.
    const fit = (P) => {
      if (P.length < 6) return null;
      let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [x, y] of P) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
      const n = P.length, d = n * sxx - sx * sx; if (Math.abs(d) < 1e-9) return null;
      const b = (n * sxy - sx * sy) / d; return { b, a: (sy - b * sx) / n };
    };
    const ymin = Math.min(...pts.map((p) => p[1]));
    const iMin = pts.findIndex((p) => p[1] < ymin + 0.02);
    let iMax = iMin; pts.forEach((p, i) => { if (p[1] < ymin + 0.02) iMax = i; });
    const L = fit(pts.slice(0, iMin).filter((p) => p[1] > ymin + 0.03)), R = fit(pts.slice(iMax + 1).filter((p) => p[1] > ymin + 0.03));
    // Horizonte con objetos de tamaño conocido apoyados en el piso (puerta, taza, tina, sillón…):
    // su base está a hc/Z bajo el horizonte y su alto mide H/Z → horizonte = base − hc·alto_px/H.
    const REF = [[14, 2.05], [65, 0.76], [37, 0.56], [23, 0.82], [30, 0.85], [19, 0.88], [15, 0.76], [33, 0.76], [45, 0.9]];
    const est = [];
    for (const [cls, H] of REF) for (const pix of components(seg, cls, 0.003)) {
      let x0 = w, y1 = 0, yt = h, onFloor = 0;
      for (const q of pix) { const x = q % w, y = (q / w) | 0; if (y > y1) y1 = y; if (y < yt) yt = y; if (x < x0) x0 = x; }
      if (y1 >= h - 2 || yt <= 0) continue; // cortado por la orilla: no sirve de medida
      for (const q of pix) { const y = (q / w) | 0; if (y >= y1 - 1 && lab[q + w] === FLOOR) onFloor++; }
      if (!onFloor) continue;
      const hpx = (y1 + 1 - yt) / h;
      est.push({ y0: (y1 + 1) / h - 1.4 * hpx / H, wgt: pix.length });
    }
    let y0 = 0.47, fuente = 'centro';
    if (est.length) {
      est.sort((a, b) => a.y0 - b.y0);
      let tot = est.reduce((n, e) => n + e.wgt, 0), acc = 0;
      for (const e of est) { acc += e.wgt; if (acc >= tot / 2) { y0 = Math.min(0.7, Math.max(0.15, e.y0)); break; } }
      fuente = 'objetos';
    } else if (L && R && L.b < -0.15 && R.b > 0.15) {
      const xv = (R.a - L.a) / (L.b - R.b), yv = L.a + L.b * xv;
      if (yv > 0.2 && yv < 0.75 && yv < ymin - 0.03) { y0 = yv; fuente = 'fuga'; }
    }
    if (ymin - y0 < 0.04) y0 = Math.max(0.15, ymin - 0.08);
    // Alto del cuarto: proporción piso/techo en las mismas columnas.
    let hc = 1.4, alto = 2.4, conTecho = false;
    const ratios = [];
    for (let x = 0; x < w; x++) {
      const yf = floorY[x], yc = ceilY[x];
      if (yf != null && yc != null && yf < ymin + 0.05 && yf - y0 > 0.03 && y0 - yc > 0.03) ratios.push((yf - yc) / (yf - y0));
    }
    if (ratios.length > w * 0.08) {
      ratios.sort((a, b) => a - b);
      const H = hc * ratios[ratios.length >> 1];
      if (H >= 2.2 && H <= 3.4) { alto = H; conTecho = true; }
    }
    const P3 = [];
    for (const [x, y] of pts) {
      if (y - y0 < 0.02) continue;
      const Z = f * hc / (y - y0); if (Z > 15) continue;
      P3.push([(x - cx) * Z / f, Z]);
    }
    if (P3.length < 10) return null;
    const q = (arr, t) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(t * (s.length - 1))))]; };
    // Largo: hasta la pared del fondo (la parte más lejana de la línea del piso). Ancho: lo que abarcan los lados.
    let fondo = q(P3.map((p) => p[1]), 0.9);
    const X = P3.map((p) => p[0]);
    // Sin EXIF: si el cuarto sale larguísimo para lo ancho, casi seguro es la cámara gran angular (0.5×) → la mitad de profundidad.
    let gran = false;
    if (!(focal35 > 8) && fondo > 2.6 * Math.max(1, q(X, 0.97) - q(X, 0.03))) { fondo /= 2; f /= 2; gran = true; }
    const best = { du: q(X, 0.97) - q(X, 0.03), dv: fondo };
    const r1 = (v) => Math.round(Math.min(12, Math.max(1, v)) * 10) / 10;
    let a = best.du + 0.2, b = best.dv + 0.5;
    // Baño (vemos taza, tina o regadera): los baños rara vez pasan de ~3.8 × 3 m.
    if ([65, 37, 145].some((c) => lab.includes(c))) { const lo = Math.min(a, b), hi = Math.max(a, b); a = Math.min(hi, 3.8); b = Math.min(lo, 3); }
    return { l: r1(Math.max(a, b)), w: r1(Math.min(a, b)), h: Math.round(alto * 10) / 10, conTecho, fuente, gran };
  }

  /** Analiza la foto. Devuelve { piso: [zonas], muro: [zonas], objetos, lineaPiso, coverage }. */
  async function analyze(src, opts = {}) {
    const seg = await classify(src);
    const floorComps = components(seg, FLOOR, 0.01);
    const floor = floorComps.length ? floorRegion(seg, floorComps) : null;
    const walls = wallRegions(seg, components(seg, WALL, 0.01));
    const ceilComps = components(seg, CEILING, 0.01);
    const ceiling = ceilComps.length ? ceilingRegion(seg, ceilComps) : null;
    const count = (c) => seg.lab.reduce((n, v) => n + (v === c), 0);
    return {
      piso: floor ? [floor] : [],
      muro: walls,
      techo: ceiling ? [ceiling] : [],
      objetos: fixtures(seg),
      lineaPiso: floorLine(seg),
      medidas: medidas(seg, (src.naturalWidth || src.videoWidth || src.width) / (src.naturalHeight || src.videoHeight || src.height), opts.focal35),
      coverage: { piso: count(FLOOR) / seg.lab.length, muro: count(WALL) / seg.lab.length, techo: count(CEILING) / seg.lab.length },
    };
  }

  /** Qué tipo de espacio es la foto, según los objetos que reconoce el modelo (clases de ADE20K).
   * Devuelve { type, label, found: ['inodoro', …] }. */
  const ROOM_CLASSES = {
    toilet: 65, bathtub: 37, shower: 145, sink: 47, towel: 81, mirror: 27,
    stove: 71, oven: 118, refrigerator: 50, island: 73, microwave: 124, dishwasher: 129, counter: 45, countertop: 70, cabinet: 10,
    swivel: 75, desk: 33, monitor: 143, computer: 74, crt: 141, screen: 130, chair: 19, table: 15,
    bed: 7, pillow: 57, wardrobe: 35, sofa: 23, armchair: 30, coffee: 64, cushion: 39, fireplace: 49, tv: 89,
    sky: 2, tree: 4, grass: 9, plant: 17,
  };
  const ES = { toilet: 'inodoro', bathtub: 'tina', shower: 'regadera', sink: 'lavabo', stove: 'estufa', oven: 'horno', refrigerator: 'refrigerador',
    island: 'isla de cocina', swivel: 'sillas de oficina', desk: 'escritorio', monitor: 'monitor', computer: 'computadora', screen: 'pantalla',
    chair: 'sillas', table: 'mesa', bed: 'cama', wardrobe: 'clóset', sofa: 'sofá', armchair: 'sillón', coffee: 'mesa de centro', fireplace: 'chimenea',
    tv: 'televisión', sky: 'cielo', tree: 'árboles', grass: 'pasto' };
  const LABEL = { bano: 'Baño', cocina: 'Cocina', oficina: 'Oficina / sala de juntas', sala: 'Sala / estancia', comedor: 'Comedor',
    recamara: 'Recámara', exterior: 'Terraza / exterior', otro: 'Otro espacio interior' };
  async function roomType(src) {
    const seg = await classify(src);
    const N = seg.lab.length, cnt = new Uint32Array(160);
    for (let i = 0; i < N; i++) cnt[seg.lab[i]]++;
    const f = {};
    for (const [k, c] of Object.entries(ROOM_CLASSES)) f[k] = cnt[c] / N;
    const has = (k, t = 0.002) => f[k] > t;
    const kitchenApp = f.stove + f.oven + f.refrigerator + f.island + f.microwave + f.dishwasher;
    const score = {
      bano: (has('toilet', 0.002) ? 1 : 0) + (has('bathtub', 0.008) ? 1 : 0) + (has('shower', 0.008) ? 1 : 0) + (kitchenApp < 0.01 && has('sink', 0.004) ? 0.6 : 0) + (has('towel') ? 0.2 : 0),
      cocina: (kitchenApp > 0.01 ? 1 : 0) + (f.counter + f.countertop > 0.04 ? 0.6 : 0) + (f.cabinet > 0.08 ? 0.3 : 0) + (has('island', 0.01) ? 0.6 : 0),
      oficina: (has('swivel', 0.004) ? 1 : 0) + (has('monitor') || has('computer') || has('crt') || has('screen', 0.004) ? 0.6 : 0) + (has('desk', 0.01) ? 0.5 : 0) + (f.chair + f.swivel > 0.06 && f.table > 0.04 ? 0.6 : 0),
      recamara: (has('bed', 0.04) ? 1.3 : 0) + (has('pillow') ? 0.3 : 0) + (has('wardrobe', 0.02) ? 0.2 : 0),
      sala: (has('sofa', 0.02) ? 1 : 0) + (has('armchair', 0.01) ? 0.4 : 0) + (has('coffee', 0.005) ? 0.4 : 0) + (has('fireplace', 0.01) ? 0.3 : 0) + (has('tv', 0.005) ? 0.2 : 0),
      comedor: (f.table > 0.04 && f.chair > 0.02 ? 0.9 : 0),
      exterior: (f.sky + f.tree + f.grass > 0.2 ? 1.1 : 0),
    };
    const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
    const type = best[1] >= 0.6 ? best[0] : 'otro';
    const found = Object.keys(ES).filter((k) => f[k] > 0.004).sort((a, b) => f[b] - f[a]).slice(0, 4).map((k) => ES[k]);
    return { type, label: LABEL[type], found, score };
  }

  return { analyze, roomType, LABEL, warmup: () => session().then(() => true, () => false) };
})();
