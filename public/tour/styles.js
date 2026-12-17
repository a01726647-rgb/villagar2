// Estilos, paletas y acomodo automático de muebles para el recorrido 3D.
// Coordenadas del plano: x a la derecha, y hacia abajo, en metros (en 3D: y del plano = z).
import { TYPES, buildItem } from './furniture.js';

export const WALL_T = 0.08;

export const PALETTES = {
  neutro: { label: 'Neutro cálido', wall: '#ece6dc', main: '#d8cfc0', main2: '#8c7f6e', wood: '#b88a5a', metal: '#2e2b28', accent: '#b5854b', textile: '#efe9df', cabinet: '#e9e4da', counter: '#d9d4cc', rug1: '#d9cfbf', rug2: '#a8977d', pot: '#c9b8a0', art: ['#e8dccb', '#b5854b', '#6b5d4f', '#d3c4ad'], frame: '#2a2520' },
  mono: { label: 'Blanco y negro', wall: '#f3f3f1', main: '#e3e1dc', main2: '#2a2a2a', wood: '#d9c7ad', metal: '#1d1d1d', accent: '#1b1b1b', textile: '#fafafa', cabinet: '#f7f7f5', counter: '#2b2b2b', rug1: '#ededeb', rug2: '#2b2b2b', pot: '#e9e9e9', art: ['#f4f4f2', '#1c1c1c', '#9a9a9a', '#d8d8d4'], frame: '#111111' },
  salvia: { label: 'Verde salvia', wall: '#e4e9df', main: '#a9b8a0', main2: '#5d6e57', wood: '#d2b48c', metal: '#3a3a36', accent: '#d9a35f', textile: '#f4f1e8', cabinet: '#93a68b', counter: '#f0ede6', rug1: '#ece7da', rug2: '#8fa287', pot: '#e7dfd0', art: ['#f1ece0', '#93a68b', '#d9a35f', '#5d6e57'], frame: '#c7a57d' },
  terracota: { label: 'Terracota', wall: '#f1e3d4', main: '#c56a46', main2: '#8a4b33', wood: '#9c6a43', metal: '#2f2621', accent: '#e0a458', textile: '#f5ede1', cabinet: '#dcbea0', counter: '#efe6da', rug1: '#e8d3bd', rug2: '#b5553a', pot: '#c56a46', art: ['#f2e3cf', '#c56a46', '#e0a458', '#5c3a28'], frame: '#5c3a28' },
  marino: { label: 'Azul marino', wall: '#e9edf2', main: '#2f4060', main2: '#c9a86a', wood: '#8a5d3b', metal: '#b89a5e', accent: '#c9a86a', textile: '#f4f1ea', cabinet: '#2f4060', counter: '#ebe7df', rug1: '#dfe3ea', rug2: '#2f4060', pot: '#f0ebe0', art: ['#eef1f5', '#2f4060', '#c9a86a', '#8aa0bf'], frame: '#b89a5e' },
  rosa: { label: 'Rosa empolvado', wall: '#f4e6e2', main: '#d9a5a0', main2: '#6e7f86', wood: '#c7a07c', metal: '#b08d57', accent: '#6e7f86', textile: '#faf4f1', cabinet: '#ead4cf', counter: '#f3efec', rug1: '#f0dfda', rug2: '#c98f89', pot: '#efe2dc', art: ['#f7ece8', '#d9a5a0', '#6e7f86', '#b08d57'], frame: '#b08d57' },
  carbon: { label: 'Carbón y cuero', wall: '#6a6c6e', main: '#8a5a3b', main2: '#2b2b2b', wood: '#7a5536', metal: '#1b1b1b', accent: '#c2703d', textile: '#d9d4cc', cabinet: '#3a3c3e', counter: '#bdbab4', rug1: '#4a4a4a', rug2: '#a39b8f', pot: '#2b2b2b', art: ['#d9d4cc', '#c2703d', '#2b2b2b', '#8a8f94'], frame: '#111111' },
  joya: { label: 'Joya (maximalista)', wall: '#21503f', main: '#7b2d43', main2: '#d4a017', wood: '#6b3f22', metal: '#c9a54a', accent: '#e07a5f', textile: '#f2c14e', cabinet: '#21503f', counter: '#f1ece2', rug1: '#7b2d43', rug2: '#e9c46a', pot: '#2a9d8f', art: ['#e9c46a', '#e76f51', '#2a9d8f', '#264653', '#f4a261'], frame: '#c9a54a' },
};

