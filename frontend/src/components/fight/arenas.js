// Procedural 3D arenas for the fighting game.
//
// Everything here is generated in code: geometry from three.js primitives and
// colour/detail maps drawn on 2D canvases (drawn once per page load and cached,
// then wrapped in a fresh CanvasTexture per build so dispose() stays safe).
//
// World contract (shared with the game server):
//   * metres, Y up, fighting floor is x,z in [-3.4, 3.4] at y = 0
//   * nothing tall inside |x|,|z| < 3.7; tall props are >= 9 m from the centre
//   * exactly one shadow-casting DirectionalLight per arena (none on "low")
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const ARENA_LIST = [
  { id: "ring", name: "Boxing Ring" },
  { id: "rooftop", name: "Rooftop at Night" },
  { id: "dojo", name: "Dojo" },
  { id: "forest", name: "Forest Clearing" },
  { id: "warehouse", name: "Old Warehouse" },
  { id: "beach", name: "Beach at Sunset" },
];

const PREVIEWS = {
  ring: "radial-gradient(ellipse at 50% 38%, #efe8d8 0%, #9a2a26 26%, #1b2036 58%, #07080b 100%)",
  rooftop: "linear-gradient(180deg, #03060f 0%, #0f1a30 40%, #3a3550 56%, #c27a3e 60%, #33353a 63%, #1d1f24 100%)",
  dojo: "linear-gradient(180deg, #2a1a0e 0%, #f0d6a4 28%, #c88c52 55%, #bdb37c 75%, #5a3a22 100%)",
  forest: "linear-gradient(180deg, #8fb0d6 0%, #ecd9a8 35%, #4b6a2c 55%, #6e5437 78%, #2c3b1c 100%)",
  warehouse: "linear-gradient(165deg, #dfeaff 0%, #6d757c 22%, #2c3036 55%, #8a7d62 80%, #15171b 100%)",
  beach: "linear-gradient(180deg, #1b1f4a 0%, #5a3f7a 22%, #c4607a 38%, #ff9a55 48%, #ffd08a 52%, #1d4a5c 56%, #d6bd94 78%, #b89a70 100%)",
};

/** CSS background (gradient) for an arena's menu card. */
export function arenaPreview(id) {
  return PREVIEWS[id] || PREVIEWS.ring;
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32) so arenas look the same every time. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const UP = new THREE.Vector3(0, 1, 0);

// Canvases are drawn lazily (never at import time, so this module loads in
// node) and cached by key for the lifetime of the page.
const canvasCache = new Map();
function cachedCanvas(key, w, h, draw) {
  let c = canvasCache.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h, rng(hash(key)));
    canvasCache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Canvas painting helpers
// ---------------------------------------------------------------------------

function speckle(g, w, h, r, n, colors, sMin, sMax, aMin, aMax) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = aMin + r() * (aMax - aMin);
    g.fillStyle = colors[(r() * colors.length) | 0];
    const s = sMin + r() * (sMax - sMin);
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalAlpha = 1;
}

