// Recorrido 3D de Villagar: camina por el espacio en tercera o primera persona y cambia el mobiliario por versiones.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { TYPES, buildItem } from './furniture.js';
import { STYLES, PALETTES, FLOOR_MATS, ROOM_LABEL, generateLayout, itemsFromPhotos, recolor, roomFinish, wallEdges, footprint, WALL_T } from './styles.js';
import { buildHouse, bounds, placeItem, itemColliders, LOW } from './world.js';

const $ = (s) => document.querySelector(s);
const cfg = window.VILLAGAR_CONFIG || {};
const srv = cfg.server || {};
// El pago se muestra solo si está activado en config.js, o en modo de prueba con ?prueba=1 (los clientes no lo ven).
// Pagos reales: true = siempre; 'auto' = solo si el Worker ya tiene la clave de Stripe (si no, pago simulado).
let payLive = srv.payments === true;
if (srv.payments === 'auto' && cfg.aiEndpoint) fetch(cfg.aiEndpoint.replace(/\/+$/, '') + '/checkout/status')
  .then(async (r) => { payLive = r.status === 400 || (r.ok && !!(await r.json()).ready); if (payLive && typeof renderQuote === 'function') renderQuote(); }).catch(() => {});
const payOn = () => payLive || (!!(cfg.payments || {}).testMode && (/[?&]prueba=1/.test(location.search) || sessionStorage.getItem('villagar-prueba') === '1'));
if (/[?&]prueba=1/.test(location.search)) sessionStorage.setItem('villagar-prueba', '1');
const KEY = 'villagar-3d-v1';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- plano de ejemplo ---------- */
const DEMO = {
  name: 'Departamento de ejemplo · 2 recámaras', height: 2.6,
  rooms: [
    { id: 'r1', name: 'Sala-comedor', type: 'sala', x: 0, y: 0, w: 6.2, d: 4.6 },
    { id: 'r2', name: 'Cocina', type: 'cocina', x: 6.2, y: 0, w: 3.8, d: 3.0 },
    { id: 'r3', name: 'Pasillo', type: 'pasillo', x: 6.2, y: 3.0, w: 1.2, d: 5.6 },
    { id: 'r4', name: 'Baño', type: 'bano', x: 7.4, y: 3.0, w: 2.6, d: 1.6 },
    { id: 'r5', name: 'Recámara principal', type: 'recamara', x: 0, y: 4.6, w: 3.6, d: 4.0 },
    { id: 'r6', name: 'Estudio', type: 'estudio', x: 3.6, y: 4.6, w: 2.6, d: 4.0 },
    { id: 'r7', name: 'Recámara 2', type: 'recamara', x: 7.4, y: 4.6, w: 2.6, d: 4.0 },
  ],
  doors: [
    { x: 4.6, y: 0, w: 1.0, o: 'h' }, { x: 6.2, y: 1.5, w: 1.2, o: 'v' }, { x: 6.2, y: 3.8, w: 0.9, o: 'v' },
    { x: 7.4, y: 3.8, w: 0.8, o: 'v' }, { x: 7.4, y: 5.6, w: 0.9, o: 'v' }, { x: 6.2, y: 5.6, w: 0.9, o: 'v' }, { x: 2.7, y: 4.6, w: 0.9, o: 'h' },
  ],
  windows: [
    { x: 1.8, y: 0, w: 2.0, o: 'h' }, { x: 0, y: 2.3, w: 1.6, o: 'v' }, { x: 8.4, y: 0, w: 1.4, o: 'h' }, { x: 10, y: 3.8, w: 0.6, o: 'v' },
    { x: 10, y: 6.6, w: 1.4, o: 'v' }, { x: 0, y: 6.6, w: 1.6, o: 'v' }, { x: 1.8, y: 8.6, w: 1.4, o: 'h' }, { x: 4.9, y: 8.6, w: 1.2, o: 'h' },
  ],
};

/* ---------- estado ---------- */
let S = load() || fresh(DEMO);
function fresh(plan, withOriginal = false) {
  const v = [];
  if (withOriginal) v.push({ id: 'v' + Date.now(), name: 'Así está hoy', style: 'original', palette: 'neutro', items: itemsFromPhotos(plan), rooms: {} });
  for (const [style, name] of [['minimalista', 'Minimalista'], ['maximalista', 'Maximalista'], ['escandinavo', 'Escandinavo']]) {
    const palette = STYLES[style].palette;
    v.push({ id: 'v' + Math.random().toString(36).slice(2, 8), name, style, palette, items: generateLayout(plan, style, palette), rooms: {} });
  }
  return { plan, versions: v, current: v[0].id };
}
function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.plan && s.versions?.length ? s : null; } catch { return null; } }
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 300); if (typeof renderQuote === 'function' && catalog) renderQuote(); }
const ver = () => S.versions.find((v) => v.id === S.current) || S.versions[0];

/* ---------- escena ---------- */
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e7ecef');
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
const hemi = new THREE.HemisphereLight('#ffffff', '#b8ab98', 1.25); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff6e8', 1.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.AmbientLight('#ffffff', 0.25); scene.add(fill);

let house = null, itemsGroup = new THREE.Group(), itemObjs = new Map(), colliders = [];
scene.add(itemsGroup);

function rebuild() {
  if (house) { scene.remove(house.group); disposeTree(house.group); }
  const v = ver();
  house = buildHouse(S.plan, v);
  scene.add(house.group);
  const b = bounds(S.plan);
  sun.position.set(b.cx - 5, 14, b.cz - 3); sun.target.position.set(b.cx, 0, b.cz);
  const sc = sun.shadow.camera, ext = Math.max(b.w, b.d) / 2 + 3;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 40; sc.updateProjectionMatrix();
  orbit.target.set(b.cx, 0, b.cz);
  hovered = null;
  rebuildItems();
  renderUI();
  renderQuote();
}
function rebuildItems() {
  scene.remove(itemsGroup); disposeTree(itemsGroup, true);
  itemsGroup = new THREE.Group(); itemObjs.clear();
  const v = ver(), pal = PALETTES[v.palette] || PALETTES.neutro;
  for (const it of v.items) { const g = placeItem(it, pal, house.H); itemsGroup.add(g); itemObjs.set(it.id, g); }
  scene.add(itemsGroup);
  updateColliders();
  if (sel && !itemObjs.has(sel)) select(null); else if (sel) select(sel);
}
function refreshItem(it) {
  const old = itemObjs.get(it.id); if (old) { itemsGroup.remove(old); disposeTree(old, true); }
  const g = placeItem(it, PALETTES[ver().palette] || PALETTES.neutro, house.H); itemsGroup.add(g); itemObjs.set(it.id, g);
  updateColliders(); if (sel === it.id) select(it.id); save();
}
function updateColliders() { colliders = house.colliders.concat(itemColliders(ver().items)); }
function disposeTree(o, geomOnly) {
  // libera memoria del celular al reconstruir (si no, cada cambio de material la va llenando)
  o.traverse((m) => {
    if (m.geometry) m.geometry.dispose();
    if (!geomOnly && m.material) for (const mt of [].concat(m.material)) { if (mt.map) mt.map.dispose(); mt.dispose(); }
  });
}