export const STYLES = {
  minimalista: { label: 'Minimalista', density: 0, palette: 'mono', floor: { mat: 'cemento', color: '#d6d3ce' }, wet: { mat: 'porcelanico', color: '#e4e2de' }, rug: 'liso', sofa: 'patas', table: 'rect', bed: 'matrimonial', art: 1, plants: 1 },
  escandinavo: { label: 'Escandinavo', density: 1, palette: 'salvia', floor: { mat: 'madera', color: '#dcbd93' }, wet: { mat: 'porcelanico', color: '#eceae5' }, rug: 'rayas', sofa: 'patas', table: 'redonda', bed: 'tapizada', art: 2, plants: 2 },
  industrial: { label: 'Industrial', density: 1, palette: 'carbon', floor: { mat: 'cemento', color: '#8f8c88' }, wet: { mat: 'porcelanico', color: '#7d7b78' }, rug: 'borde', sofa: 'recto', table: 'larga', bed: 'matrimonial', art: 2, plants: 1 },
  clasico: { label: 'Mediterráneo', density: 1, palette: 'terracota', floor: { mat: 'ceramico', color: '#c98b63' }, wet: { mat: 'ceramico', color: '#e9e1d4' }, rug: 'borde', sofa: 'recto', table: 'rect', bed: 'matrimonial', art: 2, plants: 3 },
  maximalista: { label: 'Maximalista', density: 2, palette: 'joya', floor: { mat: 'madera', color: '#6e4a2f' }, wet: { mat: 'marmol', color: '#ece6de' }, rug: 'patron', sofa: 'recto', table: 'rect', bed: 'king', art: 4, plants: 4 },
};

export const FLOOR_MATS = { madera: 'Madera', porcelanico: 'Porcelánico', marmol: 'Mármol', cemento: 'Cemento pulido', ceramico: 'Cerámico', vinilico: 'Vinílico', alfombra: 'Alfombra' };
export const ROOM_LABEL = { sala: 'Sala', comedor: 'Comedor', cocina: 'Cocina', recamara: 'Recámara', bano: 'Baño', estudio: 'Estudio', pasillo: 'Pasillo', terraza: 'Terraza', lavanderia: 'Lavandería', closet: 'Clóset', otro: 'Otro' };
const WET = new Set(['bano', 'cocina', 'lavanderia']);

/** Piso y color de pared de un cuarto en una versión (lo que el usuario cambió, o lo del estilo y la paleta). */
export function roomFinish(version, room) {
  const st = STYLES[version.style] || STYLES.minimalista, pal = PALETTES[version.palette] || PALETTES.neutro;
  const o = (version.rooms || {})[room.id] || {};
  const floor = o.floor || (version.style === 'original' && room.floor) || (WET.has(room.type) ? st.wet : st.floor);
  return { floor, wallTile: o.wallTile || null, wall: o.wall || (version.style === 'original' && room.wall) || (WET.has(room.type) ? pal.wall : pal.wall) };
}

/* ---------- medidas de cada mueble ---------- */
const dimCache = new Map();
export function dimsOf(type, v) {
  const k = type + '|' + (v || '');
  if (!dimCache.has(k)) dimCache.set(k, buildItem({ type, var: v }, PALETTES.neutro, 2.5).userData.dims);
  return dimCache.get(k);
}
export function footprint(it) {
  const d = dimsOf(it.type, it.var), q = Math.round(Math.abs(it.rot || 0) / (Math.PI / 2)) % 2;
  const w = q ? d.d : d.w, h = q ? d.w : d.d;
  return { x0: it.x - w / 2, y0: it.y - h / 2, x1: it.x + w / 2, y1: it.y + h / 2 };
}
const hit = (a, b, m = 0.03) => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.y0 < b.y1 - m && a.y1 > b.y0 + m;

