import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeSolid } from '../render/models';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COL, groups, quatFromYaw, type Quat } from '../core/math';
import { SPAWN_BY_ID, type SpawnDef } from '../data/content';
import { buildProp } from '../render/models';
import type { Materials } from '../render/materials';
import type { Surface } from '../render/textures';
import { disposeTree } from '../render/view';

export interface SimProp {
  id: number;
  def: SpawnDef;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  hp: number;
  removed: boolean;
  friction: number;
  fixed: boolean;
}

export interface Zone {
  kind: 'conveyor' | 'fan' | 'ice' | 'spring' | 'magnet' | 'turbine' | 'plate';
  min: THREE.Vector3;
  max: THREE.Vector3;
  dir: THREE.Vector3;
  power: number;
  link?: string;
}

export interface DoorRig {
  id: string;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  mode: 'hinge' | 'slide' | 'elevator';
  base: THREE.Vector3;
  open: number;
  target: number;
  axis: 'x' | 'y' | 'z';
  span: number;
}

export class Stage {
  readonly props: SimProp[] = [];
  readonly zones: Zone[] = [];
  readonly doors: DoorRig[] = [];
  readonly patrol: THREE.Vector3[] = [];
  readonly fixed: RAPIER.RigidBody;
  start = { x: 0, y: 2, z: 10, yaw: 0 };
  private id = 1;
  private owned: THREE.Object3D[] = [];
  private batches = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private geoCache = new Map<string, THREE.BufferGeometry>();
  lightCount = 0;
  readonly maxLights: number;

  constructor(
    readonly world: RAPIER.World,
    readonly scene: THREE.Scene,
    readonly mats: Materials,
    maxLights: number,
    private readonly note: (id: string) => void,
  ) {
    this.maxLights = maxLights;
    this.fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  }

  private next(): number {
    return this.id++;
  }

