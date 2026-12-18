// The 3D fight: renderer, arena, both fighters, a camera that keeps both in view, sparks and dust.
// Server snapshots arrive ~30 times a second; we draw a moment (about 3 ticks) behind the newest one and
// blend between the two snapshots around that moment, so movement stays smooth on a shaky connection.
import * as THREE from "three";
import { buildArena } from "./arenas.js";
import { createFighter } from "./fighter3d.js";
import { TICK } from "../../lib/fightData.js";
import { sound } from "../../lib/sound.js";

const DELAY = 3;                 // ticks we draw behind the newest snapshot
const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function unpack(a) {
  return { x: a[0], z: a[1], y: a[2], yaw: a[3], act: a[4], at: a[5], state: a[6], hp: a[7], stamina: a[8], guard: a[9], dodge: a[10], speed: a[11], combo: a[12], parts: a[13], timer: a[14] };
}

export function createFightScene(canvas, { arena = "ring", quality = "high", picks, me = "red", onEvent }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === "high" ? 2 : quality === "medium" ? 1.5 : 1));
  renderer.shadowMap.enabled = quality !== "low";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const world = buildArena(arena, quality);
  scene.add(world.group);
  scene.background = world.background || new THREE.Color("#101318");
  scene.fog = world.fog || null;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 2.2, 6);

  const fighters = {};
  for (const c of ["red", "yellow"]) {
    fighters[c] = createFighter(picks?.[c] || { fighter: c === "red" ? "kai" : "brock", weapon: "none" }, quality);
    scene.add(fighters[c].root);
  }

  // sparks and dust: one small particle pool
  const MAX = 160;
  const pGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  pGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.06, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  const parts = [];                // {p: Vector3, v: Vector3, life, max, c: Color, g}
  const burst = (at, color, n, speed, gravity = -6, life = 0.35) => {
    for (let i = 0; i < n && parts.length < MAX; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      parts.push({ p: at.clone(), v, life: life * (0.6 + Math.random() * 0.6), max: life, c: new THREE.Color(color), g: gravity });
    }
  };

  // ---------------------------------------------------------------- snapshots
  const snaps = [];                // newest last, each {t, f: {red, yellow}}
  let clock = null;                // {t, at}: server tick t was received at performance time `at`
  let latest = null;
  function push(m) {
    const s = { t: m.t, ph: m.ph, f: { red: unpack(m.f.red), yellow: unpack(m.f.yellow) } };
    if (latest && s.t <= latest.t) return;
    latest = s;
    snaps.push(s);
    if (snaps.length > 40) snaps.shift();
    const now = performance.now();
    // track the server clock smoothly: jump if far off, otherwise drift gently
    const expect = clock ? clock.t + ((now - clock.at) / 1000) * TICK : s.t;
    if (!clock || Math.abs(expect - s.t) > 6) clock = { t: s.t, at: now };
    else clock = { t: lerpNum(expect, s.t, 0.08), at: now };
    for (const e of m.ev || []) event(e);
  }
  const lerpNum = (a, b, t) => a + (b - a) * t;

  function sample(rt) {
    if (!snaps.length) return null;
    let a = snaps[0], b = snaps[snaps.length - 1];
    if (rt <= a.t) return a.f;
    if (rt >= b.t) return b.f;
    for (let i = snaps.length - 1; i > 0; i--) {
      if (snaps[i - 1].t <= rt) { a = snaps[i - 1]; b = snaps[i]; break; }
    }
    const k = (rt - a.t) / ((b.t - a.t) || 1);
    const out = {};
    for (const c of ["red", "yellow"]) {
      const A = a.f[c], B = b.f[c];
      out[c] = {
        ...A, x: lerpNum(A.x, B.x, k), z: lerpNum(A.z, B.z, k), y: lerpNum(A.y, B.y, k), yaw: angleLerp(A.yaw, B.yaw, k),
        at: A.act && A.act === B.act ? lerpNum(A.at, B.at, k) : A.at + k,
        vx: (B.x - A.x) / ((b.t - a.t) / TICK || 1), vz: (B.z - A.z) / ((b.t - a.t) / TICK || 1),
      };
      if (B.act !== A.act && k > 0.5) Object.assign(out[c], { act: B.act, at: B.at - (1 - k), state: B.state, guard: B.guard });
    }
    return out;
  }

  // ---------------------------------------------------------------- events
  let shake = 0;
  const dodgeSide = { red: 0, yellow: 0 };
  let slowmo = 0;
  const playLater = (fn, ms = (DELAY / TICK) * 1000) => setTimeout(fn, ms);
  function event(e) {
    const t = performance.now() / 1000 + DELAY / TICK;
    if (e.k === "hit") {
      const target = fighters[e.c];
      const big = e.dmg >= 12 || e.down;
      playLater(() => {
        target.hit(e.part, performance.now() / 1000, Math.random() < 0.5 ? 1 : -1);
        const at = target.partPos(e.part);
        burst(at, e.counter ? "#ffd166" : "#fff3d6", big ? 26 : 14, big ? 3.6 : 2.4);
        burst(at, "#ff9f6b", big ? 10 : 4, 1.6);
        shake = Math.max(shake, big ? 0.16 : 0.06);
        if (e.down) slowmo = 0.35;
        sound.fight.hit(Math.min(1, e.dmg / 18), e.part === "head", e.mv === "weapon");
        if (big) sound.fight.cheer(e.down);
      });
    } else if (e.k === "block") {
      playLater(() => {
        const at = fighters[e.c].partPos("larm");
        burst(at, "#cfe3ff", 8, 1.8);
        sound.fight.block(picks?.[e.c]?.weapon === "shield");
        if (e.broke) { shake = 0.1; sound.fight.hit(0.6); }
      });
    } else if (e.k === "parry") {
      playLater(() => { burst(fighters[e.c].partPos("rarm"), "#9fe7ff", 18, 3); sound.fight.parry(); });
    } else if (e.k === "swing") {
      playLater(() => sound.fight.swing(["heavy", "haymaker", "spin", "round", "sweep"].includes(e.mv), e.mv === "weapon"), 20);
    } else if (e.k === "miss") {
      playLater(() => sound.fight.miss());
    } else if (e.k === "land") {
      playLater(() => { sound.fight.land(); const f = fighters[e.c].root.position; burst(new THREE.Vector3(f.x, 0.05, f.z), "#b9aa94", 8, 1.0, -2, 0.5); });
    } else if (e.k === "dodge") {
      dodgeSide[e.c] = e.side;
      playLater(() => sound.fight.miss());
    } else if (e.k === "jump") {
      playLater(() => sound.fight.jump());
    } else if (e.k === "getup") {
      // nothing to draw: the body animates up by itself
    } else if (e.k === "tired") {
      if (e.c === me) sound.fight.tired();
    } else if (e.k === "round" || e.k === "fight") {
      sound.fight.bell(e.k === "fight" ? 1 : 3);
      if (e.k === "round") sound.fight.cheer(true);
    }
    onEvent?.(e, t);
    if (e.k === "hit" && e.down) playLater(() => sound.fight.fall(), 420);
  }

  // ---------------------------------------------------------------- camera
  const cam = { pos: new THREE.Vector3(0, 2.4, 7), look: new THREE.Vector3(0, 1, 0), side: 1, orbit: 0, zoom: 1 };
  function placeCamera(f, dt) {
    const a = f.red, b = f.yellow;
    const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    let dx = b.x - a.x, dz = b.z - a.z;
    const sep = Math.hypot(dx, dz) || 1;
    dx /= sep; dz /= sep;
    // camera looks across the line between the fighters; "me" stays on the left of the screen
    const flip = me === "yellow" ? -1 : 1;
    let px = -dz * flip, pz = dx * flip;
    const ang = cam.orbit;
    const rx = px * Math.cos(ang) - pz * Math.sin(ang);
    const rz = px * Math.sin(ang) + pz * Math.cos(ang);
    px = rx; pz = rz;
    const dist = Math.min(8.5, Math.max(3.3, 2.3 + sep * 1.05)) * cam.zoom;
    const want = new THREE.Vector3(mid.x + px * dist, 1.35 + dist * 0.16, mid.z + pz * dist);
    const k = 1 - Math.exp(-dt * 3.2);
    cam.pos.lerp(want, k);
    cam.look.lerp(new THREE.Vector3(mid.x, 1.05 + Math.min(a.y, b.y) * 0.5, mid.z), 1 - Math.exp(-dt * 5));
    camera.position.copy(cam.pos);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 0.7);
    }
    camera.lookAt(cam.look);
  }

  // ---------------------------------------------------------------- loop
  let raf = 0;
  let last = performance.now();
  let steps = { red: 0, yellow: 0 };
  let frames = 0, fpsT = last, fps = 60;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (slowmo > 0) { slowmo -= dt; dt *= 0.45; }
    const time = now / 1000;
    const rt = clock ? clock.t + ((now - clock.at) / 1000) * TICK - DELAY : 0;
    const f = sample(rt);
    if (f) {
      for (const c of ["red", "yellow"]) {
        const fi = f[c];
        fi.dodgeSide = dodgeSide[c];
        fighters[c].update(fi, dt, time);
        // footsteps from the walk cycle
        if (fi.speed > 0.3 && fi.y < 0.02) {
          steps[c] += (fi.speed * dt) / 0.55;
          if (steps[c] >= 1) { steps[c] = 0; sound.fight.step(Math.min(1, fi.speed / 2.5)); }
        }
      }
      placeCamera(f, dt);
    }
    // particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt;
      if (q.life <= 0) { parts.splice(i, 1); continue; }
      q.v.y += q.g * dt;
      q.p.addScaledVector(q.v, dt);
    }
    for (let i = 0; i < MAX; i++) {
      const q = parts[i];
      if (q) {
        pos.set([q.p.x, q.p.y, q.p.z], i * 3);
        const k = q.life / q.max;
        col.set([q.c.r * k, q.c.g * k, q.c.b * k], i * 3);
      } else pos.set([0, -99, 0], i * 3);
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
    world.update?.(dt, time);
    renderer.render(scene, camera);
    frames++;
    if (now - fpsT > 1000) { fps = frames; frames = 0; fpsT = now; }
  }
  raf = requestAnimationFrame(frame);

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 58 : 42;              // phones held upright see a little wider
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  sound.fight.crowd(true, world.ambience || "crowd");

  const api = {
    push,
    debug: () => ({ cam: camera.position.toArray().map((v) => +v.toFixed(2)), look: cam.look.toArray().map((v) => +v.toFixed(2)), snaps: snaps.length, clock,
      red: fighters.red.root.position.toArray().map((v) => +v.toFixed(2)), yellow: fighters.yellow.root.position.toArray().map((v) => +v.toFixed(2)) }),
    zoom(z) { cam.zoom = Math.max(0.6, Math.min(1.6, z)); },
    orbit(delta) { cam.orbit = Math.max(-1.1, Math.min(1.1, cam.orbit + delta)); },
    resetOrbit() { cam.orbit = 0; },
    get fps() { return fps; },
    wear(color, partsHp) { fighters[color]?.wear(partsHp); },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      sound.fight.crowd(false);
      Object.values(fighters).forEach((x) => x.dispose());
      world.dispose?.();
      pGeo.dispose(); pMat.dispose();
      renderer.dispose();
    },
  };
  if (import.meta.env.DEV) window.__fight = api;
  return api;
}

