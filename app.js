import * as THREE from './three.module.min.js?v=170';

// Sidereal rotation periods (hours) and obliquity to orbit (degrees). Arrows follow the angular momentum,
// so obliquities above 90° (Venus, Uranus, Pluto) mean retrograde spin. Sources are listed in index.html.
const BODIES = [
  { id: 'mercury', name: 'Mercury', color: '#d4d4d4', r: 2439.7, f: 0.0009, tilt: 0.034, P: 58.6462 * 24 },
  { id: 'venus', name: 'Venus', color: '#f0a43a', r: 6051.8, f: 0, tilt: 177.36, P: 243.0226 * 24 },
  { id: 'earth', name: 'Earth', color: '#93bf6a', r: 6378.137, f: 0.003353, tilt: 23.44, P: 23.9344696 },
  { id: 'mars', name: 'Mars', color: '#e2583c', r: 3396.2, f: 0.00589, tilt: 25.19, P: 24.6229622 },
  { id: 'ceres', name: 'Ceres', color: '#c3c3c3', r: 482.1, f: 0.075, tilt: 4.0, P: 9.07417, dwarf: true },
  { id: 'jupiter', name: 'Jupiter', color: '#dcae86', r: 71492, f: 0.06487, tilt: 3.13, P: 9.9249 },
  { id: 'saturn', name: 'Saturn', color: '#dccaa0', r: 60268, f: 0.09796, tilt: 26.73, P: 10 + 33 / 60 + 38 / 3600, rings: true },
  { id: 'uranus', name: 'Uranus', color: '#86cbd8', r: 25559, f: 0.02293, tilt: 97.77, P: 17 + 14 / 60 + 52 / 3600 },
  { id: 'neptune', name: 'Neptune', color: '#4a86e8', r: 24764, f: 0.01708, tilt: 28.32, P: 16.11 },
  { id: 'pluto', name: 'Pluto', color: '#dcb4aa', r: 1188.3, f: 0, tilt: 122.53, P: 153.2928, dwarf: true },
];
const EARTH_DAY_H = 23.9344696;
const RING_IN = 74000 / 60268, RING_OUT = 137300 / 60268;   // ring texture is remapped onto true radii over this span
const ARROW = 0xf4b400, SPIN = 0xa9e0e3;

const $ = id => document.getElementById(id);
const canvas = $('scene'), starCanvas = $('stars'), labelLayer = $('labels');
const state = { scale: 0, dwarfs: false, secPerDay: 2, paused: false, elev: 12, hours: 0, controls: true };

// ---------- three.js scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -5000, 5000);
camera.position.z = 1000;
scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(-0.25, 0.3, 1);
scene.add(sun);

const loader = new THREE.TextureLoader();
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function texture(file) {
  const t = loader.load('textures/' + file + '?v=4', () => { layoutDirty = true; });
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, maxAniso);
  return t;
}

const sphereGeo = new THREE.SphereGeometry(1, 128, 64);
const arrowGeo = (() => {
  const shaft = new THREE.CylinderGeometry(0.055, 0.055, 0.74, 16).translate(0, 0.37, 0);
  const head = new THREE.ConeGeometry(0.16, 0.3, 24).translate(0, 0.74 + 0.15, 0);
  return [shaft, head];
})();
// Spin arrow: an open circle around the axis, ending in an arrowhead that runs prograde about +y.
const spinGeo = (() => {
  const end = -Math.PI / 3, start = end - (300 * Math.PI) / 180, pts = [];
  for (let i = 0; i <= 80; i++) { const a = start + (end - start) * i / 80; pts.push(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a))); }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.045, 8, false);
  const tip = new THREE.Vector3(Math.cos(end), 0, -Math.sin(end));
  const dir = new THREE.Vector3(-Math.sin(end), 0, -Math.cos(end)).normalize();
  const head = new THREE.ConeGeometry(0.13, 0.3, 20);
  head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  head.translate(tip.x + dir.x * 0.1, 0, tip.z + dir.z * 0.1);
  return [tube, head];
})();
const ringGeo = (() => {
  const g = new THREE.RingGeometry(RING_IN, RING_OUT, 256, 1);
  const pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    uv.setXY(i, (v.length() - RING_IN) / (RING_OUT - RING_IN), 0.5);
  }
  return g.rotateX(-Math.PI / 2);
})();