/* ---------- personaje ---------- */
const avatar = (() => {
  const g = new THREE.Group(), M = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  const skin = M('#d9a882'), shirt = M('#2f6f62'), pants = M('#2e3a4b'), hair = M('#3a2619'), shoe = M('#1f1f1f');
  const part = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const limb = (x, y, len, r, m, foot) => {
    const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p);
    part(new THREE.CapsuleGeometry(r, len, 4, 10), m, 0, -len / 2 - r, 0, p);
    if (foot) part(new THREE.BoxGeometry(0.1, 0.06, 0.2), shoe, 0, -len - r * 2 + 0.03, 0.04, p);
    return p;
  };
  const legL = limb(-0.09, 0.86, 0.66, 0.075, pants, true), legR = limb(0.09, 0.86, 0.66, 0.075, pants, true);
  part(new THREE.CapsuleGeometry(0.16, 0.36, 4, 12), shirt, 0, 1.16, 0).scale.set(1.15, 1, 0.75);
  const armL = limb(-0.24, 1.38, 0.5, 0.055, shirt), armR = limb(0.24, 1.38, 0.5, 0.055, shirt);
  part(new THREE.SphereGeometry(0.035, 8, 8), skin, -0.24, 0.8, 0, armL).position.set(0, -0.63, 0);
  part(new THREE.SphereGeometry(0.035, 8, 8), skin, 0, -0.63, 0, armR);
  part(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10), skin, 0, 1.49, 0);
  const head = part(new THREE.SphereGeometry(0.12, 20, 16), skin, 0, 1.62, 0); head.scale.set(1, 1.1, 1);
  part(new THREE.SphereGeometry(0.125, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hair, 0, 1.64, -0.01).scale.set(1.02, 1.05, 1.05);
  part(new THREE.SphereGeometry(0.018, 8, 8), M('#1a1a1a'), -0.045, 1.64, 0.11); part(new THREE.SphereGeometry(0.018, 8, 8), M('#1a1a1a'), 0.045, 1.64, 0.11);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.33, 40), new THREE.MeshBasicMaterial({ color: '#3bbf75', transparent: true, opacity: 0.8 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015; g.add(ring);
  g.userData = { legL, legR, armL, armR, phase: 0 };
  return g;
})();
scene.add(avatar);
const me = { x: 3, z: 2.5, heading: 0, target: null, speed: 0 };
function spawn() {
  const p = S.plan, d = (p.doors || [])[0], r = p.rooms[0];
  if (d && r) {
    const inside = p.rooms.find((q) => d.o === 'h' ? (d.x > q.x && d.x < q.x + q.w && (Math.abs(d.y - q.y) < 0.3 || Math.abs(d.y - q.y - q.d) < 0.3)) : (d.y > q.y && d.y < q.y + q.d && (Math.abs(d.x - q.x) < 0.3 || Math.abs(d.x - q.x - q.w) < 0.3)));
    if (inside) {
      me.x = d.o === 'h' ? d.x : (Math.abs(d.x - inside.x) < 0.3 ? d.x + 0.7 : d.x - 0.7);
      me.z = d.o === 'v' ? d.y : (Math.abs(d.y - inside.y) < 0.3 ? d.y + 0.7 : d.y - 0.7);
      me.heading = d.o === 'h' ? (me.z > d.y ? 0 : Math.PI) : (me.x > d.x ? Math.PI / 2 : -Math.PI / 2);
      if (!blocked(me.x, me.z)) return;
    }
  }
  me.x = r.x + r.w / 2; me.z = r.y + r.d / 2;
  for (let k = 0; k < 40 && blocked(me.x, me.z); k++) { me.x += (Math.random() - 0.5) * 0.6; me.z += (Math.random() - 0.5) * 0.6; }
}
const R = 0.2;
function blocked(x, z) {
  for (const c of colliders) if (x + R > c.x0 && x - R < c.x1 && z + R > c.y0 && z - R < c.y1) return true;
  return false;
}

/* ---------- cámaras ---------- */
let mode = 'tercera'; // tercera | primera | aerea
let wallsMode = 'corte'; // corte | altas | bajas
const tp = { yaw: Math.PI * 0.85, pitch: 0.72, dist: 6.5 };
const fp = { yaw: 0, pitch: 0 };
const orbit = new OrbitControls(camera, canvas);
orbit.enabled = false; orbit.maxPolarAngle = Math.PI / 2.15; orbit.minDistance = 3; orbit.maxDistance = 40; orbit.enableDamping = true;
orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  orbit.enabled = m === 'aerea';
  avatar.visible = m !== 'primera';
  if (m === 'primera') { fp.yaw = me.heading + Math.PI; fp.pitch = 0; select(null); }
  if (m === 'aerea') {
    const b = bounds(S.plan); camera.position.set(b.cx + b.w * 0.2, Math.max(b.w, b.d) * 1.1, b.cz + b.d * 1.0); orbit.target.set(b.cx, 0, b.cz); orbit.update();
  }
  house.ceilings.forEach((c) => (c.visible = m === 'primera'));
  document.querySelectorAll('button[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  hint();
}
function setWalls(w) { wallsMode = w; document.querySelectorAll('[data-walls]').forEach((b) => b.classList.toggle('on', b.dataset.walls === w)); }

/* ---------- entrada ---------- */
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select')) return;
  keys.add(e.code);
  if (e.code === 'KeyV') setMode(mode === 'tercera' ? 'primera' : mode === 'primera' ? 'aerea' : 'tercera');
  if (sel && (e.code === 'KeyR')) rotateSel(e.shiftKey ? -Math.PI / 12 : Math.PI / 2);
  if (sel && (e.code === 'Delete' || e.code === 'Backspace')) { e.preventDefault(); removeSel(); }
  if (e.code === 'Escape') { select(null); placing = null; document.body.classList.remove('placing'); }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(ev, objs) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  // solo lo que se ve: paredes cortadas, techos ocultos y cuadros escondidos no "se roban" el toque
  return ray.intersectObjects(objs, true).filter((h) => { for (let o = h.object; o; o = o.parent) if (!o.visible) return false; return true; });
}
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function floorPoint(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const p = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, p) ? p : null;
}

let drag = null, sel = null, placing = null;
let editing = false;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// Pellizcar con dos dedos acerca o aleja la cámara (tercera persona)
const touches = new Map(); let pinch = null;
canvas.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'touch') touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: tp.dist }; drag = null; } }, true);
canvas.addEventListener('pointermove', (ev) => {
  if (!touches.has(ev.pointerId)) return; touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pinch && touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (mode === 'tercera') { tp.dist = Math.min(16, Math.max(2.2, pinch.dist * pinch.d / Math.max(20, d))); ev.stopImmediatePropagation(); } }
}, true);
const endTouch = (ev) => { touches.delete(ev.pointerId); if (touches.size < 2 && pinch) { pinch = null; drag = null; } };
canvas.addEventListener('pointerup', endTouch, true); canvas.addEventListener('pointercancel', (ev) => { endTouch(ev); drag = null; });
canvas.addEventListener('pointerdown', (ev) => {
  if (pinch) return;
  canvas.setPointerCapture(ev.pointerId);
  drag = { x: ev.clientX, y: ev.clientY, button: ev.button, moved: false, yaw: tp.yaw, pitch: tp.pitch, fyaw: fp.yaw, fpitch: fp.pitch, item: null };
  if (placing) return;
  if (editing && ev.button === 0 && mode !== 'primera') {
    const hitItem = pick(ev, itemsGroup.children)[0];
    const id = hitItem && hitItem.object.userData.itemId;
    if (id) { select(id); drag.item = id; const it = itemById(id); drag.start = { x: it.x, y: it.y }; }
  }
});
canvas.addEventListener('pointermove', (ev) => {
  if (placing && !drag) { movePlacing(ev); return; }
  if (shopping && !drag && ev.pointerType === 'mouse') setHover(shopTarget(ev));
  if (!drag) return;
  const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
  if (Math.hypot(dx, dy) > (ev.pointerType === 'mouse' ? 4 : 12)) drag.moved = true;
  if (!drag.moved) return;
  if (drag.item) { dragItem(ev, drag.item); return; }
  if (mode === 'tercera' && (drag.button === 2 || drag.button === 0 || ev.pointerType === 'touch')) {
    tp.yaw = drag.yaw - dx * 0.006; tp.pitch = Math.min(1.35, Math.max(0.25, drag.pitch + dy * 0.004));
  } else if (mode === 'primera') {
    fp.yaw = drag.fyaw - dx * 0.004; fp.pitch = Math.min(1.2, Math.max(-1.2, drag.fpitch - dy * 0.004));
  }
});
canvas.addEventListener('pointerup', (ev) => {
  const d = drag; drag = null;
  if (!d) return;
  if (placing) { finishPlacing(ev); return; }
  if (d.item) { if (d.moved) save(); return; }
  if (d.moved || d.button !== 0) return;
  if (shopping) { const tg = shopTarget(ev); if (tg) { if (tg.item) pickFixture(tg.item); else pickSurface(tg.room, tg.part); return; } }
  // clic: seleccionar (en edición) o caminar hasta ahí
  if (mode === 'primera') return;
  if (editing) { const h = pick(ev, itemsGroup.children)[0]; if (!h) select(null); }
  const p = floorPoint(ev);
  if (p && insideHouse(p.x, p.z)) {
    if (mode === 'tercera') me.target = { x: p.x, z: p.z };
    else if (!editing) { me.x = p.x; me.z = p.z; }
  }
});
canvas.addEventListener('wheel', (e) => {
  if (mode === 'tercera') { tp.dist = Math.min(16, Math.max(2.2, tp.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }
}, { passive: false });
const insideHouse = (x, z) => S.plan.rooms.some((r) => x > r.x && x < r.x + r.w && z > r.y && z < r.y + r.d);
const roomAt = (x, z) => S.plan.rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.d);

// Joystick en celular
const joy = { x: 0, y: 0 };
(() => {
  const base = $('#joy'), knob = $('#joyKnob'); if (!base) return;
  let id = null, cx = 0, cy = 0;
  base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture(id); const r = base.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; move(e); });
  const move = (e) => { if (e.pointerId !== id) return; let dx = e.clientX - cx, dy = e.clientY - cy; const l = Math.hypot(dx, dy), m = Math.max(28, base.clientWidth / 2 - 6); if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; joy.x = dx / m; joy.y = dy / m; };
  base.addEventListener('pointermove', move);
  const end = () => { id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
})();