/** Soft round blotches; rgb is "r,g,b". */
function blotches(g, w, h, r, n, rgb, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rMin + r() * (rMax - rMin);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${rgb},${alpha * (0.4 + r() * 0.6)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

function cracks(g, w, h, r, n, alpha) {
  g.strokeStyle = `rgba(25,25,22,${alpha})`;
  g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = r() * w, y = r() * h, a = r() * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

function drawConcrete(g, w, h, r, base = "#8b8a85") {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 40, "60,60,56", w * 0.04, w * 0.2, 0.18);
  blotches(g, w, h, r, 30, "200,198,190", w * 0.04, w * 0.15, 0.12);
  speckle(g, w, h, r, w * 30, ["#6d6c67", "#a3a29c", "#5c5b57", "#b5b3ab"], 1, 2.2, 0.15, 0.45);
  cracks(g, w, h, r, 4, 0.35);
}

/** A painted line with worn patches showing the floor through. */
function wornRect(g, x, y, w, h, color, wear, r) {
  g.globalAlpha = 0.85;
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
  g.globalAlpha = 1;
  for (let i = 0, n = (w * h) / 25; i < n; i++) {
    g.globalAlpha = 0.3 + r() * 0.6;
    g.fillStyle = wear;
    const s = 1 + r() * 3;
    g.fillRect(x + r() * w, y + r() * h, s, s);
  }
  g.globalAlpha = 1;
}

const drawSky = (stops, stars = 0) => (g, w, h, r) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#ffffff";
  for (let i = 0; i < stars; i++) {
    const y = r() * h * 0.44;
    g.globalAlpha = (0.25 + r() * 0.75) * (1 - y / (h * 0.5));
    const s = r() < 0.07 ? 2 : 1;
    g.fillRect(r() * w, y, s, s);
  }
  g.globalAlpha = 1;
};

function drawDot(g, w, h) {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.55)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------------------
// Kit: builder context that owns the group, lights, update hooks and disposal
// ---------------------------------------------------------------------------

class Kit {
  constructor(id, quality) {
    this.q = quality === "low" || quality === "high" ? quality : "medium";
    this.low = this.q === "low";
    this.high = this.q === "high";
    this.group = new THREE.Group();
    this.group.name = `arena:${id}`;
    this.r = rng(hash(id));
    this.extras = []; // disposables not reachable from the group (sky textures)
    this.updaters = [];
  }

  /** Pick a value by quality. */
  n(high, medium, low) {
    return this.high ? high : this.low ? low : medium;
  }

  tex(key, w, h, draw, { repeat = [1, 1], srgb = true, clamp = false } = {}) {
    const t = new THREE.CanvasTexture(cachedCanvas(key, w, h, draw));
    t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Equirectangular gradient sky for scene.background (rotates with the camera). */
  sky(key, stops, stars = 0) {
    const t = this.tex(key, 1024, 512, drawSky(stops, stars), { clamp: true });
    t.wrapS = THREE.RepeatWrapping;
    t.mapping = THREE.EquirectangularReflectionMapping;
    this.extras.push(t);
    return t;
  }

  mat(params) {
    return new THREE.MeshStandardMaterial(params);
  }

  mesh(geo, mat, x = 0, y = 0, z = 0, { cast = false, receive = false, parent = this.group } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  /** Horizontal plane facing up. */
  floor(w, d, mat, y = 0) {
    const m = this.mesh(new THREE.PlaneGeometry(w, d), mat, 0, y, 0, { receive: true });
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  /**
   * InstancedMesh from a list of {x,y,z, rx,ry,rz | q, s | sx,sy,sz, color}.
   * Either every item has a color or none does.
   */
  instanced(geo, mat, items, { cast = false, receive = false } = {}) {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    im.count = items.length;
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    items.forEach((it, i) => {
      d.position.set(it.x || 0, it.y || 0, it.z || 0);
      if (it.q) d.quaternion.copy(it.q);
      else d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      const s = it.s ?? 1;
      d.scale.set(it.sx ?? s, it.sy ?? s, it.sz ?? s);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      if (it.color !== undefined) im.setColorAt(i, c.set(it.color));
    });
    im.castShadow = cast;
    im.receiveShadow = receive;
    this.group.add(im);
    return im;
  }

  /** The arena's single shadow-casting light, fitted to +-5 m around the centre. */
  keyLight(color, intensity, [x, y, z]) {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    l.target.position.set(0, 0, 0);
    this.group.add(l, l.target);
    l.castShadow = !this.low;
    if (l.castShadow) {
      const s = this.high ? 2048 : 1024;
      l.shadow.mapSize.set(s, s);
      const cam = l.shadow.camera;
      cam.left = -5; cam.right = 5; cam.top = 5; cam.bottom = -5;
      cam.near = 0.5;
      cam.far = Math.hypot(x, y, z) + 10;
      cam.updateProjectionMatrix();
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.03;
    }
    return l;
  }

  hemi(sky, ground, intensity) {
    const h = new THREE.HemisphereLight(sky, ground, intensity);
    this.group.add(h);
    return h;
  }

  /** Mood point light (skipped on low quality). */
  point(color, intensity, distance, x, y, z, parent = this.group) {
    if (this.low) return null;
    const p = new THREE.PointLight(color, intensity, distance, 2);
    p.position.set(x, y, z);
    parent.add(p);
    return p;
  }

  /** Floating particles (dust / leaves) drifting through a box around the centre. */
  particles({ count, size, colors, area: [ax, ay, az], fall, drift }) {
    const r = this.r;
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const speed = new Float32Array(count), phase = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r() - 0.5) * ax;
      pos[i * 3 + 1] = r() * ay;
      pos[i * 3 + 2] = (r() - 0.5) * az;
      c.set(colors[(r() * colors.length) | 0]).toArray(col, i * 3);
      speed[i] = 0.5 + r();
      phase[i] = r() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size, vertexColors: true, map: this.tex("dot", 64, 64, drawDot, { clamp: true }),
      transparent: true, depthWrite: false, sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.updaters.push((dt, t) => {
      for (let i = 0; i < count; i++) {
        const j = i * 3, ph = phase[i];
        pos[j] += Math.sin(t * 0.7 + ph) * drift * dt;
        pos[j + 1] -= fall * speed[i] * dt;
        pos[j + 2] += Math.cos(t * 0.5 + ph * 1.3) * drift * dt;
        if (pos[j + 1] < 0) pos[j + 1] += ay;
      }
      geo.attributes.position.needsUpdate = true;
    });
    return pts;
  }

  dispose() {
    const geos = new Set(), mats = new Set(), texs = new Set(this.extras);
    this.group.traverse((o) => {
      if (o.geometry && !o.isSprite) geos.add(o.geometry); // sprites share a global geometry
      if (o.material) for (const m of [].concat(o.material)) mats.add(m);
      if (o.isInstancedMesh || (o.isLight && o.dispose)) o.dispose();
    });
    for (const m of mats) for (const v of Object.values(m)) if (v && v.isTexture) texs.add(v);
    geos.forEach((x) => x.dispose());
    mats.forEach((x) => x.dispose());
    texs.forEach((x) => x.dispose());
    this.group.removeFromParent();
    this.group.clear();
    this.updaters.length = 0;
  }
}

/** Lumpy low-poly rock geometry (deterministic, seams stay closed). */
function rockGeometry() {
  const geo = new THREE.DodecahedronGeometry(1, 1);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const f = 1 + 0.2 * Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3 + v.x * 1.3);
    v.multiplyScalar(f);
    p.setXYZ(i, v.x, v.y * 0.7, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function glowSprite(k, color, scale, x, y, z, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: k.tex("dot", 64, 64, drawDot, { clamp: true }), color, transparent: true,
    opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  }));
  s.position.set(x, y, z);
  s.scale.setScalar(scale);
  k.group.add(s);
  return s;
}

// ---------------------------------------------------------------------------
// 1. Boxing ring
// ---------------------------------------------------------------------------

function drawRingCanvas(g, w, h, r) {
  g.fillStyle = "#e6e0d2";
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, r, 14000, ["#cfc7b6", "#f3eee3", "#bcb4a2"], 1, 3, 0.12, 0.4);
  blotches(g, w, h, r, 30, "120,104,84", 30, 130, 0.09); // scuffs and sweat marks
  // Navy edge band outside the ropes (box is 8.2 m, ropes at 3.75 m).
  const b = ((4.1 - 3.75) / 8.2) * w;
  g.fillStyle = "#1b2340";
  g.fillRect(0, 0, w, b); g.fillRect(0, h - b, w, b);
  g.fillRect(0, 0, b, h); g.fillRect(w - b, 0, b, h);
  // Centre logo.
  const cx = w / 2, cy = h / 2, rad = w * 0.17;
  g.globalAlpha = 0.9;
  g.fillStyle = "#1d2748";
  g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
  g.lineWidth = w * 0.014; g.strokeStyle = "#a3221f";
  g.beginPath(); g.arc(cx, cy, rad + w * 0.012, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3; g.strokeStyle = "#d9b45a";
  g.beginPath(); g.arc(cx, cy, rad - w * 0.012, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#efe9dc"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `bold ${Math.round(w * 0.058)}px Georgia, 'Times New Roman', serif`;
  g.fillText("FIGHT", cx, cy - w * 0.035);
  g.fillText("NIGHT", cx, cy + w * 0.04);
  g.fillStyle = "#d9b45a";
  g.fillRect(cx - rad * 0.6, cy + w * 0.0005, rad * 1.2, 3);
  g.globalAlpha = 1;
  speckle(g, w, h, r, 3000, ["#e6e0d2", "#9a937f"], 1, 2, 0.1, 0.3); // wear over the logo
}

function buildRing(k) {
  const r = k.r;
  // Raised platform: top face (index 2 of a box) carries the canvas.
  const canvasMat = k.mat({ map: k.tex("ring-canvas", 1024, 1024, drawRingCanvas), roughness: 0.9 });
  const skirt = k.mat({ color: 0x18203a, roughness: 0.8 });
  k.mesh(new THREE.BoxGeometry(8.2, 1, 8.2), [skirt, skirt, canvasMat, skirt, skirt, skirt], 0, -0.5, 0, { receive: true });
  k.floor(110, 110, k.mat({
    map: k.tex("concrete", 512, 512, drawConcrete, { repeat: [22, 22] }), color: 0x3a3b3f, roughness: 0.85,
  }), -1);

  // Corner posts with padded turnbuckle covers (red and blue corners).
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.55, 12);
  const postMat = k.mat({ color: 0xa7adb3, metalness: 0.85, roughness: 0.3 });
  const padGeo = new THREE.BoxGeometry(0.26, 1.3, 0.26);
  for (const [sx, sz, col] of [[-1, -1, 0xa11d1d], [1, 1, 0x1c3c9e], [1, -1, 0xdedad2], [-1, 1, 0xdedad2]]) {
    k.mesh(postGeo, postMat, sx * 3.85, 0.775, sz * 3.85, { cast: true });
    k.mesh(padGeo, k.mat({ color: col, roughness: 0.55 }), sx * 3.75, 0.7, sz * 3.75, { cast: true });
  }

  // Ropes: unit-length cylinders along X, scaled to 7.5 m.
  const ropeGeo = new THREE.CylinderGeometry(0.028, 0.028, 1, 8).rotateZ(Math.PI / 2);
  const ropeColors = [0xb3201e, 0xe6e3dc, 0x1f3aa8];
  const ropes = [];
  [0.45, 0.85, 1.25].forEach((y, j) => {
    for (const s of [-1, 1]) {
      ropes.push({ x: 0, y, z: s * 3.75, sx: 7.5, color: ropeColors[j] });
      ropes.push({ x: s * 3.75, y, z: 0, ry: Math.PI / 2, sx: 7.5, color: ropeColors[j] });
    }
  });
  k.instanced(ropeGeo, k.mat({ roughness: 0.6 }), ropes, { cast: true });

  // Tiered seating with a seated crowd on four sides.
  const rows = k.n(10, 7, 5), spacing = k.low ? 0.85 : 0.62;
  const risers = [], people = [];
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
    const rot = (lx, lz) => [lx * ca + lz * sa, -lx * sa + lz * ca];
    for (let row = 0; row < rows; row++) {
      const d = 11 + row * 1.15, top = -1 + (row + 1) * 0.55;
      const [px, pz] = rot(0, -d);
      risers.push({ x: px, y: (top - 1) / 2, z: pz, ry: a, sx: 2 * d + 1.2, sy: top + 1, sz: 1.15 });
      for (let lx = -d + 0.4; lx <= d - 0.4; lx += spacing) {
        if (r() < 0.12) continue; // empty seat
        const [qx, qz] = rot(lx + (r() - 0.5) * 0.15, -d + (r() - 0.5) * 0.2);
        people.push({
          x: qx, y: top, z: qz, ry: a + (r() - 0.5) * 0.4, s: 0.9 + r() * 0.2,
          color: new THREE.Color().setHSL(r(), 0.15 + r() * 0.25, 0.05 + r() * 0.13),
        });
      }
    }
  }
  k.instanced(new THREE.BoxGeometry(1, 1, 1), k.mat({ color: 0x1a1b1f, roughness: 0.9 }), risers, { receive: true });
  const body = new THREE.CapsuleGeometry(0.19, 0.42, 3, 8).translate(0, 0.4, 0);
  const head = new THREE.SphereGeometry(0.12, 10, 8).translate(0, 0.92, 0);
  const personGeo = mergeGeometries([body, head]);
  body.dispose(); head.dispose();
  const crowd = k.instanced(personGeo, k.mat({ roughness: 0.9 }), people);
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const baseY = Float32Array.from(people, (p) => p.y);
  const phase = Float32Array.from(people, () => r() * Math.PI * 2);
  const speed = Float32Array.from(people, () => 2 + r() * 3);
  k.updaters.push((dt, t) => {
    const m = crowd.instanceMatrix.array; // write the Y translation directly
    for (let i = 0; i < baseY.length; i++) m[i * 16 + 13] = baseY[i] + Math.max(0, Math.sin(t * speed[i] + phase[i])) * 0.07;
    crowd.instanceMatrix.needsUpdate = true;
  });

  // Overhead lighting truss with lamp cans (emissive bottoms).
  const steel = k.mat({ color: 0x2a2c30, metalness: 0.7, roughness: 0.45 });
  const truss = [];
  for (const s of [-1, 1]) {
    truss.push({ x: 0, y: 7.4, z: s * 4.5, sx: 9.3, sy: 0.35, sz: 0.35 });
    truss.push({ x: s * 4.5, y: 7.4, z: 0, sx: 0.35, sy: 0.35, sz: 9.3 });
  }
  k.instanced(new THREE.BoxGeometry(1, 1, 1), steel, truss);
  const cans = [];
  for (const s of [-1, 1]) for (const o of [-3, 0, 3]) cans.push({ x: o, y: 7.0, z: s * 4.5 }, { x: s * 4.5, y: 7.0, z: o });
  const lampFace = k.mat({ color: 0x111111, emissive: 0xfff2dc, emissiveIntensity: 4 });
  k.instanced(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 12), [steel, steel, lampFace], cans);

  k.keyLight(0xfff4e6, 2.6, [2, 14, 3]);
  k.hemi(0x4a5068, 0x0b0b0e, 0.35);
  if (!k.low) {
    const spot = new THREE.SpotLight(0xffffff, 260, 30, 0.55, 0.5, 2);
    spot.position.set(0, 10, 0);
    k.group.add(spot, spot.target);
    k.point(0x6a7cff, 40, 30, 0, 4, -15);
    k.point(0xff6a50, 40, 30, 0, 4, 15);
  }
  return { background: new THREE.Color(0x07080b), fog: new THREE.Fog(0x0c0d12, 16, 60), ambience: "crowd" };
}

