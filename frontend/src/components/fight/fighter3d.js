// A fighter: a jointed body built from simple shapes, posed every frame from what the server says it is doing.
// Joints follow a real skeleton (hips, spine, chest, neck, shoulders, elbows, hips, knees, ankles) so that
// attacks, guards, steps and falls bend the body the way a person would. Feet are planted by tying the
// walk cycle to the distance actually travelled, so they don't slide.
import * as THREE from "three";
import { FIGHTERS, MOVES, WEAPON_FRAMES, TICK } from "../../lib/fightData.js";

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ poses
// A pose is a flat object of joint angles (radians) and a few offsets. Missing keys mean 0.
// Limbs hang along -Y: rotating a hip or shoulder by a negative x swings the limb forward,
// a positive knee bends the shin back, a negative elbow folds the forearm forward and up.
const KEYS = ["drop", "lean", "twist", "chestTwist", "side", "neck", "neckZ", "rootTurn", "step",
  "lShX", "lShY", "lShZ", "lEl", "rShX", "rShY", "rShZ", "rEl", "lHipX", "lHipZ", "lKnee", "rHipX", "rHipZ", "rKnee", "lFoot", "rFoot", "lift"];
const pose = (p) => p;

const STANCE = pose({ drop: 0.06, lean: 0.12, twist: 0.35, chestTwist: -0.1, neck: -0.12,
  lShX: -0.95, lShZ: -0.28, lEl: -2.05, rShX: -0.7, rShZ: 0.3, rEl: -2.3,
  lHipX: -0.32, lHipZ: 0.08, lKnee: 0.32, rHipX: 0.26, rHipZ: -0.08, rKnee: 0.3, lFoot: 0.0, rFoot: -0.1 });

const GUARD_HIGH = pose({ lShX: -1.25, lShZ: -0.55, lEl: -2.45, rShX: -1.2, rShZ: 0.55, rEl: -2.45, neck: 0.18, lean: 0.2 });
const GUARD_LOW = pose({ drop: 0.42, lShX: -0.85, lShZ: -0.45, lEl: -1.7, rShX: -0.85, rShZ: 0.45, rEl: -1.7, lean: 0.35,
  lHipX: -1.0, lKnee: 1.6, rHipX: -0.5, rKnee: 1.5, neck: 0.1 });
const CROUCH = pose({ drop: 0.42, lean: 0.3, lHipX: -1.05, lKnee: 1.65, rHipX: -0.45, rKnee: 1.55, lFoot: -0.5, rFoot: -0.6 });