/* ---------- edición de muebles ---------- */
const itemById = (id) => ver().items.find((i) => i.id === id);
let selBox = null;
function select(id) {
  sel = id || null;
  if (selBox) { scene.remove(selBox); selBox = null; }
  const g = sel && itemObjs.get(sel);
  if (g) { selBox = new THREE.BoxHelper(g, '#f2b134'); scene.add(selBox); }
  document.body.classList.toggle('has-sel', !!g);
  renderSel();
}
function dragItem(ev, id) {
  const it = itemById(id), t = TYPES[it.type];
  if (t.wall) {
    const h = pick(ev, house.walls.map((w) => w.mesh))[0];
    if (!h) return;
    const ud = h.object.userData, n = new THREE.Vector3(ud.nx, 0, ud.nz);
    if (h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(n) < 0.5) return; // solo la cara de adentro
    it.x = h.point.x + ud.nx * 0.017; it.y = h.point.z + ud.nz * 0.017; it.rot = Math.atan2(ud.nx, ud.nz);
    it.h = Math.min(house.H - 0.4, Math.max(0.6, h.point.y));
    it.room = ud.room;
  } else {
    const p = floorPoint(ev); if (!p) return;
    it.x = Math.round(p.x * 20) / 20; it.y = Math.round(p.z * 20) / 20;
    const r = roomAt(it.x, it.y); if (r) it.room = r.id;
  }
  const g = itemObjs.get(id);
  g.position.set(it.x, t.wall ? it.h : 0, it.y); g.rotation.y = it.rot;
  if (selBox) selBox.update();
  updateColliders();
}
function rotateSel(a) {
  const it = itemById(sel); if (!it || TYPES[it.type].wall) return;
  it.rot = ((it.rot || 0) + a) % (Math.PI * 2); refreshItem(it);
}
function removeSel() {
  const v = ver(); v.items = v.items.filter((i) => i.id !== sel); const g = itemObjs.get(sel);
  if (g) { itemsGroup.remove(g); itemObjs.delete(sel); }
  select(null); updateColliders(); save(); renderVersions();
}
function duplicateSel() {
  const it = itemById(sel); if (!it) return;
  const c = { ...it, id: 'i' + Math.random().toString(36).slice(2, 9) };
  if (TYPES[it.type].wall) { const along = { x: Math.cos(it.rot), y: -Math.sin(it.rot) }; c.x += along.x * 0.9; c.y += along.y * 0.9; } else { c.x += 0.4; c.y += 0.4; }
  ver().items.push(c); refreshItem(c); select(c.id);
}
function startPlacing(type) {
  placing = { type, var: (TYPES[type].vars || [])[0], seed: Math.floor(Math.random() * 1e6) };
  document.body.classList.add('placing');
  if (mode === 'primera') setMode('tercera');
  hint(`Toca ${TYPES[type].wall ? 'una pared' : 'el piso'} para poner: ${TYPES[type].label}. Esc para cancelar.`);
}
let ghost = null;
function movePlacing(ev) {
  const t = TYPES[placing.type];
  if (!ghost) { ghost = buildItem({ type: placing.type, var: placing.var, seed: placing.seed }, PALETTES[ver().palette], house.H); ghost.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.55; } }); scene.add(ghost); }
  if (t.wall) {
    const h = pick(ev, house.walls.map((w) => w.mesh))[0]; if (!h) return;
    const ud = h.object.userData; ghost.position.set(h.point.x + ud.nx * 0.017, Math.min(house.H - 0.4, Math.max(0.8, h.point.y)), h.point.z + ud.nz * 0.017); ghost.rotation.y = Math.atan2(ud.nx, ud.nz);
    placing.hit = { room: ud.room };
  } else {
    const p = floorPoint(ev); if (!p) return;
    ghost.position.set(Math.round(p.x * 20) / 20, 0, Math.round(p.z * 20) / 20);
  }
}
function finishPlacing(ev) {
  movePlacing(ev);
  if (!ghost) return;
  const t = TYPES[placing.type], v = ver(), pal = PALETTES[v.palette] || PALETTES.neutro;
  const it = { id: 'i' + Math.random().toString(36).slice(2, 9), type: placing.type, var: placing.var, seed: placing.seed, x: ghost.position.x, y: ghost.position.z, rot: ghost.rotation.y, rich: STYLES[v.style]?.density === 2 };
  if (t.wall) it.h = ghost.position.y;
  if (placing.type === 'tapete') { it.c1 = pal.rug1; it.c2 = pal.rug2; it.pattern = STYLES[v.style]?.rug || 'liso'; }
  if (placing.type === 'planta') it.c2 = pal.pot;
  if (['mesa_centro', 'mesa_comedor', 'escritorio', 'consola', 'ropero', 'librero', 'mueble_tv', 'buro'].includes(placing.type)) it.c1 = pal.wood;
  if (['cocina_barra', 'isla'].includes(placing.type)) { it.c1 = pal.cabinet; it.c2 = pal.counter; }
  const r = roomAt(it.x, it.y) || (placing.hit && { id: placing.hit.room }); if (r) it.room = r.id;
  scene.remove(ghost); ghost = null; placing = null; document.body.classList.remove('placing');
  if (!insideHouse(it.x, it.y) && !t.wall) { hint('Ponlo dentro de la casa.'); return; }
  v.items.push(it); refreshItem(it); select(it.id); hint(); renderVersions();
}

/* ---------- bucle ---------- */
const clock = new THREE.Timer();
const look = new THREE.Vector3();
function frame() {
  clock.update(); const dt = Math.min(0.05, clock.getDelta());
  // movimiento
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  ix += joy.x; iz += joy.y;
  if (mode === 'tercera') { if (keys.has('KeyQ')) tp.yaw += dt * 1.8; if (keys.has('KeyE')) tp.yaw -= dt * 1.8; }
  const yaw = mode === 'primera' ? fp.yaw : mode === 'tercera' ? tp.yaw : Math.atan2(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z);
  let vx = 0, vz = 0;
  if (Math.hypot(ix, iz) > 0.1 && !placing) {
    me.target = null;
    const l = Math.min(1, Math.hypot(ix, iz));
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    vx = (fx * -iz + rx * ix) / Math.hypot(ix, iz) * l; vz = (fz * -iz + rz * ix) / Math.hypot(ix, iz) * l;
  } else if (me.target) {
    const dx = me.target.x - me.x, dz = me.target.z - me.z, d = Math.hypot(dx, dz);
    if (d < 0.08) me.target = null; else { vx = dx / d; vz = dz / d; }
  }
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2.9 : 1.6;
  me.speed = Math.hypot(vx, vz) * run;
  if (me.speed > 0.01) {
    const nx = me.x + vx * run * dt, nz = me.z + vz * run * dt;
    let moved = false;
    if (!blocked(nx, me.z)) { me.x = nx; moved = true; }
    if (!blocked(me.x, nz)) { me.z = nz; moved = true; }
    if (!moved) { me.target = null; me.speed = 0; }
    if (mode !== 'primera') { const want = Math.atan2(vx, vz); let d = want - me.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); me.heading += d * Math.min(1, dt * 12); }
  }
  if (mode === 'primera') me.heading = fp.yaw + Math.PI;
  avatar.position.set(me.x, 0, me.z); avatar.rotation.y = me.heading;
  const a = avatar.userData; a.phase += dt * me.speed * 5.5;
  const sw = me.speed > 0.05 ? Math.sin(a.phase) * Math.min(0.7, me.speed * 0.35) : 0;
  a.legL.rotation.x = sw; a.legR.rotation.x = -sw; a.armL.rotation.x = -sw * 0.8; a.armR.rotation.x = sw * 0.8;

  // cámara
  if (mode === 'tercera') {
    look.set(me.x, 0.9, me.z);
    const cp = Math.cos(tp.pitch);
    const want = new THREE.Vector3(me.x + Math.sin(tp.yaw) * cp * tp.dist, Math.sin(tp.pitch) * tp.dist + 0.9, me.z + Math.cos(tp.yaw) * cp * tp.dist);
    camera.position.lerp(want, Math.min(1, dt * 8)); camera.lookAt(look);
  } else if (mode === 'primera') {
    camera.position.set(me.x, 1.6, me.z);
    camera.rotation.set(0, 0, 0, 'YXZ'); camera.rotation.order = 'YXZ'; camera.rotation.y = fp.yaw; camera.rotation.x = fp.pitch;
  } else orbit.update();

  // paredes cortadas (como en los juegos de simulación de vida): se bajan las que quedan entre la cámara y el cuarto
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  for (const w of house.walls) {
    let low = false;
    if (mode !== 'primera') low = wallsMode === 'bajas' || (wallsMode === 'corte' && (w.nx * fwd.x + w.nz * fwd.z) > 0.2);
    const target = low ? (w.y0 > 0.5 ? 0 : Math.min(1, LOW / w.h)) : 1;
    w.cur += (target - w.cur) * Math.min(1, dt * 10);
    if (w.y0 > 0.5) w.mesh.visible = w.cur > 0.5;
    else { w.mesh.scale.y = w.cur; w.mesh.position.y = w.y0 + (w.h * w.cur) / 2; }
    if (w.glass) { w.glass.visible = w.cur > 0.9; w.frame.visible = w.cur > 0.9; }
  }
  // cuadros y espejos en paredes bajas se esconden
  for (const it of ver().items) if (TYPES[it.type]?.wall) {
    const g = itemObjs.get(it.id); if (!g) continue;
    const n = { x: Math.sin(it.rot), z: Math.cos(it.rot) };
    g.visible = mode === 'primera' || wallsMode === 'altas' || (wallsMode === 'corte' && n.x * fwd.x + n.z * fwd.z <= 0.2);
  }
  if (selBox) selBox.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