/** A lone fighter turning slowly, for the select screen. */
export function createPreview(canvas, pick) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#dfe8ff", "#3a2c22", 1.1));
  const key = new THREE.DirectionalLight("#fff1dd", 2.2);
  key.position.set(2, 4, 3);
  scene.add(key);
  const rim = new THREE.DirectionalLight("#7fb4ff", 1.4);
  rim.position.set(-3, 2, -3);
  scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 1.25, 4.6);
  camera.lookAt(0, 0.95, 0);
  let fighter = null;
  let spin = 0.5;
  let drag = null;
  const set = (p) => {
    if (fighter) { scene.remove(fighter.root); fighter.dispose(); }
    fighter = createFighter(p, "high");
    scene.add(fighter.root);
  };
  set(pick);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.75, 40), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.25 }));
  disc.rotation.x = -Math.PI / 2;
  scene.add(disc);
  let raf = 0, last = performance.now();
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!drag) spin += dt * 0.6;
    fighter.update({ x: 0, z: 0, y: 0, yaw: Math.PI / 2 - spin, act: null, at: 0, state: "stand", guard: 0, dodge: 0, speed: 0, vx: 0, vz: 0 }, dt, now / 1000);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  const resize = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const down = (e) => { drag = e.clientX; };
  const move = (e) => { if (drag !== null) { spin += (e.clientX - drag) * 0.012; drag = e.clientX; } };
  const up = () => { drag = null; };
  canvas.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  return {
    set,
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      fighter?.dispose(); disc.geometry.dispose(); disc.material.dispose(); renderer.dispose();
    },
  };
}