// Attacks: [wind-up pose, strike pose]; both are added on top of the stance.
const ATTACKS = {
  jab: [{ lShX: 0.25, lEl: 0.3, chestTwist: 0.1 }, { lShX: -0.65, lShZ: 0.25, lEl: 1.95, chestTwist: -0.35, twist: -0.1, step: 0.08 }],
  cross: [{ rShX: 0.3, chestTwist: 0.15 }, { rShX: -0.9, rShZ: -0.35, rEl: 2.2, chestTwist: 0.75, twist: 0.35, rHipX: 0.15, rFoot: 0.3, step: 0.1 }],
  hook: [{ lShX: 0.2, lShZ: 0.3, chestTwist: 0.3 }, { lShX: -0.35, lShZ: 1.2, lShY: 0.0, lEl: 0.6, chestTwist: -0.95, twist: -0.25 }],
  upper: [{ drop: 0.16, rShX: 0.55, rEl: 0.6, lean: 0.15 }, { drop: -0.06, rShX: -1.45, rShZ: -0.2, rEl: 0.95, chestTwist: 0.6, lean: -0.15, neck: -0.15 }],
  body: [{ drop: 0.12, rShX: 0.3 }, { drop: 0.2, lean: 0.25, rShX: -0.5, rShZ: -0.3, rEl: 1.85, chestTwist: 0.55, twist: 0.2 }],
  heavy: [{ rShX: 0.85, rShZ: 0.4, chestTwist: 0.75, twist: 0.3, lean: -0.05 }, { rShX: -0.95, rShZ: -0.4, rEl: 2.25, chestTwist: -0.95, twist: -0.4, step: 0.22, lean: 0.25 }],
  front: [{ rHipX: -1.6, rKnee: 1.9, lean: -0.15 }, { rHipX: -1.75, rKnee: 0.05, rFoot: 0.6, lean: -0.3, step: 0.05 }],
  round: [{ rHipX: -1.1, rHipZ: -0.9, rKnee: 1.9, twist: -0.8, side: 0.15 }, { rHipX: -1.35, rHipZ: -1.15, rKnee: 0.1, twist: -1.35, chestTwist: 0.3, side: 0.45, lFoot: 0.0 }],
  low: [{ rHipX: -0.5, rHipZ: -0.25, rKnee: 0.9, twist: -0.3 }, { rHipX: -0.75, rHipZ: -0.65, rKnee: 0.15, twist: -0.75, side: 0.2, drop: 0.04 }],
  sweep: [{ drop: 0.5, lHipX: -0.8, lKnee: 1.9, rHipX: -0.4, rKnee: 1.2, lean: 0.4, rootTurn: -0.8 }, { drop: 0.62, lHipX: -1.1, lKnee: 2.1, rHipX: -1.3, rHipZ: -1.3, rKnee: 0.1, lean: 0.5, rootTurn: -2.6 }],
  jumpkick: [{ lHipX: -1.5, lKnee: 2.2, rHipX: -1.2, rKnee: 1.8 }, { lHipX: -1.6, lKnee: 2.3, rHipX: -1.85, rKnee: 0.0, rFoot: 0.6, lean: -0.35 }],
  spin: [{ rootTurn: 1.4, rHipX: -0.5, rKnee: 1.2 }, { rootTurn: 6.28, rHipX: -1.2, rHipZ: -1.4, rKnee: 0.05, side: 0.5, chestTwist: 0.3 }],
  haymaker: [{ rShX: 0.9, rShZ: 0.9, chestTwist: 0.95, twist: 0.35, lean: -0.1 }, { rShX: -0.7, rShZ: 0.7, rEl: 1.0, chestTwist: -1.2, twist: -0.5, step: 0.25, lean: 0.3 }],
  rush: [{ lean: 0.2, chestTwist: 0.6, lShX: 0.3 }, { lean: 0.55, chestTwist: 1.0, twist: 0.5, lShX: -0.3, rShX: 0.2, step: 0.15, drop: 0.12 }],
  palm: [{ rShX: 0.4, rEl: 0.4, chestTwist: 0.4, drop: 0.1 }, { rShX: -0.95, rShZ: -0.3, rEl: 2.25, chestTwist: 0.85, twist: 0.4, step: 0.2, drop: 0.14, lean: 0.15 }],
};
const WEAPON_ATTACKS = {
  none: ATTACKS.hook,
  gloves: ATTACKS.cross,
  stick: [{ rShX: -2.0, rShZ: 0.6, rEl: 0.2, chestTwist: 0.7 }, { rShX: -0.25, rShZ: -0.6, rEl: 1.9, chestTwist: -0.8, twist: -0.3, step: 0.1 }],
  sword: [{ rShX: -2.3, rShZ: 0.9, rEl: 0.6, chestTwist: 0.8, lean: -0.1 }, { rShX: -0.15, rShZ: -0.7, rEl: 2.0, chestTwist: -0.9, twist: -0.35, step: 0.15, lean: 0.25 }],
  staff: [{ rShX: 0.3, lShX: 0.3, chestTwist: 0.5, twist: 0.2 }, { rShX: -0.75, rEl: 2.1, lShX: -0.65, lEl: 1.8, chestTwist: -0.2, step: 0.3, lean: 0.2 }],
  shield: [{ lShX: 0.25, lEl: 0.3, chestTwist: 0.35 }, { lShX: -0.45, lEl: 1.5, chestTwist: -0.55, step: 0.25, lean: 0.15 }],
};

function addPose(out, p, k = 1) {
  for (const key in p) out[key] = (out[key] || 0) + p[key] * k;
  return out;
}
function blend(a, b, t) {
  const out = {};
  for (const k of KEYS) out[k] = lerp(a[k] || 0, b[k] || 0, t);
  return out;
}

