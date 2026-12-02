import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { RobotKind, SpawnDef } from '../data/content';
import type { SkinDef, WeaponDef } from '../data/weapons';
import { mulberry32 } from '../core/rng';
import type { Materials } from './materials';

const GEO = new Map<string, THREE.BufferGeometry>();

function shared(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geometry = GEO.get(key);
  if (!geometry) {
    geometry = build();
    geometry.userData.shared = true;
    GEO.set(key, geometry);
  }
  return geometry;
}

function rounded(w: number, h: number, d: number, radiusScale = 0.14): THREE.BufferGeometry {
  const r = Math.max(0.004, Math.min(Math.min(w, h, d) * radiusScale, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  const key = `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}`;
  return shared(key, () => new RoundedBoxGeometry(w, h, d, 2, r));
}

function cyl(rt: number, rb: number, h: number, seg = 12): THREE.BufferGeometry {
  const key = `cy:${rt}:${rb}:${h}:${seg}`;
  return shared(key, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}

function sph(r: number, seg = 12): THREE.BufferGeometry {
  const key = `sp:${r}:${seg}`;
  return shared(key, () => new THREE.SphereGeometry(r, seg, Math.max(8, seg - 2)));
}

function tor(r: number, t: number): THREE.BufferGeometry {
  const key = `to:${r}:${t}`;
  return shared(key, () => new THREE.TorusGeometry(r, t, 8, 14));
}

function spindle(length: number, radius: number): THREE.BufferGeometry {
  const key = `spn:${length.toFixed(3)}:${radius.toFixed(3)}`;
  return shared(key, () => {
    const pts: THREE.Vector2[] = [];
    const steps = 7;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bell = Math.sin(t * Math.PI);
      const end = t < 0.14 || t > 0.86 ? 1.45 : 1;
      const r = radius * end * (0.72 + bell * 0.38);
      pts.push(new THREE.Vector2(Math.max(0.01, r), (t - 0.5) * length));
    }
    return new THREE.LatheGeometry(pts, 10);
  });
}

class Baker {
  solid: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];

  add(geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, emissive = false): void {
    const clone = geometry.clone();
    clone.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    ));
    (emissive ? this.glow : this.solid).push(clone);
  }

  mesh(material: THREE.Material, glowMaterial: THREE.Material | null): THREE.Group {
    const group = new THREE.Group();
    addMerged(group, this.solid, material, true);
    if (glowMaterial) addMerged(group, this.glow, glowMaterial, false);
    return group;
  }
}

function addMerged(group: THREE.Group, list: THREE.BufferGeometry[], material: THREE.Material, shadow: boolean): void {
  const merged = mergeSolid(list);
  const geometries = merged ? [merged] : list;
  for (const geometry of geometries) {
    const uv = geometry.getAttribute('uv');
    if (uv && !geometry.getAttribute('uv2')) geometry.setAttribute('uv2', uv);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    group.add(mesh);
  }
}

export function mergeSolid(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  const mixed = list.some((geometry) => geometry.getIndex()) && list.some((geometry) => !geometry.getIndex());
  const extras: THREE.BufferGeometry[] = [];
  const prepared = list.map((geometry) => {
    const source = mixed && geometry.getIndex() ? geometry.toNonIndexed() : geometry;
    if (source !== geometry) extras.push(source);
    if (source.getAttribute('uv2')) source.deleteAttribute('uv2');
    return source;
  });
  const merged = mergeGeometries(prepared, false);
  for (const geometry of extras) geometry.dispose();
  if (!merged) return null;
  for (const geometry of list) geometry.dispose();
  const uv = merged.getAttribute('uv');
  if (uv) merged.setAttribute('uv2', uv);
  return merged;
}

export interface LimbDef {
  name: string;
  parent: string | null;
  center: [number, number, number];
  size: [number, number, number];
  axis: [number, number, number];
  limits: [number, number];
  mass: number;
}