/* ---------- interfaz ---------- */
let hintTimer = 0;
function hint(text) {
  const h = $('#hint');
  const touch = matchMedia('(pointer: coarse)').matches;
  // en celular la ayuda se desvanece sola para no tapar el espacio
  h.classList.remove('fade'); clearTimeout(hintTimer);
  if (touch) hintTimer = setTimeout(() => h.classList.add('fade'), 6000);
  if (!text && touch) {
    h.textContent = mode === 'aerea' ? 'Arrastra para girar y pellizca para acercar. Toca el piso para mover a la persona.'
      : mode === 'primera' ? 'Camina con el círculo de la izquierda. Arrastra para mirar alrededor.'
        : 'Camina con el círculo de la izquierda o toca el piso. Arrastra para girar la cámara.';
    return;
  }
  h.textContent = text || (mode === 'tercera' ? 'Camina con W A S D o las flechas, o toca el piso. Gira la cámara arrastrando o con Q / E. Rueda: acercar.'
    : mode === 'primera' ? 'Camina con W A S D o las flechas. Arrastra para mirar alrededor.'
      : 'Arrastra con el botón derecho para girar, rueda para acercar. Toca el piso para mover a la persona.');
}
function renderUI() { renderVersions(); renderRooms(); renderLibrary(); renderSel(); $('#planName').textContent = S.plan.name || 'Mi espacio'; }