// ------------------------------------------------------------------ the body
function mat(color, rough = 0.7, metal = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

/** Build a fighter. `pick` is {fighter, weapon, look}; `quality` picks the mesh detail. */
export function createFighter(pick, quality = "high") {
  const def = FIGHTERS[pick.fighter] || FIGHTERS.kai;
  const look = { ...def.look, ...(pick.look || {}) };
  const s = def.body.height / 1.8;
  const w = def.body.width;
  const seg = quality === "low" ? 6 : quality === "medium" ? 10 : 14;
  const disposables = [];
  const M = (...a) => { const m = mat(...a); disposables.push(m); return m; };
  const skin = M(def.body.skin, 0.62);
  const mats = {
    head: M(def.body.skin, 0.62), chest: def.topless ? M(def.body.skin, 0.6) : M(look.top, 0.85),
    stomach: def.topless ? M(def.body.skin, 0.6) : M(look.top, 0.85),
    larm: def.topless || def.body.hairStyle === "ponytail" ? M(def.body.skin, 0.62) : M(look.top, 0.85),
    rarm: def.topless || def.body.hairStyle === "ponytail" ? M(def.body.skin, 0.62) : M(look.top, 0.85),
    lleg: M(look.bottom, 0.8), rleg: M(look.bottom, 0.8),
  };
  if (def.body.hairStyle === "ponytail") { mats.larm = M(look.top, 0.85); mats.rarm = M(look.top, 0.85); }
  const shin = def.topless ? skin : null;           // fighters in shorts show their shins
  const glove = M(look.gloves, pick.weapon === "gloves" || pick.fighter === "brock" ? 0.45 : 0.7);
  const shoe = M(look.shoes, 0.6);
  const hairM = M(def.body.hair, 0.9);
  const geos = [];
  const G = (g) => { geos.push(g); return g; };
  const cap = (r, len) => G(new THREE.CapsuleGeometry(r, len, 4, seg));
  const mesh = (geo, m, parent, y = 0, x = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = quality !== "low";
    parent.add(o);
    return o;
  };
  const joint = (parent, x, y, z = 0) => {
    const j = new THREE.Group();
    j.position.set(x, y, z);
    parent.add(j);
    return j;
  };

  const root = new THREE.Group();            // stands on the floor, turned to face the opponent
  const body = joint(root, 0, 0);            // turns for spins and falls
  const hips = joint(body, 0, 0.94 * s);
  const spine = joint(hips, 0, 0.1 * s);
  const chest = joint(spine, 0, 0.2 * s);
  const neck = joint(chest, 0, 0.27 * s);
  const head = joint(neck, 0, 0.1 * s);

  // torso: pelvis, belly, rib cage (a little wider at the shoulders)
  mesh(G(new THREE.SphereGeometry(0.15 * w * s, seg, seg)), mats.lleg, hips, 0, 0, 0).scale.set(1.15, 0.75, 0.85);
  mesh(cap(0.125 * w * s, 0.1 * s), mats.stomach, spine, 0.08 * s).scale.set(1.05, 1, 0.8);
  const ribs = mesh(cap(0.15 * w * s, 0.14 * s), mats.chest, chest, 0.11 * s);
  ribs.scale.set(1.18, 1, 0.78);
  if (def.belt) mesh(G(new THREE.TorusGeometry(0.135 * w * s, 0.018, 6, seg * 2)), M(def.belt, 0.8), spine, 0.0).rotation.x = Math.PI / 2;
  // neck and head
  mesh(cap(0.05 * s, 0.06 * s), skin, neck, 0.02 * s);
  const skull = mesh(G(new THREE.SphereGeometry(0.105 * s, seg + 2, seg + 2)), mats.head, head, 0.05 * s);
  skull.scale.set(0.92, 1.08, 1);
  mesh(G(new THREE.SphereGeometry(0.06 * s, seg, seg)), mats.head, head, -0.005 * s, 0, 0.04 * s).scale.set(1.1, 0.8, 1); // jaw
  const nose = mesh(G(new THREE.ConeGeometry(0.018 * s, 0.04 * s, 6)), mats.head, head, 0.05 * s, 0, 0.105 * s);
  nose.rotation.x = Math.PI / 2;
  const eyeM = M("#15110e", 0.3);
  for (const ex of [-0.035, 0.035]) mesh(G(new THREE.SphereGeometry(0.012 * s, 6, 6)), eyeM, head, 0.07 * s, ex * s, 0.092 * s);
  // hair
  const hs = def.body.hairStyle;
  const cap1 = mesh(G(new THREE.SphereGeometry(0.11 * s, seg + 2, seg, 0, Math.PI * 2, 0, hs === "buzz" ? 1.2 : 1.55)), hairM, head, 0.065 * s, 0, -0.005 * s);
  cap1.scale.set(0.95, hs === "messy" ? 1.15 : 1.05, 1.05);
  if (hs === "ponytail") {
    const tail = mesh(cap(0.035 * s, 0.16 * s), hairM, head, 0.04 * s, 0, -0.12 * s);
    tail.rotation.x = 0.5;
  }

  // arms
  const arm = (side) => {
    const sh = joint(chest, side * 0.2 * w * s, 0.22 * s);
    mesh(G(new THREE.SphereGeometry(0.065 * s * w, seg, seg)), side > 0 ? mats.larm : mats.rarm, sh, 0);
    mesh(cap(0.05 * s * w, 0.2 * s), side > 0 ? mats.larm : mats.rarm, sh, -0.14 * s);
    const el = joint(sh, 0, -0.29 * s);
    mesh(G(new THREE.SphereGeometry(0.046 * s * w, seg, seg)), side > 0 ? mats.larm : mats.rarm, el, 0);       // elbow
    mesh(cap(0.043 * s * w, 0.19 * s), side > 0 ? mats.larm : mats.rarm, el, -0.13 * s);
    const hand = joint(el, 0, -0.27 * s);
    const big = pick.weapon === "gloves" || pick.fighter === "brock" || pick.fighter === "kai";
    const fist = mesh(G(new THREE.SphereGeometry((big ? 0.068 : 0.05) * s, seg, seg)), big ? glove : skin, hand, 0);
    fist.scale.set(1, 1.1, 1.15);
    return { sh, el, hand };
  };
  const L = arm(1);
  const R = arm(-1);
  // legs
  const leg = (side) => {
    const hip = joint(hips, side * 0.095 * w * s, -0.03 * s);
    mesh(cap(0.075 * s * w, 0.3 * s), side > 0 ? mats.lleg : mats.rleg, hip, -0.2 * s);
    const knee = joint(hip, 0, -0.44 * s);
    mesh(G(new THREE.SphereGeometry(0.066 * s * w, seg, seg)), side > 0 ? mats.lleg : mats.rleg, knee, 0);   // kneecap joins thigh and shin
    mesh(cap(0.058 * s, 0.33 * s), shin || (side > 0 ? mats.lleg : mats.rleg), knee, -0.215 * s);
    const ankle = joint(knee, 0, -0.43 * s);
    mesh(G(new THREE.SphereGeometry(0.05 * s, seg, seg)), shin || (side > 0 ? mats.lleg : mats.rleg), ankle, 0);
    const foot = mesh(G(new THREE.CapsuleGeometry(0.048 * s, 0.17 * s, 3, seg)), shoe, ankle, -0.045 * s, 0, 0.055 * s);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.05, 1, 0.75);
    return { hip, knee, ankle };
  };
  const LL = leg(1);
  const RL = leg(-1);

  // weapons
  let weapon = null;
  const wood = M("#8a5a33", 0.75);
  if (pick.weapon === "stick") {
    weapon = mesh(G(new THREE.CylinderGeometry(0.018, 0.022, 0.9, 8)), wood, R.hand, 0);
    weapon.rotation.x = Math.PI / 2; weapon.position.z = 0.32;
  } else if (pick.weapon === "staff") {
    weapon = mesh(G(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 8)), M("#6f4a2a", 0.7), R.hand, 0);
    weapon.rotation.set(0.25, 0, Math.PI / 2);                // held across the body, both hands on it
    weapon.position.set(0.3, 0, 0.04);
  } else if (pick.weapon === "sword") {
    weapon = new THREE.Group();
    const blade = mesh(G(new THREE.BoxGeometry(0.05, 0.018, 0.82)), M("#b98d5f", 0.6), weapon, 0, 0, 0.5);
    blade.castShadow = true;
    mesh(G(new THREE.BoxGeometry(0.16, 0.03, 0.03)), M("#4a3020", 0.6), weapon, 0, 0, 0.08);
    mesh(G(new THREE.CylinderGeometry(0.017, 0.017, 0.16, 8)), M("#2b1d14", 0.8), weapon, 0, 0, 0).rotation.x = Math.PI / 2;
    R.hand.add(weapon);
  } else if (pick.weapon === "shield") {
    weapon = new THREE.Group();
    const disc = mesh(G(new THREE.CylinderGeometry(0.26, 0.26, 0.04, seg * 2)), M("#6b4b2c", 0.6), weapon, 0);
    disc.rotation.z = Math.PI / 2;
    const rim = mesh(G(new THREE.TorusGeometry(0.26, 0.018, 6, seg * 2)), M("#9a9a9e", 0.35, 0.8), weapon, 0);
    rim.rotation.y = Math.PI / 2;
    mesh(G(new THREE.SphereGeometry(0.05, 10, 8)), M("#b5b5ba", 0.3, 0.9), weapon, 0, -0.03, 0);
    weapon.position.set(0.07, 0.12, 0.02);
    L.el.add(weapon);
  }

  root.traverse((o) => { if (o.isMesh) o.userData.fighter = true; });

  // ---------------------------------------------------------------- state
  const st = {
    walk: 0, lastPos: null, hitT: -1, hitPart: "chest", hitDir: 1, flash: 0, fall: 0, blendT: 0,
    prevPose: STANCE, cur: { ...STANCE }, breathe: Math.random() * 6,
  };

  const apply = (p) => {
    hips.position.y = 0.94 * s - (p.drop || 0) * s + (p.lift || 0);
    hips.position.z = (p.step || 0) * 0.5;
    hips.rotation.set(0, p.twist || 0, (p.side || 0) * 0.35);
    spine.rotation.set((p.lean || 0) * 0.5, 0, -(p.side || 0) * 0.25);
    chest.rotation.set((p.lean || 0) * 0.5, p.chestTwist || 0, -(p.side || 0) * 0.25);
    neck.rotation.set(p.neck || 0, -(p.chestTwist || 0) * 0.6 - (p.twist || 0) * 0.6, p.neckZ || 0);
    body.rotation.y = p.rootTurn || 0;
    L.sh.rotation.set(p.lShX || 0, p.lShY || 0, p.lShZ || 0);
    L.el.rotation.set(p.lEl || 0, 0, 0);
    R.sh.rotation.set(p.rShX || 0, p.rShY || 0, p.rShZ || 0);
    R.el.rotation.set(p.rEl || 0, 0, 0);
    // legs: undo the hip twist a little so feet stay pointing where they stand
    LL.hip.rotation.set(p.lHipX || 0, -(p.twist || 0) * 0.5, p.lHipZ || 0);
    LL.knee.rotation.set(p.lKnee || 0, 0, 0);
    LL.ankle.rotation.set(-(p.lHipX || 0) - (p.lKnee || 0) + (p.lFoot || 0), 0, 0);
    RL.hip.rotation.set(p.rHipX || 0, -(p.twist || 0) * 0.5, p.rHipZ || 0);
    RL.knee.rotation.set(p.rKnee || 0, 0, 0);
    RL.ankle.rotation.set(-(p.rHipX || 0) - (p.rKnee || 0) + (p.rFoot || 0), 0, 0);
  };
  apply(STANCE);

  /**
   * Pose for one moment. `f` is the interpolated fighter: {x, z, y, yaw, act, at, state, guard, dodge, speed, timer, vx, vz}
   * `dt` seconds since the last frame, `time` seconds since start.
   */
  function update(f, dt, time) {
    root.position.set(f.x, Math.max(0, f.y), f.z);
    root.rotation.y = Math.PI / 2 - f.yaw;
    const fx = Math.cos(f.yaw), fz = Math.sin(f.yaw);
    // movement relative to where the fighter faces
    const fwd = (f.vx * fx + f.vz * fz);
    const sideV = (-f.vx * fz + f.vz * fx);
    const moving = Math.hypot(f.vx, f.vz);
    st.walk += (moving * dt) / (0.55 * s) * Math.PI * (moving > 2.4 ? 0.8 : 1);       // one stride per ~1.1 m
    st.breathe += dt;

    let p = { ...STANCE };
    const ph = Math.sin(st.walk);
    const ph2 = Math.cos(st.walk);
    // idle bounce, breathing
    p.drop += Math.sin(st.breathe * 5) * 0.012 * (moving < 0.2 ? 1 : 0);
    p.lean += Math.sin(st.breathe * 1.7) * 0.015;

    const air = f.y > 0.02 || f.state === "air";
    if (f.state === "crouch" && !f.act) addPose(p, { drop: 0.36, lean: 0.18, lHipX: -0.75, lKnee: 1.35, rHipX: -0.75, rKnee: 1.3, lFoot: -0.4, rFoot: -0.55 });
    if (moving > 0.15 && !air && !f.act && f.state !== "stun") {
      const a = Math.min(1, moving / 1.8);
      const run = moving > 2.4 ? 1 : 0;
      const kf = Math.abs(fwd) / (moving || 1), ks = Math.abs(sideV) / (moving || 1);
      addPose(p, {
        lHipX: -ph * (0.42 + run * 0.4) * a * kf, rHipX: ph * (0.42 + run * 0.4) * a * kf,
        lKnee: Math.max(0, -ph2) * (0.55 + run * 0.6) * a, rKnee: Math.max(0, ph2) * (0.55 + run * 0.6) * a,
        lHipZ: ph * 0.18 * a * ks, rHipZ: ph * 0.18 * a * ks,
        drop: -Math.abs(ph2) * 0.035 * a + run * 0.04, lean: run * 0.25 * Math.sign(fwd || 1),
        side: Math.sign(sideV) * 0.05 * ks,
        rShX: run ? -ph * 0.6 : 0, lShX: run ? ph * 0.6 : 0, lEl: run ? 0.5 : 0, rEl: run ? 0.6 : 0,
      });
    }
    if (air && !f.act) addPose(p, { lHipX: -0.9, lKnee: 1.6, rHipX: -0.4, rKnee: 1.2, lFoot: -0.3, rFoot: -0.4 });
    if (f.guard) {
      const g = f.guard === 2 ? GUARD_LOW : GUARD_HIGH;
      p = blend(p, { ...p, ...g, ...(f.guard === 2 ? {} : { lHipX: p.lHipX, rHipX: p.rHipX, lKnee: p.lKnee, rKnee: p.rKnee, drop: p.drop }) }, 1);
      if (pick.weapon === "shield") addPose(p, { lShX: -0.25, lShZ: 0.35, lEl: 0.85 });
    }
    if (f.dodge > 0) {
      const k = Math.sin((1 - f.dodge / 10) * Math.PI);
      const sideDir = f.dodgeSide || 0;
      addPose(p, sideDir ? { side: -sideDir * 0.9 * k, drop: 0.15 * k, lean: 0.1 * k, neckZ: -sideDir * 0.3 * k }
        : { lean: -0.55 * k, drop: 0.08 * k, neck: -0.25 * k, lHipX: 0.35 * k });
    }
    // attacks
    if (f.act) {
      const frames = f.act === "weapon" ? WEAPON_FRAMES[pick.weapon] || WEAPON_FRAMES.none : MOVES[f.act];
      const set = f.act === "weapon" ? WEAPON_ATTACKS[pick.weapon] || WEAPON_ATTACKS.none : ATTACKS[f.act];
      if (frames && set) {
        const [su, ac, re] = frames;
        const t = f.at;                                       // fractional frames
        let wind = 0, hit = 0;
        if (t < su * 0.65) wind = smooth(clamp01(t / (su * 0.65)));
        else if (t < su) { wind = 1 - smooth((t - su * 0.65) / (su * 0.35)); hit = smooth((t - su * 0.65) / (su * 0.35)); wind = Math.max(0, wind); }
        else if (t < su + ac) hit = 1;
        else hit = 1 - smooth(clamp01((t - su - ac) / re));
        addPose(p, set[0], wind);
        addPose(p, set[1], hit);
        if (f.act === "spin" || f.act === "sweep") p.rootTurn = (set[1].rootTurn || 0) * clamp01(t / (su + ac)) * (t < su + ac ? 1 : hit);
      }
    }
    // being hit, knocked down, getting up
    const since = time - st.hitT;
    if (f.state === "stun" || since < 0.3) {
      const k = f.state === "stun" ? Math.min(1, 0.6 + (f.timer || 0) / 20) : 1 - since / 0.3;
      if (st.hitPart === "head") addPose(p, { neck: -0.55 * k, lean: -0.3 * k, lShX: 0.35 * k, rShX: 0.35 * k, neckZ: 0.25 * st.hitDir * k });
      else if (st.hitPart === "stomach" || st.hitPart === "chest") addPose(p, { lean: 0.55 * k, drop: 0.12 * k, neck: 0.2 * k, lShX: 0.3 * k, rShX: 0.3 * k });
      else if (st.hitPart === "lleg" || st.hitPart === "rleg") addPose(p, { drop: 0.15 * k, [st.hitPart === "lleg" ? "lKnee" : "rKnee"]: 0.7 * k, side: 0.15 * st.hitDir * k });
      else addPose(p, { [st.hitPart === "larm" ? "lShX" : "rShX"]: 0.5 * k, chestTwist: 0.3 * st.hitDir * k });
    }
    const down = f.state === "down" || f.state === "ko";
    st.fall = down ? Math.min(1, st.fall + dt * 3.2) : f.state === "getup" ? Math.max(0, st.fall - dt * 2.2) : Math.max(0, st.fall - dt * 6);
    if (st.fall > 0) {
      const k = smooth(st.fall);
      p = blend(p, { ...p, lShX: -2.6, lShZ: -0.5, lEl: -0.4, rShX: -2.4, rShZ: 0.6, rEl: -0.6, lHipX: -0.3, lKnee: 0.4, rHipX: -0.6, rKnee: 0.9, neck: 0.25, lean: 0, drop: 0, twist: 0.1, chestTwist: 0 }, k);
      body.rotation.x = -k * 1.5;
      body.position.y = k * 0.12;
      body.position.z = -k * 0.15;
    } else {
      body.rotation.x = 0;
      body.position.y = 0;
      body.position.z = 0;
    }
    // ease between poses so nothing snaps
    const ease = 1 - Math.exp(-dt * (f.act ? 38 : 18));
    for (const k of KEYS) st.cur[k] = lerp(st.cur[k] || 0, p[k] || 0, ease);
    apply(st.cur);
    // a short flash on the part that was hit (no gore: a warm glow)
    if (st.flash > 0) {
      st.flash = Math.max(0, st.flash - dt * 3.5);
      for (const m of Object.values(mats)) m.emissive.setRGB(0, 0, 0);
      const m = mats[st.hitPart] || mats.chest;
      m.emissive.setRGB(0.55 * st.flash, 0.12 * st.flash, 0.05 * st.flash);
    }
  }

  /** Called when the server reports this fighter was hit. */
  function hit(part, time, dir = 1) {
    st.hitT = time;
    st.hitPart = part;
    st.hitDir = dir;
    st.flash = 1;
  }

  /** World position of a body part, for sparks and the camera. */
  const tmp = new THREE.Vector3();
  function partPos(part) {
    const o = part === "head" ? head : part === "chest" ? chest : part === "stomach" ? spine : part === "larm" ? L.el : part === "rarm" ? R.el
      : part === "lleg" ? LL.knee : part === "rleg" ? RL.knee : chest;
    o.getWorldPosition(tmp);
    return tmp.clone();
  }
  /** Tint body parts by how hurt they are: no wounds, just a slightly flushed, bruised skin tone. */
  const base = Object.fromEntries(Object.entries(mats).map(([k, m]) => [k, m.color.clone()]));
  const bruise = new THREE.Color("#7a3b46");
  function wear(parts) {
    Object.entries(mats).forEach(([k, m], i) => {
      const r = parts ? Math.max(0, Math.min(1, parts[i] / ({ head: 100, chest: 120, stomach: 110, larm: 90, rarm: 90, lleg: 100, rleg: 100 }[k]))) : 1;
      m.color.copy(base[k]).lerp(bruise, (1 - r) * 0.35);
    });
  }

  function dispose() {
    disposables.forEach((m) => m.dispose());
    geos.forEach((g) => g.dispose());
  }

  return { root, update, hit, partPos, wear, dispose, height: def.body.height };
}

export const FRAME = 1 / TICK;