const HUMANOID: LimbDef[] = [
  { name: 'hips', parent: null, center: [0, 0.98, 0], size: [0.32, 0.2, 0.18], axis: [1, 0, 0], limits: [0, 0], mass: 12 },
  { name: 'torso', parent: 'hips', center: [0, 1.32, 0], size: [0.4, 0.42, 0.22], axis: [1, 0, 0], limits: [-0.45, 0.7], mass: 18 },
  { name: 'head', parent: 'torso', center: [0, 1.68, 0], size: [0.2, 0.22, 0.2], axis: [0, 1, 0], limits: [-1.1, 1.1], mass: 4 },
  { name: 'uarmL', parent: 'torso', center: [-0.34, 1.4, 0], size: [0.12, 0.28, 0.12], axis: [1, 0, 0], limits: [-1.5, 1.3], mass: 3.2 },
  { name: 'larmL', parent: 'uarmL', center: [-0.4, 1.08, 0], size: [0.11, 0.26, 0.11], axis: [1, 0, 0], limits: [0, 2.2], mass: 2.4 },
  { name: 'uarmR', parent: 'torso', center: [0.34, 1.4, 0], size: [0.12, 0.28, 0.12], axis: [1, 0, 0], limits: [-1.5, 1.3], mass: 3.2 },
  { name: 'larmR', parent: 'uarmR', center: [0.4, 1.08, 0], size: [0.11, 0.26, 0.11], axis: [1, 0, 0], limits: [0, 2.2], mass: 2.4 },
  { name: 'ulegL', parent: 'hips', center: [-0.12, 0.68, 0], size: [0.15, 0.36, 0.15], axis: [1, 0, 0], limits: [-1.2, 0.7], mass: 6 },
  { name: 'llegL', parent: 'ulegL', center: [-0.12, 0.3, 0], size: [0.13, 0.34, 0.14], axis: [1, 0, 0], limits: [0, 2.3], mass: 4.5 },
  { name: 'ulegR', parent: 'hips', center: [0.12, 0.68, 0], size: [0.15, 0.36, 0.15], axis: [1, 0, 0], limits: [-1.2, 0.7], mass: 6 },
  { name: 'llegR', parent: 'ulegR', center: [0.12, 0.3, 0], size: [0.13, 0.34, 0.14], axis: [1, 0, 0], limits: [0, 2.3], mass: 4.5 },
];

export function limbsFor(kind: RobotKind): LimbDef[] {
  const scale = kind === 'bruiser' ? 1.14 : kind === 'sentry' ? 0.94 : 1;
  return HUMANOID.map((limb) => ({
    ...limb,
    center: [limb.center[0] * scale, limb.center[1] * scale, limb.center[2] * scale],
    size: [limb.size[0] * scale, limb.size[1] * scale, limb.size[2] * scale],
    mass: limb.mass * scale,
  }));
}

export function jointAnchors(parent: LimbDef, child: LimbDef): { parentAnchor: [number, number, number]; childAnchor: [number, number, number] } {
  const joint: [number, number, number] = [
    (parent.center[0] + child.center[0]) / 2,
    (parent.center[1] + child.center[1]) / 2,
    (parent.center[2] + child.center[2]) / 2,
  ];
  return {
    parentAnchor: [joint[0] - parent.center[0], joint[1] - parent.center[1], joint[2] - parent.center[2]],
    childAnchor: [joint[0] - child.center[0], joint[1] - child.center[1], joint[2] - child.center[2]],
  };
}

