// Muebles del recorrido 3D, hechos con formas simples (sin modelos descargados).
// Cada mueble: origen en el piso, al centro de su huella; el frente mira hacia +Z.
import * as THREE from 'three';

const matCache = new Map();
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0,
      transparent: o.opacity != null, opacity: o.opacity ?? 1, emissive: o.emissive || '#000000', emissiveIntensity: o.ei ?? 1 }));
  }
  return matCache.get(key);
}
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const lighten = (hex, k) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k).getHexString();

function box(g, w, h, d, color, x = 0, y = 0, z = 0, o) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color, o) : color);
  m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function cyl(g, rt, rb, h, color, x = 0, y = 0, z = 0, seg = 16, o) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, o));
  m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function sph(g, r, color, x, y, z, sx = 1, sy = 1, sz = 1, o) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, o));
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m;
}
const legs4 = (g, w, d, h, r, color, inset = 0.06) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, r, r * 0.8, h, color, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 8);
};

// Texturas de cuadros y tapetes, generadas con una semilla.
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const texCache = new Map();
export function artTexture(seed, colors, kind = 'abstracto') {
  const key = seed + kind + colors.join();
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const x = c.getContext('2d'), r = rng(seed);
  const pick = () => colors[Math.floor(r() * colors.length)];
  x.fillStyle = colors[0]; x.fillRect(0, 0, 256, 192);
  const style = seed % 4;
  if (style === 0) { // bloques de color
    for (let i = 0; i < 5; i++) { x.fillStyle = pick(); x.globalAlpha = 0.85; x.fillRect(r() * 200, r() * 150, 40 + r() * 120, 30 + r() * 90); }
  } else if (style === 1) { // círculos
    for (let i = 0; i < 4; i++) { x.fillStyle = pick(); x.beginPath(); x.arc(r() * 256, r() * 192, 20 + r() * 70, 0, 7); x.fill(); }
  } else if (style === 2) { // horizonte / paisaje
    x.fillStyle = pick(); x.fillRect(0, 96 + r() * 40, 256, 192);
    x.fillStyle = pick(); x.beginPath(); x.arc(60 + r() * 140, 70, 22 + r() * 20, 0, 7); x.fill();
    x.strokeStyle = pick(); x.lineWidth = 3; x.beginPath(); x.moveTo(0, 120); for (let i = 0; i <= 8; i++) x.lineTo(i * 32, 100 + r() * 40); x.stroke();
  } else { // líneas
    x.lineWidth = 6 + r() * 10;
    for (let i = 0; i < 7; i++) { x.strokeStyle = pick(); x.beginPath(); x.moveTo(r() * 256, 0); x.bezierCurveTo(r() * 256, 96, r() * 256, 96, r() * 256, 192); x.stroke(); }
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t); return t;
}
export function rugTexture(pattern, c1, c2) {
  const key = 'rug' + pattern + c1 + c2;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = c2; x.fillStyle = c2;
  if (pattern === 'rayas') { for (let i = 0; i < 256; i += 32) x.fillRect(i, 0, 12, 256); }
  else if (pattern === 'patron') {
    x.lineWidth = 6; x.strokeRect(14, 14, 228, 228); x.strokeRect(30, 30, 196, 196);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.moveTo(64 + i * 43, 48 + j * 54); x.lineTo(80 + i * 43, 72 + j * 54); x.lineTo(64 + i * 43, 96 + j * 54); x.lineTo(48 + i * 43, 72 + j * 54); x.closePath(); x.fill(); }
  } else if (pattern === 'borde') { x.lineWidth = 14; x.strokeRect(16, 16, 224, 224); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t); return t;
}

