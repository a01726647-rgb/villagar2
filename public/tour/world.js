// Arma la casa en 3D a partir del plano: pisos, paredes con puertas y ventanas, techos y muebles.
import * as THREE from 'three';
import { buildItem, TYPES, mat } from './furniture.js';
import { wallEdges, roomFinish, WALL_T, PALETTES, footprint } from './styles.js';

/* ---------- texturas de piso ---------- */
const floorTex = new Map();
function rnd(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
/** Devuelve { map, meters } — la textura cubre "meters" × "meters" del piso. */
export function floorTexture(kind, color) {
  const key = kind + color;
  if (floorTex.has(key)) return floorTex.get(key);
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), r = rnd(kind.length * 97 + 13), base = new THREE.Color(color);
  const tone = (k) => '#' + base.clone().multiplyScalar(k).getHexString();
  let meters = 1.2;
  x.fillStyle = color; x.fillRect(0, 0, S, S);
  if (kind === 'madera' || kind === 'vinilico') {
    meters = 1.6; const n = 8, h = S / n;
    for (let i = 0; i < n; i++) {
      const off = r() * S;
      for (const sx of [-off, S - off]) {
        x.fillStyle = tone(0.88 + r() * 0.22); x.fillRect(sx, i * h, S, h);
        x.strokeStyle = tone(0.75); x.globalAlpha = 0.25; x.lineWidth = 1;
        for (let k = 0; k < 6; k++) { x.beginPath(); const yy = i * h + r() * h; x.moveTo(sx, yy); x.bezierCurveTo(sx + S / 3, yy + (r() - 0.5) * 6, sx + 2 * S / 3, yy + (r() - 0.5) * 6, sx + S, yy); x.stroke(); }
        x.globalAlpha = 1; x.fillStyle = tone(0.6); x.fillRect(sx + S - 2, i * h, 2, h);
      }
      x.fillStyle = tone(0.62); x.fillRect(0, i * h, S, 2);
    }
  } else if (kind === 'porcelanico' || kind === 'ceramico' || kind === 'marmol') {
    const n = kind === 'ceramico' ? 4 : 2, t = S / n; meters = kind === 'ceramico' ? 1.2 : 1.2;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { x.fillStyle = tone(0.95 + r() * 0.08); x.fillRect(i * t, j * t, t, t); }
    if (kind === 'marmol') {
      x.globalAlpha = 0.35; x.strokeStyle = tone(0.55);
      for (let k = 0; k < 10; k++) { x.lineWidth = 0.5 + r() * 2; x.beginPath(); let px = r() * S, py = 0; x.moveTo(px, py); while (py < S) { px += (r() - 0.5) * 60; py += 20 + r() * 40; x.lineTo(px, py); } x.stroke(); }
      x.globalAlpha = 1;
    }
    x.fillStyle = tone(kind === 'ceramico' ? 0.7 : 0.8);
    for (let i = 0; i <= n; i++) { x.fillRect(i * t - 1.5, 0, 3, S); x.fillRect(0, i * t - 1.5, S, 3); }
  } else if (kind === 'cemento' || kind === 'alfombra') {
    meters = kind === 'cemento' ? 2.5 : 1;
    const img = x.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const k = 1 + (r() - 0.5) * (kind === 'cemento' ? 0.08 : 0.14); d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    x.putImageData(img, 0, 0);
    if (kind === 'cemento') { for (let k = 0; k < 30; k++) { const cx = r() * S, cy = r() * S, rad = 40 + r() * 110, g = x.createRadialGradient(cx, cy, 0, cx, cy, rad), c0 = r() > 0.5 ? '255,255,255' : '0,0,0'; g.addColorStop(0, `rgba(${c0},0.035)`); g.addColorStop(1, `rgba(${c0},0)`); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); } }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const out = { map, meters }; floorTex.set(key, out); return out;
}
const gilsaTex = new Map();
// Copias de cada textura usadas por la casa actual (cada pared/piso repite la imagen a su tamaño).
// En three.js cada copia necesita su propio aviso cuando la foto termina de cargar.
const texCopies = new Map();
function copyOf(base) { const m = base.clone(); m.needsUpdate = true; (texCopies.get(base) || texCopies.set(base, []).get(base)).push(m); return m; }
function gilsaTexture(f) {
  if (!gilsaTex.has(f.img)) {
    // La foto del producto trae fondo blanco: se recorta solo la loseta (lo que no es blanco) para que se repita sin huecos.
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const cx = c.getContext('2d'); cx.fillStyle = '#d8d4cc'; cx.fillRect(0, 0, 512, 512); // color neutro mientras carga
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const done = () => { t.needsUpdate = true; for (const m of texCopies.get(t) || []) m.needsUpdate = true; };
    const im = new Image();
    im.onload = () => {
      const S = 200, k = document.createElement('canvas'); k.width = k.height = S;
      const kx = k.getContext('2d', { willReadFrequently: true }); kx.drawImage(im, 0, 0, S, S);
      const d = kx.getImageData(0, 0, S, S).data;
      let x0 = S, y0 = S, x1 = 0, y1 = 0;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; if (d[i] < 236 || d[i + 1] < 236 || d[i + 2] < 236) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      if (x1 - x0 < 20 || y1 - y0 < 20) { x0 = y0 = 0; x1 = y1 = S; }
      const sx = im.width / S, sy = im.height / S, w = x1 - x0, h = y1 - y0, mx = w * 0.05, my = h * 0.05;
      // La pieza se estira a un cuadro y luego se repite con su medida real (ancho × largo), así no queda deforme.
      cx.drawImage(im, (x0 + mx) * sx, (y0 + my) * sy, (w - 2 * mx) * sx, (h - 2 * my) * sy, 0, 0, 512, 512);
      // junta (boquilla) entre piezas
      cx.strokeStyle = 'rgba(70,64,56,.35)'; cx.lineWidth = 3; cx.strokeRect(1.5, 1.5, 509, 509);
      done();
    };
    im.onerror = done; // si la foto no carga, queda el color neutro (nunca negro)
    im.src = f.img;
    gilsaTex.set(f.img, t);
  }
  // Medida real de la pieza en metros (ancho y largo); si no se conoce, 60 × 60 cm.
  const tl = (f.tile && f.tile.length ? f.tile.map(Number) : [60, 60]).map((v) => (v > 5 ? v / 100 : 0.6));
  const mw = tl[0], mh = tl[1] || tl[0];
  return { map: gilsaTex.get(f.img), mw, mh };
}