function limbMesh(limb: LimbDef, accent: string, mats: Materials): THREE.Group {
  const baker = new Baker();
  const [sx, sy, sz] = limb.size;
  const glow = mats.glow(accent);
  const shell = mats.get(limb.name === 'head' ? 'ceramic' : 'metalDark');
  if (limb.name === 'head') {
    baker.add(rounded(sx, sy, sz, 0.22), 0, 0, 0);
    baker.add(rounded(sx * 0.92, sy * 0.28, 0.04), 0, 0.01, -sz * 0.48, 0, 0, 0, 1, 1, 1, true);
    baker.add(sph(0.025, 8), -0.045, 0.02, -sz * 0.42, 0, 0, 0, 1, 1, 1, true);
    baker.add(sph(0.025, 8), 0.045, 0.02, -sz * 0.42, 0, 0, 0, 1, 1, 1, true);
    baker.add(cyl(0.012, 0.012, 0.12, 6), 0, sy * 0.55, 0);
  } else if (limb.name === 'torso') {
    baker.add(rounded(sx, sy, sz), 0, 0, 0);
    baker.add(rounded(sx * 0.72, sy * 0.62, 0.03), 0, 0.02, sz * 0.52);
    baker.add(sph(0.06, 10), 0, 0.02, sz * 0.5, 0, 0, 0, 1, 1, 1, true);
    baker.add(cyl(0.03, 0.04, sy * 0.7, 8), -sx * 0.42, 0, 0);
    baker.add(cyl(0.03, 0.04, sy * 0.7, 8), sx * 0.42, 0, 0);
  } else if (limb.name === 'hips') {
    baker.add(rounded(sx, sy, sz), 0, 0, 0);
    baker.add(cyl(0.04, 0.03, sx * 0.7, 8), 0, -0.02, 0, 0, 0, Math.PI / 2);
  } else if (limb.name.startsWith('l')) {
    baker.add(spindle(sy * 0.92, sx * 0.42), 0, 0, 0);
    baker.add(tor(sx * 0.55, 0.012), 0, sy * 0.42, 0, Math.PI / 2, 0, 0);
    if (limb.name.startsWith('lleg') || limb.name.startsWith('larm')) {
      baker.add(rounded(sx * 1.3, 0.05, sz * 1.6), 0, -sy * 0.48, limb.name.startsWith('lleg') ? 0.04 : -0.02);
    }
    baker.add(cyl(0.015, 0.015, sy * 0.7, 6), sx * 0.45, 0, 0);
  } else {
    baker.add(spindle(sy * 0.92, sx * 0.48), 0, 0, 0);
    baker.add(tor(sx * 0.62, 0.015), 0, sy * 0.4, 0, Math.PI / 2, 0, 0);
    baker.add(cyl(0.02, 0.015, sy * 0.75, 6), sx * 0.2, 0, sz * 0.35);
  }
  const group = baker.mesh(shell, glow);
  group.name = limb.name;
  return group;
}

export interface HumanoidVisual {
  group: THREE.Group;
  pivots: Record<string, THREE.Group>;
}

export function buildHumanoid(kind: RobotKind, mats: Materials): HumanoidVisual {
  const accent = kind === 'bruiser' ? '#ff4d4d' : kind === 'enforcer' ? '#ffb15a' : kind === 'dummy' ? '#ffd27a' : '#7ee0ff';
  const limbs = limbsFor(kind);
  const byName = new Map(limbs.map((limb) => [limb.name, limb]));
  const group = new THREE.Group();
  const pivots: Record<string, THREE.Group> = {};
  const jointOf = new Map<string, THREE.Vector3>();
  for (const limb of limbs) {
    const parent = limb.parent ? byName.get(limb.parent) : undefined;
    const joint = parent
      ? new THREE.Vector3(
        (parent.center[0] + limb.center[0]) / 2,
        (parent.center[1] + limb.center[1]) / 2,
        (parent.center[2] + limb.center[2]) / 2,
      )
      : new THREE.Vector3(...limb.center);
    jointOf.set(limb.name, joint);
    const pivot = new THREE.Group();
    pivot.name = limb.name;
    const parentPivot = limb.parent ? pivots[limb.parent] : group;
    const parentJoint = limb.parent ? jointOf.get(limb.parent)! : new THREE.Vector3();
    pivot.position.copy(joint.clone().sub(parentJoint));
    const mesh = limbMesh(limb, accent, mats);
    mesh.position.set(limb.center[0] - joint.x, limb.center[1] - joint.y, limb.center[2] - joint.z);
    pivot.add(mesh);
    parentPivot.add(pivot);
    pivots[limb.name] = pivot;
  }
  group.userData.kind = kind;
  return { group, pivots };
}

const rotorGeo = new THREE.TorusGeometry(0.12, 0.008, 6, 14);
rotorGeo.userData.shared = true;