function renderVersions() {
  const v = ver();
  $('#verBar').innerHTML = S.versions.map((x) => `<button type="button" data-ver="${x.id}" class="${x.id === v.id ? 'on' : ''}">${esc(x.name)}</button>`).join('');
  $('#verList').innerHTML = S.versions.map((x) => `<li class="${x.id === v.id ? 'on' : ''}"><button type="button" data-ver="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.style === 'original' ? 'Muebles que ya hay' : STYLES[x.style]?.label || '')} · ${esc(PALETTES[x.palette]?.label || '')} · ${x.items.length} piezas</small></button></li>`).join('');
  document.querySelectorAll('[data-ver]').forEach((b) => (b.onclick = () => { S.current = b.dataset.ver; select(null); save(); rebuild(); }));
  $('#vStyle').innerHTML = Object.entries(STYLES).map(([k, s]) => `<option value="${k}" ${k === v.style ? 'selected' : ''}>${s.label}</option>`).join('');
  $('#vPal').innerHTML = Object.entries(PALETTES).map(([k, p]) => `<option value="${k}" ${k === v.palette ? 'selected' : ''}>${p.label}</option>`).join('');
  $('#palDots').innerHTML = (PALETTES[v.palette] || PALETTES.neutro).art.concat([(PALETTES[v.palette] || PALETTES.neutro).wall]).map((c) => `<i style="background:${c}"></i>`).join('');
}
function renderRooms() {
  const v = ver();
  $('#roomList').innerHTML = S.plan.rooms.map((r) => {
    const f = roomFinish(v, r);
    return `<li data-room="${r.id}"><div class="rm-head"><b>${esc(r.name)}</b><small>${ROOM_LABEL[r.type] || ''} · ${r.w.toFixed(1)} × ${r.d.toFixed(1)} m</small><button type="button" class="link" data-go="${r.id}">Ir</button></div>
      <div class="rm-row"><label>Piso <select data-floor="${r.id}">${Object.entries(FLOOR_MATS).map(([k, l]) => `<option value="${k}" ${!f.floor.gilsa && f.floor.mat === k ? 'selected' : ''}>${l}</option>`).join('')}${f.floor.gilsa ? `<option selected value="gilsa">Gilsa: ${esc(f.floor.name || '')}</option>` : ''}</select></label>
      <input type="color" data-fcolor="${r.id}" value="${f.floor.color || '#cccccc'}" title="Color del piso" ${f.floor.gilsa ? 'disabled' : ''}></div>
      <div class="rm-row"><label>Pared <input type="color" data-wall="${r.id}" value="${f.wall}"></label></div>
      <div class="rm-row"><button type="button" class="link" data-gilsa="${r.id}" data-part="floor">Piso de Gilsa</button><button type="button" class="link" data-gilsa="${r.id}" data-part="wall">Azulejo de muro de Gilsa</button>${f.wallTile ? `<small class="muted">${esc(f.wallTile.name)}</small>` : ''}</div></li>`;
  }).join('');
  const room = (id) => (v.rooms[id] = v.rooms[id] || {});
  document.querySelectorAll('[data-floor]').forEach((s) => (s.onchange = () => { if (s.value === 'gilsa') return; const id = s.dataset.floor, f = roomFinish(v, S.plan.rooms.find((r) => r.id === id)).floor; room(id).floor = { mat: s.value, color: f.gilsa ? '#cfc8bd' : f.color }; save(); rebuild(); }));
  document.querySelectorAll('[data-fcolor]').forEach((s) => (s.onchange = () => { const id = s.dataset.fcolor, f = roomFinish(v, S.plan.rooms.find((r) => r.id === id)).floor; room(id).floor = { mat: f.mat || 'porcelanico', color: s.value }; save(); rebuild(); }));
  document.querySelectorAll('[data-wall]').forEach((s) => (s.onchange = () => { room(s.dataset.wall).wall = s.value; save(); rebuild(); }));
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { const r = S.plan.rooms.find((q) => q.id === b.dataset.go); me.x = r.x + r.w / 2; me.z = r.y + r.d / 2; for (let k = 0; k < 60 && blocked(me.x, me.z); k++) { me.x = r.x + 0.4 + Math.random() * (r.w - 0.8); me.z = r.y + 0.4 + Math.random() * (r.d - 0.8); } me.target = null; }));
  document.querySelectorAll('[data-gilsa]').forEach((b) => (b.onclick = () => pickSurface(b.dataset.gilsa, b.dataset.part)));
}
function renderLibrary() {
  const cats = {};
  for (const [k, t] of Object.entries(TYPES)) (cats[t.cat] = cats[t.cat] || []).push([k, t]);
  $('#library').innerHTML = Object.entries(cats).map(([c, list]) => `<h4>${c}</h4><div class="lib">${list.map(([k, t]) => `<button type="button" data-add="${k}">${t.label}</button>`).join('')}</div>`).join('');
  document.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => { if (!editing) toggleEdit(true); startPlacing(b.dataset.add); }));
}
function renderSel() {
  const box = $('#selPanel'), it = sel && itemById(sel);
  box.hidden = !it;
  if (!it) return;
  const t = TYPES[it.type], pal = PALETTES[ver().palette] || PALETTES.neutro;
  const sw = [...new Set([pal.main, pal.main2, pal.wood, pal.accent, pal.textile, ...pal.art, '#f4f2ee', '#2b2b2b', '#7b2d43', '#2f4060', '#5d6e57', '#c56a46'])];
  const same = Object.entries(TYPES).filter(([k, x]) => x.cat === t.cat && k !== it.type);
  box.innerHTML = `<div class="sp-head"><b>${t.label}</b><button type="button" class="x" data-sp="close" aria-label="Cerrar">×</button></div>
    <div class="sp-row">${t.wall ? '' : '<button type="button" data-sp="rot">Girar</button>'}<button type="button" data-sp="dup">Duplicar</button><button type="button" data-sp="del" class="danger">Quitar</button></div>
    ${t.vars ? `<div class="sp-row"><span>Modelo</span>${t.vars.map((x) => `<button type="button" data-var="${x}" class="${(it.var || t.vars[0]) === x ? 'on' : ''}">${x}</button>`).join('')}</div>` : ''}
    ${it.type === 'cuadro' ? '<div class="sp-row"><button type="button" data-sp="art">Otra obra</button></div>' : ''}
    ${['excusado', 'regadera', 'tina', 'refrigerador', 'lavadora', 'lampara_techo', 'espejo', 'cuadro'].includes(it.type) ? '' : `<div class="sp-row sw"><span>Color</span>${sw.map((c) => `<button type="button" class="dot" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`}
    ${same.length ? `<div class="sp-row"><span>Cambiar por</span>${same.map(([k, x]) => `<button type="button" data-swap="${k}">${x.label}</button>`).join('')}</div>` : ''}
    ${FIXTURE_CATS[it.type] ? `<div class="sp-row"><span>Producto de Gilsa (entra en la cotización)</span>${it.product && catalog?.byId.get(it.product) ? `<img class="sp-img" src="${catalog.byId.get(it.product).img}" alt=""><small>${esc(catalog.byId.get(it.product).name.slice(0, 50))}<br><b>${money.format(catalog.byId.get(it.product).price)}</b></small>` : ''}<button type="button" data-sp="prod">${it.product ? 'Cambiar producto' : 'Elegir producto'}</button></div>` : ''}
    <p class="small muted">${t.wall ? 'Arrástralo por la pared.' : 'Arrástralo para moverlo. R: girar · Supr: quitar.'}</p>`;
  box.querySelectorAll('[data-sp]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.sp;
    if (a === 'close') select(null); if (a === 'rot') rotateSel(Math.PI / 2); if (a === 'dup') duplicateSel(); if (a === 'del') removeSel();
    if (a === 'prod') pickFixture(it);
    if (a === 'art') { it.seed = Math.floor(Math.random() * 1e6); refreshItem(it); }
  }));
  box.querySelectorAll('[data-var]').forEach((b) => (b.onclick = () => { it.var = b.dataset.var; refreshItem(it); renderSel(); }));
  box.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => { it.c1 = b.dataset.color; refreshItem(it); }));
  box.querySelectorAll('[data-swap]').forEach((b) => (b.onclick = () => { it.type = b.dataset.swap; it.var = undefined; if (TYPES[it.type].wall) it.h = TYPES[it.type].y; refreshItem(it); renderSel(); renderVersions(); }));
}
function toggleEdit(on) {
  editing = on ?? !editing;
  if (editing && shopping) toggleShop(false);
  document.body.classList.toggle('editing', editing);
  $('#editBtn').classList.toggle('on', editing);
  $('#editBtn').textContent = editing ? 'Listo' : 'Editar muebles';
  if (!editing) select(null);
  if (editing && mode === 'primera') setMode('tercera');
  hint(editing ? 'Edición: toca un mueble para moverlo, girarlo, cambiarle color o quitarlo. Agrega piezas desde «Muebles».' : undefined);
}

/* ---------- acciones de versiones ---------- */
async function newVersion(fromCurrent) {
  const style = $('#vStyle').value, palette = $('#vPal').value;
  const base = ver();
  const name = await VD.prompt('Nombre de la versión', fromCurrent ? base.name + ' (copia)' : `${STYLES[style].label} · ${PALETTES[palette].label}`);
  if (!name) return;
  const v = fromCurrent ? JSON.parse(JSON.stringify(base)) : { style, palette, rooms: {}, items: generateLayout(S.plan, style, palette) };
  v.id = 'v' + Math.random().toString(36).slice(2, 8); v.name = name.slice(0, 40);
  if (!fromCurrent) { v.suggested = false; if (catalog) suggest(v); }
  S.versions.push(v); S.current = v.id; save(); select(null); rebuild();
}
$('#vNew').onclick = () => newVersion(false);
$('#vDup').onclick = () => newVersion(true);
$('#vRedo').onclick = async () => {
  const v = ver(), style = $('#vStyle').value, palette = $('#vPal').value;
  if (!await VD.confirm(`¿Volver a acomodar todos los muebles de «${v.name}» con estilo ${STYLES[style].label} y paleta ${PALETTES[palette].label}? Se pierden los cambios a mano de esta versión.`)) return;
  Object.assign(v, { style, palette, rooms: {}, items: generateLayout(S.plan, style, palette), suggested: false }); if (catalog) suggest(v); save(); select(null); rebuild();
};
$('#vPal').onchange = () => { // cambiar solo los colores, sin mover nada
  const v = ver(), to = $('#vPal').value; v.items = recolor(v.items, v.palette, to); v.palette = to;
  for (const id in v.rooms) delete v.rooms[id].wall;
  save(); rebuild();
};
$('#vRename').onclick = async () => { const v = ver(), n = await VD.prompt('Nuevo nombre', v.name); if (n) { v.name = n.slice(0, 40); save(); renderVersions(); } };
$('#vDel').onclick = async () => {
  if (S.versions.length < 2) return VD.alert('Debe quedar al menos una versión.');
  const v = ver(); if (!await VD.confirm(`¿Borrar la versión «${v.name}»?`)) return;
  S.versions = S.versions.filter((x) => x !== v); S.current = S.versions[0].id; save(); select(null); rebuild();
};
$('#vEmpty').onclick = async () => { const v = ver(); if (!await VD.confirm(`¿Quitar todos los muebles de «${v.name}»?`)) return; v.items = []; save(); select(null); rebuildItems(); renderVersions(); };

$('#editBtn').onclick = () => toggleEdit();
document.querySelectorAll('button[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-walls]').forEach((b) => (b.onclick = () => setWalls(b.dataset.walls)));
const openTab = (name) => document.querySelector(`[data-tab="${name}"]`).click();
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => (t.hidden = t.id !== 'tab-' + b.dataset.tab));
  document.body.classList.remove('panel-closed');
}));
$('#panelToggle').onclick = () => { document.body.classList.toggle('panel-closed'); setTimeout(resize, 260); };
$('#presentBtn').onclick = () => { document.body.classList.toggle('present'); toggleEdit(false); setTimeout(resize, 260); };
$('#shotBtn').onclick = () => {
  renderer.render(scene, camera);
  const a = document.createElement('a'); a.download = `villagar-${ver().name.replace(/[^\w-]+/g, '-').toLowerCase()}.png`; a.href = canvas.toDataURL('image/png'); a.click();
};

/* ---------- materiales de Gilsa y cotización de toda la remodelación ---------- */
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const num = (n) => (+n).toLocaleString('es-MX', { maximumFractionDigits: 2 });
// Qué productos del catálogo puede llevar cada mueble de baño
const FIXTURE_CATS = { excusado: ['sanitarios'], lavabo: ['lavabos', 'muebles-bano'], regadera: ['griferia-regadera'], tina: ['tinas', 'griferia-tina'], espejo: ['espejos', 'botiquines'] };
const WET = new Set(['bano', 'cocina', 'lavanderia']);
let catalog = null, shopping = false;
const opts = () => (S.quote = S.quote || { install: true, waste: true });
async function getCatalog() {
  if (catalog) return catalog;
  const c = await (await fetch('data/catalog.json')).json();
  const m = +((cfg.pricing || {}).margin) || 0; // mismo margen que la página principal y el Worker
  if (m) c.products.forEach((p) => { if (p.price) p.price = Math.round(p.price * (1 + m / 100) * 100) / 100; });
  c.products = c.products.filter((p) => p.price > 0 && p.img && !/^\s*(DES\s+\d|DESCONTINUADO)/i.test(p.name));
  c.byId = new Map(c.products.map((p) => [p.id, p]));
  c.kind = Object.fromEntries(c.categories.map((k) => [k.key, k.kind]));
  c.label = Object.fromEntries(c.categories.map((k) => [k.key, k.label]));
  return (catalog = c);
}
function installRate(p, kind) {
  const c = cfg.install; if (!c) return 0;
  if (kind === 'objeto') return (c.pieza || {})[p.cat] ?? c.piezaDefault ?? 0;
  if ((c.m2 || {})[p.cat] != null) return c.m2[p.cat];
  if (kind === 'muro') return c.muro || 0;
  return ((p.tile && Math.max(...p.tile.map(Number)) >= 60) ? c.pisoGranFormato : c.piso) || 0;
}
/** m² de muro de un cuarto: perímetro × altura, menos puertas y ventanas. */
function wallArea(room) {
  const H = S.plan.height || 2.5; let a = 0;
  for (const e of wallEdges(S.plan, room)) { a += e.len * H; for (const o of e.open) a -= Math.abs(o.b - o.a) * (o.kind === 'door' ? 2.1 : 1.3); }
  return Math.max(0, a);
}
const unitPrice = (p) => p.m2PerBox ? `${money.format(p.price)} caja de ${num(p.m2PerBox)} m² · ${money.format(p.price / p.m2PerBox)}/m²` : money.format(p.price) + (catalog.kind[p.cat] === 'objeto' ? ' pieza' : '/m²');

/** Renglones de la cotización de la versión que se está viendo. */
function quoteLines() {
  if (!catalog) return [];
  const v = ver(), o = opts(), waste = o.waste ? 1.1 : 1, out = [];
  const line = (room, what, p, kind, qty, ref) => {
    let units, unitText;
    if (kind === 'objeto') { units = qty; unitText = qty === 1 ? 'pieza' : 'piezas'; }
    else if (p.m2PerBox) { units = Math.ceil(qty * waste / p.m2PerBox); unitText = units === 1 ? 'caja' : 'cajas'; }
    else { units = +(qty * waste).toFixed(2); unitText = 'm²'; }
    out.push({ room, what, p, kind, qty, units, unitText, subtotal: units * p.price, install: (kind === 'objeto' ? units : qty) * installRate(p, kind), ref });
  };
  for (const r of S.plan.rooms) {
    const f = v.rooms[r.id] || {};
    const flp = f.floor?.gilsa && catalog.byId.get(f.floor.gilsa); if (flp) line(r, 'Piso', flp, 'piso', +(r.w * r.d).toFixed(2), { room: r.id, part: 'floor' });
    const wp = f.wallTile && catalog.byId.get(f.wallTile.gilsa); if (wp) line(r, 'Muros', wp, 'muro', +wallArea(r).toFixed(2), { room: r.id, part: 'wall' });
    for (const it of v.items) if (it.room === r.id && it.product) { const pp = catalog.byId.get(it.product); if (pp) line(r, TYPES[it.type].label, pp, 'objeto', 1, { item: it.id }); }
  }
  return out;
}
function quoteTotals(ls) {
  const pr = cfg.pricing || {}, o = opts();
  const materials = ls.reduce((s, x) => s + x.subtotal, 0), install = o.install && cfg.install ? ls.reduce((s, x) => s + x.install, 0) : 0;
  const service = ls.length ? Math.round(((+pr.serviceFixed || 0) + (materials + install) * (+pr.servicePercent || 0) / 100) * 100) / 100 : 0;
  const total = materials + install + service, pct = +((cfg.payments || {}).depositPercent ?? 10);
  return { materials, install, service, total, pct, deposit: Math.round(total * pct) / 100 };
}

/** Sugerencia inicial: un producto real de Gilsa para cada piso, los muros de baño y cocina y los muebles de baño. */
function suggest(v) {
  const ppm = (p) => p.m2PerBox ? p.price / p.m2PerBox : p.price;
  const median = (list) => { const l = list.slice().sort((a, b) => ppm(a) - ppm(b)); return l[Math.floor(l.length / 2)]; };
  const pickFloor = (mat, color) => {
    const P = catalog.products, by = (cats, re) => P.filter((p) => cats.includes(p.cat) && (!re || re.test(p.name)));
    const lists = {
      madera: [by(['vinilico-spc', 'laminados', 'madera-ingenieria']), by(['piso-porcelanico'], /MADERA|WOOD|ROBLE|OAK/i)],
      marmol: [by(['piso-porcelanico'], /MARMOL|M[AÁ]RMOL|CARRARA|CALACATTA|MARBLE|STATUARIO/i)],
      cemento: [by(['piso-porcelanico'], /CEMENT|CONCRET|GRIS|GREY|GRAY/i)],
      ceramico: [by(['piso-ceramico'])], vinilico: [by(['vinilico-spc', 'vinilico-pvc'])],
    }[mat] || [by(['piso-porcelanico'], /BLANCO|BONE|BEIGE|CREMA|WHITE|IVORY/i)];
    return median(lists.find((l) => l.length) || by(['piso-porcelanico']));
  };
  for (const r of S.plan.rooms) {
    const f = (v.rooms[r.id] = v.rooms[r.id] || {}), fin = roomFinish(v, r);
    if (!f.floor?.gilsa) { const p = pickFloor(fin.floor.mat, fin.floor.color); if (p) f.floor = { gilsa: p.id, img: p.img, tile: p.tile, name: p.name.slice(0, 40) }; }
    if (!f.wallTile && (r.type === 'bano')) { const p = median(catalog.products.filter((x) => ['muro-ceramico', 'muro-porcelanico'].includes(x.cat))); if (p) f.wallTile = { gilsa: p.id, img: p.img, tile: p.tile, name: p.name.slice(0, 40) }; }
  }
  for (const it of v.items) if (FIXTURE_CATS[it.type] && !it.product && (it.type !== 'espejo' || S.plan.rooms.find((r) => r.id === it.room)?.type === 'bano')) {
    const p = median(catalog.products.filter((x) => x.cat === FIXTURE_CATS[it.type][0])); if (p) it.product = p.id;
  }
  v.suggested = true;
}

function renderQuote() {
  const bar = $('#quoteBar'), box = $('#quoteBox');
  if (!catalog) { bar.innerHTML = '<span>Calculando precio…</span>'; return; }
  const ls = quoteLines(), t = quoteTotals(ls), o = opts();
  bar.innerHTML = ls.length
    ? `<span>Remodelación completa</span><b>${money.format(t.total)}</b><small>${o.install && cfg.install ? 'materiales + instalación' : 'solo materiales'} · ${ls.length} conceptos</small><button type="button" data-tab-go="cotizacion">Ver detalle</button>`
    : `<span>Aún no eliges materiales</span><button type="button" id="qSuggest2">Sugerir materiales</button>`;
  bar.querySelector('[data-tab-go]')?.addEventListener('click', () => openTab('cotizacion'));
  bar.onclick = (e) => { if (!e.target.closest('button') && bar.querySelector('[data-tab-go]')) openTab('cotizacion'); };
  bar.querySelector('#qSuggest2')?.addEventListener('click', () => { suggest(ver()); save(); rebuild(); });
  const rooms = S.plan.rooms.map((r) => [r, ls.filter((l) => l.room === r)]).filter(([, l]) => l.length);
  box.innerHTML = `<label class="chk"><input type="checkbox" id="qInstall" ${o.install ? 'checked' : ''}> Incluir instalación (mano de obra)</label>
    <label class="chk"><input type="checkbox" id="qWaste" ${o.waste ? 'checked' : ''}> Agregar 10 % de merma en pisos y muros</label>
    ${rooms.map(([r, l]) => `<div class="q-room"><h5>${esc(r.name)}</h5>${l.map((x, i) => `<div class="q-line">
      <img src="${x.p.img}" alt="" loading="lazy"><div><b>${x.what}</b><span>${esc(x.p.name.slice(0, 60))}</span>
      <small>${x.kind === 'objeto' ? '1 pieza' : `${num(x.qty)} m² → ${num(x.units)} ${x.unitText}`} × ${money.format(x.p.price)}${o.install && cfg.install && x.install ? ` · instalación ${money.format(x.install)}` : ''}</small></div>
      <div class="q-amt">${money.format(x.subtotal)}<span><button type="button" class="link" data-q="${ls.indexOf(x)}" data-qa="change">Cambiar</button> <button type="button" class="link danger" data-q="${ls.indexOf(x)}" data-qa="del">Quitar</button></span></div></div>`).join('')}</div>`).join('') || '<p class="muted small">Toca «Elegir materiales» y luego un piso, una pared o un mueble de baño en la vista 3D.</p>'}
    <dl class="q-tot">
      <dt>Materiales</dt><dd>${money.format(t.materials)}</dd>
      ${o.install && cfg.install ? `<dt>Instalación aprox.</dt><dd>${money.format(t.install)}</dd>` : ''}
      ${t.service ? `<dt>${esc((cfg.pricing || {}).serviceLabel || 'Servicio')}</dt><dd>${money.format(t.service)}</dd>` : ''}
      <dt class="big">Total</dt><dd class="big">${money.format(t.total)}</dd>
      ${ls.length && t.pct < 100 ? `<dt>Anticipo (${t.pct} %)</dt><dd>${money.format(t.deposit)}</dd>` : ''}
    </dl>
    <p class="small muted">Precios de Gilsa con IVA. Medidas tomadas del plano; se confirman en la visita.</p>
    <div class="row">${ls.length ? `${payOn() ? `<button type="button" class="btn" id="qPay">Pagar anticipo ${money.format(t.deposit)}</button>` : ''}<button type="button" class="btn ghost" id="qWa">Enviar por WhatsApp</button>` : ''}<button type="button" class="btn ghost" id="qSuggest">Sugerir materiales</button></div>`;
  $('#qInstall').onchange = (e) => { o.install = e.target.checked; save(); renderQuote(); };
  $('#qWaste').onchange = (e) => { o.waste = e.target.checked; save(); renderQuote(); };
  $('#qSuggest').onclick = () => { suggest(ver()); save(); rebuild(); };
  box.querySelectorAll('[data-qa]').forEach((b) => (b.onclick = () => {
    const x = ls[+b.dataset.q], v = ver();
    if (b.dataset.qa === 'change') return x.ref.item ? pickFixture(itemById(x.ref.item)) : pickSurface(x.ref.room, x.ref.part);
    if (x.ref.item) delete itemById(x.ref.item).product;
    else if (x.ref.part === 'floor') delete v.rooms[x.ref.room].floor; else delete v.rooms[x.ref.room].wallTile;
    save(); rebuild();
  }));
  if ($('#qPay')) $('#qPay').onclick = () => payDeposit(ls, t);
  if ($('#qWa')) $('#qWa').onclick = () => {
    const txt = `Hola, quiero cotizar la remodelación de «${S.plan.name}» (versión ${ver().name}):\n` + ls.map((x) => `• ${x.room.name} – ${x.what}: ${x.p.name} (${x.kind === 'objeto' ? '1 pieza' : `${num(x.units)} ${x.unitText}`}) ${money.format(x.subtotal)}`).join('\n') +
      `\nTotal aprox.: ${money.format(t.total)}${o.install ? ' con instalación' : ''}.`;
    open(`https://wa.me/${(cfg.company || {}).whatsapp || ''}?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
  };
}
async function payDeposit(ls, t) {
  if (!payLive) return simulatePay(ls, t); // Stripe aún no está activo en el servidor: pago simulado (no cobra nada)
  const btn = $('#qPay'), api = (cfg.aiEndpoint || '').replace(/\/+$/, '');
  const merged = new Map();
  for (const x of ls) { const k = x.p.id + '|' + x.kind, m = merged.get(k); if (m) m.qty += x.qty; else merged.set(k, { id: x.p.id, qty: +x.qty.toFixed(2), kind: x.kind }); }
  btn.disabled = true; btn.textContent = 'Abriendo pago seguro…';
  try {
    const r = await fetch(api + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [...merged.values()].slice(0, 30), waste: opts().waste, install: opts().install, space: 'Casa completa (recorrido 3D)', dims: `${S.plan.name} · ${ver().name}` }) });
    const j = await r.json().catch(() => ({}));
    if (j.url) { location.href = j.url; return; }
    if ([404, 405, 501, 500].includes(r.status) || !r.ok) throw new Error(/producto|cotizaci/i.test(j.error?.message || '') ? j.error.message : 'Modo de prueba: el pago en línea todavía no está activado en el servidor (falta STRIPE_SECRET_KEY y pay.js en Cloudflare). La cotización sí está lista.');
  } catch (e) { if (payLive) { btn.textContent = 'No se pudo abrir el pago · usa WhatsApp'; await new Promise((r) => setTimeout(r, 3500)); } else VD.alert(e.message || 'No se pudo abrir el pago.'); }
  btn.disabled = false; btn.textContent = `Pagar anticipo ${money.format(t.deposit)}`;
}