/* ---------- paredes libres de cada cuarto ---------- */
function openingsOn(plan, line) {
  const out = [];
  for (const [list, kind] of [[plan.doors || [], 'door'], [plan.windows || [], 'win']]) {
    for (const o of list) {
      if (line.horiz && o.o === 'h' && Math.abs(o.y - line.y0) < 0.3 && o.x > Math.min(line.x0, line.x1) - 0.3 && o.x < Math.max(line.x0, line.x1) + 0.3) {
        const t = (o.x - line.x0) * line.dx; out.push({ kind, a: t - o.w / 2, b: t + o.w / 2 });
      }
      if (!line.horiz && o.o === 'v' && Math.abs(o.x - line.x0) < 0.3 && o.y > Math.min(line.y0, line.y1) - 0.3 && o.y < Math.max(line.y0, line.y1) + 0.3) {
        const t = (o.y - line.y0) * line.dy; out.push({ kind, a: t - o.w / 2, b: t + o.w / 2 });
      }
    }
  }
  return out;
}
/** Las 4 orillas de un rectángulo (cuarto o zona) que son pared del cuarto, con su normal hacia adentro. */
export function wallEdges(plan, rect, room = rect) {
  const { x, y, w, d } = rect, e = [];
  const add = (side, x0, y0, x1, y1, nx, ny) => {
    const horiz = y0 === y1, len = horiz ? Math.abs(x1 - x0) : Math.abs(y1 - y0);
    const line = { side, x0, y0, x1, y1, horiz, len, nx, ny, dx: Math.sign(x1 - x0) || 0, dy: Math.sign(y1 - y0) || 0 };
    line.open = openingsOn(plan, line);
    e.push(line);
  };
  const eq = (a, b) => Math.abs(a - b) < 1e-3;
  if (eq(y, room.y)) add('top', x, y, x + w, y, 0, 1);
  if (eq(y + d, room.y + room.d)) add('bottom', x + w, y + d, x, y + d, 0, -1);
  if (eq(x, room.x)) add('left', x, y + d, x, y, 1, 0);
  if (eq(x + w, room.x + room.w)) add('right', x + w, y, x + w, y + d, -1, 0);
  return e;
}
function freeIntervals(edge, tall) {
  let free = [[0.02, edge.len - 0.02]];
  for (const o of edge.open) {
    if (o.kind === 'win' && !tall) continue;
    const pad = o.kind === 'door' ? 0.25 : 0.05, a = o.a - pad, b = o.b + pad;
    free = free.flatMap(([s, f]) => (b <= s || a >= f) ? [[s, f]] : [[s, a], [b, f]].filter(([p, q]) => q - p > 0.05));
  }
  return free;
}
const edgeFree = (e, tall) => freeIntervals(e, tall).reduce((m, [a, b]) => Math.max(m, b - a), 0);
const opposite = (edges, e) => edges.find((o) => o.nx === -e.nx && o.ny === -e.ny);

/* ---------- acomodo ---------- */
let seq = 1;
const uid = () => 'i' + Date.now().toString(36) + (seq++).toString(36);