/* ---------- casa ---------- */
export const LOW = 0.32; // altura de las paredes "cortadas"

export function buildHouse(plan, version) {
  texCopies.clear(); // la casa anterior se descarta
  const H = plan.height || 2.5;
  const group = new THREE.Group();
  const walls = [], floors = [], ceilings = [], colliders = [];
  const pal = PALETTES[version.palette] || PALETTES.neutro;
  const glassDone = new Set();
  const capMat = mat('#bdb5aa');
  const glassMat = new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1 });

  for (const room of plan.rooms) {
    const fin = roomFinish(version, room);
    // Piso
    const tex = fin.floor.gilsa ? gilsaTexture(fin.floor) : floorTexture(fin.floor.mat || 'porcelanico', fin.floor.color || '#dddddd');
    const map = copyOf(tex.map); map.repeat.set(room.w / (tex.mw || tex.meters), room.d / (tex.mh || tex.meters));
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.d), new THREE.MeshStandardMaterial({ map, roughness: fin.floor.mat === 'marmol' || fin.floor.mat === 'porcelanico' ? 0.35 : 0.8 }));
    fm.rotation.x = -Math.PI / 2; fm.position.set(room.x + room.w / 2, 0, room.y + room.d / 2); fm.receiveShadow = true;
    fm.userData = { kind: 'floor', room: room.id };
    group.add(fm); floors.push(fm);
    // Techo (solo se ve en primera persona)
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.d), new THREE.MeshLambertMaterial({ color: '#f4f2ee', emissive: '#bdb8b0' }));
    cm.rotation.x = Math.PI / 2; cm.position.set(room.x + room.w / 2, H, room.y + room.d / 2); cm.visible = false;
    group.add(cm); ceilings.push(cm);
    // Zoclo + paredes
    const wallMat = mat(fin.wall, { rough: 0.95 });
    const mats = [wallMat, wallMat, capMat, wallMat, wallMat, wallMat];
    for (const e of wallEdges(plan, room)) {
      const ops = e.open.map((o) => ({ ...o, a: Math.max(0, Math.min(o.a, o.b)), b: Math.min(e.len, Math.max(o.a, o.b)) })).filter((o) => o.b - o.a > 0.1).sort((p, q) => p.a - q.a);
      const pieces = []; let cur = 0;
      for (const o of ops) {
        if (o.a > cur + 0.01) pieces.push([cur, o.a, 0, H]);
        if (o.kind === 'door') pieces.push([o.a, o.b, Math.min(2.1, H - 0.1), H]);
        else { pieces.push([o.a, o.b, 0, 0.9, 'sill', o]); pieces.push([o.a, o.b, 2.2, H]); }
        cur = Math.max(cur, o.b);
      }
      if (cur < e.len - 0.01) pieces.push([cur, e.len, 0, H]);
      for (const [a, b, y0, y1, tag, o] of pieces) {
        const L = b - a, h = y1 - y0; if (L <= 0.01 || h <= 0.01) continue;
        const tm = (a + b) / 2;
        const cx = e.x0 + e.dx * tm + e.nx * WALL_T / 2, cz = e.y0 + e.dy * tm + e.ny * WALL_T / 2;
        let pm = mats;
        if (fin.wallTile) { // azulejo de Gilsa en la pared: la textura se repite según el tamaño de la pieza
          const t = gilsaTexture(fin.wallTile), map = copyOf(t.map); map.repeat.set(L / t.mw, h / t.mh);
          const tm2 = new THREE.MeshStandardMaterial({ map, roughness: 0.4 }); pm = [tm2, tm2, capMat, tm2, tm2, tm2];
        }
        const m = new THREE.Mesh(new THREE.BoxGeometry(e.horiz ? L : WALL_T, h, e.horiz ? WALL_T : L), pm);
        m.position.set(cx, y0 + h / 2, cz); m.castShadow = true; m.receiveShadow = true;
        m.userData = { kind: 'wall', room: room.id, nx: e.nx, nz: e.ny, y0, h, edge: { x0: e.x0, y0: e.y0, dx: e.dx, dy: e.dy, nx: e.nx, ny: e.ny } };
        group.add(m);
        const rec = { mesh: m, nx: e.nx, nz: e.ny, y0, h, cur: 1, glass: null };
        if (tag === 'sill') {
          const k = `${o.a.toFixed(2)}|${e.horiz ? 'h' : 'v'}|${(e.horiz ? e.y0 : e.x0).toFixed(2)}`;
          if (!glassDone.has(k)) {
            glassDone.add(k);
            const g = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.3), glassMat);
            g.position.set(e.x0 + e.dx * tm, 1.55, e.y0 + e.dy * tm); if (!e.horiz) g.rotation.y = Math.PI / 2;
            group.add(g); rec.glass = g;
            const fr = new THREE.Mesh(new THREE.BoxGeometry(e.horiz ? L : 0.05, 0.05, e.horiz ? 0.05 : L), mat('#f2f2f0'));
            fr.position.set(e.x0 + e.dx * tm, 1.55, e.y0 + e.dy * tm); group.add(fr); rec.frame = fr;
          }
        }
        walls.push(rec);
        if (y0 < 0.5) {
          const hx = e.horiz ? L / 2 : WALL_T / 2, hz = e.horiz ? WALL_T / 2 : L / 2;
          colliders.push({ x0: cx - hx, y0: cz - hz, x1: cx + hx, y1: cz + hz });
        }
      }
    }
  }
  // Terreno alrededor
  const b = bounds(plan);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 40, b.d + 40), mat('#d9d5cc', { rough: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(b.cx, -0.02, b.cz); ground.receiveShadow = true;
  ground.userData = { kind: 'ground' };
  group.add(ground);
  return { group, walls, floors, ceilings, colliders, H, pal };
}

export function bounds(plan) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of plan.rooms) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.d); }
  return { x0, y0, x1, y1, w: x1 - x0, d: y1 - y0, cx: (x0 + x1) / 2, cz: (y0 + y1) / 2 };
}

/** Pone un mueble en su lugar. */
export function placeItem(it, pal, H) {
  const g = buildItem(it, pal, H);
  const t = TYPES[it.type] || {};
  g.position.set(it.x, t.wall ? (it.h || t.y || 1.5) : 0, it.y);
  g.rotation.y = it.rot || 0;
  g.userData.id = it.id;
  g.traverse((m) => { if (m.isMesh) m.userData.itemId = it.id; });
  return g;
}

/** Huellas de los muebles que estorban al caminar. */
export function itemColliders(items) {
  return items.filter((it) => TYPES[it.type]?.block).map((it) => { const r = footprint(it); return { ...r, item: it.id }; });
}