const arrowMat = new THREE.MeshBasicMaterial({ color: ARROW });
const spinMat = new THREE.MeshBasicMaterial({ color: SPIN });

for (const b of BODIES) {
  b.frame = new THREE.Group();            // tilted, not spinning
  b.spin = new THREE.Group();             // spins about the frame's +y
  b.mesh = new THREE.Mesh(sphereGeo, new THREE.MeshLambertMaterial({ map: texture(b.id + '.jpg') }));
  b.mesh.rotation.y = -Math.PI / 2;       // map centre (0° longitude) faces the viewer at t = 0
  b.spin.add(b.mesh);
  if (b.id === 'earth') {                  // cloud layer, just above the surface, turning with it
    const a = loader.load('textures/earth_clouds.jpg?v=4', () => { layoutDirty = true; });
    a.anisotropy = Math.min(8, maxAniso);
    b.clouds = new THREE.Mesh(sphereGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, alphaMap: a, transparent: true, depthWrite: false }));
    b.clouds.scale.setScalar(1.006);
    b.clouds.renderOrder = 1;
    b.mesh.add(b.clouds);
  }
  b.frame.add(b.spin);
  b.arrow = new THREE.Group();
  for (const g of arrowGeo) b.arrow.add(new THREE.Mesh(g, arrowMat));
  b.spinArrow = new THREE.Group();
  for (const g of spinGeo) b.spinArrow.add(new THREE.Mesh(g, spinMat));
  b.spin.add(b.spinArrow);                // the spin arrow turns with the body
  b.frame.add(b.arrow);
  if (b.rings) {
    b.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      map: texture('saturn_ring.png'), transparent: true, side: THREE.DoubleSide, depthWrite: false, color: 0xe8e2d6 }));
    b.ring.renderOrder = 2;
    b.frame.add(b.ring);
  }
  scene.add(b.frame);

  b.nameEl = document.createElement('div');
  b.nameEl.className = 'name';
  b.nameEl.textContent = b.name;
  b.nameEl.style.color = b.color;
  b.infoEl = document.createElement('div');
  b.infoEl.className = 'info';
  b.infoEl.innerHTML = `θ = ${b.tilt < 1 ? b.tilt.toFixed(2) : b.tilt.toFixed(1)}°<br>${period(b.P)}`;
  labelLayer.append(b.nameEl, b.infoEl);
}

function period(hours) {
  // Days only from 2 days up, as in the original animation (Mars reads 24h 37m, not 1d 37m).
  const min = Math.round(hours * 60), days = hours >= 48;
  const d = days ? Math.floor(min / 1440) : 0, h = Math.floor((min - d * 1440) / 60), m = min % 60;
  return [d && d + 'd', h && h + 'h', m && m + 'm'].filter(Boolean).join(' ');
}