/* ---------- constructores ---------- */
// p = { c1: color principal, c2: secundario, wood, metal, accent, art: [colores], seed, var, H (alto del techo), rich (más accesorios) }
const B = {
  sofa(g, p) {
    const w = p.var === 'chico' ? 1.6 : 2.1, d = 0.92, raised = p.var === 'patas';
    const y0 = raised ? 0.14 : 0.02;
    if (raised) legs4(g, w - 0.1, d - 0.1, 0.14, 0.025, p.metal);
    box(g, w, 0.28, d, p.c1, 0, y0, 0);
    box(g, w, 0.5, 0.2, p.c1, 0, y0 + 0.2, -d / 2 + 0.1);
    for (const s of [-1, 1]) box(g, 0.18, 0.36, d, shade(p.c1, 0.92), s * (w / 2 - 0.09), y0 + 0.2, 0);
    const n = w > 1.8 ? 3 : 2, cw = (w - 0.36) / n;
    for (let i = 0; i < n; i++) box(g, cw - 0.02, 0.14, d - 0.26, lighten(p.c1, 0.08), -w / 2 + 0.18 + cw * (i + 0.5), y0 + 0.28, 0.06);
    if (p.rich) for (let i = 0; i < 3; i++) {
      const m = box(g, 0.38, 0.36, 0.12, i % 2 ? p.c2 : p.accent, -w / 2 + 0.45 + i * (w - 0.9) / 2, y0 + 0.4, -d / 2 + 0.28);
      m.rotation.x = -0.25;
    }
    return { w, d, h: y0 + 0.7 };
  },
  sillon(g, p) {
    const w = 0.85, d = 0.85;
    legs4(g, w - 0.1, d - 0.1, 0.16, 0.02, p.wood);
    box(g, w, 0.24, d, p.c1, 0, 0.16, 0);
    box(g, w, 0.46, 0.16, p.c1, 0, 0.36, -d / 2 + 0.08);
    for (const s of [-1, 1]) box(g, 0.14, 0.24, d, shade(p.c1, 0.92), s * (w / 2 - 0.07), 0.36, 0);
    if (p.rich) box(g, 0.36, 0.34, 0.12, p.accent, 0, 0.46, -d / 2 + 0.24).rotation.x = -0.25;
    return { w, d, h: 0.82 };
  },
  mesa_centro(g, p) {
    const round = p.var === 'redonda', w = round ? 0.9 : 1.1, d = round ? 0.9 : 0.6;
    if (round) { cyl(g, 0.45, 0.45, 0.04, p.c1, 0, 0.38, 0, 32); cyl(g, 0.06, 0.12, 0.38, p.metal); }
    else { box(g, w, 0.04, d, p.c1, 0, 0.38, 0); legs4(g, w, d, 0.38, 0.02, p.metal, 0.08); }
    if (p.rich) { box(g, 0.24, 0.05, 0.17, p.c2, -0.15, 0.42, 0); box(g, 0.2, 0.04, 0.15, p.accent, -0.15, 0.47, 0); cyl(g, 0.05, 0.07, 0.2, p.accent, 0.2, 0.42, 0); }
    return { w, d, h: 0.45 };
  },
  mesa_comedor(g, p) {
    if (p.var === 'redonda') { cyl(g, 0.6, 0.6, 0.04, p.c1, 0, 0.72, 0, 40); cyl(g, 0.08, 0.25, 0.72, p.metal); return { w: 1.2, d: 1.2, h: 0.76 }; }
    const w = p.var === 'larga' ? 2.0 : 1.6, d = 0.9;
    box(g, w, 0.05, d, p.c1, 0, 0.71, 0); legs4(g, w, d, 0.71, 0.03, p.metal, 0.1);
    if (p.rich) { cyl(g, 0.07, 0.1, 0.25, p.accent, 0, 0.76, 0); sph(g, 0.12, '#6f8f5a', 0, 1.06, 0); }
    return { w, d, h: 0.76 };
  },
  silla(g, p) {
    const w = 0.46, d = 0.5;
    legs4(g, w - 0.04, d - 0.04, 0.45, 0.015, p.metal);
    box(g, w, 0.05, d, p.c1, 0, 0.45, 0);
    box(g, w, 0.42, 0.04, p.c1, 0, 0.5, -d / 2 + 0.02);
    return { w, d, h: 0.92 };
  },
  banco(g, p) {
    cyl(g, 0.18, 0.18, 0.05, p.c1, 0, 0.7, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; cyl(g, 0.015, 0.015, 0.7, p.metal, Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13, 6); }
    return { w: 0.4, d: 0.4, h: 0.75 };
  },
  cama(g, p) {
    const w = p.var === 'individual' ? 1.0 : p.var === 'king' ? 1.95 : 1.5, d = 2.05;
    box(g, w + 0.06, 0.28, d, p.wood, 0, 0.02, 0);
    box(g, w, 0.22, d - 0.06, '#f4f1ec', 0, 0.3, 0.02);
    box(g, w + 0.04, 0.06, d * 0.68, p.c1, 0, 0.5, d * 0.16);
    box(g, w + 0.08, 0.3, 0.04, p.c1, 0, 0.26, d / 2 + 0.01); // caída del edredón
    box(g, w + 0.1, 1.05, 0.08, p.var === 'tapizada' ? p.c2 : p.wood, 0, 0, -d / 2 + 0.04);
    const np = w > 1.2 ? 2 : 1;
    for (let i = 0; i < np; i++) box(g, w / np - 0.12, 0.13, 0.36, '#fbfaf7', np === 1 ? 0 : (i ? 1 : -1) * w / 4, 0.52, -d / 2 + 0.3);
    if (p.rich) { box(g, w - 0.3, 0.12, 0.1, p.accent, 0, 0.56, -d / 2 + 0.52).rotation.x = -0.3; box(g, w + 0.06, 0.05, 0.5, p.c2, 0, 0.56, d / 2 - 0.4); }
    return { w: w + 0.1, d, h: 1.05 };
  },
  buro(g, p) {
    box(g, 0.45, 0.48, 0.4, p.wood, 0, 0.02, 0); box(g, 0.39, 0.01, 0.01, shade(p.wood, 0.7), 0, 0.32, 0.2);
    cyl(g, 0.06, 0.08, 0.22, p.metal, 0.06, 0.5, -0.03); cyl(g, 0.09, 0.13, 0.16, '#fff2d6', 0.06, 0.72, -0.03, 16, { emissive: '#ffd58a', ei: 0.6 });
    return { w: 0.45, d: 0.4, h: 0.88 };
  },
  ropero(g, p) {
    const w = p.var === 'chico' ? 1.0 : 1.6, d = 0.6;
    box(g, w, 2.1, d, p.c1, 0, 0, 0);
    const n = w > 1.2 ? 3 : 2;
    for (let i = 1; i < n; i++) box(g, 0.01, 2.0, 0.01, shade(p.c1, 0.75), -w / 2 + (w / n) * i, 0.05, d / 2);
    for (let i = 0; i < n; i++) box(g, 0.02, 0.3, 0.03, p.metal, -w / 2 + (w / n) * (i + 0.5) + (i % 2 ? -0.08 : 0.08), 0.9, d / 2 + 0.015);
    return { w, d, h: 2.1 };
  },
  escritorio(g, p) {
    box(g, 1.2, 0.04, 0.6, p.c1, 0, 0.72, 0); legs4(g, 1.2, 0.6, 0.72, 0.02, p.metal, 0.05);
    box(g, 0.55, 0.33, 0.03, '#1d1f22', 0.1, 0.84, -0.18); box(g, 0.08, 0.08, 0.08, '#1d1f22', 0.1, 0.76, -0.18);
    if (p.rich) { cyl(g, 0.05, 0.06, 0.15, p.accent, -0.45, 0.76, -0.15); sph(g, 0.1, '#5e8a4f', -0.45, 1.0, -0.15); }
    return { w: 1.2, d: 0.6, h: 1.2 };
  },
  librero(g, p) {
    const w = 0.9, d = 0.35, h = 1.9;
    for (const s of [-1, 1]) box(g, 0.03, h, d, p.c1, s * (w / 2 - 0.015), 0, 0);
    box(g, w, h, 0.02, shade(p.c1, 0.9), 0, 0, -d / 2 + 0.01);
    const r = rng(p.seed || 7);
    for (let i = 0; i < 5; i++) {
      const y = i * 0.45; box(g, w - 0.06, 0.03, d, p.c1, 0, y, 0);
      if (i < 4) { let x = -w / 2 + 0.06; while (x < w / 2 - 0.12) { const bw = 0.03 + r() * 0.04, bh = 0.24 + r() * 0.12; if (r() > 0.15) box(g, bw, bh, 0.22, p.art[Math.floor(r() * p.art.length)], x + bw / 2, y + 0.03, 0.02); x += bw + 0.005; } }
    }
    box(g, w, 0.03, d, p.c1, 0, h - 0.03, 0);
    return { w, d, h };
  },
  mueble_tv(g, p) {
    box(g, 1.6, 0.45, 0.4, p.c1, 0, 0.05, 0); legs4(g, 1.5, 0.35, 0.05, 0.02, p.metal);
    box(g, 1.25, 0.72, 0.05, '#111214', 0, 0.6, -0.08, { rough: 0.3 }); box(g, 0.25, 0.02, 0.15, '#111214', 0, 0.5, -0.08);
    if (p.rich) { cyl(g, 0.06, 0.08, 0.28, p.accent, 0.62, 0.5, 0.05); }
    return { w: 1.6, d: 0.4, h: 1.32 };
  },
  tapete(g, p) {
    const w = p.var === 'chico' ? 1.6 : p.var === 'grande' ? 2.8 : 2.2, d = p.var === 'chico' ? 1.1 : p.var === 'grande' ? 2.0 : 1.5;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), new THREE.MeshStandardMaterial({ map: rugTexture(p.pattern || 'liso', p.c1, p.c2), roughness: 1 }));
    m.position.y = 0.007; m.receiveShadow = true; g.add(m);
    return { w, d, h: 0.012 };
  },
  planta(g, p) {
    const big = p.var !== 'chica';
    cyl(g, big ? 0.17 : 0.11, big ? 0.13 : 0.09, big ? 0.38 : 0.22, p.c2, 0, 0, 0, 20);
    const r = rng(p.seed || 3), green = ['#4f7d45', '#5f8f4c', '#3f6b3a'];
    for (let i = 0; i < (big ? 9 : 5); i++) {
      const a = r() * 6.28, rad = r() * (big ? 0.16 : 0.08);
      sph(g, big ? 0.16 + r() * 0.08 : 0.09, green[i % 3], Math.cos(a) * rad, (big ? 0.6 : 0.3) + r() * (big ? 0.7 : 0.2), Math.sin(a) * rad, 1, 1.3, 1);
    }
    return { w: big ? 0.45 : 0.3, d: big ? 0.45 : 0.3, h: big ? 1.4 : 0.55 };
  },
  lampara_pie(g, p) {
    cyl(g, 0.15, 0.15, 0.03, p.metal); cyl(g, 0.012, 0.012, 1.45, p.metal, 0, 0.03, 0, 8);
    cyl(g, 0.16, 0.22, 0.3, '#f6efe2', 0, 1.35, 0, 20, { emissive: '#ffd590', ei: 0.7 });
    return { w: 0.4, d: 0.4, h: 1.65 };
  },
  lampara_techo(g, p) {
    const H = p.H || 2.5;
    cyl(g, 0.005, 0.005, 0.7, '#222', 0, H - 0.7, 0, 4);
    const sh = cyl(g, 0.08, 0.26, 0.22, p.var === 'blanca' ? '#efefef' : p.metal, 0, H - 0.92, 0, 24); sh.castShadow = false;
    sph(g, 0.06, '#fff6dc', 0, H - 0.88, 0, 1, 1, 1, { emissive: '#ffe7b0', ei: 1.5 });
    return { w: 0.5, d: 0.5, h: 0 };
  },
  cuadro(g, p) {
    const sizes = { chico: [0.45, 0.6], ancho: [1.2, 0.7], grande: [1.0, 0.8] }, [w, h] = sizes[p.var] || [0.7, 0.55];
    box(g, w + 0.06, h + 0.06, 0.03, p.frame || '#1f1f1f', 0, 0, 0);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artTexture(p.seed || 1, p.art), roughness: 0.9 }));
    pic.position.set(0, (h + 0.06) / 2, 0.016); g.add(pic);
    g.children.forEach((m) => (m.position.y -= (h + 0.06) / 2)); // centrado verticalmente (se cuelga a la altura y)
    return { w: w + 0.06, d: 0.03, h: h + 0.06, wall: true };
  },
  espejo(g, p) {
    box(g, 0.66, 0.86, 0.03, p.metal, 0, -0.43, 0);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), new THREE.MeshStandardMaterial({ color: '#cfd8dc', metalness: 0.9, roughness: 0.08 }));
    m.position.set(0, 0, 0.017); g.add(m);
    return { w: 0.66, d: 0.03, h: 0.86, wall: true };
  },
  cocina_barra(g, p) {
    const w = p.var === 'chica' ? 0.6 : 1.0, d = 0.6;
    box(g, w, 0.82, d - 0.02, p.c1, 0, 0.06, 0.01); box(g, w, 0.06, d - 0.08, '#2b2b2b', 0, 0, -0.02);
    box(g, w, 0.04, d, p.c2, 0, 0.88, 0, { rough: 0.35 });
    box(g, 0.005, 0.7, 0.005, shade(p.c1, 0.7), 0, 0.12, d / 2 + 0.002);
    const top = Math.max(1.45, (p.H || 2.5) - 0.85);
    box(g, w, 0.7, 0.34, p.c1, 0, top, -d / 2 + 0.17);
    if (p.var === 'tarja') { box(g, 0.45, 0.02, 0.35, '#9aa3a8', 0, 0.91, 0, { metal: 0.8, rough: 0.3 }); cyl(g, 0.015, 0.015, 0.3, '#b0b0b0', 0, 0.92, -0.22, 8); }
    if (p.var === 'estufa') for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.08, 0.08, 0.01, '#1a1a1a', sx * 0.18, 0.92, sz * 0.13, 16);
    return { w, d, h: 0.92 };
  },
  isla(g, p) {
    box(g, 1.6, 0.86, 0.8, p.c1, 0, 0, 0); box(g, 1.7, 0.05, 0.95, p.c2, 0, 0.86, 0.05, { rough: 0.3 });
    return { w: 1.7, d: 0.95, h: 0.91 };
  },
  refrigerador(g, p) {
    box(g, 0.78, 1.8, 0.7, '#cfd2d4', 0, 0, 0, { metal: 0.5, rough: 0.35 }); box(g, 0.02, 0.5, 0.03, '#8b9093', 0.3, 0.95, 0.36);
    box(g, 0.78, 0.01, 0.01, '#9a9ea1', 0, 1.25, 0.351);
    return { w: 0.78, d: 0.7, h: 1.8 };
  },
  lavadora(g, p) {
    box(g, 0.6, 0.85, 0.6, '#f1f1f1', 0, 0, 0); cyl(g, 0.2, 0.2, 0.02, '#9fb2bd', 0, 0, 0, 24).position.set(0, 0.42, 0.3);
    g.children[1].rotation.x = Math.PI / 2;
    return { w: 0.6, d: 0.6, h: 0.85 };
  },
  excusado(g, p) {
    box(g, 0.38, 0.38, 0.18, '#fbfbfb', 0, 0.38, -0.24, { rough: 0.25 });
    cyl(g, 0.17, 0.12, 0.38, '#fbfbfb', 0, 0, 0.06, 20, { rough: 0.25 }); cyl(g, 0.19, 0.19, 0.03, '#f2f2f2', 0, 0.38, 0.06, 20);
    return { w: 0.4, d: 0.66, h: 0.76 };
  },
  lavabo(g, p) {
    box(g, 0.8, 0.5, 0.48, p.c1, 0, 0.3, 0); box(g, 0.82, 0.04, 0.5, p.c2, 0, 0.8, 0, { rough: 0.3 });
    box(g, 0.45, 0.05, 0.33, '#ffffff', 0, 0.84, 0.03, { rough: 0.2 }); cyl(g, 0.015, 0.015, 0.22, p.metal, 0, 0.84, -0.17, 8);
    return { w: 0.82, d: 0.5, h: 1.06 };
  },
  regadera(g, p) {
    box(g, 0.9, 0.05, 0.9, '#f3f3f3', 0, 0, 0);
    box(g, 0.9, 1.95, 0.01, '#cfe7f0', 0, 0.05, 0.445, { opacity: 0.3, rough: 0.05 });
    box(g, 0.01, 1.95, 0.9, '#cfe7f0', 0.445, 0.05, 0, { opacity: 0.3, rough: 0.05 });
    cyl(g, 0.1, 0.1, 0.02, '#b8b8b8', 0, 1.95, -0.25, 16, { metal: 0.8 }); cyl(g, 0.012, 0.012, 1.95, '#b8b8b8', 0, 0, -0.43, 8, { metal: 0.8 });
    return { w: 0.9, d: 0.9, h: 2.0 };
  },
  tina(g, p) {
    box(g, 1.7, 0.55, 0.75, '#fafafa', 0, 0, 0, { rough: 0.2 }); box(g, 1.5, 0.02, 0.55, '#d9e8ee', 0, 0.5, 0);
    cyl(g, 0.02, 0.02, 0.2, '#b8b8b8', -0.75, 0.55, 0, 8, { metal: 0.8 });
    return { w: 1.7, d: 0.75, h: 0.6 };
  },
  consola(g, p) {
    box(g, 1.2, 0.05, 0.35, p.c1, 0, 0.75, 0); legs4(g, 1.2, 0.35, 0.75, 0.018, p.metal, 0.05);
    if (p.rich) { cyl(g, 0.07, 0.09, 0.3, p.accent, -0.35, 0.8, 0); box(g, 0.25, 0.06, 0.18, p.c2, 0.3, 0.8, 0); }
    return { w: 1.2, d: 0.35, h: 0.8 };
  },
};