  private rounded(w: number, h: number, d: number): THREE.BufferGeometry {
    const key = `${w.toFixed(2)}:${h.toFixed(2)}:${d.toFixed(2)}`;
    let geometry = this.geoCache.get(key);
    if (!geometry) {
      const radius = Math.max(0.01, Math.min(0.08, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
      geometry = new RoundedBoxGeometry(w, h, d, 2, radius);
      geometry.userData.shared = true;
      this.geoCache.set(key, geometry);
    }
    return geometry;
  }

  block(x: number, y: number, z: number, w: number, h: number, d: number, surface: Surface, rotY = 0, friction = 0.8): void {
    const material = this.mats.get(surface);
    const key = surface;
    const geometry = this.rounded(w, h, d).clone();
    geometry.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    const bucket = this.batches.get(key) ?? { material, geos: [] };
    bucket.geos.push(geometry);
    this.batches.set(key, bucket);
    const collider = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2)
      .setTranslation(x, y, z)
      .setRotation(quatFromYaw(rotY) as Quat)
      .setFriction(friction)
      .setCollisionGroups(groups(COL.world, 0xffff));
    this.world.createCollider(collider, this.fixed);
  }

  slab(x: number, y: number, z: number, w: number, d: number, surface: Surface, repeat = 0.5): void {
    const material = this.mats.tiled(surface, Math.max(1, w * repeat), Math.max(1, d * repeat));
    material.userData.shared = false;
    const geometry = new THREE.BoxGeometry(w, 0.4, d);
    geometry.translate(x, y - 0.2, z);
    const uv = geometry.getAttribute('uv');
    if (uv) geometry.setAttribute('uv2', uv);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    this.track(mesh);
    const collider = RAPIER.ColliderDesc.cuboid(w / 2, 0.2, d / 2)
      .setTranslation(x, y - 0.2, z)
      .setFriction(surface === 'sand' ? 0.9 : 0.85)
      .setCollisionGroups(groups(COL.world, 0xffff));
    this.world.createCollider(collider, this.fixed);
  }

  trim(x: number, y: number, z: number, w: number, h: number, d: number, rotY = 0): void {
    this.block(x, y, z, w, h, d, 'trim', rotY, 0.4);
  }

  column(x: number, z: number, height: number, radius = 0.28): void {
    const geometry = new THREE.CylinderGeometry(radius, radius * 1.08, height, 10);
    geometry.translate(x, height / 2, z);
    const uv = geometry.getAttribute('uv');
    if (uv) geometry.setAttribute('uv2', uv);
    const bucket = this.batches.get('metalPaint') ?? { material: this.mats.get('metalPaint'), geos: [] };
    bucket.geos.push(geometry);
    this.batches.set('metalPaint', bucket);
    const collider = RAPIER.ColliderDesc.cylinder(height / 2, radius)
      .setTranslation(x, height / 2, z)
      .setFriction(0.6)
      .setCollisionGroups(groups(COL.world, 0xffff));
    this.world.createCollider(collider, this.fixed);
  }

  stairs(x: number, z: number, steps: number, rotY = 0, rise = 0.18, run = 0.32): void {
    for (let i = 0; i < steps; i++) {
      const along = (i + 0.5) * run;
      const ox = Math.sin(rotY) * along;
      const oz = Math.cos(rotY) * along;
      this.block(x + ox, rise * (i + 0.5), z + oz, rotY === 0 || Math.abs(rotY) === Math.PI ? 1.4 : run, rise, rotY === 0 || Math.abs(rotY) === Math.PI ? run : 1.4, 'concrete', 0, 0.7);
    }
  }

  light(x: number, y: number, z: number, color: string, intensity: number, distance: number): void {
    if (this.lightCount >= this.maxLights) return;
    this.lightCount += 1;
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    light.castShadow = false;
    this.track(light);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), this.mats.glow(color, 3));
    bulb.position.copy(light.position);
    this.track(bulb);
  }

  windows(items: Array<[number, number, number, number, number]>, color: string): void {
    if (!items.length) return;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = this.mats.glow(color, 1.4);
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const dummy = new THREE.Object3D();
    items.forEach((item, index) => {
      dummy.position.set(item[0], item[1], item[2]);
      dummy.rotation.y = item[3];
      dummy.scale.set(item[4], 0.7, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    this.track(mesh);
  }

  spawn(id: string, x: number, y: number, z: number, rotY = 0, fixed = false): SimProp {
    const def = SPAWN_BY_ID[id];
    if (!def) throw new Error(`Unknown prop ${id}`);
    const moving = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(quatFromYaw(rotY)).setLinearDamping(0.12).setAngularDamping(0.35).setCanSleep(true).setCcdEnabled(def.mass < 40);
    const body = this.world.createRigidBody(fixed ? RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation(quatFromYaw(rotY)) : moving);
    const volume = def.ball ? (4 / 3) * Math.PI * def.half[0] ** 3 : def.half[0] * def.half[1] * def.half[2] * 8;
    const colliderDesc = (def.ball ? RAPIER.ColliderDesc.ball(def.half[0]) : RAPIER.ColliderDesc.cuboid(def.half[0], def.half[1], def.half[2]))
      .setDensity(fixed ? 0 : def.mass / Math.max(0.001, volume))
      .setFriction(def.friction)
      .setRestitution(def.restitution)
      .setCollisionGroups(groups(def.glass ? COL.prop : COL.prop, 0xffff));
    this.world.createCollider(colliderDesc, body);
    const mesh = buildProp(def, this.mats);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.track(mesh);
    const prop: SimProp = { id: this.next(), def, body, mesh, hp: def.hp, removed: false, friction: def.friction, fixed };
    body.userData = { prop: prop.id };
    this.props.push(prop);
    return prop;
  }

  zone(kind: Zone['kind'], x: number, y: number, z: number, w: number, h: number, d: number, dir: THREE.Vector3, power: number, link?: string): void {
    this.zones.push({
      kind,
      min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
      max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2),
      dir: dir.clone().normalize(),
      power,
      link,
    });
  }

  hingeDoor(id: string, x: number, y: number, z: number, rotY: number, width = 1.15, height = 2.3): void {
    const hingeX = x - Math.cos(rotY) * width / 2;
    const hingeZ = z + Math.sin(rotY) * width / 2;
    const anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(hingeX, y, hingeZ));
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(quatFromYaw(rotY)).setLinearDamping(0.4).setAngularDamping(1.4).setCanSleep(true));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(width / 2, height / 2, 0.05).setDensity(280).setFriction(0.4).setCollisionGroups(groups(COL.prop, 0xffff)),
      body,
    );
    const joint = this.world.createImpulseJoint(
      RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: -width / 2, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }),
      anchor,
      body,
      true,
    );
    const hinge = joint as RAPIER.RevoluteImpulseJoint;
    hinge.setLimits(-1.4, 1.4);
    hinge.configureMotorVelocity(0, 8);
    const mesh = new THREE.Group();
    const panel = new THREE.Mesh(this.rounded(width, height, 0.08), this.mats.get('metalPaint'));
    panel.castShadow = true;
    panel.receiveShadow = true;
    const bar = new THREE.Mesh(this.rounded(0.08, 0.08, 0.16), this.mats.glow('#ffb15a', 1.2));
    bar.position.set(width * 0.35, 0, 0.06);
    mesh.add(panel, bar);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.track(mesh);
    this.doors.push({ id, body, mesh, mode: 'hinge', base: new THREE.Vector3(x, y, z), open: 0, target: 0, axis: 'y', span: 1.2 });
    this.note('door-hinge');
  }

  slideDoor(id: string, x: number, y: number, z: number, axis: 'x' | 'z', span = 2.2): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(axis === 'x' ? 1 : 0.08, 1.2, axis === 'z' ? 1 : 0.08).setCollisionGroups(groups(COL.world, 0xffff)), body);
    const mesh = new THREE.Mesh(this.rounded(axis === 'x' ? 2 : 0.12, 2.4, axis === 'z' ? 2 : 0.12), this.mats.get('metalDark'));
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    this.track(mesh);
    this.doors.push({ id, body, mesh, mode: 'slide', base: new THREE.Vector3(x, y, z), open: 0, target: 0, axis, span });
    this.note('sliding-door');
  }

  elevator(id: string, x: number, z: number, y0: number, y1: number): void {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y0, z));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.12, 1.1).setFriction(0.9).setCollisionGroups(groups(COL.world, 0xffff)), body);
    const mesh = new THREE.Mesh(this.rounded(2.2, 0.2, 2.2), this.mats.get('hazard'));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(x, y0, z);
    this.track(mesh);
    this.doors.push({ id, body, mesh, mode: 'elevator', base: new THREE.Vector3(x, y0, z), open: 0, target: 0, axis: 'y', span: y1 - y0 });
    this.block(x, (y0 + y1) / 2, z - 1.3, 0.12, y1 - y0 + 0.4, 0.12, 'trim');
    this.note('elevator');
  }

  seesaw(x: number, z: number): void {
    const stand = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0.45, z));
    const plank = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.72, z).setLinearDamping(0.2).setAngularDamping(0.6).setCanSleep(false));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 0.06, 0.28).setDensity(40).setFriction(0.8), plank);
    const joint = this.world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), stand, plank, true);
    (joint as RAPIER.RevoluteImpulseJoint).setLimits(-0.45, 0.45);
    const mesh = new THREE.Mesh(this.rounded(3.2, 0.1, 0.56), this.mats.get('hazard'));
    mesh.castShadow = true;
    mesh.position.set(x, 0.72, z);
    this.track(mesh);
    this.doors.push({ id: `seesaw-${this.next()}`, body: plank, mesh, mode: 'hinge', base: new THREE.Vector3(x, 0.72, z), open: 0, target: 0, axis: 'z', span: 0 });
    this.block(x, 0.25, z, 0.3, 0.5, 0.3, 'metal');
    this.note('seesaw');
  }

  wreckingBall(x: number, y: number, z: number): void {
    const anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const ball = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y - 3.2, z).setLinearDamping(0.05).setAngularDamping(0.2).setCanSleep(false).setCcdEnabled(true));
    this.world.createCollider(RAPIER.ColliderDesc.ball(0.42).setDensity(400).setFriction(0.4).setRestitution(0.05), ball);
    this.world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 3.2, z: 0 }), anchor, ball, true);
    ball.setLinvel({ x: 3.5, y: 0, z: 0.6 }, true);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), this.mats.get('metalDark'));
    mesh.castShadow = true;
    this.track(mesh);
    const prop: SimProp = {
      id: this.next(),
      def: SPAWN_BY_ID.ball,
      body: ball,
      mesh,
      hp: 9999,
      removed: false,
      friction: 0.4,
      fixed: false,
    };
    ball.userData = { prop: prop.id };
    this.props.push(prop);
    this.note('wrecking-ball');
  }

  pendulumLamp(x: number, y: number, z: number): void {
    const anchor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const lamp = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y - 1.4, z).setLinearDamping(0.1).setAngularDamping(0.2));
    this.world.createCollider(RAPIER.ColliderDesc.ball(0.18).setDensity(80).setFriction(0.3).setRestitution(0.2), lamp);
    this.world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 1.4, z: 0 }), anchor, lamp, true);
    lamp.setLinvel({ x: 1.2, y: 0, z: 0 }, true);
    const mesh = buildProp(SPAWN_BY_ID.lamp, this.mats);
    this.track(mesh);
    const prop: SimProp = { id: this.next(), def: SPAWN_BY_ID.lamp, body: lamp, mesh, hp: 30, removed: false, friction: 0.4, fixed: false };
    lamp.userData = { prop: prop.id };
    this.props.push(prop);
    this.note('hanging-pendulum');
  }

  conveyor(x: number, z: number, length = 6): void {
    this.block(x, 0.35, z, 1.2, 0.3, length, 'metalDark', 0, 0.2);
    this.zone('conveyor', x, 0.7, z, 1.1, 0.6, length, new THREE.Vector3(0, 0, -1), 2.4);
    for (let i = -length / 2; i < length / 2; i += 0.45) this.trim(x, 0.52, z + i, 1.05, 0.03, 0.08);
    this.note('conveyor');
  }

  fan(x: number, z: number, yaw = 0): void {
    this.block(x, 0.8, z, 0.4, 1.4, 0.4, 'metal');
    const dir = new THREE.Vector3(-Math.sin(yaw), 0.1, -Math.cos(yaw));
    this.zone('fan', x + dir.x * 2, 1, z + dir.z * 2, 2.2, 1.6, 4, dir, 18);
    this.note('fan-wind');
  }

  ice(x: number, z: number, w = 6, d = 6): void {
    this.slab(x, 0.02, z, w, d, 'ceramic', 0.8);
    this.zone('ice', x, 0.6, z, w, 1.2, d, new THREE.Vector3(0, 1, 0), 0.02);
    this.note('friction-zone');
  }

  spring(x: number, z: number): void {
    this.block(x, 0.08, z, 1.4, 0.16, 1.4, 'hazard', 0, 0.6);
    this.zone('spring', x, 0.5, z, 1.3, 0.8, 1.3, new THREE.Vector3(0, 1, 0), 9);
    this.note('bounce-pad');
  }

  magnet(x: number, y: number, z: number): void {
    this.block(x, y, z, 0.8, 0.25, 0.8, 'copper');
    this.zone('magnet', x, y - 1.2, z, 3, 2.4, 3, new THREE.Vector3(0, 1, 0), 26);
    this.note('magnet-crane');
  }

  turbine(x: number, z: number): void {
    this.block(x, 0.3, z, 1.2, 0.3, 1.2, 'metal');
    this.zone('turbine', x, 1, z, 1.6, 1.4, 1.6, new THREE.Vector3(0, 1, 0), 14);
    const blades = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.16), this.mats.get('trim'));
    blades.position.set(x, 1.1, z);
    blades.name = 'turbine-visual';
    blades.castShadow = true;
    this.track(blades);
    this.note('turbine-hazard');
  }

  pressure(x: number, z: number, link: string): void {
    this.block(x, 0.05, z, 1.2, 0.08, 1.2, 'hazard');
    this.zone('plate', x, 0.4, z, 1.1, 0.7, 1.1, new THREE.Vector3(0, 1, 0), 1, link);
    this.note('pressure-plate');
  }

  dominos(x: number, z: number, count = 8): void {
    for (let i = 0; i < count; i++) this.spawn('shield', x, 0.7, z - i * 0.55, 0);
    this.note('domino');
  }

  stack(x: number, z: number, n = 4): void {
    for (let i = 0; i < n; i++) this.spawn('crate', x, 0.45 + i * 0.92, z);
    this.note('stack-collapse');
    this.note('mass-variation');
  }

  private track(...objects: THREE.Object3D[]): void {
    for (const object of objects) {
      this.scene.add(object);
      this.owned.push(object);
    }
  }

  /** Static slope the operator can walk. Pitched so the −Z end sits higher. */
  ramp(x: number, y: number, z: number): void {
    const pitch = -0.3;
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, 0));
    const geometry = this.rounded(3.2, 0.22, 7.2).clone();
    geometry.userData.shared = false;
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.9, z), quat, new THREE.Vector3(1, 1, 1)));
    const uv = geometry.getAttribute('uv');
    if (uv) geometry.setAttribute('uv2', uv);
    const bucket = this.batches.get('concrete') ?? { material: this.mats.get('concrete'), geos: [] };
    bucket.geos.push(geometry);
    this.batches.set('concrete', bucket);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1.6, 0.11, 3.6)
        .setTranslation(x, y + 0.9, z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setFriction(0.92)
        .setCollisionGroups(groups(COL.world, 0xffff)),
      this.fixed,
    );
  }

  flush(): void {
    for (const bucket of this.batches.values()) {
      const merged = mergeSolid(bucket.geos);
      const geometries = merged ? [merged] : bucket.geos;
      for (const geometry of geometries) {
        const uv = geometry.getAttribute('uv');
        if (uv && !geometry.getAttribute('uv2')) geometry.setAttribute('uv2', uv);
        const mesh = new THREE.Mesh(geometry, bucket.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.track(mesh);
      }
    }
    this.batches.clear();
  }

  disposeVisuals(): void {
    for (const object of this.owned) disposeTree(object);
    this.owned = [];
  }
}
