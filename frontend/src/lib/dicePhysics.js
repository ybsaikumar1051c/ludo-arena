// Dice throw. The server has already chosen the number, so the tumble is integrated BACKWARDS:
// start from the orientation that shows the result and undo each bounce's spin. Played forwards,
// the die always comes to rest on the right face, with no snap or correction at the end.
// Orientation is a quaternion (no gimbal lock), height is a bouncing ball losing energy each hit.

export const ROLL_MS = 780;

const RAD = Math.PI / 180;
// face value -> [rotateX, rotateY] that brings it to the front
const FACE_ROT = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };

const axisAngle = ([x, y, z], a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const matrix = ([x, y, z, w]) => {
  const m = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
  return `matrix3d(${m.map((v) => v.toFixed(5)).join(",")})`;
};

const faceQuat = (value) => {
  const [rx, ry] = FACE_ROT[value] || [0, 0];
  return mul(axisAngle([1, 0, 0], rx * RAD), axisAngle([0, 1, 0], ry * RAD));
};

export const restTransform = (value) => `translate3d(0px,0px,0px) ${matrix(faceQuat(value))}`;

const randomAxis = () => {
  // mostly horizontal axes: the die rolls over its faces instead of spinning flat like a coin
  const a = Math.random() * Math.PI * 2;
  const z = (Math.random() - 0.5) * 0.7;
  const r = Math.sqrt(1 - z * z);
  return [Math.cos(a) * r, Math.sin(a) * r, z];
};

/** Keyframes for the die and its shadow. `size` is the die's edge in px. */
export function throwDice(value, size) {
  const restitution = 0.5;
  const hops = [1, restitution, restitution ** 2];
  const total = hops.reduce((a, b) => a + b);
  const spin = [9.5, 3.6, 1.1];                    // radians turned during each hop
  const height = [1.05, 0.34, 0.09];               // in die edges (energy lost at every bounce)
  const side = (Math.random() < 0.5 ? -1 : 1) * size * 0.28;

  const axes = hops.map(randomAxis);
  const endOf = [];
  let q = faceQuat(value);
  for (let i = hops.length - 1; i >= 0; i--) {
    endOf[i] = q;
    q = mul(axisAngle(axes[i], -spin[i]), q);
  }

  const die = [], shadow = [];
  let t0 = 0;
  hops.forEach((dur, i) => {
    const samples = [14, 7, 4][i];
    for (let s = i ? 1 : 0; s <= samples; s++) {
      const u = s / samples;
      const offset = Math.min(1, (t0 + dur * u) / total);
      const h = 4 * height[i] * u * (1 - u);
      const x = side * Math.sin(Math.PI * offset);
      const rot = mul(axisAngle(axes[i], -spin[i] * (1 - u)), endOf[i]);
      die.push({ offset, transform: `translate3d(${x.toFixed(2)}px,${(-h * size).toFixed(2)}px,0px) ${matrix(rot)}` });
      shadow.push({ offset, transform: `translate3d(${x.toFixed(2)}px,0px,0px) scale(${(1 - h * 0.45).toFixed(3)})`, opacity: 1 - h * 0.6 });
    }
    t0 += dur;
  });
  die[die.length - 1].offset = 1;
  shadow[shadow.length - 1].offset = 1;
  return { die, shadow };
}