export const TYPES = {
  sofa: { label: 'Sofá', cat: 'Asientos', vars: ['recto', 'patas', 'chico'], block: true },
  sillon: { label: 'Sillón', cat: 'Asientos', block: true },
  silla: { label: 'Silla', cat: 'Asientos', block: true },
  banco: { label: 'Banco alto', cat: 'Asientos', block: true },
  mesa_centro: { label: 'Mesa de centro', cat: 'Mesas', vars: ['rect', 'redonda'], block: true },
  mesa_comedor: { label: 'Mesa de comedor', cat: 'Mesas', vars: ['rect', 'larga', 'redonda'], block: true },
  escritorio: { label: 'Escritorio', cat: 'Mesas', block: true },
  consola: { label: 'Consola', cat: 'Mesas', block: true },
  cama: { label: 'Cama', cat: 'Recámara', vars: ['matrimonial', 'king', 'individual', 'tapizada'], block: true },
  buro: { label: 'Buró', cat: 'Recámara', block: true },
  ropero: { label: 'Ropero', cat: 'Recámara', vars: ['grande', 'chico'], block: true },
  librero: { label: 'Librero', cat: 'Guardado', block: true },
  mueble_tv: { label: 'Mueble de TV', cat: 'Guardado', block: true },
  tapete: { label: 'Tapete', cat: 'Decoración', vars: ['mediano', 'chico', 'grande'], recolor: true },
  planta: { label: 'Planta', cat: 'Decoración', vars: ['grande', 'chica'], block: true },
  lampara_pie: { label: 'Lámpara de pie', cat: 'Decoración', block: true },
  lampara_techo: { label: 'Lámpara colgante', cat: 'Decoración', vars: ['metal', 'blanca'] },
  cuadro: { label: 'Cuadro', cat: 'Arte', vars: ['mediano', 'chico', 'ancho', 'grande'], wall: true, y: 1.5 },
  espejo: { label: 'Espejo', cat: 'Arte', wall: true, y: 1.55 },
  cocina_barra: { label: 'Gabinete de cocina', cat: 'Cocina', vars: ['normal', 'tarja', 'estufa', 'chica'], block: true },
  isla: { label: 'Isla', cat: 'Cocina', block: true },
  refrigerador: { label: 'Refrigerador', cat: 'Cocina', block: true },
  lavadora: { label: 'Lavadora', cat: 'Cocina', block: true },
  excusado: { label: 'Excusado', cat: 'Baño', block: true },
  lavabo: { label: 'Lavabo con mueble', cat: 'Baño', block: true },
  regadera: { label: 'Regadera', cat: 'Baño', block: true },
  tina: { label: 'Tina', cat: 'Baño', block: true },
};

/** Arma un mueble. it = { type, var, c1, c2, seed, pattern }, pal = paleta de la versión. */
export function buildItem(it, pal, H) {
  const g = new THREE.Group();
  const fn = B[it.type] || B.planta;
  const dims = fn(g, {
    c1: it.c1 || pal.main, c2: it.c2 || pal.main2, wood: pal.wood, metal: pal.metal, accent: pal.accent,
    art: pal.art, seed: it.seed, var: it.var, pattern: it.pattern, rich: !!it.rich, H, frame: pal.frame,
  });
  g.userData.dims = dims;
  return g;
}