// ---------- layout ----------
// Two arrangements: the equal-size grid, and the true-scale layout of the to-scale animation
// (small bodies in a row along the top; Jupiter, Saturn, Uranus, Neptune and Pluto below). The size slider
// blends sizes logarithmically and positions smoothly between the two.
const RJ = 71492;
// Positions in Jupiter radii, measured from the to-scale animation (1280 x 720 frame, 210 px per RJ).
const PACKED = {
  wide: { jupiter: [0, 0, 0], saturn: [2.36, -0.02, 0], uranus: [3.61, -0.45, 1], neptune: [4.6, -0.45, 1],
    pluto: [4.5, 0.42, 1], x0: -1, x1: 4.95, y0: -1.33, y1: 1, bandRows: 1 },
  tall: { jupiter: [0, 0, 0], saturn: [0.25, 2.3, 0], uranus: [-0.62, 3.62, 1], neptune: [0.62, 3.62, 1],
    pluto: [1.05, 4.25, 1], x0: -1.55, x1: 2.05, y0: -1.33, y1: 4.35, bandRows: 2 },
};
const ARROW_TRUE = 0.29;
const SPIN_H = 0.5, SPIN_R = 0.78;   // spin circle: height up the arrow and radius, in arrow lengths            // arrow length at true scale, in Jupiter radii (as in the animation)
let layoutDirty = true;
const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

function packedLayout(shown, wide, W, top, bottom, nameSize, infoSize, gridX) {
  const T = wide ? PACKED.wide : PACKED.tall, pos = new Map();
  const small = shown.filter(b => !T[b.id]);
  const nameH = nameSize * 1.3, band = 0.6;           // band: height of a small body with its arrow, in RJ
  const rowsH = T.bandRows * (band + 0) , pad = 10;
  // K (px per RJ) so that the band rows, their names and the giants all fit
  const K = Math.min((W - 2 * pad) / (T.x1 - T.x0),
    (bottom - top - T.bandRows * (nameH + 6) - nameH - 8) / (rowsH + T.y1 - T.y0));
  // small bodies: a row (two on narrow screens) along the top, names on a common line
  const perRow = Math.ceil(small.length / T.bandRows);
  let y = top;
  for (let row = 0; row < T.bandRows; row++) {
    const members = small.slice(row * perRow, (row + 1) * perRow);
    const nameTop = y + band * K + infoSize * 0.5 + 2;
    members.forEach((b, k) => {
      const down = Math.cos(THREE.MathUtils.degToRad(b.tilt)) < -0.5;
      const R = K * b.r / RJ, L = ARROW_TRUE * K;
      // the body sits just above its name; a downward arrow (Venus) hangs below the body instead
      const cy = down ? nameTop - 6 - R - L * 0.95 : nameTop - 10 - Math.max(R, infoSize * 0.6);
      // spaced as in the animation (about 1.22 Jupiter radii apart), centred, never wider than the screen allows
      const step = Math.min(W / members.length, 1.22 * K);
      const x = W / 2 + (k - (members.length - 1) / 2) * step;
      pos.set(b, { x, y: cy, z: 2, nameTop });
    });
    y = nameTop + nameH + 6;
  }
  const ox = W / 2 - K * (T.x0 + T.x1) / 2, oy = y - K * T.y0;
  for (const b of shown) if (T[b.id]) pos.set(b, { x: ox + K * T[b.id][0], y: oy + K * T[b.id][1], z: T[b.id][2] });
  return { pos, K };
}