class Room {
  constructor(plan, room, zone, items) {
    this.plan = plan; this.room = room; this.zone = zone || room; this.items = items;
    this.edges = wallEdges(plan, this.zone, room);
    this.rects = items.filter((it) => it.room === room.id && TYPES[it.type]?.block).map(footprint);
    // Frente a cada puerta queda libre 0.9 m para pasar.
    for (const e of wallEdges(plan, room)) for (const o of e.open) if (o.kind === 'door') {
      const a = Math.min(o.a, o.b), b = Math.max(o.a, o.b);
      const p = (t, off) => [e.x0 + e.dx * t + e.nx * off, e.y0 + e.dy * t + e.ny * off];
      const [ax, ay] = p(a, 0), [bx, by] = p(b, 0.9);
      this.rects.push({ x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
    }
    this.art = new Map(); // intervalos de cuadros por orilla
  }
  inside(r) { const z = this.zone; return r.x0 >= z.x + WALL_T - 0.01 && r.y0 >= z.y + WALL_T - 0.01 && r.x1 <= z.x + z.w - WALL_T + 0.01 && r.y1 <= z.y + z.d - WALL_T + 0.01; }
  free(r) { return this.inside(r) && !this.rects.some((q) => hit(r, q)); }
  add(it, solid = true) {
    it.id = uid(); it.room = this.room.id; this.items.push(it);
    if (solid && TYPES[it.type]?.block) this.rects.push(footprint(it));
    return it;
  }
  at(type, x, y, rot, o = {}, check = true) {
    const it = { type, x, y, rot, ...o };
    if (check && TYPES[type]?.block && !this.free(footprint(it))) return null;
    return this.add(it);
  }
  /** Contra una pared: busca un lugar libre en la orilla (cerca de "t" si se da). */
  wall(edge, type, o = {}, t = null) {
    if (!edge) return null;
    const dm = dimsOf(type, o.var), tall = dm.h > 1.25, rot = Math.atan2(edge.nx, edge.ny);
    const cand = [];
    for (const [a, b] of freeIntervals(edge, tall)) {
      if (b - a < dm.w) continue;
      const lo = a + dm.w / 2, hi = b - dm.w / 2, mid = t == null ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, t));
      for (let s = 0; s <= hi - lo + 0.001; s += 0.1) { for (const v of [mid + s, mid - s]) if (v >= lo - 1e-6 && v <= hi + 1e-6) cand.push(v); }
    }
    if (t != null) cand.sort((p, q) => Math.abs(p - t) - Math.abs(q - t));
    for (const v of cand) {
      const off = WALL_T + dm.d / 2 + 0.01;
      const it = { type, rot, x: edge.x0 + edge.dx * v + edge.nx * off, y: edge.y0 + edge.dy * v + edge.ny * off, ...o, _edge: edge, _t: v };
      if (this.free(footprint(it))) { delete it._edge; delete it._t; const r = this.add(it); r._edge = edge; r._t = v; return r; }
    }
    return null;
  }
  /** Cuadros o espejo colgados en una pared, a la altura h. */
  hang(edge, type, t, h, o = {}) {
    if (!edge) return null;
    const w = dimsOf(type, o.var).w, used = this.art.get(edge) || [];
    if (t - w / 2 < 0.15 || t + w / 2 > edge.len - 0.15) return null;
    if (edge.open.some((p) => t + w / 2 > Math.min(p.a, p.b) - 0.1 && t - w / 2 < Math.max(p.a, p.b) + 0.1)) return null;
    if (used.some(([a, b]) => t + w / 2 > a - 0.08 && t - w / 2 < b + 0.08)) return null;
    used.push([t - w / 2, t + w / 2]); this.art.set(edge, used);
    const off = WALL_T + 0.016;
    return this.add({ type, rot: Math.atan2(edge.nx, edge.ny), x: edge.x0 + edge.dx * t + edge.nx * off, y: edge.y0 + edge.dy * t + edge.ny * off, h, ...o }, false);
  }
  /** Una galería de cuadros centrada en t. */
  gallery(edge, t, n, h, seed) {
    if (!edge) return;
    if (n <= 1) { this.hang(edge, 'cuadro', t, h, { var: 'grande', seed }); return; }
    const vars = ['chico', 'mediano', 'chico', 'mediano', 'chico'], gap = 0.12;
    const ws = vars.slice(0, n).map((v) => dimsOf('cuadro', v).w), total = ws.reduce((s, w) => s + w, 0) + gap * (n - 1);
    let x = t - total / 2;
    vars.slice(0, n).forEach((v, i) => { this.hang(edge, 'cuadro', x + ws[i] / 2, h + (i % 2 ? 0.12 : -0.05), { var: v, seed: seed + i }); x += ws[i] + gap; });
  }
  corners(type, n, o = {}, farFromDoor = false) {
    const dm = dimsOf(type, o.var), z = this.zone, m = WALL_T + dm.w / 2 + 0.06;
    const pts = [[z.x + m, z.y + m], [z.x + z.w - m, z.y + m], [z.x + m, z.y + z.d - m], [z.x + z.w - m, z.y + z.d - m]];
    if (farFromDoor) {
      const doors = (this.plan.doors || []), dist = ([x, y]) => Math.min(99, ...doors.map((d) => Math.hypot(d.x - x, d.y - y)));
      pts.sort((a, b) => dist(b) - dist(a));
    }
    let k = 0;
    for (const [x, y] of pts) { if (k >= n) break; if (this.at(type, x, y, 0, o)) k++; }
  }
  /** Prueba todas las paredes, de la más libre a la menos. */
  anyWall(type, o = {}, except = []) {
    const tall = dimsOf(type, o.var).h > 1.25;
    for (const e of this.edges.filter((x) => !except.includes(x)).sort((a, b) => edgeFree(b, tall) - edgeFree(a, tall))) { const it = this.wall(e, type, o); if (it) return it; }
    return null;
  }
  /** Lo más cerca posible de (x, y). */
  near(type, x, y, rot, o = {}, maxR = 1.2) {
    for (let r = 0; r <= maxR + 1e-6; r += 0.15) for (let k = 0; k < (r ? 8 : 1); k++) {
      const a = (k / 8) * Math.PI * 2, it = this.at(type, x + Math.cos(a) * r, y + Math.sin(a) * r, rot, o);
      if (it) return it;
    }
    return null;
  }
  longest(tall = true, except = []) {
    return this.edges.filter((e) => !except.includes(e)).sort((a, b) => edgeFree(b, tall) - edgeFree(a, tall))[0];
  }
}

