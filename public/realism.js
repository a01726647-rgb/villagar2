'use strict';
/* Realismo del montaje sin IA (gratis, todo en el navegador).
 *
 * Lo que hace que un piso o un mueble "se vea pegado" y cómo se corrige aquí:
 *  1. Orillas: la detección viene en una rejilla gruesa (128×128) y deja manchas. Se afina con un
 *     filtro guiado por la foto, así la orilla sigue los bordes reales (zoclo, muebles, ventanas).
 *  2. Luz: el material nuevo recibe la luz de la foto (más oscuro bajo el lavabo y en las esquinas,
 *     más claro junto a la ventana). Se calcula en luz lineal, como una cámara.
 *  3. Color de la luz: un foco cálido pinta todo un poco amarillo; el material nuevo también.
 *  4. Reflejos: pisos brillantes o pulidos reflejan suavemente lo que está encima.
 *  5. Grano y nitidez: la foto de un teléfono tiene ruido; el material nuevo también, para que
 *     no se vea "de computadora".
 *  6. Recorte de muebles: fondo de estudio fuera sin halos blancos, con sombra de contacto.
 */
const REAL = (() => {
  // ---- sRGB <-> lineal (tablas) ----
  const S2L = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; S2L[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const L2S = new Uint8ClampedArray(4097);
  for (let i = 0; i <= 4096; i++) { const c = i / 4096; L2S[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
  const toS = (v) => L2S[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];

  // ---- filtros de caja O(n) sobre mapas Float32 de w×h ----
  function boxBlur(src, w, h, r) {
    if (r < 1) return src.slice();
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const o = y * w; let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = acc / (2 * r + 1);
        acc += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = acc / (2 * r + 1);
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }
  const blur2 = (a, w, h, r) => boxBlur(boxBlur(a, w, h, Math.max(1, r >> 1)), w, h, Math.max(1, r - (r >> 1))); // ≈ gaussiano

  /** Filtro guiado (He et al.): suaviza `p` respetando los bordes de la guía `I`. */
  function guided(I, p, w, h, r, eps) {
    const n = w * h, Ip = new Float32Array(n), II = new Float32Array(n);
    for (let i = 0; i < n; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
    const mI = boxBlur(I, w, h, r), mp = boxBlur(p, w, h, r), mIp = boxBlur(Ip, w, h, r), mII = boxBlur(II, w, h, r);
    const a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = mII[i] - mI[i] * mI[i], cov = mIp[i] - mI[i] * mp[i];
      a[i] = cov / (v + eps); b[i] = mp[i] - a[i] * mI[i];
    }
    const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r), q = new Float32Array(n);
    for (let i = 0; i < n; i++) q[i] = ma[i] * I[i] + mb[i];
    return q;
  }

  /** Quita de un mapa binario las manchas conexas más pequeñas que `min` píxeles. */
  function dropSmall(map, w, h, min) {
    const seen = new Uint8Array(w * h);
    for (let s = 0; s < w * h; s++) {
      if (!map[s] || seen[s]) continue;
      const pix = [], st = [s]; seen[s] = 1;
      while (st.length) {
        const p = st.pop(); pix.push(p);
        const x = p % w;
        if (x > 0 && map[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
        if (x < w - 1 && map[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
        if (p >= w && map[p - w] && !seen[p - w]) { seen[p - w] = 1; st.push(p - w); }
        if (p < w * (h - 1) && map[p + w] && !seen[p + w]) { seen[p + w] = 1; st.push(p + w); }
      }
      if (pix.length < min) for (const p of pix) map[p] = 0;
    }
  }

  /** Muestra bilineal de un mapa w×h en coordenadas 0..1. */
  function sampler(map, w, h) {
    return (u, v) => {
      const x = Math.min(w - 1.001, Math.max(0, u * w - 0.5)), y = Math.min(h - 1.001, Math.max(0, v * h - 0.5));
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
      return (map[i] * (1 - fx) + map[i + 1] * fx) * (1 - fy) + (map[i + w] * (1 - fx) + map[i + w + 1] * fx) * fy;
    };
  }

  /** Datos de la foto a resolución de trabajo (lado mayor ~640 px) y a resolución del lienzo. */
  function analyzePhoto(photo, W, H) {
    const s = Math.min(1, 640 / Math.max(W, H));
    const w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(photo, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h;
    const lum = new Float32Array(n), lin = new Float32Array(n), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
    let sr = 0, sg = 0, sb = 0;
    for (let i = 0; i < n; i++) {
      const r = S2L[d[i * 4]], gg = S2L[d[i * 4 + 1]], b = S2L[d[i * 4 + 2]];
      R[i] = r; G[i] = gg; B[i] = b;
      lin[i] = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
      lum[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
      sr += r; sg += gg; sb += b;
    }
    // Color de la luz ("mundo gris"): suave, para no teñir de más con paredes de color.
    const sl = (sr + sg + sb) / 3 || 1;
    const tint = [sr / sl, sg / sl, sb / sl].map((t) => 1 + 0.45 * (t - 1));
    const tl = (tint[0] * 0.2126 + tint[1] * 0.7152 + tint[2] * 0.0722);
    for (let k = 0; k < 3; k++) tint[k] /= tl;
    // Ruido de la foto: diferencia con una versión suavizada (mediana de valores absolutos).
    const sm = boxBlur(lum, w, h, 1), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[Math.min(255, (Math.abs(lum[i] - sm[i]) * 2550) | 0)]++;
    let acc = 0, med = 0;
    for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= n / 2) { med = k / 2550; break; } }
    const noise = Math.min(0.03, Math.max(0.004, med * 1.48 * (Math.max(W, H) / Math.max(w, h)) ** 0.5));
    return { w, h, lum, lin, R, G, B, tint, noise, W, H };
  }

  /** Máscara fina (0..1) a resolución de trabajo, a partir de la máscara gruesa del modelo. */
  function refineMask(P, coarse) {
    const { w, h, lum } = P;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(coarse, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, p = new Float32Array(n);
    for (let i = 0; i < n; i++) p[i] = d[i * 4 + 3] / 255;
    // Dos pasadas: una amplia que ubica la orilla y otra fina que la pega al borde real.
    let q = guided(lum, p, w, h, Math.max(4, Math.round(w / 70)), 0.002);
    q = guided(lum, q, w, h, Math.max(2, Math.round(w / 200)), 0.0008);
    let out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = Math.min(1, Math.max(0, (q[i] - 0.32) / 0.36)); out[i] = t * t * (3 - 2 * t); }
    out = byColor(P, out);
    // Última pasada fina para que la orilla quede pegada al borde real.
    q = guided(lum, out, w, h, Math.max(2, Math.round(w / 260)), 0.0005);
    for (let i = 0; i < n; i++) { const t = Math.min(1, Math.max(0, (q[i] - 0.25) / 0.5)); out[i] = t * t * (3 - 2 * t); }
    return out;
  }

  /**
   * Corrige la máscara con el color de la superficie original:
   *  - agrega lo que tiene el mismo color y está pegado (halos junto a ventanas, techo y zoclo);
   *  - quita lo que tiene otro color o es mucho más oscuro/claro (repisas, toallas, frascos, muebles).
   * El color se compara sin la luz (proporciones R/G y B/G), así una sombra no cuenta como "otro color".
   */
  function byColor(P, mask) {
    const { w, h, R, G, B, lin } = P, n = w * h, eps = 0.004;
    const crg = new Float32Array(n), cbg = new Float32Array(n);
    for (let i = 0; i < n; i++) { crg[i] = Math.log((R[i] + eps) / (G[i] + eps)); cbg[i] = Math.log((B[i] + eps) / (G[i] + eps)); }
    // Color y luz "esperados" de la superficie alrededor de cada punto (promedios locales dentro de la máscara):
    // la luz de una ventana es más fría que la de un foco, así que no se compara contra un solo color.
    const m = new Float32Array(n), lm = new Float32Array(n), cm1 = new Float32Array(n), cm2 = new Float32Array(n);
    let cnt = 0;
    for (let i = 0; i < n; i++) { const a = mask[i] > 0.6 ? 1 : 0; cnt += a; m[i] = a; lm[i] = lin[i] * a; cm1[i] = crg[i] * a; cm2[i] = cbg[i] * a; }
    if (cnt < 80) return mask;
    const r = Math.max(6, Math.round(Math.max(w, h) / 24));
    const bd = blur2(m, w, h, r), bn = blur2(lm, w, h, r), b1 = blur2(cm1, w, h, r), b2 = blur2(cm2, w, h, r);
    const obj = new Float32Array(n), same = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (bd[i] < 0.01) continue;
      const dc = Math.abs(crg[i] - b1[i] / bd[i]) + Math.abs(cbg[i] - b2[i] / bd[i]);
      const dl = Math.log((lin[i] + 0.01) / (bn[i] / bd[i] + 0.01)); // < 0 más oscuro (sombra), > 0 más claro
      if (mask[i] > 0.3 && (dc > 0.2 || dl > 0.5 || dl < -1.3)) obj[i] = 1;
      if (dc < 0.09 && dl < 0.45 && dl > -0.9) same[i] = 1;
    }
    // Crecer en varias pasadas sobre lo que es "la misma superficie" (halos junto a ventanas, techo, zoclo).
    let grown = mask.slice();
    const step = Math.max(2, Math.round(Math.max(w, h) / 110));
    for (let it = 0; it < 6; it++) {
      const near = boxBlur(grown, w, h, step);
      for (let i = 0; i < n; i++) if (grown[i] < 0.5 && same[i] && near[i] > 0.08) grown[i] = 1;
    }
    dropSmall(obj, w, h, Math.round(n * 0.0004)); // motas sueltas (juntas, manchas): no son objetos
    const objB = boxBlur(obj, w, h, 1), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = Math.min(1, Math.max(0, (objB[i] - 0.3) / 0.3));
      out[i] = grown[i] * (1 - t * t * (3 - 2 * t));
    }
    return out;
  }
  /** Máscara de un cuadrilátero marcado a mano (orillas suaves de 1 px). */
  function quadMask(P, quad) {
    const { w, h } = P;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.beginPath(); quad.forEach(([x, y], k) => (k ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h))); g.closePath();
    g.fillStyle = '#000'; g.fill();
    const d = g.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
    return out;
  }

  /** Luz de la zona: cuánto más clara u oscura está cada parte respecto al promedio (en luz lineal). */
  function lightOf(P, mask, kind) {
    const { w, h, lin } = P, n = w * h;
    const m = new Float32Array(n), lm = new Float32Array(n);
    let sum = 0, cnt = 0;
    for (let i = 0; i < n; i++) { const a = mask[i] > 0.5 ? 1 : 0; m[i] = a; lm[i] = lin[i] * a; if (a) { sum += lin[i]; cnt++; } }
    const mean = cnt ? sum / cnt : 0.2;
    // Escala grande: luz general (borra el dibujo de la loseta vieja). Escala media: sombras de muebles.
    const rB = Math.max(6, Math.round(Math.max(w, h) / 22)), rM = Math.max(2, Math.round(Math.max(w, h) / 90));
    const bigN = blur2(lm, w, h, rB), bigD = blur2(m, w, h, rB), midN = blur2(lm, w, h, rM), midD = blur2(m, w, h, rM);
    const ratio = new Float32Array(n), ao = blur2(m, w, h, Math.max(2, Math.round(Math.max(w, h) / 120)));
    for (let i = 0; i < n; i++) {
      const big = bigD[i] > 1e-3 ? bigN[i] / bigD[i] : mean;
      const mid = midD[i] > 1e-3 ? midN[i] / midD[i] : big;
      // La sombra media solo oscurece (contacto con muebles); no trae de vuelta las juntas viejas.
      const shadow = Math.min(1, Math.pow(mid / Math.max(1e-4, big), 0.8));
      const occl = 1 - (kind === 'piso' ? 0.22 : 0.14) * (1 - Math.min(1, ao[i] * 1.15));
      ratio[i] = Math.min(1.7, Math.max(0.12, (big / Math.max(1e-4, mean)) * shadow * occl));
    }
    // Exposición: un material blanco en un cuarto oscuro no debe verse como en el estudio.
    const exposure = Math.min(1.02, Math.max(0.5, Math.pow(mean / 0.3, 0.35)));
    return { ratio, mean, exposure };
  }

  /** Brillo del acabado: 0 = mate, 1 = pulido/brillante. */
  function glossOf(p) {
    const t = ((p.attrs && p.attrs.acabado) || '') + ' ' + (p.name || '');
    if (/pulid|brillant|glossy|espejo/i.test(t) && !/semibrill/i.test(t)) return 1;
    if (/lappato|satin|semibrill|semi brill|semipulid/i.test(t)) return 0.45;
    return 0;
  }

  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.41;

  /**
   * Junta todo: textura en perspectiva (tex, W×H RGBA) + luz y máscara de la foto.
   * Devuelve un ImageData listo para dibujar encima de la foto.
   */
  function composite(P, tex, photoFull, mask, light, opts) {
    const { W, H } = P, out = new ImageData(W, H), o = out.data, t = tex.data, ph = photoFull.data;
    const mS = sampler(mask, P.w, P.h), rS = sampler(light.ratio, P.w, P.h);
    const [tr, tg, tb] = P.tint, E = light.exposure, gloss = opts.gloss || 0, grain = P.noise * 0.9;
    // Para el reflejo: la orilla de arriba de la zona por columna (y del piso que toca la pared).
    let topY = null;
    if (gloss > 0) {
      topY = new Float32Array(W);
      for (let x = 0; x < W; x++) {
        const u = (x + 0.5) / W; let y0 = 1;
        for (let k = 0; k < P.h; k++) { if (mask[k * P.w + Math.min(P.w - 1, (u * P.w) | 0)] > 0.5) { y0 = k / P.h; break; } }
        topY[x] = y0 * H;
      }
    }
    seed = 12345;
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / H;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, u = (x + 0.5) / W;
        const a = mS(u, v) * (t[i + 3] / 255);
        if (a < 0.003) continue;
        const L = rS(u, v) * E;
        let r = S2L[t[i]] * L * tr, g = S2L[t[i + 1]] * L * tg, b = S2L[t[i + 2]] * L * tb;
        if (gloss > 0) {
          const y0 = topY[x], ry = Math.round(2 * y0 - y);
          if (ry >= 0 && ry < H && y > y0) {
            const depth = 1 - Math.min(1, (y - y0) / Math.max(1, H - y0)); // más reflejo al fondo (Fresnel)
            const k = gloss * (0.05 + 0.2 * depth * depth);
            const j = (ry * W + x) * 4;
            r = r * (1 - k) + S2L[ph[j]] * k; g = g * (1 - k) + S2L[ph[j + 1]] * k; b = b * (1 - k) + S2L[ph[j + 2]] * k;
          }
        }
        const n = gauss() * grain;
        o[i] = Math.max(0, Math.min(255, toS(r) + n * 255));
        o[i + 1] = Math.max(0, Math.min(255, toS(g) + n * 255));
        o[i + 2] = Math.max(0, Math.min(255, toS(b) + n * 255));
        o[i + 3] = Math.round(a * 255);
      }
    }
    return out;
  }

  /**
   * Recorte del producto: quita el fondo de estudio (blanco o gris claro) sin comerse las piezas blancas
   * y sin dejar halo. Devuelve un canvas con transparencia, recortado al producto.
   */
  function cutout(img, opts = {}) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    let data;
    try { data = g.getImageData(0, 0, W, H); } catch { return c; }
    const px = data.data, n = W * H;
    // Color del fondo: mediana de la orilla.
    const border = [];
    for (let x = 0; x < W; x += 2) border.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y += 2) border.push(y * W, y * W + W - 1);
    const med = (k) => { const v = border.map((p) => px[p * 4 + k]).sort((a, b) => a - b); return v[v.length >> 1]; };
    const bg = [med(0), med(1), med(2)];
    const dist = (p) => Math.max(Math.abs(px[p * 4] - bg[0]), Math.abs(px[p * 4 + 1] - bg[1]), Math.abs(px[p * 4 + 2] - bg[2]));
    const tol = 9;
    const alpha = new Float32Array(n).fill(1), seen = new Uint8Array(n), stack = [];
    if (opts.convex) {
      // Espejos y botiquines: el cristal es casi del color del fondo. Se quita solo el fondo de afuera,
      // recorriendo cada fila y columna desde las orillas hasta tocar el producto (no entra por huecos).
      const bgAt = (p) => dist(p) <= tol;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W && bgAt(y * W + x); x++) alpha[y * W + x] = 0;
        for (let x = W - 1; x >= 0 && bgAt(y * W + x); x--) alpha[y * W + x] = 0;
      }
      for (let x = 0; x < W; x++) {
        for (let y = 0; y < H && bgAt(y * W + x); y++) alpha[y * W + x] = 0;
        for (let y = H - 1; y >= 0 && bgAt(y * W + x); y--) alpha[y * W + x] = 0;
      }
    } else for (const p of border) if (dist(p) <= tol * 2.2) stack.push(p);
    while (stack.length) {
      const p = stack.pop();
      if (seen[p]) continue;
      seen[p] = 1;
      const d = dist(p);
      if (d > tol * 2.2) continue;
      alpha[p] = d <= tol ? 0 : (d - tol) / (tol * 1.2); // transición suave en la orilla
      if (d > tol) continue; // la orilla no sigue creciendo hacia adentro
      const x = p % W, y = (p / W) | 0;
      if (x > 0) stack.push(p - 1); if (x < W - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - W); if (y < H - 1) stack.push(p + W);
    }
    // Suavizar la orilla 1 px y quitar el tono del fondo que se quedó pegado (descontaminación).
    const a2 = boxBlur(alpha, W, H, 1);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let p = 0; p < n; p++) {
      const a = Math.min(alpha[p], a2[p] * 1.15);
      if (a < 0.02) { px[p * 4 + 3] = 0; continue; }
      if (a < 0.98) for (let k = 0; k < 3; k++) px[p * 4 + k] = Math.max(0, Math.min(255, (px[p * 4 + k] - (1 - a) * bg[k]) / a));
      px[p * 4 + 3] = Math.round(a * 255);
      const x = p % W, y = (p / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    g.putImageData(data, 0, 0);
    if (x1 < 0) return c;
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  /** Luz de la foto en un punto (relativa al promedio) y dirección de la luz (−1 izquierda … 1 derecha). */
  function lightAt(P, u, v) {
    const { w, h, lin } = P;
    if (!P._smooth) {
      P._smooth = blur2(lin, w, h, Math.max(4, Math.round(w / 16)));
      let s = 0; for (let i = 0; i < lin.length; i++) s += lin[i];
      P._mean = s / lin.length;
      let l = 0, r = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (x < w / 2) l += lin[y * w + x]; else r += lin[y * w + x]; }
      P._dir = Math.max(-1, Math.min(1, (r - l) / Math.max(1e-4, r + l) * 3));
    }
    const k = sampler(P._smooth, w, h)(u, v) / Math.max(1e-4, P._mean);
    return { level: Math.min(1.25, Math.max(0.55, Math.pow(k, 0.45))), dir: P._dir };
  }

  /**
   * Ajusta un producto recortado a la luz de la foto: brillo del lugar, color de la luz, un poco más oscuro
   * abajo (como cualquier objeto real), el lado contrario a la luz más oscuro, y el mismo grano.
   */
  function shadeObject(cut, P, u, v) {
    const { level, dir } = lightAt(P, u, v);
    const W = cut.width, H = cut.height;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(cut, 0, 0);
    let d;
    try { d = g.getImageData(0, 0, W, H); } catch { return cut; }
    const px = d.data, [tr, tg, tb] = P.tint, grain = P.noise * 0.8;
    seed = 777;
    for (let y = 0; y < H; y++) {
      const vert = 1.04 - 0.16 * (y / H); // arriba recibe más luz que abajo
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (!px[i + 3]) continue;
        const side = 1 + dir * 0.07 * ((x / W) - 0.5) * 2; // el lado de la luz, un poco más claro
        const L = level * vert * side * 0.97, n = gauss() * grain * 255;
        px[i] = Math.max(0, Math.min(255, toS(S2L[px[i]] * L * tr) + n));
        px[i + 1] = Math.max(0, Math.min(255, toS(S2L[px[i + 1]] * L * tg) + n));
        px[i + 2] = Math.max(0, Math.min(255, toS(S2L[px[i + 2]] * L * tb) + n));
      }
    }
    g.putImageData(d, 0, 0);
    return c;
  }

  return { analyzePhoto, refineMask, quadMask, lightOf, glossOf, composite, cutout, shadeObject, lightAt };
})();