export function buildDrone(mats: Materials): THREE.Group {
  const baker = new Baker();
  const glow = mats.glow('#7ee0ff');
  baker.add(rounded(0.55, 0.12, 0.55, 0.3), 0, 0, 0);
  baker.add(sph(0.08, 12), 0, 0.02, -0.18, 0, 0, 0, 1, 1, 1, true);
  for (const x of [-0.28, 0.28]) {
    for (const z of [-0.28, 0.28]) baker.add(cyl(0.012, 0.012, 0.16, 6), x, 0.08, z);
  }
  const group = baker.mesh(mats.get('metal'), glow);
  for (const x of [-0.28, 0.28]) {
    for (const z of [-0.28, 0.28]) {
      const pivot = new THREE.Group();
      pivot.name = 'rotor';
      pivot.position.set(x, 0.16, z);
      const ring = new THREE.Mesh(rotorGeo, glow);
      ring.rotation.x = Math.PI / 2;
      pivot.add(ring);
      group.add(pivot);
    }
  }
  group.userData.kind = 'drone';
  return group;
}

export function poseHumanoid(pivots: Record<string, THREE.Object3D>, phase: number, moving: number): void {
  const swing = Math.sin(phase) * moving;
  const set = (name: string, x: number, y = 0) => {
    const pivot = pivots[name];
    if (!pivot) return;
    pivot.rotation.x = x;
    pivot.rotation.y = y;
  };
  set('ulegL', swing * 0.75);
  set('ulegR', -swing * 0.75);
  set('llegL', Math.max(0, -swing) * 0.9);
  set('llegR', Math.max(0, swing) * 0.9);
  set('uarmL', -swing * 0.5);
  set('uarmR', swing * 0.5);
  set('larmL', 0.2);
  set('larmR', 0.2);
  set('torso', 0, swing * 0.06);
  set('head', 0, -swing * 0.1);
}

const weaponCache = new Map<string, THREE.Group>();

export function buildWeapon(def: WeaponDef, skin: SkinDef): THREE.Group {
  const key = `${def.id}:${skin.id}`;
  const cached = weaponCache.get(key);
  if (cached) return cached.clone(true);
  const rng = mulberry32(def.seed * 17 + skin.id.length);
  const baker = new Baker();
  const length = 0.38 + rng() * (def.kind === 'blade' ? 0.45 : 0.28);
  const height = 0.07 + rng() * 0.05;
  const width = 0.045 + rng() * 0.03;
  const paint = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.primary),
    roughness: skin.rough,
    metalness: skin.metal,
    envMapIntensity: 1,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.secondary),
    roughness: Math.min(1, skin.rough + 0.1),
    metalness: Math.max(skin.metal, 0.4),
    envMapIntensity: 1,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.emissive),
    emissive: new THREE.Color(skin.emissive),
    emissiveIntensity: 2.4,
    roughness: 0.3,
    metalness: 0.2,
  });
  baker.add(rounded(width, height, length, 0.18), 0, 0, -length * 0.15);
  baker.add(rounded(width * 0.7, height * 0.45, length * 0.55), 0, height * 0.42, -length * 0.05);
  if (def.kind !== 'blade') {
    const barrels = def.kind === 'scatter' ? 2 + Math.floor(rng() * 3) : 1;
    for (let i = 0; i < barrels; i++) {
      const ox = (i - (barrels - 1) / 2) * width * 0.42;
      baker.add(cyl(width * 0.16, width * 0.2, length * 0.7, 10), ox, 0, -length * 0.72, -Math.PI / 2, 0, 0);
    }
  }
  if (def.mode === 'rail' || def.mode === 'beam') {
    baker.add(rounded(width * 0.28, height * 0.28, length * 1.15), 0, 0, -length * 0.55, 0, 0, 0, 1, 1, 1, true);
  }
  if (def.kind === 'blade') {
    baker.add(rounded(0.02, 0.012, length * 1.3, 0.2), 0, 0.01, -length * 0.85, 0, 0, 0, 1, 1, 1, true);
    baker.add(tor(0.05, 0.008), 0, 0, -length * 0.2, 0, Math.PI / 2, 0);
  }
  if (def.kind === 'gravity' || def.mode === 'attractor') {
    baker.add(tor(0.06, 0.01), 0, 0, -length * 0.45, 0, Math.PI / 2, 0, 1, 1, 1, true);
    baker.add(tor(0.09, 0.008), 0, 0, -length * 0.45, Math.PI / 2, 0, 0, 1, 1, 1, true);
  }
  if (def.kind === 'pulse') {
    baker.add(cyl(0.09, 0.02, 0.06, 12), 0, 0, -length * 0.72, -Math.PI / 2, 0, 0, 1, 1, 1, true);
  }
  if (rng() > 0.35) baker.add(rounded(width * 0.45, height * 0.9, 0.08), 0, -height * 0.55, 0.02);
  if (rng() > 0.5) baker.add(rounded(width * 0.8, height * 0.35, 0.16), 0, height * 0.15, length * 0.22);
  baker.add(sph(0.025, 8), width * 0.2, height * 0.1, -length * 0.2, 0, 0, 0, 1, 1, 1, true);
  const group = new THREE.Group();
  const body = baker.mesh(paint, glowMat);
  body.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.material === paint) mesh.material = paint;
  });
  group.add(body);
  const accent = new THREE.Mesh(rounded(width * 1.02, 0.012, length * 0.4), trim);
  accent.position.set(0, height * 0.5, -length * 0.1);
  accent.castShadow = true;
  group.add(accent);
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0, -length * 1.05);
  group.add(muzzle);
  markShared(group);
  weaponCache.set(key, group);
  return group.clone(true);
}