function seedOf(s) { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }

const RECIPES = {
  sala(r, st, pal, seed) {
    const dens = st.density;
    const sofa = r.anyWall('sofa', { var: dens === 0 ? 'patas' : st.sofa === 'chico' ? 'chico' : st.sofa, rich: dens === 2, c1: pal.main });
    const sofaE = sofa && sofa._edge;
    const tvE = sofaE && opposite(r.edges, sofaE);
    if (sofa) {
      const n = { x: sofaE.nx, y: sofaE.ny }, sd = dimsOf('sofa', sofa.var).d;
      const tv = tvE && r.wall(tvE, 'mueble_tv', { c1: pal.wood, rich: dens === 2 }, tvE.len - sofa._t);
      const cx = sofa.x + n.x * (sd / 2 + 0.75), cy = sofa.y + n.y * (sd / 2 + 0.75);
      if (dens >= 0) r.at('tapete', cx, cy, sofa.rot, { var: dens === 2 ? 'grande' : 'mediano', c1: pal.rug1, c2: pal.rug2, pattern: st.rug }, false);
      r.near('mesa_centro', cx, cy, sofa.rot, { var: st.table === 'redonda' ? 'redonda' : 'rect', c1: pal.wood, rich: dens === 2 });
      if (dens >= 1) {
        // Sillón a un lado, mirando al centro
        const side = { x: -n.y, y: n.x };
        for (const s of [1, -1]) {
          const x = cx + side.x * s * 1.45, y = cy + side.y * s * 1.45;
          if (r.at('sillon', x, y, Math.atan2(-side.x * s, -side.y * s), { c1: dens === 2 ? pal.main2 : pal.textile, rich: dens === 2 }) && dens < 2) break;
        }
      }
      r.at('lampara_pie', sofa.x - n.y * (dimsOf('sofa', sofa.var).w / 2 + 0.3), sofa.y + n.x * (dimsOf('sofa', sofa.var).w / 2 + 0.3), 0) ||
        r.at('lampara_pie', sofa.x + n.y * (dimsOf('sofa', sofa.var).w / 2 + 0.3), sofa.y - n.x * (dimsOf('sofa', sofa.var).w / 2 + 0.3), 0);
      r.gallery(sofaE, sofa._t, st.art, 1.55, seed);
      if (!tv && tvE) r.wall(tvE, 'consola', { c1: pal.wood, rich: dens === 2 });
    }
    if (dens === 2) { const e = r.longest(true, [sofaE, tvE]); r.wall(e, 'librero', { c1: pal.wood, seed }); r.gallery(e, e ? e.len / 2 : 0, 3, 1.6, seed + 20); }
    r.corners('planta', st.plants, { c2: pal.pot, seed });
  },
  comedor(r, st, pal, seed) {
    const z = r.zone, cx = z.x + z.w / 2, cy = z.y + z.d / 2, along = z.w >= z.d, dens = st.density;
    const tv = st.table === 'redonda' ? 'redonda' : (Math.max(z.w, z.d) > 3.6 && dens) ? 'larga' : 'rect';
    if (dens >= 1) r.at('tapete', cx, cy, along ? 0 : Math.PI / 2, { var: dens === 2 ? 'grande' : 'mediano', c1: pal.rug1, c2: pal.rug2, pattern: st.rug }, false);
    const t = r.near('mesa_comedor', cx, cy, along ? 0 : Math.PI / 2, { var: tv, c1: pal.wood, rich: dens === 2 }, 0.9);
    if (t) {
      const cx = t.x, cy = t.y;
      const dm = dimsOf('mesa_comedor', tv), L = Math.max(dm.w, dm.d), W = Math.min(dm.w, dm.d), n = tv === 'larga' ? 3 : tv === 'redonda' ? 2 : 2;
      const ax = along ? { x: 1, y: 0 } : { x: 0, y: 1 }, px = { x: -ax.y, y: ax.x };
      for (let i = 0; i < n; i++) for (const s of [1, -1]) {
        const o = (i - (n - 1) / 2) * (L / n);
        const x = cx + ax.x * o + px.x * s * (W / 2 + 0.2), y = cy + ax.y * o + px.y * s * (W / 2 + 0.2);
        r.at('silla', x, y, Math.atan2(-px.x * s, -px.y * s), { c1: dens === 2 ? pal.main : pal.main2 }, false);
      }
      r.add({ type: 'lampara_techo', x: cx, y: cy, rot: 0, var: dens === 0 ? 'blanca' : 'metal' }, false);
    }
    const e = r.longest(true);
    const c = r.wall(e, 'consola', { c1: pal.wood, rich: dens >= 1 });
    if (c) r.gallery(e, c._t, Math.max(1, st.art - 1), 1.55, seed + 5);
    r.corners('planta', Math.min(2, st.plants), { c2: pal.pot, seed: seed + 3 });
  },
  cocina(r, st, pal) {
    const e1 = r.longest(true), cab = { c1: pal.cabinet, c2: pal.counter };
    const run = (e, vars, start = WALL_T, back = false) => { // gabinetes seguidos desde una esquina
      let end = start;
      for (let i = 0; i < 8; i++) {
        const v = vars[i % vars.length], w = dimsOf('cocina_barra', v).w, t = back ? e.len - end - w / 2 : end + w / 2;
        const it = r.wall(e, 'cocina_barra', { ...cab, var: v }, t);
        if (!it) break;
        if (Math.abs(it._t - t) > 0.3) { r.items.splice(r.items.indexOf(it), 1); r.rects.pop(); break; }
        end = back ? e.len - it._t + w / 2 : it._t + w / 2;
      }
    };
    if (e1) { r.wall(e1, 'refrigerador', {}, e1.len); run(e1, ['normal', 'tarja', 'normal', 'estufa', 'normal']); }
    const z = r.zone;
    if (e1 && Math.min(z.w, z.d) >= 2.4) { // escuadra en L desde la esquina donde empieza la barra
      const near = (ax, ay, bx, by) => Math.abs(ax - bx) < 0.05 && Math.abs(ay - by) < 0.05;
      const e2 = r.edges.find((e) => e !== e1 && (near(e.x0, e.y0, e1.x0, e1.y0) || near(e.x1, e.y1, e1.x0, e1.y0)));
      if (e2) run(e2, ['normal', 'chica', 'normal'], WALL_T + 0.6, !near(e2.x0, e2.y0, e1.x0, e1.y0));
    }
    if (z.w >= 3.4 && z.d >= 3.4 && st.density >= 1) {
      const isla = r.at('isla', z.x + z.w / 2, z.y + z.d / 2, Math.atan2(e1.nx, e1.ny), { c1: pal.cabinet, c2: pal.counter });
      if (isla) for (const s of [-0.45, 0.45]) r.at('banco', isla.x + e1.ny * s + e1.nx * -0.75, isla.y + e1.nx * s + e1.ny * -0.75, 0, { c1: pal.main2 }, false);
    }
    if (st.density === 2) r.corners('planta', 1, { var: 'chica', c2: pal.pot });
  },
  recamara(r, st, pal, seed) {
    const dens = st.density, doorE = r.edges.find((e) => e.open.some((o) => o.kind === 'door'));
    const opp = doorE && opposite(r.edges, doorE);
    const bedVar = Math.min(r.zone.w, r.zone.d) < 2.8 ? 'individual' : st.bed;
    const bw = dimsOf('cama', bedVar).w + 1.0;
    const bedE = (opp && edgeFree(opp, true) >= bw) ? opp : r.longest(true);
    const bed = r.wall(bedE, 'cama', { var: bedVar, c1: pal.textile, c2: pal.main2, rich: dens >= 1 });
    if (bed) {
      const w = dimsOf('cama', bedVar).w;
      for (const s of [-1, 1]) r.wall(bedE, 'buro', { c1: pal.wood }, bed._t + s * (w / 2 + 0.25));
      if (dens >= 1) { const n = { x: bedE.nx, y: bedE.ny }; r.at('tapete', bed.x + n.x * 0.55, bed.y + n.y * 0.55, bed.rot + Math.PI / 2, { var: 'grande', c1: pal.rug1, c2: pal.rug2, pattern: st.rug }, false); }
      r.gallery(bedE, bed._t, dens === 2 ? 3 : 1, 1.6, seed);
    }
    const rest = r.edges.filter((e) => e !== bedE).sort((a, b) => edgeFree(b, true) - edgeFree(a, true));
    for (const e of rest) if (r.wall(e, 'ropero', { c1: pal.wood, var: e.len < 2.2 ? 'chico' : 'grande' })) break;
    if (dens === 2 || r.zone.w * r.zone.d > 14) for (const e of rest) {
      const d = r.wall(e, 'escritorio', { c1: pal.wood });
      if (d) { r.at('silla', d.x + e.nx * 0.55, d.y + e.ny * 0.55, d.rot + Math.PI, { c1: pal.main2 }, false); break; }
    }
    if (dens === 2) r.at('lampara_pie', r.zone.x + 0.45, r.zone.y + r.zone.d - 0.45, 0);
    r.corners('planta', Math.min(2, st.plants - 1), { c2: pal.pot, seed });
  },
  bano(r, st, pal) {
    const z = r.zone;
    const big = Math.max(z.w, z.d) >= 2.4 && Math.min(z.w, z.d) >= 1.7;
    let wet = null;
    if (big) for (const ed of r.edges) { if ((wet = r.wall(ed, 'tina', {}, 0.9))) break; }
    if (!wet) r.corners('regadera', 1, {}, true);
    const e = r.longest(false);
    const lav = r.wall(e, 'lavabo', { c1: pal.wood, c2: pal.counter }, e ? e.len / 2 : 0) || r.anyWall('lavabo', { c1: pal.wood, c2: pal.counter });
    if (lav) r.hang(lav._edge, 'espejo', lav._t, 1.55);
    r.wall(e, 'excusado', {}, e ? e.len - 0.45 : 0) || r.anyWall('excusado');
    if (st.density === 2) r.corners('planta', 1, { var: 'chica', c2: pal.pot });
  },
  estudio(r, st, pal, seed) {
    const win = r.edges.find((e) => e.open.some((o) => o.kind === 'win')) || r.longest(true);
    const d = r.wall(win, 'escritorio', { c1: pal.wood, rich: st.density === 2 }) || r.anyWall('escritorio', { c1: pal.wood, rich: st.density === 2 });
    if (d) r.at('silla', d.x + d._edge.nx * 0.55, d.y + d._edge.ny * 0.55, d.rot + Math.PI, { c1: pal.main2 }, false);
    const e2 = r.longest(true, [win]);
    r.wall(e2, 'librero', { c1: pal.wood, seed }); if (st.density >= 1) r.wall(e2, 'librero', { c1: pal.wood, seed: seed + 1 });
    if (st.density >= 1) { const o = opposite(r.edges, win); r.wall(o, 'sillon', { c1: pal.main, rich: st.density === 2 }); }
    r.gallery(r.longest(false, [win]), 1.2, st.art, 1.55, seed + 9);
    r.corners('planta', Math.min(2, st.plants), { c2: pal.pot, seed });
  },
  pasillo(r, st, pal, seed) {
    const z = r.zone, e = r.longest(false);
    if (Math.min(z.w, z.d) >= 1.3) r.wall(e, 'consola', { c1: pal.wood, rich: st.density === 2 });
    for (const ed of r.edges.filter((x) => x.len > 2).slice(0, st.density === 2 ? 2 : 1)) r.gallery(ed, ed.len / 2, st.density === 2 ? 4 : st.art, 1.55, seed + ed.len * 10);
    if (st.density >= 1) r.corners('planta', 1, { var: 'chica', c2: pal.pot, seed });
  },
  closet(r, st, pal) { for (const e of r.edges) r.wall(e, 'ropero', { c1: pal.wood, var: e.len < 2 ? 'chico' : 'grande' }); },
  lavanderia(r, st, pal) { const e = r.longest(true); r.wall(e, 'lavadora'); r.wall(e, 'lavadora'); r.wall(e, 'cocina_barra', { c1: pal.cabinet, c2: pal.counter }); },
  terraza(r, st, pal, seed) {
    const z = r.zone, cx = z.x + z.w / 2, cy = z.y + z.d / 2;
    r.at('mesa_centro', cx, cy, 0, { var: 'redonda', c1: pal.wood });
    r.at('sillon', cx - 1.1, cy, Math.PI / 2, { c1: pal.main }); r.at('sillon', cx + 1.1, cy, -Math.PI / 2, { c1: pal.main });
    r.corners('planta', 4, { c2: pal.pot, seed });
  },
  otro(r, st, pal, seed) { r.corners('planta', Math.max(1, st.plants - 1), { c2: pal.pot, seed }); },
};

