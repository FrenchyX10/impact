export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** Horizontal forward for a yaw whose 0 faces world −Z. */
export function forwardFromYaw(yaw: number): Vec3 {
  return { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
}

/** right = forward × up, with up = (0, 1, 0). fwd (0,0,−1) → right (1,0,0). */
export function rightFromForward(fwd: Vec3): Vec3 {
  const x = -fwd.z;
  const z = fwd.x;
  const len = Math.hypot(x, z) || 1;
  return { x: x / len, y: 0, z: z / len };
}

/**
 * Look direction for a camera whose rotation order is YXZ.
 * Positive pitch looks up. Measured against Three.js r172.
 */
export function cameraDirection(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  const x = -Math.sin(yaw) * cp;
  const y = Math.sin(pitch);
  const z = -Math.cos(yaw) * cp;
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

export function yawFromForward(fwd: Vec3): number {
  return Math.atan2(-fwd.x, -fwd.z);
}

/** Quaternion for a right-handed yaw about +Y. Matches Object3D.rotation.y. */
export function quatFromYaw(yaw: number): Quat {
  const h = yaw * 0.5;
  return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
}

export function wishDir(yaw: number, forward: number, strafe: number): Vec3 {
  const f = forwardFromYaw(yaw);
  const r = rightFromForward(f);
  let x = f.x * forward + r.x * strafe;
  let z = f.z * forward + r.z * strafe;
  const len = Math.hypot(x, z);
  if (len > 1) {
    x /= len;
    z /= len;
  }
  return { x, y: 0, z };
}

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function groups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export function len3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function normalize3(v: Vec3): Vec3 {
  const l = len3(v) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** Spread a unit direction inside a cone. `spread` is the full-width tangent. */
export function spreadDirection(dir: Vec3, spread: number, rx: number, ry: number): Vec3 {
  const up = Math.abs(dir.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const right = normalize3({
    x: dir.y * up.z - dir.z * up.y,
    y: dir.z * up.x - dir.x * up.z,
    z: dir.x * up.y - dir.y * up.x,
  });
  const realUp = normalize3({
    x: right.y * dir.z - right.z * dir.y,
    y: right.z * dir.x - right.x * dir.z,
    z: right.x * dir.y - right.y * dir.x,
  });
  return normalize3({
    x: dir.x + right.x * rx * spread + realUp.x * ry * spread,
    y: dir.y + right.y * rx * spread + realUp.y * ry * spread,
    z: dir.z + right.z * rx * spread + realUp.z * ry * spread,
  });
}

export const COL = {
  world: 1 << 0,
  player: 1 << 1,
  robot: 1 << 2,
  prop: 1 << 3,
  debris: 1 << 4,
  sensor: 1 << 5,
} as const;