// ---------------------------------------------------------------------------
// 2. Rooftop at night
// ---------------------------------------------------------------------------

function drawRooftop(g, w, h, r) {
  drawConcrete(g, w, h, r, "#7a7972");
  const m = w / 19; // px per metre (the roof plane is 19 m)
  g.fillStyle = "rgba(25,25,22,0.5)";
  for (let i = -3; i <= 3; i++) { // expansion joints every 2.5 m
    const p = w / 2 + i * 2.5 * m;
    g.fillRect(p - 1, 0, 2, h);
    g.fillRect(0, p - 1, w, 2);
  }
  // Worn white border around the fighting square, yellow corner marks.
  const a = w / 2 - 3.55 * m, s = 7.1 * m, lw = 0.1 * m;
  wornRect(g, a, a, s, lw, "#e7e4da", "#7a7972", r);
  wornRect(g, a, a + s - lw, s, lw, "#e7e4da", "#7a7972", r);
  wornRect(g, a, a, lw, s, "#e7e4da", "#7a7972", r);
  wornRect(g, a + s - lw, a, lw, s, "#e7e4da", "#7a7972", r);
  for (const [cx, cy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = w / 2 + cx * 7.6 * m, y = h / 2 + cy * 7.6 * m, L = 1.2 * m;
    wornRect(g, Math.min(x, x - cx * L), y - lw / 2, L, lw * 1.4, "#d6a523", "#7a7972", r);
    wornRect(g, x - lw / 2, Math.min(y, y - cy * L), lw * 1.4, L, "#d6a523", "#7a7972", r);
  }
  blotches(g, w, h, r, 14, "30,30,28", 10, 50, 0.25); // puddle stains
}

function drawWindows(g, w, h, r) {
  g.fillStyle = "#14171d";
  g.fillRect(0, 0, w, h);
  const cols = 8, rows = 32, cw = w / cols, rh = h / rows;
  const lit = ["#ffd9a0", "#ffe7c4", "#cfe0ff", "#ffc77a"];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const on = r() < 0.32;
    g.fillStyle = on ? lit[(r() * lit.length) | 0] : r() < 0.5 ? "#0c0e13" : "#1c2029";
    g.globalAlpha = on ? 0.55 + r() * 0.45 : 1;
    g.fillRect(x * cw + cw * 0.18, y * rh + rh * 0.2, cw * 0.64, rh * 0.55);
  }
  g.globalAlpha = 1;
}