function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  camera.left = 0; camera.right = W; camera.top = 0; camera.bottom = -H;
  camera.updateProjectionMatrix();

  const shown = BODIES.filter(b => state.dwarfs || !b.dwarf);
  const wide = W / H >= 1.05;
  const cols = wide ? shown.length / 2 : 2, rows = Math.ceil(shown.length / cols);
  $('more').hidden = !state.controls;
  $('controls').style.top = '';
  if (state.controls && $('controls').getBoundingClientRect().left < $('more').getBoundingClientRect().right + 12) $('controls').style.top = ($('more').getBoundingClientRect().bottom + 6) + 'px';
  const top = state.controls ? $('controls').getBoundingClientRect().bottom + 6 : 8;
  const bottom = H - document.querySelector('.foot').getBoundingClientRect().height - 4;
  // the true-scale view may use the footer band beside the credit and the note (labels still avoid them)
  const footRects = ['credit', 'note'].map(id => { const r = $(id).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const creditTop = footRects[0].y;
  const cw = W / cols, ch = (bottom - top) / rows;
  const R0 = wide ? Math.min(cw * 0.33, ch * 0.275) : Math.min(cw * 0.27, ch * 0.24);
  // Sizes change across the whole slider; positions move only in its second half, when the small
  // bodies are already small, so nothing large slides across anything else.
  const s = state.scale, e = smooth(Math.min(1, Math.max(0, (s - 0.5) / 0.5)));
  const gridName = wide ? Math.max(14, Math.min(ch * 0.115, cw * 0.15, 56)) : Math.max(12, Math.min(ch * 0.09, 22));
  const nameSize = Math.max(12, gridName * lerp(1, 0.72, e));
  const infoSize = Math.max(10.5, Math.max(11, Math.min(gridName * 0.5, 22)) * lerp(1, 0.9, e));
  const gridPos = new Map(shown.map((b, i) => [b, { x: (i % cols + 0.5) * cw, y: top + Math.floor(i / cols) * ch + ch * 0.47 }]));
  const { pos: packed, K } = packedLayout(shown, wide, W, top, wide ? creditTop - 4 : bottom, nameSize, infoSize,
    new Map(shown.map(b => [b, gridPos.get(b).x])));
  const elev = THREE.MathUtils.degToRad(state.elev);
  const trueView = e > 0.5;
  const geo = [];

  for (const b of BODIES) {
    const on = shown.includes(b);
    b.frame.visible = on;
    b.nameEl.hidden = b.infoEl.hidden = !on;
    if (!on) continue;
    const g = gridPos.get(b), p = packed.get(b);
    const cx = lerp(g.x, p.x, e), cy = lerp(g.y, p.y, e);
    const R = Math.exp(lerp(Math.log(R0), Math.log(K * b.r / RJ), s));
    const Rp = R * (1 - b.f);
    const L = lerp(Math.max(0.5 * R, 0.22 * R0), ARROW_TRUE * K, e);

    b.frame.position.set(cx, -cy, p.z * 1500 * e);
    b.frame.rotation.set(elev, 0, -THREE.MathUtils.degToRad(b.tilt), 'XYZ');
    b.mesh.scale.set(R, Rp, R);
    b.arrow.position.set(0, Rp - Math.min(0.08 * Rp, 0.12 * L), 0);
    b.arrow.scale.setScalar(L);
    b.spinArrow.position.set(0, Rp + L * SPIN_H, 0);
    b.spinArrow.scale.setScalar(L * SPIN_R);
    if (b.ring) b.ring.scale.setScalar(R);
    b.frame.updateMatrixWorld(true);
    // as in the two animations: tilt and day at equal size, day only at true scale
    const text = trueView ? period(b.P) : `θ = ${b.tilt < 1 ? b.tilt.toFixed(2) : b.tilt.toFixed(1)}°<br>${period(b.P)}`;
    if (b.infoEl.innerHTML !== text) b.infoEl.innerHTML = text;
    geo.push({ b, cx, cy, R, Rp, L, gap: lerp(ch * 0.06, 4, e), nameTop: trueView ? p.nameTop : undefined,
      small: trueView && p.nameTop !== undefined });
  }
  $('note').innerHTML = trueView ? 'Sizes, rotations, tilts to scale<br>Sidereal days shown'
    : 'Axial tilts are “obliquity to orbit”<br>Sidereal days indicated';
  placeLabels(geo, { W, top, bottom: trueView ? H - 4 : bottom, nameSize, infoSize, trueView, footRects });
  drawStars(W, H);
  layoutDirty = false;
}

// ---------- label placement: nothing may touch a body, a ring, an arrow, another label or the edge ----------
function placeLabels(geo, { W, top, bottom, nameSize, infoSize, trueView, footRects }) {
  const discs = [], points = [], rects = [...footRects];
  const v = new THREE.Vector3();
  const toScreen = (b, x, y, z) => { v.set(x, y, z).applyMatrix4(b.frame.matrixWorld); return { x: v.x, y: -v.y }; };
  for (const q of geo) {
    const { b, cx, cy, R, Rp, L } = q;
    discs.push({ x: cx, y: cy, r: R + 3 });
    // axis arrow and the circle swept by the spin arrow
    const a0 = Rp - Math.min(0.08 * Rp, 0.12 * L);
    for (let k = 0; k <= 12; k++) points.push(toScreen(b, 0, a0 + L * 1.06 * k / 12, 0));
    const h = Rp + L * SPIN_H, rr = L * SPIN_R * 1.15;
    for (let k = 0; k < 48; k++) { const a = k / 48 * 2 * Math.PI; points.push(toScreen(b, rr * Math.cos(a), h, rr * Math.sin(a))); }
    if (b.ring) {
      for (const f of [1.24, 1.5, 1.75, 2.0, 2.27]) for (let k = 0; k < 96; k++) {
        const a = k / 96 * 2 * Math.PI; points.push(toScreen(b, R * f * Math.cos(a), 0, R * f * Math.sin(a)));
      }
    }
    q.tip = toScreen(b, 0, a0 + L * 1.04, 0);
    q.spinC = toScreen(b, 0, h, 0);
    q.base = toScreen(b, 0, 0, 0);
    const dx = q.tip.x - q.base.x, dy = q.tip.y - q.base.y, n = Math.hypot(dx, dy) || 1;
    q.dir = { x: dx / n, y: dy / n };
  }
  const PAD = 4;
  function score(r) {
    let sc = 0;
    if (r.x < 4) sc += (4 - r.x) * r.h; if (r.x + r.w > W - 4) sc += (r.x + r.w - W + 4) * r.h;
    if (r.y < top) sc += (top - r.y) * r.w; if (r.y + r.h > bottom) sc += (r.y + r.h - bottom) * r.w;
    for (const o of rects) {
      const ix = Math.min(r.x + r.w, o.x + o.w + PAD) - Math.max(r.x, o.x - PAD);
      const iy = Math.min(r.y + r.h, o.y + o.h + PAD) - Math.max(r.y, o.y - PAD);
      if (ix > 0 && iy > 0) sc += ix * iy;
    }
    for (const d of discs) {
      const nx = Math.max(r.x, Math.min(d.x, r.x + r.w)), ny = Math.max(r.y, Math.min(d.y, r.y + r.h));
      const pen = d.r - Math.hypot(d.x - nx, d.y - ny);
      if (pen > 0) sc += pen * Math.min(r.w, r.h) * 2;
    }
    for (const p of points) if (p.x > r.x - PAD && p.x < r.x + r.w + PAD && p.y > r.y - PAD && p.y < r.y + r.h + PAD) sc += 60;
    return sc;
  }
  function place(el, cands) {
    el.style.left = '0px'; el.style.top = '0px';
    const w = el.offsetWidth, h = el.offsetHeight;
    // First choice that is completely clear wins (nudging each a little outward); otherwise the least bad.
    let best = null;
    const tryAt = (c, push) => {
      const r = { x: c.x + c.ox * push * 8 - c.ax * w, y: c.y + c.oy * push * 8 - c.ay * h, w, h };
      const sc = score(r);
      if (!best || sc < best.sc - 1e-6) best = { r, sc, c };
      return sc === 0;
    };
    search: {
      for (const c of cands) for (let push = 0; push <= 2; push++) if (tryAt(c, push)) break search;
      for (let push = 3; push <= 12; push++) for (const c of cands) if (tryAt(c, push)) break search;
    }
    const { r, c } = best;
    el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
    el.style.textAlign = c.ax === 1 ? 'right' : c.ax === 0 ? 'left' : 'center';
    rects.push(r);
    return r;
  }
  const around = (q, g) => [
    { x: q.cx, y: q.cy + q.R + g, ax: 0.5, ay: 0, ox: 0, oy: 1 },          // below
    { x: q.cx, y: q.cy - q.R - g, ax: 0.5, ay: 1, ox: 0, oy: -1 },         // above
    { x: q.cx + q.R + g, y: q.cy, ax: 0, ay: 0.5, ox: 1, oy: 0 },          // right
    { x: q.cx - q.R - g, y: q.cy, ax: 1, ay: 0.5, ox: -1, oy: 0 },         // left
    { x: q.cx + q.R * 0.75 + g, y: q.cy + q.R * 0.75 + g, ax: 0, ay: 0, ox: 1, oy: 1 },
    { x: q.cx - q.R * 0.75 - g, y: q.cy + q.R * 0.75 + g, ax: 1, ay: 0, ox: -1, oy: 1 },
    { x: q.cx + q.R * 0.75 + g, y: q.cy - q.R * 0.75 - g, ax: 0, ay: 1, ox: 1, oy: -1 },
    { x: q.cx - q.R * 0.75 - g, y: q.cy - q.R * 0.75 - g, ax: 1, ay: 1, ox: -1, oy: -1 },
  ];
  for (const q of geo) {
    q.b.nameEl.style.fontSize = nameSize + 'px';
    q.b.infoEl.style.fontSize = infoSize + 'px';
  }
  // names first, in reading order, so the grid keeps the original's tidy rows where it can
  // At true scale the small bodies' names share one line, as in the animation.
  for (const q of geo) q.nameRect = place(q.b.nameEl, q.small
    ? [{ x: q.cx, y: q.nameTop, ax: 0.5, ay: 0, ox: 0, oy: 1 }, ...around(q, q.gap)] : around(q, q.gap));
  for (const q of geo) {
    const { tip, spinC, dir, L } = q, sinT = Math.sin(THREE.MathUtils.degToRad(q.b.tilt));
    const rr = L * SPIN_R * 1.15 + 4, midY = (tip.y + spinC.y) / 2;
    const left = { x: spinC.x - rr, y: midY, ax: 1, ay: 0.5, ox: -1, oy: 0 };
    const right = { x: spinC.x + rr, y: midY, ax: 0, ay: 0.5, ox: 1, oy: 0 };
    const beyond = { x: tip.x + dir.x * 6, y: tip.y + dir.y * 6, ax: dir.x > 0.3 ? 0 : dir.x < -0.3 ? 1 : 0.5,
      ay: dir.y > 0.3 ? 0 : dir.y < -0.3 ? 1 : 0.5, ox: dir.x, oy: dir.y };
    const vertical = Math.abs(dir.y) > 0.8;
    // a little higher, level with the arrow tip, clears the globe when the label is close to it
    const leftHigh = { x: spinC.x - rr, y: tip.y, ax: 1, ay: 0.4, ox: -1, oy: -1 };
    const rightHigh = { x: spinC.x + rr, y: tip.y, ax: 0, ay: 0.4, ox: 1, oy: -1 };
    const first = vertical ? (sinT > 0.05 ? [left, leftHigh, right, rightHigh] : [right, rightHigh, left, leftHigh])
      : [beyond, right, left];
    const arrowSpots = [...first, ...(vertical ? [beyond] : []), ...around(q, 6).slice(1), around(q, 6)[0]];
    // At true scale the day length sits as in the animation: right of a small body, above-left of a giant
    // (above a sideways axis), left of Pluto.
    const { cx, cy, R } = q, g = 8;
    const rightOf = { x: cx + R + g, y: cy, ax: 0, ay: 0.5, ox: 1, oy: 0 };
    const leftOf = { x: cx - R - g, y: cy, ax: 1, ay: 0.5, ox: -1, oy: 0 };
    const aboveLeft = { x: cx - R * 0.62, y: cy - R * 0.8 - 4, ax: 0.5, ay: 1, ox: -0.5, oy: -1 };
    const above = { x: cx, y: cy - R - 4, ax: 0.5, ay: 1, ox: 0, oy: -1 };
    const trueSpots = q.small ? [rightOf, leftOf] : q.b.id === 'pluto' ? [leftOf, rightOf]
      : vertical ? [aboveLeft, above] : [above, aboveLeft];
    place(q.b.infoEl, trueView ? [...trueSpots, ...arrowSpots] : arrowSpots);
  }
}

function drawStars(W, H) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  starCanvas.width = W * dpr; starCanvas.height = H * dpr;
  const g = starCanvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = Math.round(W * H / 5200);
  for (let i = 0; i < n; i++) {
    const x = rand() * W, y = rand() * H, r = 0.35 + rand() ** 3 * 1.1;
    g.globalAlpha = 0.25 + rand() * 0.6;
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
  }
  g.globalAlpha = 1;
}