function simulatePay(ls, t) {
  sessionStorage.setItem('villagar-sim', JSON.stringify({
    concept: `Remodelación Villagar · ${S.plan.name} (${ver().name})`, pct: t.pct, deposit: t.deposit, total: t.total, materials: t.materials, install: t.install, service: t.service,
    lines: ls.map((x) => ({ name: `${x.room.name} · ${x.what}: ${x.p.name.slice(0, 50)}`, detail: x.kind === 'objeto' ? '1 pieza' : `${num(x.units)} ${x.unitText}`, amount: x.subtotal })),
    back: location.pathname,
  }));
  location.href = 'pago-prueba.html';
}
/** Regreso del pago (simulado o de Stripe). */
(function payReturn() {
  const q = new URLSearchParams(location.search), st = q.get('pago');
  if (!st) return;
  history.replaceState(null, '', location.pathname);
  let r = null; try { r = JSON.parse(sessionStorage.getItem('villagar-sim-result') || 'null'); } catch { r = null; }
  const bar = document.createElement('div'); bar.className = 'pay-banner' + (st === 'ok' ? ' ok' : '');
  bar.innerHTML = (st === 'cancelado' ? 'El pago se canceló. No se hizo ningún cargo.'
    : q.get('simulado') ? `<b>Pago de prueba completado</b> (simulado, no se cobró nada).${r ? ` Anticipo ${money.format(r.amount)} de ${money.format(r.total)}. Visita: <b>${esc(r.cita)}</b>.` : ''}`
    : '<b>¡Pago recibido!</b> Te enviamos el recibo por correo y un asesor te confirmará la cita.') + '<button type="button" aria-label="Cerrar">×</button>';
  bar.querySelector('button').onclick = () => bar.remove();
  document.querySelector('.t-stage').appendChild(bar);
})();