function buildRooftop(k) {
  const r = k.r;
  const background = k.sky("sky-night", [
    [0, "#02040b"], [0.3, "#060c1a"], [0.46, "#16203a"], [0.5, "#3a3550"], [0.505, "#2a2030"], [1, "#05070c"],
  ], 900);

  const concrete = (rep) => k.tex("concrete", 512, 512, drawConcrete, { repeat: rep });
  k.floor(19, 19, k.mat({ map: k.tex("rooftop", 1024, 1024, drawRooftop), roughness: 0.92 }));

  // Low parapet walls (0.9 m) around the roof edge.
  const parapetMat = k.mat({ map: concrete([8, 0.4]), color: 0x9a9890, roughness: 0.9 });
  for (const s of [-1, 1]) {
    k.mesh(new THREE.BoxGeometry(18.6, 0.9, 0.3), parapetMat, 0, 0.45, s * 9.15, { receive: true });
    k.mesh(new THREE.BoxGeometry(0.3, 0.9, 18.0), parapetMat, s * 9.15, 0.45, 0, { receive: true });
  }

  // AC units (low) with spinning fans, and vent stacks near the edges.
  const metal = k.mat({ color: 0x8d9296, metalness: 0.6, roughness: 0.5 });
  const dark = k.mat({ color: 0x1b1d20, metalness: 0.5, roughness: 0.6 });
  const acGeo = new THREE.BoxGeometry(1.4, 0.85, 1.0);
  const fanGeo = new THREE.BoxGeometry(0.7, 0.02, 0.08);
  const fans = [];
  for (const [x, z] of [[6.8, -7.2], [-7.2, 6.6], [7.3, 6.9]]) {
    k.mesh(acGeo, metal, x, 0.425, z, { receive: true });
    k.mesh(new THREE.CircleGeometry(0.38, 20).rotateX(-Math.PI / 2), dark, x, 0.852, z);
    const fan = k.mesh(fanGeo, dark, x, 0.87, z);
    fans.push(fan);
  }
  k.updaters.push((dt) => fans.forEach((f, i) => (f.rotation.y += dt * (9 + i * 2))));
  const vents = [[-7.8, -3], [7.9, 2.2], [2, -8.2], [-3, 8.1]].map(([x, z]) => ({ x, y: 0.35, z }));
  k.instanced(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 14), metal, vents);
  k.instanced(new THREE.ConeGeometry(0.3, 0.2, 14), metal, vents.map((v) => ({ ...v, y: 0.8 })));

  // Water tank on the neighbouring roof, with a blinking aircraft beacon.
  const tx = -15, tz = -14;
  k.mesh(new THREE.BoxGeometry(9, 0.5, 9), parapetMat, tx, -0.25, tz);
  const wood = k.mat({ color: 0x5b4532, roughness: 0.85 });
  k.instanced(new THREE.CylinderGeometry(0.12, 0.12, 3.2, 8), dark,
    [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]].map(([x, z]) => ({ x: tx + x, y: 1.6, z: tz + z })));
  k.mesh(new THREE.CylinderGeometry(2, 2, 3, 20), wood, tx, 4.7, tz);
  k.mesh(new THREE.ConeGeometry(2.15, 1.1, 20), dark, tx, 6.75, tz);
  const beaconMat = k.mat({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 3 });
  k.mesh(new THREE.SphereGeometry(0.12, 10, 8), beaconMat, tx, 7.4, tz);
  k.updaters.push((dt, t) => (beaconMat.emissiveIntensity = t % 1.6 < 0.25 ? 4 : 0.15));

  // Sodium street lamp in one corner (outside the 9 m line).
  k.mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.5, 10), dark, 8.5, 1.75, 8.5);
  k.mesh(new THREE.BoxGeometry(0.08, 0.08, 0.9), dark, 8.5, 3.45, 8.1);
  k.mesh(new THREE.BoxGeometry(0.35, 0.12, 0.5), k.mat({ color: 0x222222, emissive: 0xffa040, emissiveIntensity: 4 }), 8.5, 3.38, 7.7);
  k.point(0xffa54a, 45, 24, 8.4, 3.2, 7.6);

  // Distant skyline: three height classes so windows keep a sane size.
  const facadeMat = (rep) => {
    const t = k.tex("windows", 256, 512, drawWindows, { repeat: rep });
    return k.mat({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.8 });
  };
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const perClass = k.n(26, 18, 10);
  for (const [hMin, hMax, rep] of [[55, 78, [0.8, 0.7]], [78, 100, [0.8, 0.95]], [100, 128, [0.9, 1.25]]]) {
    const items = [];
    for (let i = 0; i < perClass; i++) {
      const a = r() * Math.PI * 2, d = 24 + r() * 46;
      items.push({
        x: Math.cos(a) * d, y: -70, z: Math.sin(a) * d, ry: -a + (r() - 0.5) * 0.3,
        sx: 7 + r() * 7, sy: hMin + r() * (hMax - hMin), sz: 7 + r() * 7,
      });
    }
    k.instanced(box, facadeMat(rep), items);
  }

  // Moon with halo.
  const moonPos = new THREE.Vector3(-35, 40, -75);
  k.mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf2efe4, fog: false }), moonPos.x, moonPos.y, moonPos.z);
  glowSprite(k, 0x8fa6d8, 26, moonPos.x, moonPos.y, moonPos.z + 1, 0.5);

  const keyPos = moonPos.clone().normalize().multiplyScalar(20);
  k.keyLight(0x9fb4ff, 1.3, keyPos.toArray());
  k.hemi(0x30406a, 0x121212, 0.6);
  return { background, fog: new THREE.Fog(0x0a1020, 30, 140), ambience: "city" };
}

// ---------------------------------------------------------------------------
// 3. Dojo
// ---------------------------------------------------------------------------

function drawPlanks(g, w, h, r) {
  const n = 6, pw = w / n;
  for (let i = 0; i < n; i++) {
    const x = i * pw;
    g.fillStyle = `hsl(${26 + r() * 6}, ${40 + r() * 10}%, ${33 + r() * 10}%)`;
    g.fillRect(x, 0, pw, h);
    g.strokeStyle = "rgba(40,22,10,0.18)";
    for (let l = 0; l < 26; l++) { // wavy grain
      const gx = x + r() * pw, amp = 1 + r() * 3, f = 0.005 + r() * 0.01;
      g.lineWidth = 0.5 + r();
      g.beginPath();
      for (let y = 0; y <= h; y += 16) g.lineTo(gx + Math.sin(y * f + l) * amp, y);
      g.stroke();
    }
    g.fillStyle = "rgba(20,10,4,0.6)";
    g.fillRect(x, 0, 2, h); // gap between boards
    g.fillRect(x, r() * h, pw, 2); // end joint
  }
  speckle(g, w, h, r, 3000, ["#2a1708", "#c99a68"], 1, 2, 0.05, 0.2);
}

function drawTatami(g, w, h, r) {
  const m = w / 7.2, rowH = 0.9 * m, matL = 1.8 * m;
  g.fillStyle = "#2c2014";
  g.fillRect(0, 0, w, h);
  const pad = 0.1 * m;
  for (let row = 0; row * rowH < h - 2 * pad; row++) {
    const y = pad + row * rowH, off = row % 2 ? -matL / 2 : 0;
    for (let x = pad + off; x < w - pad; x += matL) {
      const x0 = Math.max(pad, x), x1 = Math.min(w - pad, x + matL), y1 = Math.min(h - pad, y + rowH);
      g.fillStyle = `hsl(${50 + r() * 6}, ${30 + r() * 8}%, ${58 + r() * 6}%)`;
      g.fillRect(x0 + 1, y + 1, x1 - x0 - 2, y1 - y - 2);
      g.fillStyle = "rgba(70,60,30,0.14)"; // rush weave
      for (let wx = x0; wx < x1; wx += 3) g.fillRect(wx, y, 1, y1 - y);
      g.fillStyle = "#26301f"; // cloth border on the long edges
      g.fillRect(x0, y, x1 - x0, 8);
      g.fillRect(x0, y1 - 8, x1 - x0, 8);
    }
  }
  blotches(g, w, h, r, 20, "90,70,40", 20, 90, 0.1);
}

/** Shoji panel: glow=false gives the colour map, glow=true the emissive mask. */
const drawShoji = (glow) => (g, w, h, r) => {
  const paper = glow ? "#ffffff" : "#efe3c8", wood = glow ? "#000000" : "#3b2616";
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);
  if (!glow) speckle(g, w, h, r, 2500, ["#e2d4b4", "#f8f0de"], 1, 3, 0.2, 0.5);
  const base = h * 0.18;
  g.fillStyle = glow ? "#000" : "#5a3a22";
  g.fillRect(0, h - base, w, base);
  g.fillStyle = wood;
  const f = 18;
  g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, 0, w, f);
  g.fillRect(w / 2 - f / 2, 0, f, h); g.fillRect(0, h - base - f, w, f);
  for (const x0 of [f, w / 2 + f / 2]) { // kumiko lattice per door
    const dw = w / 2 - 1.5 * f, top = f, dh = h - base - 2 * f;
    for (let c = 1; c < 3; c++) g.fillRect(x0 + (dw * c) / 3 - 2.5, top, 5, dh);
    for (let rr = 1; rr < 7; rr++) g.fillRect(x0, top + (dh * rr) / 7 - 2.5, dw, 5);
  }
};

function drawScroll(g, w, h, r) {
  g.fillStyle = "#e9dfc4";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#3a2a1a";
  g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26);
  g.strokeStyle = "rgba(12,10,8,0.88)"; g.lineCap = "round";
  for (let c = 0; c < 3; c++) { // three brush "characters"
    const cy = 150 + c * 190;
    for (let s = 0; s < 5; s++) {
      g.lineWidth = 6 + r() * 12;
      g.beginPath();
      const x = w / 2 + (r() - 0.5) * 90, y = cy + (r() - 0.5) * 110;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 80, x + (r() - 0.5) * 110, y + (r() - 0.5) * 60);
      g.stroke();
    }
  }
  g.fillStyle = "#b02a1e";
  g.fillRect(w / 2 + 50, h - 120, 26, 26);
}