/** Divide una sala-comedor grande en dos zonas. */
function zonesOf(room) {
  const long = Math.max(room.w, room.d), name = (room.name || '').toLowerCase();
  if ((room.type === 'sala' || room.type === 'comedor') && (long >= 5.4 || /sala.*comedor|comedor.*sala/.test(name))) {
    if (room.w >= room.d) { const a = room.w * 0.55; return [['sala', { ...room, w: a }], ['comedor', { ...room, x: room.x + a, w: room.w - a }]]; }
    const a = room.d * 0.55; return [['sala', { ...room, d: a }], ['comedor', { ...room, y: room.y + a, d: room.d - a }]];
  }
  return [[room.type, room]];
}

/** Acomoda los muebles de toda la casa con un estilo y una paleta. */
export function generateLayout(plan, styleKey, paletteKey) {
  const st = STYLES[styleKey] || STYLES.minimalista, pal = PALETTES[paletteKey] || PALETTES[st.palette];
  const items = [];
  for (const room of plan.rooms) {
    for (const [type, zone] of zonesOf(room)) {
      const r = new Room(plan, room, zone, items);
      try { (RECIPES[type] || RECIPES.otro)(r, st, pal, seedOf(room.id + styleKey + type)); } catch (e) { console.warn('acomodo', room.name, e); }
    }
  }
  items.forEach((it) => { delete it._edge; delete it._t; });
  return items;
}