/* Selector de productos de Gilsa */
let pickerOnPick = null, pickerCats = [], pickerCat = '';
async function openPicker(title, cats, onPick, extra = '') {
  await getCatalog();
  pickerOnPick = onPick; pickerCats = cats; pickerCat = '';
  $('#gilsaTitle').textContent = title; $('#gilsaQ').value = '';
  $('#gilsaCats').innerHTML = (cats.length > 1 ? `<button type="button" data-c="" class="on">Todos</button>` : '') + (cats.length > 1 ? cats.map((c) => `<button type="button" data-c="${c}">${esc(catalog.label[c])}</button>`).join('') : '') + extra;
  $('#gilsaCats').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { pickerCat = b.dataset.c; $('#gilsaCats').querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); renderPicker(); }));
  $('#gilsaCats').querySelector('[data-none]')?.addEventListener('click', () => { $('#gilsaDlg').close(); onPick(null); });
  $('#gilsaDlg').showModal(); renderPicker();
}
function renderPicker() {
  const q = $('#gilsaQ').value.trim().toLowerCase(), cats = pickerCat ? [pickerCat] : pickerCats;
  const list = catalog.products.filter((p) => cats.includes(p.cat) && (!q || p.name.toLowerCase().includes(q) || (p.attrs?.color || '').toLowerCase().includes(q))).slice(0, 80);
  $('#gilsaGrid').innerHTML = list.map((p) => `<button type="button" data-p="${p.id}"><img src="${p.img}" alt="" loading="lazy"><span>${esc(p.name.slice(0, 48))}</span><b>${unitPrice(p)}</b></button>`).join('') || '<p class="muted">Sin resultados.</p>';
  $('#gilsaGrid').querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { $('#gilsaDlg').close(); pickerOnPick(catalog.byId.get(b.dataset.p)); }));
}
$('#gilsaQ').oninput = () => catalog && renderPicker();
const catsOf = (kind) => catalog.categories.filter((c) => c.kind === kind).map((c) => c.key);
async function pickSurface(roomId, part) {
  await getCatalog();
  const r = S.plan.rooms.find((x) => x.id === roomId), v = ver(), f = (v.rooms[roomId] = v.rooms[roomId] || {});
  const wall = part === 'wall';
  openPicker(`${wall ? 'Muros' : 'Piso'} · ${r.name} (${num(wall ? wallArea(r) : r.w * r.d)} m²)`, catsOf(wall ? 'muro' : 'piso'), (p) => {
    const rec = p && { gilsa: p.id, img: p.img, tile: p.tile, name: p.name.slice(0, 40) };
    if (wall) { if (rec) f.wallTile = rec; else delete f.wallTile; } else if (rec) f.floor = rec; else delete f.floor;
    save(); rebuild();
  }, wall && f.wallTile ? '<button type="button" data-none>Sin azulejo (solo pintura)</button>' : '');
}
async function pickFixture(it) {
  await getCatalog();
  openPicker(`${TYPES[it.type].label} · ${S.plan.rooms.find((r) => r.id === it.room)?.name || ''}`, FIXTURE_CATS[it.type], (p) => {
    if (p) it.product = p.id; else delete it.product; save(); renderQuote(); renderSel();
  }, it.product ? '<button type="button" data-none>No cotizar esta pieza</button>' : '');
}
function toggleShop(on) {
  shopping = on ?? !shopping;
  if (shopping && editing) toggleEdit(false);
  document.body.classList.toggle('shopping', shopping);
  $('#shopBtn').classList.toggle('on', shopping);
  $('#shopBtn').textContent = shopping ? 'Listo' : 'Elegir materiales';
  if (!shopping) setHover(null);
  hint(shopping ? 'Toca un piso, una pared o un mueble de baño (excusado, lavabo, regadera, tina, espejo) para elegir el producto de Gilsa. El precio se actualiza solo.' : undefined);
  if (shopping) getCatalog().then(renderQuote);
}
$('#shopBtn').onclick = () => toggleShop();
/** Lo que se puede cambiar bajo el cursor: piso, muro o mueble de baño. */
function shopTarget(ev) {
  const objs = [...house.floors, ...house.walls.map((w) => w.mesh), ...itemsGroup.children];
  for (const h of pick(ev, objs)) {
    const ud = h.object.userData;
    if (ud.itemId) { const it = itemById(ud.itemId); if (it && FIXTURE_CATS[it.type]) return { item: it, obj: h.object }; continue; }
    if (ud.kind === 'floor') return { room: ud.room, part: 'floor', obj: h.object };
    if (ud.kind === 'wall') return { room: ud.room, part: 'wall', obj: h.object };
  }
  return null;
}
let hovered = null;
function setHover(tg) {
  const mats = (t) => { if (!t) return []; if (t.item) { const out = []; itemObjs.get(t.item.id)?.traverse((m) => m.isMesh && out.push(...[].concat(m.material))); return out; }
    if (t.part === 'floor') return [t.obj.material];
    return house.walls.filter((w) => w.mesh.userData.room === t.room).flatMap((w) => [].concat(w.mesh.material).filter((m, i) => i !== 2)); };
  const key = (t) => t ? (t.item ? 'i' + t.item.id : t.room + t.part) : '';
  if (key(tg) === key(hovered)) return;
  for (const m of new Set(mats(hovered))) if (m.emissive) m.emissive.setHex(m.userData.em0 ?? 0);
  hovered = tg;
  for (const m of new Set(mats(tg))) if (m.emissive) { m.userData.em0 = m.userData.em0 ?? m.emissive.getHex(); m.emissive.setHex(0x2c6b4f); }
  canvas.style.cursor = tg ? 'pointer' : '';
}