function buildDojo(k) {
  const woodDark = k.mat({ color: 0x4a2f1c, roughness: 0.7 });
  k.floor(18, 18, k.mat({ map: k.tex("planks", 512, 512, drawPlanks, { repeat: [20, 7.5] }), roughness: 0.55 }));
  const tatami = k.floor(7.2, 7.2, k.mat({
    map: k.tex("tatami", 1024, 1024, drawTatami), roughness: 0.85,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), 0.004);
  tatami.renderOrder = 1;

  // Paper sliding-door walls at +-9 m, lit warmly from behind (emissive).
  const shojiMat = k.mat({
    map: k.tex("shoji", 512, 1024, drawShoji(false), { repeat: [6, 1] }),
    emissiveMap: k.tex("shoji-glow", 512, 1024, drawShoji(true), { repeat: [6, 1] }),
    emissive: 0xffb870, emissiveIntensity: 0.85, roughness: 0.9,
  });
  const wallGeo = new THREE.PlaneGeometry(18, 5);
  [[0, -9, 0], [0, 9, Math.PI], [-9, 0, Math.PI / 2], [9, 0, -Math.PI / 2]].forEach(([x, z, ry]) => {
    k.mesh(wallGeo, shojiMat, x, 2.5, z).rotation.y = ry;
  });
  // Ceiling and beams.
  const ceil = k.mesh(new THREE.PlaneGeometry(18, 18), k.mat({ map: k.tex("planks", 512, 512, drawPlanks, { repeat: [20, 7.5] }), color: 0x6b4a30, roughness: 0.8 }), 0, 5, 0);
  ceil.rotation.x = Math.PI / 2;
  k.instanced(new THREE.BoxGeometry(18, 0.3, 0.25), woodDark, [-6, -3, 0, 3, 6].map((z) => ({ x: 0, y: 4.85, z })));

  // Kamiza: solid wooden panel with a hanging scroll on the north wall.
  k.mesh(new THREE.BoxGeometry(5, 4.6, 0.1), k.mat({ color: 0x6e4a2c, roughness: 0.6 }), 0, 2.3, -8.9);
  k.mesh(new THREE.PlaneGeometry(1.1, 2.6), k.mat({ map: k.tex("scroll", 256, 768, drawScroll), roughness: 0.95 }), 0, 2.7, -8.84);

  // Pillars along the walls (corners are ~12 m from centre).
  const pillars = [];
  for (const s of [-1, 1]) {
    for (const z of [-9, -6, -3, 0, 3, 6, 9]) pillars.push({ x: s * 8.85, y: 2.5, z });
    for (const x of [-6, -3, 3, 6]) pillars.push({ x, y: 2.5, z: s * 8.85 });
  }
  k.instanced(new THREE.BoxGeometry(0.32, 5, 0.32), woodDark, pillars);

  // Hanging paper lanterns near the walls.
  const offsets = k.low ? [0] : [-4, 0, 4];
  const lanterns = [];
  for (const o of offsets) lanterns.push([o, -7.6], [o, 7.6], [-7.6, o], [7.6, o]);
  const lanternMat = k.mat({ color: 0xf4d3a8, emissive: 0xff9a4a, emissiveIntensity: 1.8, roughness: 0.8 });
  k.instanced(new THREE.SphereGeometry(0.28, 16, 12), lanternMat, lanterns.map(([x, z]) => ({ x, y: 3.7, z, sy: 1.35 })));
  k.instanced(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 5), woodDark, lanterns.map(([x, z]) => ({ x, y: 4.53, z })));

  k.keyLight(0xffe0b8, 2.0, [5, 11, 4]);
  k.hemi(0xffe6c8, 0x3b2616, 0.55);
  for (const [x, z] of [[0, -7.2], [0, 7.2], [-7.2, 0], [7.2, 0]]) k.point(0xffa860, 12, 10, x, 3.6, z);
  return { background: new THREE.Color(0x1c120b), fog: new THREE.Fog(0x2a1c12, 20, 45), ambience: "wind" };
}

// ---------------------------------------------------------------------------
// 4. Forest clearing
// ---------------------------------------------------------------------------

function drawGrass(g, w, h, r) {
  g.fillStyle = "#4d6a2c";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 30, "40,55,20", 30, 120, 0.35);
  blotches(g, w, h, r, 20, "140,150,70", 30, 100, 0.2);
  const cols = ["#3e5a22", "#5d7c34", "#6f8a3a", "#8a9a4a", "#2f4519"];
  for (let i = 0; i < 12000; i++) {
    g.strokeStyle = cols[(r() * cols.length) | 0];
    g.globalAlpha = 0.3 + r() * 0.5;
    const x = r() * w, y = r() * h, len = 3 + r() * 8, a = -Math.PI / 2 + (r() - 0.5) * 0.9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  g.globalAlpha = 1;
}

function drawDirt(g, w, h, r) {
  g.fillStyle = "#6e5437";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 50, "50,36,22", 20, 120, 0.35);
  blotches(g, w, h, r, 30, "150,120,85", 20, 90, 0.25);
  speckle(g, w, h, r, 20000, ["#5a4229", "#8a6c4a", "#3e2d1c", "#a08463"], 1, 3, 0.2, 0.6);
  speckle(g, w, h, r, 500, ["#8d8a80", "#6e6b62"], 3, 7, 0.5, 0.9); // pebbles
  // Fade to transparent towards the edge (circle of 6 m, solid to 4.9 m).
  g.globalCompositeOperation = "destination-in";
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, "rgba(0,0,0,1)");
  gr.addColorStop(4.9 / 6, "rgba(0,0,0,1)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "source-over";
}

function buildForest(k) {
  const r = k.r;
  const background = k.sky("sky-forest", [
    [0, "#5f86bd"], [0.3, "#9fbbd8"], [0.47, "#e8d8aa"], [0.5, "#f2dca6"], [0.52, "#b9bf98"], [1, "#55623a"],
  ]);
  k.floor(140, 140, k.mat({ map: k.tex("grass", 512, 512, drawGrass, { repeat: [45, 45] }), roughness: 0.95 }));
  const dirt = k.floor(12, 12, k.mat({
    map: k.tex("dirt", 1024, 1024, drawDirt, { clamp: true }), roughness: 1, transparent: true,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), 0.003);
  dirt.renderOrder = 1;

  // Trees in a ring 10.5-32 m out: pines (3 cones) and broadleaf (3 blobs).
  const trunks = [], cones = [], blobs = [];
  const nTrees = k.n(80, 55, 32);
  for (let i = 0; i < nTrees; i++) {
    const a = r() * Math.PI * 2, d = 10.5 + Math.sqrt(r()) * 22, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 7 + r() * 8, pine = r() < 0.6, tr = 0.22 + r() * 0.2;
    trunks.push({ x, z, sx: tr, sy: h * (pine ? 0.5 : 0.6), sz: tr, ry: r() * 6, color: new THREE.Color().setHSL(0.07, 0.3, 0.16 + r() * 0.08) });
    if (pine) {
      for (let l = 0; l < 3; l++) {
        const rad = h * (0.24 - l * 0.055);
        cones.push({ x, y: h * (0.28 + l * 0.2), z, sx: rad, sy: h * (0.42 - l * 0.08), sz: rad, ry: r() * 6,
          color: new THREE.Color().setHSL(0.3 + r() * 0.05, 0.35, 0.14 + r() * 0.08) });
      }
    } else {
      for (let l = 0; l < 3; l++) {
        const rad = h * (0.2 + r() * 0.06);
        blobs.push({ x: x + (r() - 0.5) * rad, y: h * (0.62 + l * 0.1), z: z + (r() - 0.5) * rad, s: rad, sy: rad * 0.85, ry: r() * 6,
          color: new THREE.Color().setHSL(0.2 + r() * 0.08, 0.4, 0.2 + r() * 0.1) });
      }
    }
  }
  // Bushes just outside the camera ring.
  for (let i = 0; i < k.n(30, 20, 10); i++) {
    const a = r() * Math.PI * 2, d = 9.3 + r() * 4, s = 0.6 + r() * 0.6;
    blobs.push({ x: Math.cos(a) * d, y: s * 0.4, z: Math.sin(a) * d, s, sy: s * 0.7, color: new THREE.Color().setHSL(0.24 + r() * 0.06, 0.4, 0.16 + r() * 0.08) });
  }
  const bark = k.mat({ roughness: 0.95 });
  const leaves = k.mat({ roughness: 0.9, flatShading: true });
  k.instanced(new THREE.CylinderGeometry(0.6, 1, 1, 7).translate(0, 0.5, 0), bark, trunks);
  k.instanced(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0), leaves, cones);
  k.instanced(new THREE.IcosahedronGeometry(1, 1), leaves, blobs);

  // Rocks: small ones near the clearing edge, bigger ones among the trees.
  const rocks = [];
  for (let i = 0; i < k.n(22, 16, 10); i++) {
    const far = i % 2 === 0, a = r() * Math.PI * 2, d = far ? 10 + r() * 15 : 5.6 + r() * 2.5;
    const s = far ? 0.6 + r() * 1.0 : 0.18 + r() * 0.3;
    rocks.push({ x: Math.cos(a) * d, y: s * 0.15, z: Math.sin(a) * d, s, ry: r() * 6, color: new THREE.Color().setHSL(0.1, 0.05, 0.32 + r() * 0.15) });
  }
  k.instanced(rockGeometry(), k.mat({ roughness: 0.9, flatShading: true }), rocks, { cast: true, receive: true });

  k.particles({
    count: k.n(320, 200, 90), size: 0.07, area: [26, 9, 26], fall: 0.35, drift: 0.4,
    colors: ["#c98a3a", "#a8662a", "#8aa04a", "#e8d79a"],
  });

  k.keyLight(0xffd49a, 2.8, [-9, 8, -6]);
  k.hemi(0xcfe3ff, 0x3f4f22, 0.7);
  return { background, fog: new THREE.Fog(0xc8c6a0, 18, 80), ambience: "birds" };
}