// ---------- animation ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!state.paused) state.hours += dt * EARTH_DAY_H / state.secPerDay;
  if (layoutDirty) layout();
  for (const b of BODIES) {
    if (b.frame.visible) b.spin.rotation.y = 2 * Math.PI * ((state.hours / b.P) % 1);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- controls ----------
const SPEED_MIN = Math.log10(0.25), SPEED_MAX = Math.log10(EARTH_DAY_H * 3600);
const speedToSlider = s => (Math.log10(s) - SPEED_MIN) / (SPEED_MAX - SPEED_MIN);
function setSpeed(v) {
  // snap the speed to what the readout shows: whole seconds from 2 s, whole minutes from 2 min, tenths of an hour from 2 h
  let s = +(10 ** (SPEED_MIN + v * (SPEED_MAX - SPEED_MIN))).toPrecision(9), text;
  if (v >= 0.999) { s = EARTH_DAY_H * 3600; text = 'real time'; }
  else if (s < 1) { s = Math.round(s * 100) / 100; text = s.toFixed(2) + ' s'; }
  else if (s < 1.95) { s = Math.round(s * 10) / 10; text = s.toFixed(1) + ' s'; }
  else if (s < 120) { s = Math.round(s); text = s + ' s'; }
  else if (s < 7200) { s = Math.round(s / 60) * 60; text = s / 60 + ' min'; }
  else { s = Math.round(s / 360) * 360; text = (s / 3600).toFixed(1) + ' h'; }
  state.secPerDay = s;
  $('speedOut').textContent = text;
}
$('speed').value = speedToSlider(2);
setSpeed(+$('speed').value);
$('speed').addEventListener('input', e => setSpeed(+e.target.value));
$('scale').addEventListener('input', e => { state.scale = +e.target.value; layoutDirty = true; });
$('dwarfs').addEventListener('change', e => { state.dwarfs = e.target.checked; layoutDirty = true; });
$('elev').addEventListener('input', e => { state.elev = +e.target.value; $('elevOut').textContent = state.elev + '°'; layoutDirty = true; });
$('pause').addEventListener('click', () => {
  state.paused = !state.paused;
  $('pause').textContent = state.paused ? '▶' : '❚❚';
  $('pause').setAttribute('aria-label', state.paused ? 'Play' : 'Pause');
});
function setControls(on) {
  state.controls = on;
  $('controls').hidden = !on;
  $('show').hidden = on;
  layoutDirty = true;
}
$('hide').addEventListener('click', () => setControls(false));
$('show').addEventListener('click', () => setControls(true));
document.addEventListener('keydown', e => {
  if (e.target.closest('input, dialog')) return;
  if (e.key === 'h' || e.key === 'H') setControls(!state.controls);
  if (e.key === ' ') { e.preventDefault(); $('pause').click(); }
});
$('sourcesBtn').addEventListener('click', () => $('sources').showModal());
window.addEventListener('resize', () => { layoutDirty = true; });
new ResizeObserver(() => { layoutDirty = true; }).observe($('controls'));

requestAnimationFrame(frame);