/** Muebles que la IA vio en las fotos (versión "Así está hoy"). */
export function itemsFromPhotos(plan) {
  const items = [];
  for (const room of plan.rooms) for (const m of room.found || []) {
    if (!TYPES[m.type]) continue;
    const it = { id: uid(), room: room.id, type: m.type, x: room.x + room.w * Math.min(0.95, Math.max(0.05, m.fx)), y: room.y + room.d * Math.min(0.95, Math.max(0.05, m.fy)), rot: (m.rot || 0) * Math.PI / 180, c1: m.color };
    if (TYPES[m.type].wall) { // se pega a la pared más cercana
      const e = wallEdges(plan, room).map((ed) => ({ ed, dist: ed.horiz ? Math.abs(it.y - ed.y0) : Math.abs(it.x - ed.x0) })).sort((a, b) => a.dist - b.dist)[0].ed;
      if (e.horiz) it.y = e.y0 + e.ny * (WALL_T + 0.016); else it.x = e.x0 + e.nx * (WALL_T + 0.016);
      it.rot = Math.atan2(e.nx, e.ny); it.h = TYPES[m.type].y; it.c1 = undefined; it.seed = seedOf(it.id);
    }
    items.push(it);
  }
  return items;
}

/** Cambia los colores de los muebles a otra paleta sin moverlos. */
export function recolor(items, fromKey, toKey) {
  const a = PALETTES[fromKey] || {}, b = PALETTES[toKey];
  const map = new Map();
  for (const k of Object.keys(b)) if (typeof a[k] === 'string' && typeof b[k] === 'string') map.set(a[k].toLowerCase(), b[k]);
  return items.map((it) => ({ ...it, c1: it.c1 && (map.get(it.c1.toLowerCase()) || it.c1), c2: it.c2 && (map.get(it.c2.toLowerCase()) || it.c2) }));
}