// ---------------------------------------------------------------------------
// 5. Old warehouse
// ---------------------------------------------------------------------------

function drawStainedConcrete(g, w, h, r) {
  drawConcrete(g, w, h, r, "#8a8984");
  blotches(g, w, h, r, 12, "28,24,20", 20, 90, 0.45); // oil stains
  blotches(g, w, h, r, 10, "110,80,50", 20, 70, 0.18); // rust stains
  cracks(g, w, h, r, 6, 0.5);
}

function drawSafetyLines(g, w, h, r) {
  g.clearRect(0, 0, w, h);
  const lw = w * 0.018, i = lw / 2;
  for (const [x, y, ww, hh] of [[i, i, w - lw, lw], [i, h - lw - i, w - lw, lw], [i, i, lw, h - lw], [w - lw - i, i, lw, h - lw]]) {
    g.globalAlpha = 0.85;
    g.fillStyle = "#d8a91f";
    g.fillRect(x, y, ww, hh);
  }
  g.globalCompositeOperation = "destination-out"; // scuffed paint
  speckle(g, w, h, r, 9000, ["#000"], 1, 4, 0.3, 1);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
}

function drawCorrugated(g, w, h, r) {
  for (let x = 0; x < w; x += 16) {
    const gr = g.createLinearGradient(x, 0, x + 16, 0);
    gr.addColorStop(0, "#5e666d"); gr.addColorStop(0.5, "#8c949a"); gr.addColorStop(1, "#5e666d");
    g.fillStyle = gr;
    g.fillRect(x, 0, 16, h);
  }
  for (let i = 0; i < 25; i++) { // rust streaks running down
    g.fillStyle = `rgba(${110 + r() * 40},${60 + r() * 20},30,${0.1 + r() * 0.2})`;
    g.fillRect(r() * w, r() * h * 0.3, 2 + r() * 6, h * (0.2 + r() * 0.6));
  }
  blotches(g, w, h, r, 10, "40,38,36", 20, 80, 0.3);
}

function drawCrate(g, w, h, r) {
  g.fillStyle = "#b38f5f";
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += h / 5) {
    g.fillStyle = `rgba(${90 + r() * 40},${60 + r() * 30},30,0.25)`;
    g.fillRect(0, y, w, h / 5);
    g.fillStyle = "rgba(40,25,10,0.6)";
    g.fillRect(0, y, w, 2);
  }
  g.fillStyle = "#86663f";
  const f = 22;
  g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
  g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 4); g.fillRect(-w * 0.7, -f / 2, w * 1.4, f); g.restore();
  g.fillStyle = "rgba(30,30,30,0.6)"; g.font = "bold 22px monospace"; g.textAlign = "center";
  g.fillText("No." + ((r() * 90 + 10) | 0), w / 2, h - 34);
  speckle(g, w, h, r, 1500, ["#5a4024", "#d0ad7c"], 1, 2, 0.1, 0.3);
}

function drawBarrel(g, w, h, r) {
  g.fillStyle = "#d4d4d4";
  g.fillRect(0, 0, w, h);
  for (const y of [0.08, 0.36, 0.64, 0.92]) {
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, y * h - 4, w, 8);
    g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(0, y * h - 6, w, 2);
  }
  blotches(g, w, h, r, 14, "120,70,35", 6, 30, 0.45);
  speckle(g, w, h, r, 900, ["#7a5030", "#333"], 1, 3, 0.2, 0.5);
}

function drawWindowPane(g, w, h, r) {
  g.fillStyle = "#e6efff";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 8, "140,150,160", 5, 25, 0.4);
  g.fillStyle = "#24282d";
  for (let i = 0; i <= 4; i++) g.fillRect((i * (w - 4)) / 4, 0, 4, h);
  for (let i = 0; i <= 3; i++) g.fillRect(0, (i * (h - 4)) / 3, w, 4);
}

function drawShaft(g, w, h) {
  const v = g.createLinearGradient(0, 0, 0, h);
  v.addColorStop(0, "rgba(255,255,255,0.9)");
  v.addColorStop(0.6, "rgba(255,255,255,0.35)");
  v.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}