const propCache = new Map<string, THREE.Group>();

export function buildProp(def: SpawnDef, mats: Materials): THREE.Group {
  const cached = propCache.get(def.id);
  if (cached) return cached.clone(true);
  const group = makeProp(def, mats);
  markShared(group);
  propCache.set(def.id, group);
  return group.clone(true);
}

function makeProp(def: SpawnDef, mats: Materials): THREE.Group {
  const baker = new Baker();
  const [hx, hy, hz] = def.half;
  const metal = mats.get('metal');
  const paint = mats.get('metalPaint');
  const wood = mats.get('wood');
  const rubber = mats.get('rubber');
  const hazard = mats.get('hazard');
  const glow = mats.glow(def.explosive ? '#ff5a3c' : '#7ee0ff', def.explosive ? 2.2 : 1.6);
  const id = def.id;
  if (id === 'chair') {
    baker.add(rounded(hx * 1.5, 0.06, hz * 1.5), 0, 0.05, 0);
    baker.add(rounded(hx * 1.4, hy * 1.1, 0.05), 0, hy * 0.45, hz * 0.7);
    for (const x of [-hx * 0.7, hx * 0.7]) {
      for (const z of [-hz * 0.7, hz * 0.7]) baker.add(cyl(0.025, 0.02, hy, 6), x, -hy * 0.35, z);
    }
    return finish(baker, wood, null);
  }
  if (id === 'desk' || id === 'cabinet') {
    baker.add(rounded(hx * 2, 0.08, hz * 2), 0, hy * 0.7, 0);
    baker.add(rounded(hx * 1.7, hy * 1.2, hz * 1.6), 0, -hy * 0.15, 0);
    baker.add(rounded(hx * 1.4, hy * 0.5, 0.02), 0, 0, hz * 0.82);
    return finish(baker, paint, glow);
  }
  if (id === 'shelf') {
    for (let i = 0; i < 4; i++) baker.add(rounded(hx * 2, 0.04, hz * 2), 0, -hy + i * hy * 0.6, 0);
    baker.add(rounded(0.04, hy * 2, hz * 2), -hx, 0, 0);
    baker.add(rounded(0.04, hy * 2, hz * 2), hx, 0, 0);
    return finish(baker, metal, null);
  }
  if (id === 'locker') {
    baker.add(rounded(hx * 2, hy * 2, hz * 2), 0, 0, 0);
    baker.add(rounded(hx * 1.7, hy * 0.7, 0.02), 0, hy * 0.35, hz);
    baker.add(rounded(hx * 1.7, hy * 0.7, 0.02), 0, -hy * 0.35, hz);
    baker.add(cyl(0.02, 0.02, 0.08, 6), hx * 0.6, 0.2, hz, Math.PI / 2, 0, 0);
    return finish(baker, paint, null);
  }
  if (id === 'bench') {
    baker.add(rounded(hx * 2, 0.08, hz * 2), 0, 0.12, 0);
    baker.add(rounded(hx * 1.6, hy, 0.08), 0, 0.05, -hz * 0.2);
    return finish(baker, wood, null);
  }
  if (id === 'buggy' || id === 'truck' || id === 'forklift') {
    const bodyH = id === 'truck' ? hy * 0.7 : hy * 0.55;
    baker.add(rounded(hx * 1.7, bodyH, hz * 1.7, 0.08), 0, -hy * 0.15, 0);
    baker.add(rounded(hx * 1.3, hy * 0.7, hz * 0.7, 0.1), 0, hy * 0.35, -hz * 0.15);
    if (id === 'truck') baker.add(rounded(hx * 1.5, hy * 0.8, hz * 0.7), 0, hy * 0.15, hz * 0.35);
    if (id === 'forklift') {
      baker.add(rounded(0.06, hy, 0.08), -hx * 0.5, 0.1, -hz * 0.85);
      baker.add(rounded(0.06, hy, 0.08), hx * 0.5, 0.1, -hz * 0.85);
    }
    const group = finish(baker, id === 'truck' ? mats.get('metalDark') : paint, glow);
    const wheelGeo = cyl(hy * 0.38, hy * 0.38, 0.16, 12);
    const wheelMat = rubber;
    for (const [x, z] of [[-hx * 0.78, -hz * 0.62], [hx * 0.78, -hz * 0.62], [-hx * 0.78, hz * 0.62], [hx * 0.78, hz * 0.62]] as const) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, -hy + hy * 0.38, z);
      wheel.castShadow = true;
      wheel.name = 'wheel';
      group.add(wheel);
    }
    return group;
  }
  if (id === 'barrel' || id === 'explosive') {
    baker.add(cyl(hx, hx, hy * 2, 16), 0, 0, 0);
    baker.add(tor(hx, 0.025), 0, hy * 0.45, 0, Math.PI / 2, 0, 0);
    baker.add(tor(hx, 0.025), 0, -hy * 0.45, 0, Math.PI / 2, 0, 0);
    baker.add(cyl(hx * 0.4, hx * 0.4, 0.04, 10), 0, hy, 0);
    if (id === 'explosive') baker.add(sph(0.06, 8), 0, hy * 0.7, hx * 0.7, 0, 0, 0, 1, 1, 1, true);
    return finish(baker, id === 'explosive' ? hazard : rustMat(mats), id === 'explosive' ? glow : null);
  }
  if (id === 'cylinder') {
    baker.add(cyl(hx, hx, hy * 2, 12), 0, 0, 0);
    baker.add(cyl(hx * 0.35, hx * 0.2, 0.16, 8), 0, hy + 0.05, 0);
    baker.add(sph(0.05, 8), 0, hy * 0.4, hx, 0, 0, 0, 1, 1, 1, true);
    return finish(baker, mats.get('metal'), glow);
  }
  if (id === 'generator' || id === 'press' || id === 'server' || id === 'turbine') {
    baker.add(rounded(hx * 2, hy * 2, hz * 2, 0.06), 0, 0, 0);
    baker.add(rounded(hx * 1.4, hy * 0.3, 0.04), 0, hy * 0.2, hz);
    for (let i = 0; i < 4; i++) baker.add(rounded(hx * 1.2, 0.03, 0.02), 0, -hy * 0.4 + i * 0.12, hz * 0.9);
    if (id === 'turbine') baker.add(tor(hx * 0.7, 0.05), 0, 0, hz, 0, 0, 0, 1, 1, 1, true);
    if (id === 'server') baker.add(rounded(hx * 1.5, 0.04, 0.02), 0, 0, hz, 0, 0, 0, 1, 1, 1, true);
    return finish(baker, metal, glow);
  }
  if (id === 'glass') {
    const pane = new THREE.Mesh(rounded(hx * 2, hy * 2, Math.max(0.03, hz * 2), 0.02), mats.glass);
    pane.castShadow = false;
    pane.receiveShadow = true;
    const frame = new Baker();
    frame.add(rounded(hx * 2.05, 0.04, 0.05), 0, hy, 0);
    frame.add(rounded(hx * 2.05, 0.04, 0.05), 0, -hy, 0);
    frame.add(rounded(0.04, hy * 2, 0.05), -hx, 0, 0);
    frame.add(rounded(0.04, hy * 2, 0.05), hx, 0, 0);
    const group = finish(frame, mats.get('trim'), null);
    group.add(pane);
    return group;
  }
  if (id === 'lamp') {
    baker.add(cyl(0.04, 0.06, hy * 1.4, 8), 0, -hy * 0.2, 0);
    baker.add(sph(hx * 0.8, 12), 0, hy * 0.45, 0, 0, 0, 0, 1, 1, 1, true);
    baker.add(cyl(hx, 0.04, 0.08, 10), 0, hy * 0.15, 0);
    return finish(baker, metal, glow);
  }
  if (id === 'ball') {
    baker.add(sph(hx, 18), 0, 0, 0);
    baker.add(tor(hx * 0.72, 0.015), 0, 0, 0, Math.PI / 2, 0, 0);
    return finish(baker, metal, null);
  }
  if (id === 'cone') {
    baker.add(cyl(0.02, hx, hy * 2, 10), 0, 0, 0);
    return finish(baker, hazard, null);
  }
  if (id === 'sandbag') {
    baker.add(rounded(hx * 2, hy * 2, hz * 2, 0.3), 0, 0, 0);
    return finish(baker, mats.get('concreteDark'), null);
  }
  if (id === 'barrier' || id === 'shield') {
    baker.add(rounded(hx * 2, hy * 2, Math.max(0.06, hz * 2), 0.08), 0, 0, 0);
    baker.add(rounded(hx * 1.4, hy * 0.12, 0.02), 0, 0, hz, 0, 0, 0, 1, 1, 1, true);
    return finish(baker, id === 'shield' ? mats.get('metalDark') : hazard, glow);
  }
  if (id === 'ramp') {
    baker.add(rounded(hx * 2, hy * 2, hz * 2, 0.04), 0, 0, 0);
    baker.add(rounded(hx * 2, 0.04, hz * 2), 0, hy * 0.4, 0, -0.35, 0, 0);
    return finish(baker, mats.get('concrete'), null);
  }
  if (id === 'pallet') {
    baker.add(rounded(hx * 2, 0.08, hz * 2), 0, -hy * 0.4, 0);
    baker.add(rounded(hx * 1.8, hy, hz * 1.6), 0, 0.05, 0);
    return finish(baker, wood, null);
  }
  baker.add(rounded(hx * 1.92, hy * 1.92, hz * 1.92, 0.08), 0, 0, 0);
  baker.add(rounded(hx * 1.96, 0.035, 0.02), 0, hy * 0.72, hz * 0.5);
  baker.add(rounded(0.02, hy * 1.7, 0.02), hx * 0.7, 0, hz * 0.5);
  baker.add(rounded(hx * 0.7, hy * 0.35, 0.015), 0, 0, hz * 0.96);
  return finish(baker, id === 'metal-crate' ? metal : id === 'supply' ? mats.get('plastic') : wood, null);
}

function rustMat(mats: Materials): THREE.Material {
  return mats.get('rust');
}

function finish(baker: Baker, material: THREE.Material, glow: THREE.Material | null): THREE.Group {
  return baker.mesh(material, glow);
}

function markShared(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) mesh.geometry.userData.shared = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) material.userData.shared = true;
  });
}

export function spinWheels(root: THREE.Object3D, distance: number): void {
  root.traverse((child) => {
    if (child.name === 'wheel') child.rotateY(distance / 0.34);
  });
}