/* ---------- subir plano y fotos ---------- */
function shrink(file, max = 1600) {
  return new Promise((res, rej) => {
    const im = new Image(); im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? res(b) : rej(new Error('imagen'))), 'image/jpeg', 0.88); URL.revokeObjectURL(im.src);
    }; im.onerror = () => rej(new Error('No se pudo leer la imagen.')); im.src = URL.createObjectURL(file);
  });
}
if (!srv.planReading) { // la lectura de planos con IA aún no está en el servidor: se arma con las medidas
  $('#planForm').hidden = true; $('#planH').textContent = 'Tu plano';
  $('#planP').textContent = 'Escribe las medidas de cada cuarto en metros y presiona «Aplicar medidas»: el recorrido 3D se arma solo.';
}
$('#planForm').onsubmit = async (e) => {
  e.preventDefault();
  const pf = $('#planFile').files[0], photos = [...$('#photoFiles').files].slice(0, 6), st = $('#planStatus');
  if (!pf) { st.textContent = 'Elige la imagen del plano.'; return; }
  if (!cfg.aiEndpoint) { st.textContent = 'Falta configurar el servidor de IA.'; return; }
  const btn = $('#planGo'); btn.disabled = true; st.textContent = 'Leyendo tu plano con IA… (unos 15 segundos)';
  try {
    const fd = new FormData(); fd.append('plano', await shrink(pf, 2000), 'plano.jpg');
    for (const f of photos) fd.append('foto[]', await shrink(f, 1024), 'foto.jpg');
    const r = await fetch(cfg.aiEndpoint.replace(/\/+$/, '') + '/plano', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (r.status === 405 || r.status === 404) throw new Error('La lectura de planos no está disponible en este momento. Puedes escribir las medidas de cada cuarto en la tabla de abajo.');
    if (!r.ok || !j.plano) throw new Error(j.error?.message || 'No se pudo leer el plano.');
    const plan = fromAI(j.plano, pf.name);
    S = fresh(plan, photos.length > 0); save(); select(null); rebuild(); spawn(); setMode('tercera');
    st.textContent = `Listo: ${plan.rooms.length} cuartos. ${j.plano.notas || ''} Si algo quedó chueco, ajústalo en la tabla de abajo.`;
    renderPlanTable();
  } catch (err) { st.textContent = err.message; } finally { btn.disabled = false; }
};
const snap = (n) => Math.round(n * 20) / 20;
function fromAI(p, fname) {
  let x0 = Infinity, y0 = Infinity;
  p.cuartos.forEach((c) => { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); });
  const rooms = p.cuartos.filter((c) => c.ancho > 0.3 && c.largo > 0.3).map((c, i) => ({
    id: 'r' + (i + 1), name: c.nombre || ROOM_LABEL[c.tipo] || 'Cuarto', type: ROOM_LABEL[c.tipo] ? c.tipo : 'otro',
    x: snap(c.x - x0), y: snap(c.y - y0), w: snap(c.ancho), d: snap(c.largo),
    floor: { mat: FLOOR_MATS[c.piso] ? c.piso : 'porcelanico', color: /^#[0-9a-f]{6}$/i.test(c.piso_color) ? c.piso_color : '#d9d4cc' },
    wall: /^#[0-9a-f]{6}$/i.test(c.pared_color) ? c.pared_color : '#ece8e1',
    found: (c.muebles || []).map((m) => ({ type: m.tipo, fx: m.fx, fy: m.fy, rot: m.rot, color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : undefined })),
  }));
  const op = (o) => ({ x: snap(o.x - x0), y: snap(o.y - y0), w: Math.min(3, Math.max(0.6, o.ancho || 0.9)), o: o.orientacion === 'v' ? 'v' : 'h' });
  const plan = { name: (fname || 'Mi espacio').replace(/\.[a-z]+$/i, ''), height: Math.min(4, Math.max(2.2, p.alto_techo || 2.5)), rooms, doors: (p.puertas || []).map(op), windows: (p.ventanas || []).map(op) };
  ensureDoors(plan);
  return plan;
}
/** Si un cuarto quedó sin puerta, se abre una hacia el cuarto vecino para poder entrar caminando. */
function ensureDoors(plan) {
  const shared = (a, b) => {
    const segs = [];
    if (Math.abs(a.x + a.w - b.x) < 0.05 || Math.abs(b.x + b.w - a.x) < 0.05) { const x = Math.abs(a.x + a.w - b.x) < 0.05 ? b.x : a.x; const lo = Math.max(a.y, b.y), hi = Math.min(a.y + a.d, b.y + b.d); if (hi - lo >= 0.9) segs.push({ x, y: (lo + hi) / 2, o: 'v', len: hi - lo }); }
    if (Math.abs(a.y + a.d - b.y) < 0.05 || Math.abs(b.y + b.d - a.y) < 0.05) { const y = Math.abs(a.y + a.d - b.y) < 0.05 ? b.y : a.y; const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w); if (hi - lo >= 0.9) segs.push({ x: (lo + hi) / 2, y, o: 'h', len: hi - lo }); }
    return segs[0];
  };
  const doorBetween = (s) => plan.doors.some((d) => d.o === s.o && (s.o === 'v' ? Math.abs(d.x - s.x) < 0.2 && Math.abs(d.y - s.y) < s.len / 2 : Math.abs(d.y - s.y) < 0.2 && Math.abs(d.x - s.x) < s.len / 2));
  const R = plan.rooms, reach = new Set([R[0]?.id]);
  for (let pass = 0; pass < R.length; pass++) {
    let grew = false;
    for (const a of R) if (reach.has(a.id)) for (const b of R) if (!reach.has(b.id)) { const s = shared(a, b); if (s && doorBetween(s)) { reach.add(b.id); grew = true; } }
    if (grew) continue;
    const next = R.find((b) => !reach.has(b.id) && R.some((a) => reach.has(a.id) && shared(a, b)));
    if (!next) break;
    const a = R.find((q) => reach.has(q.id) && shared(q, next)), s = shared(a, next);
    plan.doors.push({ x: snap(s.x), y: snap(s.y), w: 0.9, o: s.o }); reach.add(next.id);
  }
}
function renderPlanTable() {
  $('#planTable').innerHTML = `<table><thead><tr><th>Cuarto</th><th>Tipo</th><th>x</th><th>y</th><th>Ancho</th><th>Largo</th></tr></thead><tbody>${S.plan.rooms.map((r) => `<tr data-r="${r.id}">
    <td><input data-k="name" value="${esc(r.name)}"></td><td><select data-k="type">${Object.entries(ROOM_LABEL).map(([k, l]) => `<option value="${k}" ${k === r.type ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    ${['x', 'y', 'w', 'd'].map((k) => `<td><input data-k="${k}" type="number" step="0.05" value="${r[k]}"></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
$('#planApply').onclick = async () => {
  document.querySelectorAll('#planTable tr[data-r]').forEach((tr) => {
    const r = S.plan.rooms.find((q) => q.id === tr.dataset.r);
    tr.querySelectorAll('[data-k]').forEach((i) => { const k = i.dataset.k; r[k] = ['x', 'y', 'w', 'd'].includes(k) ? Math.max(0, +i.value || 0) : i.value; });
  });
  ensureDoors(S.plan);
  if (await VD.confirm('¿Volver a acomodar los muebles de todas las versiones con las medidas nuevas?')) S.versions.forEach((v) => { if (v.style !== 'original') v.items = generateLayout(S.plan, v.style, v.palette); });
  save(); select(null); rebuild(); spawn();
};
$('#planDemo').onclick = async () => { if (!await VD.confirm('¿Cargar el departamento de ejemplo? Se reemplaza el espacio actual con sus versiones.')) return; S = fresh(JSON.parse(JSON.stringify(DEMO))); save(); select(null); rebuild(); spawn(); renderPlanTable(); };
$('#planExport').onclick = () => {
  const a = document.createElement('a'); a.download = 'villagar-recorrido.json'; a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.click();
};
$('#planImport').onchange = async (e) => {
  try { const s = JSON.parse(await e.target.files[0].text()); if (!s.plan || !s.versions) throw 0; S = s; save(); select(null); rebuild(); spawn(); renderPlanTable(); }
  catch { VD.alert('Ese archivo no es un recorrido de Villagar.'); }
};

/* ---------- guardar en «Mis proyectos» (account.js) ---------- */
window.VILLAGAR = {
  hasDesign: () => true,
  projectName: () => `${S.plan.name} · Recorrido 3D`,
  async exportProject() {
    renderer.render(scene, camera);
    const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * canvas.height / canvas.width);
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    return { kind: 'tour', thumb: c.toDataURL('image/jpeg', 0.7), total: catalog ? quoteTotals(quoteLines()).total : 0, tour: JSON.parse(JSON.stringify(S)) };
  },
  async importProject(p) {
    if (p.kind !== 'tour' || !p.tour) { await VD.alert('Ese proyecto es del Visualizador de fotos: se abrirá en la página principal.'); location.href = './#disenar'; return; }
    S = p.tour; save(); select(null); rebuild(); spawn(); renderPlanTable();
  },
};

/* ---------- inicio ---------- */
resize();
rebuild();
spawn();
setMode('tercera');
setWalls('corte');
renderPlanTable();
requestAnimationFrame(frame);
getCatalog().then(() => {
  let changed = false;
  for (const v of S.versions) if (!v.suggested) { suggest(v); changed = true; }
  if (changed) { save(); rebuild(); } else renderQuote();
}).catch(() => { $('#quoteBar').innerHTML = '<span>No se pudo cargar el catálogo de precios.</span>'; });
window.TOUR = { shopTarget, setHover, quoteLines, quoteTotals, toggleShop, pickSurface, S: () => S, me, setMode, setWalls, select, toggleEdit, ver, camera, itemObjs: () => itemObjs, house: () => house, sel: () => sel };