function buildWarehouse(k) {
  const r = k.r;
  k.floor(30, 30, k.mat({ map: k.tex("concrete-stained", 1024, 1024, drawStainedConcrete, { repeat: [3, 3] }), color: 0xb8b8b4, roughness: 0.8 }));
  const lines = k.floor(7.4, 7.4, k.mat({
    map: k.tex("safety-lines", 512, 512, drawSafetyLines, { clamp: true }), transparent: true, depthWrite: false,
    roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }), 0.003);
  lines.renderOrder = 1;

  // Corrugated walls at +-15 m and a dark ceiling at 10 m.
  const wallMat = k.mat({ map: k.tex("corrugated", 256, 256, drawCorrugated, { repeat: [10, 1] }), metalness: 0.4, roughness: 0.6 });
  const wallGeo = new THREE.PlaneGeometry(30, 10);
  [[0, -15, 0], [0, 15, Math.PI], [-15, 0, Math.PI / 2], [15, 0, -Math.PI / 2]].forEach(([x, z, ry]) => {
    k.mesh(wallGeo, wallMat, x, 5, z).rotation.y = ry;
  });
  const ceil = k.mesh(new THREE.PlaneGeometry(30, 30), k.mat({ color: 0x1d1f23, roughness: 0.9 }), 0, 10, 0);
  ceil.rotation.x = Math.PI / 2;

  // Steel columns (>= 10 m out) and roof trusses.
  const steel = k.mat({ color: 0x3d4f5e, metalness: 0.7, roughness: 0.45 });
  const cols = [];
  for (const x of [-10, 0, 10]) for (const z of [-10, 0, 10]) if (x || z) cols.push({ x, y: 5, z });
  k.instanced(new THREE.BoxGeometry(0.4, 10, 0.4), steel, cols);
  k.instanced(new THREE.BoxGeometry(30, 0.35, 0.25), steel, [-10, -5, 0, 5, 10].map((z) => ({ x: 0, y: 9.6, z })));

  // Crate stacks and barrel clusters along the walls.
  const crates = [], barrels = [];
  const wallSpot = (along, inset) => { // random wall, position along it, distance from centre
    const side = (r() * 4) | 0, a = (side * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
    return { x: along * ca + inset * sa, z: -along * sa + inset * ca, ry: a };
  };
  for (let i = 0; i < k.n(16, 12, 7); i++) {
    const s = 1.0 + r() * 0.4, p = wallSpot((r() - 0.5) * 22, 13.6 - r() * 0.6), levels = 1 + ((r() * 3) | 0);
    for (let l = 0; l < levels; l++) {
      crates.push({ x: p.x + (r() - 0.5) * 0.15, y: s * (l + 0.5), z: p.z + (r() - 0.5) * 0.15, ry: p.ry + (r() - 0.5) * 0.2, s,
        color: new THREE.Color().setHSL(0.08, 0.2, 0.75 + r() * 0.25) });
    }
  }
  for (let i = 0; i < k.n(8, 6, 4); i++) {
    const p = wallSpot((r() - 0.5) * 20, 12.4 - r());
    const hue = [0x2d5b8a, 0x8a2d24, 0x6b4a2a, 0x3d6b3a][(r() * 4) | 0];
    for (let b = 0; b < 3; b++) barrels.push({ x: p.x + (r() - 0.5) * 1.4, y: 0.45, z: p.z + (r() - 0.5) * 1.4, ry: r() * 6, color: hue });
  }
  k.instanced(new THREE.BoxGeometry(1, 1, 1), k.mat({ map: k.tex("crate", 256, 256, drawCrate), roughness: 0.85 }), crates, { receive: true });
  k.instanced(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16), k.mat({ map: k.tex("barrel", 128, 256, drawBarrel), metalness: 0.5, roughness: 0.55 }), barrels, { receive: true });

  // High windows (two walls) and the additive light shafts they throw.
  const sunDir = new THREE.Vector3(10, -12, 8).normalize();
  const winItems = [], shaftFrom = [];
  for (const o of [-9, -3, 3, 9]) {
    winItems.push({ x: o, y: 7.5, z: -14.95 }, { x: -14.95, y: 7.5, z: o, ry: Math.PI / 2 });
    if (Math.abs(o) === 3) shaftFrom.push(new THREE.Vector3(o, 7.5, -14.9), new THREE.Vector3(-14.9, 7.5, o));
  }
  k.instanced(new THREE.PlaneGeometry(3, 2), new THREE.MeshBasicMaterial({ map: k.tex("window-pane", 128, 96, drawWindowPane), color: 0xdde8ff }), winItems);
  const shaftMat = new THREE.MeshBasicMaterial({
    map: k.tex("shaft", 64, 256, drawShaft, { clamp: true }), color: 0xcfdcff, transparent: true, opacity: 0.16,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const len = 7.5 / -sunDir.y;
  const shaftGeo = new THREE.CylinderGeometry(1.1, 1.7, len, 4, 1, true).rotateY(Math.PI / 4);
  const back = sunDir.clone().negate(), q = new THREE.Quaternion().setFromUnitVectors(UP, back);
  for (const w of shaftFrom.slice(0, k.low ? 2 : 4)) {
    const m = k.mesh(shaftGeo, shaftMat, ...w.clone().addScaledVector(sunDir, len / 2).toArray());
    m.quaternion.copy(q);
    m.renderOrder = 2;
  }

  // Industrial pendant lamps swinging gently from the ceiling.
  const shadeMat = k.mat({ color: 0x2f4a3a, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
  const bulbMat = k.mat({ color: 0x222222, emissive: 0xfff1d6, emissiveIntensity: 5 });
  const cordGeo = new THREE.CylinderGeometry(0.01, 0.01, 3.9, 4).translate(0, -1.95, 0);
  const shadeGeo = new THREE.CylinderGeometry(0.1, 0.5, 0.35, 16, 1, true);
  const bulbGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const pivots = [];
  [[-2.6, -2.6], [2.6, 2.6], [2.6, -2.6], [-2.6, 2.6]].forEach(([x, z], i) => {
    const p = new THREE.Group();
    p.position.set(x, 9.5, z);
    k.group.add(p);
    k.mesh(cordGeo, shadeMat, 0, 0, 0, { parent: p });
    k.mesh(shadeGeo, shadeMat, 0, -4.05, 0, { parent: p });
    k.mesh(bulbGeo, bulbMat, 0, -4.15, 0, { parent: p });
    if (!k.low && (k.high || i < 2)) {
      const spot = new THREE.SpotLight(0xfff1d6, 40, 16, 0.75, 0.6, 1.5);
      spot.position.set(0, -4.1, 0);
      spot.target.position.set(0, -10, 0);
      p.add(spot, spot.target);
    }
    pivots.push({ p, ph: r() * 6 });
  });
  k.updaters.push((dt, t) => {
    for (const { p, ph } of pivots) {
      p.rotation.z = Math.sin(t * 0.8 + ph) * 0.035;
      p.rotation.x = Math.cos(t * 0.6 + ph) * 0.025;
    }
  });

  k.particles({ count: k.n(400, 250, 100), size: 0.03, area: [20, 8, 20], fall: 0.04, drift: 0.12, colors: ["#d8d4c8", "#b8b4a8"] });

  k.keyLight(0xcfe0ff, 2.0, (sunDir.clone().multiplyScalar(-20)).toArray());
  k.hemi(0x8090a0, 0x2a2520, 0.5);
  return { background: new THREE.Color(0x15171b), fog: new THREE.Fog(0x1c1f24, 12, 48), ambience: "hum" };
}

// ---------------------------------------------------------------------------
// 6. Beach at sunset
// ---------------------------------------------------------------------------

function drawSand(g, w, h, r) {
  g.fillStyle = "#d6bd94";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 30, "170,140,100", 20, 90, 0.3);
  blotches(g, w, h, r, 20, "240,225,195", 20, 80, 0.25);
  g.strokeStyle = "rgba(120,95,60,0.08)"; // wind ripples
  g.lineWidth = 3;
  for (let y = 0; y < h; y += 9) {
    g.beginPath();
    for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.03 + y * 0.2) * 3);
    g.stroke();
  }
  speckle(g, w, h, r, 16000, ["#b89a70", "#efdcb8", "#8f7650", "#fff4e0"], 1, 2, 0.2, 0.6);
}

function drawFoam(g, w, h, r) {
  g.clearRect(0, 0, w, h);
  const wet = g.createLinearGradient(0, h * 0.45, 0, h);
  wet.addColorStop(0, "rgba(90,70,45,0.55)");
  wet.addColorStop(1, "rgba(90,70,45,0)");
  g.fillStyle = wet;
  g.fillRect(0, h * 0.45, w, h * 0.55);
  for (let i = 0; i < 260; i++) { // foam lace near the waterline
    const x = r() * w, y = h * (0.25 + r() * 0.25), rad = 3 + r() * 10;
    g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
    g.beginPath(); g.ellipse(x, y, rad * 2, rad * 0.6, 0, 0, Math.PI * 2); g.fill();
  }
}

/** One palm frond: a drooping, tapered strip along +X with a slight V section. */
function frondGeometry() {
  const N = 8, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = 0.35 * Math.sin(t * Math.PI * 0.9) - 0.55 * t * t;
    const w = 0.03 + 0.16 * Math.pow(Math.sin(Math.PI * t), 0.7);
    pos.push(t, y - w * 0.25, -w, t, y, 0, t, y - w * 0.25, w);
    if (i < N) {
      const a = i * 3, b = a + 3;
      idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildBeach(k) {
  const r = k.r;
  const background = k.sky("sky-sunset", [
    [0, "#1b1f4a"], [0.28, "#5a3f7a"], [0.42, "#c4607a"], [0.48, "#ff9a55"], [0.5, "#ffd08a"], [0.52, "#e7a07a"], [1, "#3a2a3a"],
  ]);
  // Sand from the waterline (z = -13) back towards the dunes.
  const sand = k.mesh(new THREE.PlaneGeometry(260, 100).rotateX(-Math.PI / 2).translate(0, 0, 37),
    k.mat({ map: k.tex("sand", 512, 512, drawSand, { repeat: [80, 30] }), roughness: 0.95 }), 0, 0, 0, { receive: true });
  sand.name = "sand";

  // Sea with vertex waves damped towards the shore.
  const segs = k.n([140, 70], [100, 50], [60, 30]);
  const seaGeo = new THREE.PlaneGeometry(260, 140, segs[0], segs[1]).rotateX(-Math.PI / 2).translate(0, -0.06, -82.5);
  const seaPos = seaGeo.attributes.position;
  seaPos.setUsage(THREE.DynamicDrawUsage);
  const bx = Float32Array.from({ length: seaPos.count }, (_, i) => seaPos.getX(i));
  const bz = Float32Array.from({ length: seaPos.count }, (_, i) => seaPos.getZ(i));
  k.mesh(seaGeo, k.mat({ color: 0x1d4a5c, roughness: 0.18, metalness: 0.1 }));
  const foamTex = k.tex("foam", 512, 128, drawFoam, { repeat: [40, 1] });
  const foam = k.mesh(new THREE.PlaneGeometry(260, 3).rotateX(-Math.PI / 2),
    k.mat({ map: foamTex, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }), 0, 0.01, -12.9);
  foam.renderOrder = 1;
  k.updaters.push((dt, t) => {
    for (let i = 0; i < seaPos.count; i++) {
      const x = bx[i], z = bz[i], damp = Math.min(1, Math.max(0, (-z - 13) / 12));
      seaPos.setY(i, -0.06 + damp * (0.12 * Math.sin(x * 0.35 + t * 1.1) + 0.08 * Math.sin(z * 0.6 - t * 1.7 + x * 0.1) + 0.04 * Math.sin((x + z) * 1.3 + t * 2.3)));
    }
    seaPos.needsUpdate = true;
    seaGeo.computeVertexNormals();
    foam.position.z = -12.9 + Math.sin(t * 0.6) * 0.35;
    foamTex.offset.x = t * 0.01;
  });

  // Palm trees: curved trunks from short segments, fronds instanced.
  const segItems = [], frondItems = [];
  const nPalms = k.n(14, 10, 6), SEG = 8;
  for (let i = 0; i < nPalms; i++) {
    let a, d;
    do { a = r() * Math.PI * 2; d = 10 + r() * 16; } while (Math.sin(a) * d < -11); // stay on the beach
    const x = Math.cos(a) * d, z = Math.sin(a) * d, H = 5 + r() * 3.5, yaw = r() * Math.PI * 2, lean = 0.8 + r() * 1.6;
    const pt = (t) => new THREE.Vector3(x + Math.cos(yaw) * lean * t * t, H * t, z + Math.sin(yaw) * lean * t * t);
    const barkCol = new THREE.Color().setHSL(0.08, 0.25, 0.28 + r() * 0.08);
    for (let j = 0; j < SEG; j++) {
      const p0 = pt(j / SEG), p1 = pt((j + 1) / SEG), dir = p1.clone().sub(p0), rad = 0.2 - (0.07 * j) / SEG;
      segItems.push({ x: p0.x, y: p0.y, z: p0.z, q: new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()), sx: rad, sy: dir.length() * 1.05, sz: rad, color: barkCol });
    }
    const top = pt(1);
    for (let f = 0; f < 9; f++) {
      frondItems.push({ x: top.x, y: top.y, z: top.z, ry: (f / 9) * Math.PI * 2 + r() * 0.4, rz: (r() - 0.5) * 0.4, s: 2.2 + r() * 0.8,
        color: new THREE.Color().setHSL(0.22 + r() * 0.06, 0.45, 0.18 + r() * 0.1) });
    }
  }
  k.instanced(new THREE.CylinderGeometry(0.85, 1, 1, 7).translate(0, 0.5, 0), k.mat({ roughness: 0.95 }), segItems);
  k.instanced(frondGeometry(), k.mat({ roughness: 0.8, side: THREE.DoubleSide }), frondItems);

  // A few rocks at the waterline and dunes.
  const rocks = [];
  for (let i = 0; i < k.n(12, 9, 5); i++) {
    const x = (r() - 0.5) * 50, z = -12 - r() * 4, s = 0.5 + r() * 1.3;
    if (Math.abs(x) < 9) continue;
    rocks.push({ x, y: 0, z, s, ry: r() * 6, color: new THREE.Color().setHSL(0.07, 0.1, 0.22 + r() * 0.1) });
  }
  if (rocks.length) k.instanced(rockGeometry(), k.mat({ roughness: 0.7, flatShading: true }), rocks);

  // Tiki torches ~10 m out, flames flicker.
  const bamboo = k.mat({ color: 0x8a6a3a, roughness: 0.8 });
  const flameMat = k.mat({ color: 0x000000, emissive: 0xff8a2a, emissiveIntensity: 3 });
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.045, 1.7, 8), cupGeo = new THREE.CylinderGeometry(0.09, 0.06, 0.18, 10);
  const flameGeo = new THREE.ConeGeometry(0.08, 0.32, 8).translate(0, 0.16, 0);
  const torches = [[7, 7], [-7, 7], [7.2, -6.8], [-7.2, -6.8]].map(([x, z]) => {
    k.mesh(poleGeo, bamboo, x, 0.85, z);
    k.mesh(cupGeo, bamboo, x, 1.75, z);
    return { flame: k.mesh(flameGeo, flameMat, x, 1.83, z), light: k.point(0xff8a3a, 6, 9, x, 2.1, z), ph: r() * 10 };
  });
  k.updaters.push((dt, t) => {
    for (const { flame, light, ph } of torches) {
      const f = 1 + 0.15 * Math.sin(t * 13 + ph) + 0.08 * Math.sin(t * 23 + ph * 2);
      flame.scale.set(1, f, 1);
      if (light) light.intensity = 6 * f;
    }
  });

  // Low sun over the sea; it is also the shadow light.
  const sunPos = new THREE.Vector3(-30, 16, -85);
  glowSprite(k, 0xff9a50, 60, sunPos.x, sunPos.y, sunPos.z, 0.8);
  glowSprite(k, 0xffe2a8, 12, sunPos.x, sunPos.y, sunPos.z + 1, 1);
  k.keyLight(0xffb070, 3.0, sunPos.clone().normalize().multiplyScalar(25).toArray());
  k.hemi(0xffb38a, 0x6b5640, 0.6);
  return { background, fog: new THREE.Fog(0xe2a07a, 35, 180), ambience: "waves" };
}

// ---------------------------------------------------------------------------
// Public builder
// ---------------------------------------------------------------------------

const BUILDERS = { ring: buildRing, rooftop: buildRooftop, dojo: buildDojo, forest: buildForest, warehouse: buildWarehouse, beach: buildBeach };

/**
 * Build an arena. Add `group` to the scene, set scene.background / scene.fog,
 * call update(dt, time) every frame and dispose() when leaving.
 */
export function buildArena(id, quality = "medium") {
  const key = BUILDERS[id] ? id : "ring";
  const k = new Kit(key, quality);
  const env = BUILDERS[key](k);
  return {
    group: k.group,
    background: env.background,
    fog: env.fog,
    ambience: env.ambience,
    update(dt, time) {
      for (const f of k.updaters) f(dt, time);
    },
    dispose() {
      k.dispose();
    },
  };
}
