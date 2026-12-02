import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { AudioBus } from '../audio/audio';
import { isInteraction } from '../core/interact';
import { clamp, damp, forwardFromYaw, groups, hashString, quatFromYaw, yawFromForward, COL } from '../core/math';
import { mulberry32 } from '../core/rng';
import { MAP_BY_ID, SPAWN_BY_ID, type Behavior, type GameMode, type RobotKind, type SpawnDef } from '../data/content';
import type { WeaponDef } from '../data/weapons';
import { buildDrone, buildHumanoid, jointAnchors, limbsFor, poseHumanoid, spinWheels } from '../render/models';
import type { Vfx } from '../render/vfx';
import { disposeTree } from '../render/view';
import type { Materials } from '../render/materials';
import { parseGlb } from '../world/glb';
import { buildMap } from '../world/maps';
import { Stage, type DoorRig, type SimProp } from '../world/stage';
import type { Control } from './input';

export interface WeaponMods {
  damage: number;
  rate: number;
  energy: number;
  impulse: number;
}

export interface MatchHooks {
  weapon: () => { def: WeaponDef; mods: WeaponMods };
  audio: AudioBus;
  vfx: Vfx;
  stat: (metric: string, amount: number) => void;
  shake: (amount: number) => void;
  toast: (text: string) => void;
  onDead: () => void;
}

export interface MatchLimits {
  debris: number;
  robots: number;
  projectiles: number;
  lights: number;
  physicsHz: number;
}

interface LimbBody {
  name: string;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  joint: RAPIER.RevoluteImpulseJoint | null;
  parent: string | null;
}

interface Robot {
  id: number;
  kind: RobotKind;
  def: SpawnDef;
  body: RAPIER.RigidBody | null;
  visual: THREE.Group;
  pivots: Record<string, THREE.Group> | null;
  ragdollRoot: THREE.Group | null;
  limbs: LimbBody[];
  hp: number;
  poise: number;
  yaw: number;
  phase: number;
  behavior: Behavior;
  waypoint: number;
  attack: number;
  arm: number;
  removed: boolean;
  killed: boolean;
  limp: boolean;
  motors: boolean;
  corpse: number;
}

interface Shot {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  damage: number;
  impulse: number;
  radius: number;
  life: number;
  color: string;
  explosive: boolean;
  mesh: THREE.Object3D;
}

interface Field {
  kind: 'attractor' | 'cryo';
  x: number; y: number; z: number;
  radius: number;
  power: number;
  life: number;
  mesh: THREE.Mesh;
}

interface Mine {
  x: number; y: number; z: number;
  radius: number;
  damage: number;
  impulse: number;
  life: number;
  arm: number;
  mesh: THREE.Object3D;
}

interface Debris {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  life: number;
}

interface Boom {
  x: number; y: number; z: number;
  radius: number;
  force: number;
  damage: number;
  chain: boolean;
}

interface Held {
  body: RAPIER.RigidBody;
  distance: number;
  manual: boolean;
  soft: boolean;
}

interface Pose {
  kind: 'player' | 'prop' | 'robot' | 'limb';
  id: number;
  name: string;
  x: number; y: number; z: number;
  qx: number; qy: number; qz: number; qw: number;
  yaw: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Movement reads the camera's horizontal forward every tick.
 * yaw 0 looks down world −Z. right = forward × up, so (0,0,−1) → (1,0,0).
 */
export class Match {
  readonly world: RAPIER.World;
  readonly stage: Stage;
  readonly viewmodel = new THREE.Group();
  readonly bodyVisual: THREE.Group;
  readonly mapId: string;
  readonly mode: GameMode;
  yaw = 0;
  pitch = 0;
  behavior: Behavior;
  wave = 0;
  gravityScale = 1;
  energy = 100;
  health = 100;
  prompt = '';
  kick = 0;
  swing = 0;
  inspect = 0;
  crossSpread = 0.02;
  replaying = false;
  down = 0;
  timeScale = 1;
  private readonly hooks: MatchHooks;
  private readonly limits: MatchLimits;
  private readonly mats: Materials;
  private readonly scene: THREE.Scene;
  private readonly baseGravity: number;
  private readonly seen = new Set<string>();
  private readonly playerBody: RAPIER.RigidBody;
  private readonly playerCollider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly pivots: Record<string, THREE.Group>;
  private readonly robots: Robot[] = [];
  private readonly propById = new Map<number, SimProp>();
  private readonly robotById = new Map<number, Robot>();
  private readonly shots: Shot[] = [];
  private readonly fields: Field[] = [];
  private readonly mines: Mine[] = [];
  private readonly debris: Debris[] = [];
  private readonly booms: Boom[] = [];
  private readonly doomed: SimProp[] = [];
  private readonly iced = new Set<number>();
  private readonly turbines: THREE.Object3D[] = [];
  private readonly reel: Pose[][] = [];
  private readonly debrisGeo = new THREE.BoxGeometry(0.14, 0.08, 0.18);
  private readonly shotGeo = new THREE.SphereGeometry(0.045, 8, 6);
  private control: Control = { forward: 0, strafe: 0, jump: false, sprint: false, fire: false, aim: false, edges: [] };
  private aimCamera: THREE.Camera | null = null;
  private held: Held | null = null;
  private driving: SimProp | null = null;
  private muzzle: THREE.Object3D | null = null;
  private acc = 0;
  private vy = 0;
  private hx = 0;
  private hz = 0;
  private grounded = false;
  private cool = 0;
  private invuln = 0;
  private phase = 0;
  private travel = 0;
  private driveTime = 0;
  private waveTimer = 0;
  private nextId = 100000;
  private wasFire = false;
  private wasAim = false;
  private reelTimer = 0;
  private reelCursor = 0;
  private savedYaw = 0;
  private savedPitch = 0;
  private throwWatch: { body: RAPIER.RigidBody; x: number; z: number; time: number } | null = null;
  private closed = false;
  private selected: SimProp | null = null;

  constructor(scene: THREE.Scene, camera: THREE.Camera, mats: Materials, hooks: MatchHooks, limits: MatchLimits, mapId: string, mode: GameMode, behavior: Behavior) {
    this.scene = scene;
    this.hooks = hooks;
    this.limits = limits;
    this.mats = mats;
    this.mapId = mapId;
    this.mode = mode;
    this.behavior = behavior;
    this.debrisGeo.userData.shared = true;
    this.shotGeo.userData.shared = true;
    const map = MAP_BY_ID[mapId] ?? MAP_BY_ID.grounds;
    this.baseGravity = map.atmosphere.gravity;
    this.world = new RAPIER.World({ x: 0, y: -this.baseGravity, z: 0 });
    this.world.timestep = 1 / limits.physicsHz;
    this.stage = new Stage(this.world, scene, mats, limits.lights, (id) => this.note(id));
    buildMap(map.id, this.stage);
    for (const prop of this.stage.props) this.propById.set(prop.id, prop);
    this.scene.traverse((obj) => {
      if (obj.name === 'turbine-visual') this.turbines.push(obj);
    });
    const start = this.stage.start;
    this.yaw = start.yaw;
    this.playerBody = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z).lockRotations(),
    );
    this.playerBody.userData = { player: true };
    this.playerCollider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.55, 0.32).setTranslation(0, 0.87, 0).setFriction(0.1).setCollisionGroups(groups(COL.player, 0xffff)),
      this.playerBody,
    );
    this.controller = this.world.createCharacterController(0.02);
    this.controller.enableSnapToGround(0.35);
    this.controller.enableAutostep(0.35, 0.24, false);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(82);
    this.controller.setMaxSlopeClimbAngle(0.9);
    this.controller.setSlideEnabled(true);
    const operator = buildHumanoid('sentry', mats);
    this.bodyVisual = operator.group;
    this.pivots = operator.pivots;
    this.bodyVisual.position.set(start.x, start.y, start.z);
    this.bodyVisual.rotation.y = start.yaw;
    scene.add(this.bodyVisual);
    camera.add(this.viewmodel);
    this.note('gravity');
    if (mode === 'lab') {
      for (let i = 0; i < 4; i++) this.spawnRobot(SPAWN_BY_ID.dummy, -3 + i * 2, start.y, start.z - 8, 0);
    } else if (mode === 'challenge') {
      for (let i = 0; i < 3; i++) this.spawnRobot(SPAWN_BY_ID.sentry, -4 + i * 4, start.y, start.z - 10, Math.PI, 'aggressive');
      this.spawn('explosive', start.x + 2, start.y, start.z - 6);
    } else if (mode === 'survival') {
      this.waveTimer = 1.2;
    }
  }

  notes(): string[] {
    return [...this.seen];
  }

  feet(): { x: number; y: number; z: number } {
    const t = this.playerBody.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  get speed(): number {
    return Math.hypot(this.hx, this.hz);
  }

  get isGrounded(): boolean {
    return this.grounded;
  }

  bodyCount(): number {
    return this.world.bodies.len();
  }

  colliderCount(): number {
    return this.world.colliders.len();
  }

  robotCount(): number {
    return this.robots.filter((robot) => !robot.removed && robot.hp > 0).length;
  }

  setControl(control: Control): void {
    this.control = control;
  }

  setBehavior(behavior: Behavior): void {
    this.behavior = behavior;
    for (const robot of this.robots) {
      if (!robot.removed && robot.hp > 0 && robot.kind !== 'dummy') robot.behavior = behavior;
    }
  }

  setGravity(scale: number): void {
    this.gravityScale = clamp(scale, 0.15, 3);
    this.world.gravity.y = -this.baseGravity * this.gravityScale;
    this.note('gravity');
    this.note('adjustable-gravity');
  }

  setTimeScale(scale: number): void {
    this.timeScale = scale;
    if (scale === 0) this.note('time-freeze');
    else if (scale < 1) this.note('slow-motion');
  }

  setBodyVisible(visible: boolean): void {
    this.bodyVisual.visible = visible;
  }

  blockDistance(origin: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    const hit = this.raycast(origin, dir, max, this.playerBody);
    return hit ? hit.toi : null;
  }

  mountWeapon(group: THREE.Group): void {
    this.viewmodel.clear();
    this.viewmodel.add(group);
    this.muzzle = group.getObjectByName('muzzle') ?? null;
  }

  step(dt: number, camera: THREE.Camera): void {
    if (this.closed || this.replaying) return;
    this.aimCamera = camera;
    this.acc += Math.min(0.1, Math.max(0, dt));
    const step = 1 / this.limits.physicsHz;
    this.world.timestep = step;
    let guard = 0;
    while (this.acc >= step && guard < 2) {
      this.tick(step);
      this.acc -= step;
      guard += 1;
    }
    if (guard === 2) this.acc = 0;
  }

  beginReplay(): void {
    if (this.reel.length < 4) {
      this.hooks.toast('Replay needs a few seconds of motion.');
      return;
    }
    this.savedYaw = this.yaw;
    this.savedPitch = this.pitch;
    this.replaying = true;
    this.reelCursor = 0;
  }

  advanceReplay(dt: number): void {
    if (!this.replaying) return;
    this.reelCursor += dt / 0.05;
    const last = this.reel.length - 1;
    if (this.reelCursor >= last) {
      this.applyPoses(this.reel[last]);
      this.yaw = this.savedYaw;
      this.pitch = this.savedPitch;
      this.replaying = false;
      return;
    }
    this.applyPoses(this.reel[Math.floor(this.reelCursor)]);
  }

  spawn(id: string, x?: number, y?: number, z?: number, rotY = 0): void {
    const def = SPAWN_BY_ID[id];
    if (!def) return;
    if (this.stage.props.length > 90) {
      this.hooks.toast('The range is full.');
      return;
    }
    const spot = x === undefined ? this.dropPoint(2.4) : { x, y: y ?? 0, z: z ?? 0 };
    if (def.robot) {
      this.spawnRobot(def, spot.x, spot.y, spot.z, rotY || this.yaw);
      return;
    }
    const prop = this.stage.spawn(id, spot.x, spot.y + def.half[1], spot.z, rotY);
    this.propById.set(prop.id, prop);
    this.selected = prop;
    this.prompt = `Spawned ${def.label}`;
  }

  duplicate(): void {
    const prop = this.selected;
    if (!prop || prop.removed) {
      this.hooks.toast('Nothing selected.');
      return;
    }
    const t = prop.body.translation();
    this.spawn(prop.def.id, t.x + 0.75, t.y, t.z, this.yaw);
  }

  removeSelected(): void {
    const aimed = this.aimedProp();
    const prop = aimed ?? this.selected;
    if (prop && !prop.removed) {
      this.silentRemove(prop);
      return;
    }
    const robot = this.aimedRobot();
    if (robot) this.destroyRobot(robot);
  }

  rotateSelected(): void {
    const prop = this.selected ?? this.aimedProp();
    if (!prop || prop.removed || !prop.body.isDynamic()) return;
    const current = prop.body.rotation();
    const next = new THREE.Quaternion(current.x, current.y, current.z, current.w);
    next.multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 12));
    prop.body.setRotation({ x: next.x, y: next.y, z: next.z, w: next.w }, true);
    this.selected = prop;
  }

  async importGlb(data: ArrayBuffer, label: string): Promise<void> {
    let parsed;
    try {
      parsed = await parseGlb(data, label);
    } catch (error) {
      this.hooks.toast(error instanceof Error ? error.message : 'Could not read that GLB');
      return;
    }
    if (this.closed) return;
    const spot = this.dropPoint(3);
    const y = spot.y + parsed.half[1];
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(spot.x, y, spot.z).setLinearDamping(0.15).setAngularDamping(0.4).setCanSleep(true),
    );
    const volume = parsed.half[0] * parsed.half[1] * parsed.half[2] * 8;
    const hull = parsed.hull ? RAPIER.ColliderDesc.convexHull(parsed.hull) : null;
    const desc = (hull ?? RAPIER.ColliderDesc.cuboid(parsed.half[0], parsed.half[1], parsed.half[2]))
      .setDensity(40 / Math.max(0.05, volume))
      .setFriction(0.55)
      .setRestitution(0.06)
      .setCollisionGroups(groups(COL.prop, 0xffff));
    this.world.createCollider(desc, body);
    parsed.object.position.set(spot.x, y, spot.z);
    this.scene.add(parsed.object);
    const def: SpawnDef = {
      id: 'glb',
      label: parsed.label,
      category: 'interactive',
      mass: 40,
      hp: 90,
      breakable: true,
      explosive: false,
      glass: false,
      metal: true,
      friction: 0.55,
      restitution: 0.06,
      half: parsed.half,
    };
    const prop: SimProp = { id: this.nextId++, def, body, mesh: parsed.object, hp: 90, removed: false, friction: 0.55, fixed: false };
    body.userData = { prop: prop.id };
    this.stage.props.push(prop);
    this.propById.set(prop.id, prop);
    this.selected = prop;
    this.hooks.toast(`Imported ${parsed.label}`);
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.viewmodel.removeFromParent();
    disposeTree(this.bodyVisual);
    for (const robot of this.robots) this.releaseRobotVisual(robot);
    for (const debris of this.debris) debris.mesh.removeFromParent();
    for (const shot of this.shots) shot.mesh.removeFromParent();
    for (const mine of this.mines) mine.mesh.removeFromParent();
    for (const field of this.fields) {
      field.mesh.removeFromParent();
      field.mesh.geometry.dispose();
      (field.mesh.material as THREE.Material).dispose();
    }
    this.stage.disposeVisuals();
    this.world.removeCharacterController(this.controller);
    this.world.free();
  }

  private tick(dt: number): void {
    const control = this.down > 0
      ? { ...this.control, forward: 0, strafe: 0, jump: false, fire: false, aim: false }
      : this.control;
    this.invuln = Math.max(0, this.invuln - dt);
    this.cool = Math.max(0, this.cool - dt);
    this.kick = damp(this.kick, 0, 9, dt);
    this.swing = Math.max(0, this.swing - dt * 3.2);
    this.inspect = Math.max(0, this.inspect - dt);
    this.energy = Math.min(100, this.energy + 18 * dt);
    for (const edge of control.edges) {
      if (edge === 'KeyE') this.interact();
      if (edge === 'KeyG') this.toggleGrab();
      if (edge === 'KeyR') this.rotateSelected();
      if (edge === 'KeyX') this.removeSelected();
      if (edge === 'KeyV') this.inspect = 1.35;
    }
    const ride = this.updateDoors(dt);
    const zones = this.scanZones(dt);
    this.updatePlayer(dt, control, zones, ride);
    this.updateRobots(dt);
    this.updateShots(dt);
    this.updateFields(dt);
    this.updateMines(dt);
    this.updateHold();
    this.fireWeapons(dt, control);
    this.wasFire = control.fire;
    this.wasAim = control.aim;
    this.world.step();
    this.syncVisuals(dt);
    this.breakJoints();
    this.flushEffects();
    this.updateDebris(dt);
    this.updateThrows(dt);
    this.updateWaves(dt);
    this.updatePrompt();
    this.record(dt);
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) this.respawn();
    }
  }

  private updatePlayer(dt: number, control: Control, zones: { ice: boolean; spring: number; fan: THREE.Vector3; belt: THREE.Vector3 }, ride: number): void {
    if (this.driving && !this.driving.removed) {
      this.driveVehicle(dt, control);
      return;
    }
    const fwd = this.flatForward();
    const rightX = -fwd.z;
    const rightZ = fwd.x;
    let wishX = fwd.x * control.forward + rightX * control.strafe;
    let wishZ = fwd.z * control.forward + rightZ * control.strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }
    const speed = control.sprint ? 7.4 : 4.3;
    const blend = !this.grounded ? 2.2 : zones.ice ? 1.15 : 16;
    this.hx = damp(this.hx, wishX * speed + zones.belt.x + zones.fan.x, blend, dt);
    this.hz = damp(this.hz, wishZ * speed + zones.belt.z + zones.fan.z, blend, dt);
    this.vy += zones.fan.y * dt;
    const gravity = this.baseGravity * this.gravityScale;
    if (this.grounded && control.jump) {
      this.vy = 6.5 * Math.sqrt(this.gravityScale);
      this.controller.disableSnapToGround();
    } else if (this.vy <= 0) {
      this.controller.enableSnapToGround(0.35);
    }
    if (zones.spring > 0) this.vy = Math.max(this.vy, zones.spring);
    this.vy -= gravity * dt;
    if (this.grounded && this.vy < 0 && zones.spring === 0) this.vy = 0;
    this.controller.computeColliderMovement(
      this.playerCollider,
      { x: this.hx * dt, y: this.vy * dt + ride, z: this.hz * dt },
      undefined,
      undefined,
      (collider) => collider.handle !== this.playerCollider.handle && !collider.isSensor(),
    );
    const move = this.controller.computedMovement();
    const at = this.playerBody.translation();
    this.playerBody.setNextKinematicTranslation({ x: at.x + move.x, y: at.y + move.y, z: at.z + move.z });
    this.grounded = this.controller.computedGrounded();
    if (this.grounded && this.vy < 0) this.vy = 0;
    this.note('character-collision');
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const hit = this.controller.computedCollision(i);
      if (hit?.collider?.parent()?.isDynamic()) this.note('dynamic-push');
    }
    this.travel += Math.hypot(move.x, move.z);
    if (this.travel >= 1) {
      const whole = Math.floor(this.travel);
      this.travel -= whole;
      this.hooks.stat('distance', whole);
    }
  }

  private driveVehicle(dt: number, control: Control): void {
    const vehicle = this.driving;
    if (!vehicle || vehicle.removed) {
      this.driving = null;
      return;
    }
    const fwd = this.flatForward();
    const rightX = -fwd.z;
    const rightZ = fwd.x;
    const tx = fwd.x * control.forward + rightX * control.strafe;
    const tz = fwd.z * control.forward + rightZ * control.strafe;
    const velocity = vehicle.body.linvel();
    const mass = Math.max(1, vehicle.body.mass());
    vehicle.body.applyImpulse({ x: (tx * 11 - velocity.x) * mass * 0.1, y: 0, z: (tz * 11 - velocity.z) * mass * 0.1 }, true);
    spinWheels(vehicle.mesh, Math.hypot(velocity.x, velocity.z) * dt);
    const seat = vehicle.body.translation();
    this.playerBody.setNextKinematicTranslation({ x: seat.x, y: seat.y + vehicle.def.half[1] + 0.2, z: seat.z });
    this.hx = velocity.x;
    this.hz = velocity.z;
    this.vy = 0;
    this.grounded = true;
    this.driveTime += dt;
    this.note('vehicle-drive');
    if (this.driveTime >= 1) {
      const whole = Math.floor(this.driveTime);
      this.driveTime -= whole;
      this.hooks.stat('driveTime', whole);
    }
  }

  private scanZones(dt: number): { ice: boolean; spring: number; fan: THREE.Vector3; belt: THREE.Vector3 } {
    const feet = this.feet();
    const effect = { ice: false, spring: 0, fan: new THREE.Vector3(), belt: new THREE.Vector3() };
    const bodies: RAPIER.RigidBody[] = [];
    for (const prop of this.stage.props) if (!prop.removed) bodies.push(prop.body);
    for (const robot of this.robots) if (robot.body && !robot.removed) bodies.push(robot.body);
    for (const debris of this.debris) bodies.push(debris.body);
    for (const zone of this.stage.zones) {
      const playerIn = this.inside(zone.min, zone.max, feet.x, feet.y + 0.8, feet.z);
      if (playerIn && zone.kind === 'ice') effect.ice = true;
      if (playerIn && zone.kind === 'spring') effect.spring = zone.power;
      if (playerIn && zone.kind === 'fan') effect.fan.addScaledVector(zone.dir, zone.power);
      if (playerIn && zone.kind === 'conveyor') effect.belt.addScaledVector(zone.dir, zone.power);
      if (playerIn && zone.kind === 'turbine') this.damagePlayer(10 * dt, zone.dir);
      for (const body of bodies) {
        if (!body.isDynamic()) continue;
        const p = body.translation();
        if (!this.inside(zone.min, zone.max, p.x, p.y, p.z)) continue;
        const velocity = body.linvel();
        if (zone.kind === 'conveyor') {
          body.setLinvel({ x: velocity.x + zone.dir.x * zone.power * dt * 3, y: velocity.y, z: velocity.z + zone.dir.z * zone.power * dt * 3 }, true);
        } else if (zone.kind === 'fan') {
          body.applyImpulse({ x: zone.dir.x * zone.power * dt, y: zone.dir.y * zone.power * dt, z: zone.dir.z * zone.power * dt }, true);
        } else if (zone.kind === 'spring' && velocity.y < zone.power) {
          body.setLinvel({ x: velocity.x, y: zone.power, z: velocity.z }, true);
        } else if (zone.kind === 'magnet') {
          const prop = this.propFromBody(body);
          const robot = this.robotFromBody(body);
          const metal = prop?.def.metal || robot?.def.metal;
          if (metal) {
            const dx = (zone.min.x + zone.max.x) / 2 - p.x;
            const dy = (zone.min.y + zone.max.y) / 2 - p.y;
            const dz = (zone.min.z + zone.max.z) / 2 - p.z;
            const len = Math.hypot(dx, dy, dz) || 1;
            body.applyImpulse({ x: dx / len * zone.power * dt, y: dy / len * zone.power * dt, z: dz / len * zone.power * dt }, true);
          }
        } else if (zone.kind === 'turbine') {
          body.applyImpulse({ x: (Math.random() - 0.5) * zone.power * dt, y: zone.power * dt * 0.2, z: (Math.random() - 0.5) * zone.power * dt }, true);
          const prop = this.propFromBody(body);
          if (prop) this.hurtProp(prop, 16 * dt, 2, { x: 0, y: 1, z: 0 }, p);
          const robot = this.robotFromBody(body);
          if (robot) this.hurtRobot(robot, 18 * dt, 4, { x: 0, y: 1, z: 0 }, p, body);
        } else if (zone.kind === 'ice' && !this.iced.has(body.handle)) {
          this.iced.add(body.handle);
          body.collider(0)?.setFriction(0.04);
        }
      }
    }
    const plates = new Map<string, boolean>();
    for (const zone of this.stage.zones) {
      if (zone.kind !== 'plate' || !zone.link) continue;
      let hot = this.inside(zone.min, zone.max, feet.x, feet.y + 0.4, feet.z);
      if (!hot) {
        for (const body of bodies) {
          const p = body.translation();
          if (this.inside(zone.min, zone.max, p.x, p.y, p.z)) {
            hot = true;
            break;
          }
        }
      }
      if (hot) plates.set(zone.link, true);
      else if (!plates.has(zone.link)) plates.set(zone.link, false);
    }
    for (const [id, hot] of plates) {
      const door = this.stage.doors.find((entry) => entry.id === id);
      if (door) door.target = hot ? 1 : 0;
    }
    return effect;
  }

  private updateDoors(dt: number): number {
    let ride = 0;
    const feet = this.feet();
    for (const door of this.stage.doors) {
      if (door.mode === 'hinge') continue;
      const previous = door.open;
      door.open = damp(door.open, door.target, door.mode === 'elevator' ? 2.4 : 6, dt);
      const next = door.base.clone();
      next[door.axis] += door.open * door.span;
      door.body.setNextKinematicTranslation(next);
      door.mesh.position.copy(next);
      if (door.mode === 'elevator') {
        const dy = (door.open - previous) * door.span;
        const planar = Math.hypot(feet.x - door.base.x, feet.z - door.base.z);
        const top = door.base.y + previous * door.span;
        if (planar < 1.35 && Math.abs(feet.y - top) < 0.8) ride += dy;
      }
    }
    return ride;
  }

  private updateRobots(dt: number): void {
    const feet = this.feet();
    for (const robot of this.robots) {
      if (robot.removed || !robot.body || robot.hp <= 0) continue;
      robot.phase += dt * 6;
      robot.attack = Math.max(0, robot.attack - dt);
      const position = robot.body.translation();
      const toX = feet.x - position.x;
      const toZ = feet.z - position.z;
      const dist = Math.hypot(toX, toZ);
      let targetX = position.x;
      let targetZ = position.z;
      let moving = 0;
      const engage = robot.behavior === 'aggressive' ? 26 : robot.behavior === 'defensive' ? 11 : 0;
      if (robot.kind !== 'dummy' && robot.behavior !== 'passive' && robot.behavior !== 'dummy' && dist < engage) {
        targetX = feet.x;
        targetZ = feet.z;
        moving = 1;
        if (dist < 18 && robot.attack <= 0 && this.mode !== 'sandbox') this.robotShoot(robot, position);
        else if (dist < 18 && robot.attack <= 0 && robot.behavior === 'aggressive') this.robotShoot(robot, position);
      } else if (robot.behavior === 'patrol' || robot.behavior === 'defensive') {
        const points = this.stage.patrol;
        if (points.length) {
          const point = points[robot.waypoint % points.length];
          targetX = point.x;
          targetZ = point.z;
          if (Math.hypot(point.x - position.x, point.z - position.z) < 1.2) robot.waypoint += 1;
          moving = 1;
        }
      }
      const dx = targetX - position.x;
      const dz = targetZ - position.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.35 && robot.kind !== 'dummy') {
        const speed = robot.kind === 'drone' ? 3.3 : robot.kind === 'bruiser' ? 1.55 : robot.kind === 'enforcer' ? 2.05 : 2.55;
        robot.yaw = this.turnYaw(robot.yaw, yawFromForward({ x: dx / len, y: 0, z: dz / len }), dt);
        const facing = forwardFromYaw(robot.yaw);
        const lift = robot.kind === 'drone' ? (2.3 + Math.sin(robot.phase) * 0.25 - position.y) * 2 : robot.body.linvel().y;
        robot.body.setLinvel({ x: facing.x * speed * moving, y: robot.kind === 'drone' ? lift : lift, z: facing.z * speed * moving }, true);
      } else if (robot.kind === 'drone') {
        const lift = (2.3 - position.y) * 2;
        robot.body.setLinvel({ x: 0, y: lift, z: 0 }, true);
      }
      if (robot.poise < 40) robot.poise = Math.min(40, robot.poise + dt * 6);
    }
  }

  private robotShoot(robot: Robot, position: { x: number; y: number; z: number }): void {
    robot.attack = robot.kind === 'drone' ? 1.4 : 0.85;
    const origin = new THREE.Vector3(position.x, position.y + (robot.kind === 'drone' ? 0.2 : 1.45), position.z);
    const feet = this.feet();
    const dir = new THREE.Vector3(feet.x - origin.x, feet.y + 1.2 - origin.y, feet.z - origin.z).normalize();
    const hit = this.raycast(origin, dir, 24, robot.body);
    this.hooks.vfx.tracer(origin, hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : origin.clone().addScaledVector(dir, 24), '#ffb15a');
    this.hooks.audio.play('blaster', origin, 0.35);
    if (hit && hit.collider.parent() === this.playerBody) {
      this.damagePlayer(robot.kind === 'bruiser' ? 14 : 8, dir);
      this.note('hitscan-impulse');
    }
  }

  private fireWeapons(dt: number, control: Control): void {
    const { def, mods } = this.hooks.weapon();
    this.crossSpread = def.spread * (control.aim && def.mode !== 'gravity' ? 0.45 : 1);
    if (this.inspect > 0 || this.down > 0) return;
    if (def.mode === 'gravity') {
      this.gravityTool(def, mods, control);
      return;
    }
    if (def.mode === 'beam' && control.fire) {
      this.beam(def, mods, dt);
      return;
    }
    if (control.aim && !this.wasAim && (def.id === 'wellhook' || def.id === 'event-horizon')) {
      if (def.id === 'wellhook') this.pulseAt(this.aimPoint(def.range), def.radius, def.impulse, def.damage * 0.4, '#9eb6ff');
      else this.plantField('attractor', this.aimPoint(def.range), def.radius, def.impulse, 3.5);
    }
    if (!control.fire || this.cool > 0) return;
    const cost = def.energy * mods.energy;
    if (this.energy < cost) return;
    this.energy -= cost;
    this.cool = 1 / Math.max(0.2, def.rate * mods.rate);
    this.kick += def.recoil;
    this.pitch += def.recoil * 0.35;
    this.pitch = clamp(this.pitch, -1.25, 1.25);
    const damage = def.damage * mods.damage;
    const impulse = def.impulse * mods.impulse;
    if (def.mode === 'hitscan') this.blastRay(damage, impulse, def.range, def.color, 'hitscan');
    else if (def.mode === 'pellet') {
      for (let i = 0; i < def.pellets; i++) this.blastRay(damage, impulse, def.range, def.color, 'pellet', def.spread, i === 0 && def.id === 'storm-basket' ? def.radius : 0);
      this.hooks.audio.play('scatter', this.muzzlePoint(), 0.8);
    } else if (def.mode === 'projectile') this.launch(def, damage, impulse, def.id === 'apology');
    else if (def.mode === 'rail') this.rail(def, damage, impulse);
    else if (def.mode === 'melee') this.melee(def, damage, impulse);
    else if (def.mode === 'pulse') this.pulseAt(this.aimPoint(def.range), def.radius, impulse, damage, def.color);
    else if (def.mode === 'mine') this.plantMine(def, damage, impulse);
    else if (def.mode === 'attractor') this.plantField('attractor', this.aimPoint(def.range), def.radius, impulse, 3.2);
    else if (def.mode === 'chain') this.chain(def, damage, impulse);
    else if (def.mode === 'cryo') this.plantField('cryo', this.aimPoint(def.range), def.radius, def.id === 'still-life' ? 14 : 7, def.id === 'still-life' ? 4.5 : 3);
    this.hooks.shake(def.recoil * 1.6);
  }

  private gravityTool(def: WeaponDef, mods: WeaponMods, control: Control): void {
    const limit = (def.id === 'mass-courtesy' || def.id === 'event-horizon' ? 2200 : 80 + def.impulse * mods.impulse * 40);
    if (control.fire && !this.wasFire && !this.held) this.tryGrab(limit, false, def.id === 'soft-anchor');
    if (!control.fire && this.wasFire && this.held && !this.held.manual) this.throwHeld(6 + def.impulse * mods.impulse * 0.35);
    if (control.aim && !this.wasAim && def.id === 'wellhook') this.pulseAt(this.aimPoint(def.range), def.radius, def.impulse, def.damage, def.color);
    if (control.aim && !this.wasAim && def.id === 'event-horizon') this.plantField('attractor', this.aimPoint(def.range), def.radius || 6, 16, 4);
  }

  private toggleGrab(): void {
    if (this.held) this.throwHeld(14);
    else this.tryGrab(2400, true, false);
  }

  private tryGrab(limit: number, manual: boolean, soft: boolean): void {
    const camera = this.aimCamera;
    if (!camera) return;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    camera.getWorldPosition(origin);
    camera.getWorldDirection(dir);
    const hit = this.raycast(origin, dir, 18, this.playerBody);
    const body = hit?.collider.parent();
    if (!body?.isDynamic()) return;
    if (body.mass() > limit) {
      this.hooks.toast('Too heavy for this tool.');
      this.push(body, dir, 6, hit ? { x: hit.x, y: hit.y, z: hit.z } : undefined);
      return;
    }
    this.held = { body, distance: clamp(hit?.toi ?? 3, 2.2, 4.8), manual, soft };
    this.note('gravity-carry');
    this.hooks.audio.play('equip', origin, 0.4);
  }

  private updateHold(): void {
    if (!this.held) return;
    const body = this.held.body;
    if (!body.isDynamic()) {
      this.held = null;
      return;
    }
    const camera = this.aimCamera;
    if (!camera) return;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    camera.getWorldPosition(origin);
    camera.getWorldDirection(dir);
    const hold = origin.addScaledVector(dir, this.held.distance);
    const at = body.translation();
    body.setLinvel({ x: (hold.x - at.x) * 10, y: (hold.y - at.y) * 10, z: (hold.z - at.z) * 10 }, true);
    if (this.held.soft) body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.note('gravity-carry');
  }

  private throwHeld(speed: number): void {
    if (!this.held) return;
    const camera = this.aimCamera;
    const dir = new THREE.Vector3(0, 0.1, -1);
    if (camera) camera.getWorldDirection(dir);
    const body = this.held.body;
    const at = body.translation();
    body.setLinvel({ x: dir.x * speed, y: dir.y * speed, z: dir.z * speed }, true);
    this.throwWatch = { body, x: at.x, z: at.z, time: 1.4 };
    this.held = null;
    this.note('gravity-throw');
    this.hooks.stat('throws', 1);
    this.hooks.audio.play('throw', at, 0.7);
  }

  private blastRay(damage: number, impulse: number, range: number, color: string, kind: 'hitscan' | 'pellet', spread = 0, pop = 0): void {
    const origin = this.muzzlePoint();
    const dir = this.shotDirection(spread);
    const hit = this.raycast(origin, dir, range, this.playerBody);
    const end = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : origin.clone().addScaledVector(dir, Math.min(range, 40));
    this.hooks.vfx.tracer(origin, end, color);
    if (kind === 'hitscan') {
      this.note('hitscan-impulse');
      this.hooks.audio.play('blaster', origin, 0.55);
    }
    if (!hit) return;
    this.applyHit(hit.collider, end, dir, damage, impulse);
    if (pop > 0) this.pulseAt(end, pop, impulse * 0.35, damage * 0.25, color);
  }

  private beam(def: WeaponDef, mods: WeaponMods, dt: number): void {
    const cost = def.energy * mods.energy * dt;
    if (this.energy < cost) return;
    this.energy -= cost;
    const origin = this.muzzlePoint();
    const dir = this.shotDirection(def.spread);
    const hit = this.raycast(origin, dir, def.range, this.playerBody);
    const end = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : origin.clone().addScaledVector(dir, def.range);
    this.hooks.vfx.tracer(origin, end, def.color);
    if (hit) this.applyHit(hit.collider, end, dir, def.damage * mods.damage * dt * 8, def.impulse * mods.impulse * dt);
    this.hooks.audio.play('blaster', origin, 0.2);
  }

  private launch(def: WeaponDef, damage: number, impulse: number, explosive: boolean): void {
    if (this.shots.length >= this.limits.projectiles) this.shots.shift()?.mesh.removeFromParent();
    const origin = this.muzzlePoint();
    const dir = this.shotDirection(def.spread);
    const speed = Math.max(12, def.speed);
    const mesh = new THREE.Mesh(this.shotGeo, this.mats.glow(def.color, 3));
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.shots.push({
      x: origin.x, y: origin.y, z: origin.z,
      vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed,
      damage, impulse, radius: explosive ? def.radius : 0, life: 2.4, color: def.color, explosive, mesh,
    });
    this.hooks.audio.play(explosive ? 'pulse' : 'blaster', origin, 0.5);
  }

  private updateShots(dt: number): void {
    const gravity = this.baseGravity * this.gravityScale;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      shot.life -= dt;
      if (shot.vy > -40 && Math.hypot(shot.vx, shot.vy, shot.vz) < 90) shot.vy -= gravity * dt;
      const speed = Math.hypot(shot.vx, shot.vy, shot.vz) || 1;
      const dir = new THREE.Vector3(shot.vx / speed, shot.vy / speed, shot.vz / speed);
      const dist = speed * dt;
      const hit = this.raycast(new THREE.Vector3(shot.x, shot.y, shot.z), dir, dist, this.playerBody);
      if (hit || shot.life <= 0) {
        const point = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : new THREE.Vector3(shot.x, shot.y, shot.z);
        if (hit) {
          this.note('projectile-impact');
          if (shot.explosive || shot.radius > 0.4) this.queueBoom(point, Math.max(shot.radius, 1.5), shot.impulse, shot.damage, false);
          else this.applyHit(hit.collider, point, dir, shot.damage, shot.impulse);
        }
        shot.mesh.removeFromParent();
        this.shots.splice(i, 1);
        continue;
      }
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      shot.z += shot.vz * dt;
      shot.mesh.position.set(shot.x, shot.y, shot.z);
    }
  }

  private rail(def: WeaponDef, damage: number, impulse: number): void {
    const origin = this.muzzlePoint();
    const dir = this.shotDirection(def.spread);
    const ray = new RAPIER.Ray(origin, dir);
    const hits: RAPIER.RayColliderIntersection[] = [];
    this.world.intersectionsWithRay(ray, def.range, true, (hit) => {
      hits.push(hit);
      return hits.length < 8;
    }, undefined, undefined, undefined, this.playerBody);
    hits.sort((a, b) => a.timeOfImpact - b.timeOfImpact);
    let pierced = 0;
    let end = origin.clone().addScaledVector(dir, Math.min(def.range, 80));
    for (const hit of hits) {
      const point = ray.pointAt(hit.timeOfImpact);
      end = new THREE.Vector3(point.x, point.y, point.z);
      this.applyHit(hit.collider, end, dir, damage * (1 - pierced * 0.12), impulse);
      pierced += 1;
      if (hit.collider.parent() === this.stage.fixed || pierced >= 5) break;
    }
    this.hooks.vfx.tracer(origin, end, def.color);
    this.hooks.audio.play('rail', origin, 0.8);
    this.note('rail-pierce');
    this.hooks.shake(0.45);
  }

  private melee(def: WeaponDef, damage: number, impulse: number): void {
    this.swing = 1;
    this.note('blade-impulse');
    this.hooks.audio.play('blade', this.feet(), 0.7);
    const fwd = this.flatForward();
    const center = this.feet();
    const x = center.x + fwd.x * 1.35;
    const y = center.y + 1.15;
    const z = center.z + fwd.z * 1.35;
    const reach = def.range + 0.4;
    for (const prop of this.stage.props) {
      if (prop.removed) continue;
      const p = prop.body.translation();
      if (Math.hypot(p.x - x, p.y - y, p.z - z) < reach + prop.def.half[0]) this.hurtProp(prop, damage, impulse, fwd, p);
    }
    for (const robot of this.robots) {
      if (robot.removed) continue;
      const p = robot.body ? robot.body.translation() : robot.visual.position;
      if (Math.hypot(p.x - x, (p.y + 1) - y, p.z - z) < reach + 0.6) this.hurtRobot(robot, damage, impulse, fwd, p, robot.body);
    }
    this.hooks.vfx.tracer(new THREE.Vector3(center.x, y, center.z), new THREE.Vector3(x + fwd.x * reach, y, z + fwd.z * reach), def.color);
  }

  private chain(def: WeaponDef, damage: number, impulse: number): void {
    const origin = this.muzzlePoint();
    const dir = this.shotDirection(0);
    const hit = this.raycast(origin, dir, def.range, this.playerBody);
    if (!hit) {
      this.hooks.vfx.tracer(origin, origin.clone().addScaledVector(dir, 8), def.color);
      return;
    }
    const first = new THREE.Vector3(hit.x, hit.y, hit.z);
    this.hooks.vfx.tracer(origin, first, def.color);
    this.applyHit(hit.collider, first, dir, damage, impulse);
    this.note('chain-lightning');
    const jumps: THREE.Vector3[] = [first];
    for (let n = 0; n < 3; n++) {
      const from = jumps[jumps.length - 1];
      let best: THREE.Vector3 | null = null;
      let bestD = def.radius;
      const consider = (p: { x: number; y: number; z: number }) => {
        const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
        if (d < 0.4 || d > bestD) return;
        bestD = d;
        best = new THREE.Vector3(p.x, p.y, p.z);
      };
      for (const prop of this.stage.props) if (!prop.removed) consider(prop.body.translation());
      for (const robot of this.robots) if (!robot.removed && robot.body) consider(robot.body.translation());
      if (!best) break;
      const point: THREE.Vector3 = best;
      jumps.push(point);
      this.hooks.vfx.tracer(from, point, def.color);
      const step = point.clone().sub(from).normalize();
      const next = this.raycast(from, step, bestD + 0.2, null);
      if (next) this.applyHit(next.collider, point, step, damage * 0.7, impulse * 0.6);
    }
    this.hooks.audio.play('spark', first, 0.8);
  }

  private pulseAt(point: THREE.Vector3, radius: number, force: number, damage: number, color: string): void {
    this.queueBoom({ x: point.x, y: point.y, z: point.z }, Math.max(0.4, radius), force, damage, false);
    this.hooks.vfx.burst('spark', point, color, 16);
    this.hooks.vfx.burst('smoke', point, '#c8d0d8', 8);
    this.hooks.audio.play('pulse', point, 0.75);
    this.hooks.shake(0.3);
  }

  private plantMine(def: WeaponDef, damage: number, impulse: number): void {
    const point = this.aimPoint(def.range);
    const mesh = new THREE.Mesh(this.shotGeo, this.mats.glow(def.color, 2.4));
    mesh.scale.setScalar(2.2);
    mesh.position.copy(point);
    this.scene.add(mesh);
    this.mines.push({ x: point.x, y: point.y, z: point.z, radius: def.radius, damage, impulse, life: 12, arm: 0.45, mesh });
    this.note('mine');
    this.hooks.audio.play('ui', point, 0.5);
  }

  private plantField(kind: 'attractor' | 'cryo', point: THREE.Vector3, radius: number, power: number, life: number): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.4, radius), 18, 12),
      new THREE.MeshBasicMaterial({ color: kind === 'cryo' ? '#b8fff2' : '#ffb45a', transparent: true, opacity: 0.14, depthWrite: false }),
    );
    mesh.position.copy(point);
    this.scene.add(mesh);
    this.fields.push({ kind, x: point.x, y: point.y, z: point.z, radius: Math.max(0.4, radius), power, life, mesh });
    this.note(kind === 'cryo' ? 'cryo-field' : 'attractor');
  }

  private updateFields(dt: number): void {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const field = this.fields[i];
      field.life -= dt;
      field.mesh.scale.setScalar(1 + Math.sin(field.life * 6) * 0.04);
      if (field.life <= 0) {
        field.mesh.removeFromParent();
        field.mesh.geometry.dispose();
        (field.mesh.material as THREE.Material).dispose();
        this.fields.splice(i, 1);
        continue;
      }
      const affect = (body: RAPIER.RigidBody) => {
        if (!body.isDynamic()) return;
        const p = body.translation();
        const dx = field.x - p.x;
        const dy = field.y - p.y;
        const dz = field.z - p.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > field.radius || dist < 0.05) return;
        if (field.kind === 'attractor') body.applyImpulse({ x: dx / dist * field.power * dt, y: dy / dist * field.power * dt, z: dz / dist * field.power * dt }, true);
        else body.setLinearDamping(field.power);
      };
      for (const prop of this.stage.props) if (!prop.removed) affect(prop.body);
      for (const robot of this.robots) {
        if (robot.body && !robot.removed) affect(robot.body);
        for (const limb of robot.limbs) affect(limb.body);
      }
      for (const debris of this.debris) affect(debris.body);
    }
  }

  private updateMines(dt: number): void {
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const mine = this.mines[i];
      mine.life -= dt;
      mine.arm -= dt;
      let trig = mine.life <= 0;
      if (mine.arm <= 0 && !trig) {
        const feet = this.feet();
        if (Math.hypot(feet.x - mine.x, feet.y - mine.y, feet.z - mine.z) < mine.radius) trig = true;
        for (const prop of this.stage.props) {
          if (trig || prop.removed) continue;
          const p = prop.body.translation();
          if (Math.hypot(p.x - mine.x, p.y - mine.y, p.z - mine.z) < mine.radius) trig = true;
        }
      }
      if (!trig) continue;
      this.queueBoom({ x: mine.x, y: mine.y, z: mine.z }, mine.radius, mine.impulse, mine.damage, false);
      mine.mesh.removeFromParent();
      this.mines.splice(i, 1);
      this.hooks.audio.play('explosion', mine, 0.8);
    }
  }

  private applyHit(collider: RAPIER.Collider, point: THREE.Vector3, dir: THREE.Vector3, damage: number, impulse: number): void {
    const body = collider.parent();
    if (body === this.playerBody) {
      this.damagePlayer(damage, dir);
      return;
    }
    const prop = this.propFromBody(body);
    if (prop) {
      this.hurtProp(prop, damage, impulse, dir, point);
      return;
    }
    const robot = this.robotFromBody(body);
    if (robot) {
      this.hurtRobot(robot, damage, impulse, dir, point, body);
      return;
    }
    if (body?.isDynamic()) this.push(body, dir, impulse, point);
    this.hooks.vfx.burst('spark', point, '#ffd0a8', 8);
    this.hooks.vfx.burst('dust', point, '#c8c2b8', 4);
    this.hooks.audio.play('impact', point, 0.45);
    this.hooks.stat('damage', damage);
    this.hooks.stat('runDamage', damage);
  }

  private hurtProp(prop: SimProp, damage: number, impulse: number, dir: { x: number; y: number; z: number }, point: { x: number; y: number; z: number }): void {
    if (prop.removed || (prop.fixed && !prop.def.breakable)) return;
    if (!prop.fixed) this.push(prop.body, dir, impulse, point);
    this.hooks.vfx.burst(prop.def.glass ? 'spark' : 'dust', new THREE.Vector3(point.x, point.y, point.z), prop.def.glass ? '#d5f6ff' : '#ffd0a8', 8);
    this.hooks.audio.play(prop.def.glass ? 'glass' : 'impact', point, 0.5);
    this.hooks.stat('damage', damage);
    this.hooks.stat('runDamage', damage);
    if (!prop.def.breakable) return;
    prop.hp -= damage;
    if (prop.hp <= 0 && !this.doomed.includes(prop)) this.doomed.push(prop);
  }

  private hurtRobot(robot: Robot, damage: number, impulse: number, dir: { x: number; y: number; z: number }, point: { x: number; y: number; z: number }, body: RAPIER.RigidBody | null): void {
    if (robot.removed) return;
    const target = body?.isDynamic() ? body : robot.body;
    if (target) this.push(target, dir, impulse, point);
    this.hooks.vfx.burst('spark', new THREE.Vector3(point.x, point.y, point.z), '#ffb15a', 10);
    this.hooks.audio.play('impact', point, 0.55);
    this.hooks.stat('damage', damage);
    this.hooks.stat('runDamage', damage);
    robot.hp -= damage;
    robot.poise -= damage + impulse * 0.4;
    if (robot.motors && !robot.limp && impulse > 8) {
      robot.limp = true;
      for (const limb of robot.limbs) limb.joint?.configureMotorPosition(0, 0, 0.2);
    }
    if (robot.kind === 'drone' && robot.hp <= 0) {
      this.killRobot(robot);
      this.queueBoom(point, 2.2, 12, 28, true);
      this.releaseDrone(robot);
      return;
    }
    if (robot.body && (robot.hp <= 0 || robot.poise <= 0)) this.makeRagdoll(robot, false);
    if (robot.hp <= 0) this.killRobot(robot);
  }

  private killRobot(robot: Robot): void {
    if (robot.killed) return;
    robot.killed = true;
    robot.corpse = 8;
    this.hooks.stat('kills', 1);
    this.hooks.audio.play('servo', robot.visual.position, 0.6);
  }

  private damagePlayer(amount: number, dir: { x: number; y: number; z: number }): void {
    if (this.invuln > 0 || this.health <= 0 || this.down > 0) return;
    this.health -= amount;
    this.invuln = 0.4;
    this.hx += dir.x * 4;
    this.hz += dir.z * 4;
    this.vy += Math.max(0, dir.y) * 3;
    this.hooks.shake(0.35);
    this.note('player-knockback');
    this.hooks.audio.play('impact', this.feet(), 0.6);
    if (this.health <= 0) {
      this.health = 0;
      this.down = 1.7;
      this.hooks.onDead();
      this.hooks.toast('Operator down');
    }
  }

  private queueBoom(point: { x: number; y: number; z: number }, radius: number, force: number, damage: number, chain: boolean): void {
    this.booms.push({ x: point.x, y: point.y, z: point.z, radius, force, damage, chain });
  }

  private flushEffects(): void {
    let guard = 0;
    while ((this.doomed.length || this.booms.length) && guard < 8) {
      const prop = this.doomed.pop();
      if (prop) this.shatter(prop);
      const boom = this.booms.shift();
      if (boom) this.applyBoom(boom);
      guard += 1;
    }
  }

  private applyBoom(boom: Boom): void {
    this.note('shockwave');
    if (boom.chain) {
      this.note('explosive-chain');
      this.hooks.stat('explosions', 1);
    }
    const origin = new THREE.Vector3(boom.x, boom.y, boom.z);
    this.hooks.vfx.burst('spark', origin, '#ffb15a', 18);
    this.hooks.vfx.burst('smoke', origin, '#b7c0c8', 12);
    this.hooks.vfx.burst('dust', origin, '#d9d3c8', 10);
    this.hooks.audio.play('explosion', origin, 0.85);
    this.hooks.shake(Math.min(0.8, boom.radius * 0.08));
    const hitBody = (body: RAPIER.RigidBody, extra = 0) => {
      const p = body.translation();
      const dx = p.x - boom.x;
      const dy = p.y - boom.y;
      const dz = p.z - boom.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > boom.radius || dist < 0.001) return null;
      const fall = 1 - dist / boom.radius;
      const dir = { x: dx / dist, y: dy / dist + 0.35, z: dz / dist };
      this.push(body, dir, boom.force * fall, p);
      return { fall, dir, point: p, damage: (boom.damage + extra) * fall };
    };
    for (const prop of this.stage.props) {
      if (prop.removed) continue;
      const hit = hitBody(prop.body);
      if (hit) this.hurtProp(prop, hit.damage, boom.force * hit.fall, hit.dir, hit.point);
    }
    for (const robot of this.robots) {
      if (robot.removed) continue;
      const body = robot.body ?? robot.limbs[0]?.body;
      if (!body) continue;
      const hit = hitBody(body);
      if (hit) this.hurtRobot(robot, hit.damage, boom.force * hit.fall, hit.dir, hit.point, body);
    }
    for (const door of this.stage.doors) {
      if (door.mode === 'hinge') hitBody(door.body);
    }
    const feet = this.feet();
    const dx = feet.x - boom.x;
    const dy = feet.y + 1 - boom.y;
    const dz = feet.z - boom.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < boom.radius && dist > 0.001) {
      const fall = 1 - dist / boom.radius;
      this.damagePlayer(boom.damage * fall * 0.45, { x: dx / dist, y: 0.4, z: dz / dist });
    }
  }

  private shatter(prop: SimProp): void {
    if (prop.removed) return;
    prop.removed = true;
    if (this.selected === prop) this.selected = null;
    if (this.driving === prop) this.driving = null;
    if (this.held?.body === prop.body) this.held = null;
    const point = prop.body.translation();
    const explosive = prop.def.explosive;
    const glass = prop.def.glass;
    const furniture = prop.def.category === 'furniture';
    this.world.removeRigidBody(prop.body);
    disposeTree(prop.mesh);
    if (glass) {
      this.note('glass-break');
      this.hooks.stat('glass', 1);
      this.hooks.audio.play('glass', point, 0.8);
    } else if (furniture) {
      this.note('furniture-break');
      this.hooks.stat('props', 1);
    } else {
      this.hooks.stat('props', 1);
    }
    this.note('debris-shatter');
    this.spawnDebris(point, prop.def, glass);
    this.hooks.vfx.burst('dust', new THREE.Vector3(point.x, point.y, point.z), '#d5d0c8', 12);
    if (explosive) this.queueBoom(point, 4.6, 22, 64, true);
  }

  private spawnDebris(point: { x: number; y: number; z: number }, def: SpawnDef, glass: boolean): void {
    const count = glass ? 7 : 5;
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= this.limits.debris) {
        const old = this.debris.shift();
        if (old) {
          this.world.removeRigidBody(old.body);
          old.mesh.removeFromParent();
        }
      }
      const hx = def.half[0] * (0.18 + (i % 3) * 0.05);
      const hy = def.half[1] * 0.16;
      const hz = def.half[2] * 0.2;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(
        point.x + (i - count / 2) * 0.12,
        point.y + (i % 2) * 0.1,
        point.z,
      ).setLinvel((i - 2) * 1.4, 2 + (i % 3), (i % 2 ? -1 : 1) * 1.2).setCanSleep(true).setCcdEnabled(true));
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(Math.max(0.05, hx), Math.max(0.04, hy), Math.max(0.05, hz))
          .setDensity(glass ? 40 : 180)
          .setFriction(0.45)
          .setRestitution(glass ? 0.35 : 0.12)
          .setCollisionGroups(groups(COL.debris, 0xffff)),
        body,
      );
      const mesh = new THREE.Mesh(this.debrisGeo, glass ? this.mats.glass : this.mats.get(i % 2 ? 'rust' : 'wood'));
      mesh.castShadow = true;
      mesh.scale.set(Math.max(0.4, hx * 6), Math.max(0.3, hy * 8), Math.max(0.4, hz * 5));
      this.scene.add(mesh);
      this.debris.push({ body, mesh, life: 7 });
    }
  }

  private updateDebris(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const debris = this.debris[i];
      debris.life -= dt;
      const p = debris.body.translation();
      const r = debris.body.rotation();
      debris.mesh.position.set(p.x, p.y, p.z);
      debris.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (debris.life <= 0) {
        this.world.removeRigidBody(debris.body);
        debris.mesh.removeFromParent();
        this.debris.splice(i, 1);
      }
    }
  }

  private spawnRobot(def: SpawnDef, x: number, y: number, z: number, yaw = 0, behavior = this.behavior): void {
    if (!def.robot) return;
    if (this.robots.filter((robot) => !robot.removed).length >= this.limits.robots) {
      this.hooks.toast('Robot limit reached.');
      return;
    }
    const kind = def.robot;
    const built = kind === 'drone' ? null : buildHumanoid(kind, this.mats);
    const visual = built?.group ?? buildDrone(this.mats);
    visual.position.set(x, y, z);
    visual.rotation.y = yaw;
    this.scene.add(visual);
    const robot: Robot = {
      id: this.nextId++,
      kind,
      def,
      body: null,
      visual,
      pivots: built?.pivots ?? null,
      ragdollRoot: null,
      limbs: [],
      hp: def.hp,
      poise: kind === 'dummy' ? 8 : 40,
      yaw,
      phase: 0,
      behavior: kind === 'dummy' ? 'dummy' : behavior,
      waypoint: 0,
      attack: 1,
      arm: 0.35,
      removed: false,
      killed: false,
      limp: false,
      motors: false,
      corpse: 0,
    };
    this.robots.push(robot);
    this.robotById.set(robot.id, robot);
    if (kind === 'drone') {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + 0.4, z).setGravityScale(0).lockRotations().setLinearDamping(0.35).setCanSleep(false));
      this.world.createCollider(RAPIER.ColliderDesc.ball(0.34).setDensity(40).setCollisionGroups(groups(COL.robot, 0xffff)), body);
      body.userData = { robot: robot.id };
      robot.body = body;
      return;
    }
    if (kind === 'dummy') {
      this.makeRagdoll(robot, true);
      return;
    }
    const scale = kind === 'bruiser' ? 1.14 : kind === 'sentry' ? 0.94 : 1;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).lockRotations().setLinearDamping(0.2).setCanSleep(false).setCcdEnabled(true));
    this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.5 * scale, 0.3 * scale).setTranslation(0, 0.8 * scale, 0).setFriction(0.8).setCollisionGroups(groups(COL.robot, 0xffff)),
      body,
    );
    body.userData = { robot: robot.id };
    robot.body = body;
  }

  private makeRagdoll(robot: Robot, motors: boolean): void {
    if (robot.limbs.length || robot.kind === 'drone') return;
    const origin = robot.body ? robot.body.translation() : { x: robot.visual.position.x, y: robot.visual.position.y, z: robot.visual.position.z };
    const velocity = robot.body ? robot.body.linvel() : { x: 0, y: 0, z: 0 };
    const yaw = robot.yaw;
    const rotation = quatFromYaw(yaw);
    if (robot.body) {
      this.world.removeRigidBody(robot.body);
      robot.body = null;
    }
    robot.visual.updateMatrixWorld(true);
    const root = new THREE.Group();
    this.scene.add(root);
    robot.ragdollRoot = root;
    const limbs = limbsFor(robot.kind);
    const byName = new Map(limbs.map((limb) => [limb.name, limb]));
    const bodies = new Map<string, RAPIER.RigidBody>();
    for (const limb of limbs) {
      const world = this.yawPoint(yaw, limb.center[0], limb.center[1], limb.center[2], origin);
      const hx = limb.size[0] / 2;
      const hy = limb.size[1] / 2;
      const hz = limb.size[2] / 2;
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(world.x, world.y, world.z).setRotation(rotation).setLinvel(velocity.x, velocity.y, velocity.z).setLinearDamping(0.15).setAngularDamping(0.35).setCanSleep(true).setCcdEnabled(limb.mass < 8));
      const volume = Math.max(0.001, limb.size[0] * limb.size[1] * limb.size[2]);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz).setDensity(limb.mass / volume).setFriction(0.7).setCollisionGroups(groups(COL.debris, COL.world | COL.player | COL.prop | COL.debris)),
        body,
      );
      body.userData = { robot: robot.id, limb: limb.name };
      bodies.set(limb.name, body);
      const pivot = robot.pivots?.[limb.name];
      const mesh = pivot?.children[0];
      if (mesh) {
        root.attach(mesh);
        mesh.position.set(world.x, world.y, world.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
        robot.limbs.push({ name: limb.name, body, mesh, joint: null, parent: limb.parent });
      }
    }
    for (const limb of robot.limbs) {
      if (!limb.parent) continue;
      const parentDef = byName.get(limb.parent);
      const childDef = byName.get(limb.name);
      const parentBody = bodies.get(limb.parent);
      if (!parentDef || !childDef || !parentBody) continue;
      const anchors = jointAnchors(parentDef, childDef);
      const joint = this.world.createImpulseJoint(
        RAPIER.JointData.revolute(
          { x: anchors.parentAnchor[0], y: anchors.parentAnchor[1], z: anchors.parentAnchor[2] },
          { x: anchors.childAnchor[0], y: anchors.childAnchor[1], z: anchors.childAnchor[2] },
          { x: childDef.axis[0], y: childDef.axis[1], z: childDef.axis[2] },
        ),
        parentBody,
        limb.body,
        true,
      ) as RAPIER.RevoluteImpulseJoint;
      joint.setLimits(childDef.limits[0], childDef.limits[1]);
      if (motors) {
        joint.configureMotorPosition(0, 240, 32);
        robot.motors = true;
        this.note('active-motors');
      }
      limb.joint = joint;
    }
    robot.visual.visible = false;
    robot.arm = 0.3;
    this.note('ragdoll-joints');
    this.note('robot-ragdoll');
  }

  private breakJoints(): void {
    for (const robot of this.robots) {
      if (robot.removed || !robot.limbs.length) continue;
      robot.arm = Math.max(0, robot.arm - this.world.timestep);
      if (robot.arm > 0) continue;
      for (const limb of robot.limbs) {
        if (!limb.joint || !limb.parent) continue;
        const parent = robot.limbs.find((entry) => entry.name === limb.parent);
        if (!parent) continue;
        const a = limb.body.linvel();
        const b = parent.body.linvel();
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 8) continue;
        this.world.removeImpulseJoint(limb.joint, true);
        limb.joint = null;
        this.note('joint-break');
        this.hooks.stat('joints', 1);
        this.hooks.vfx.burst('spark', limb.mesh.position.clone(), '#ffd2a8', 8);
      }
    }
  }

  private releaseDrone(robot: Robot): void {
    robot.removed = true;
    if (robot.body) {
      const p = robot.body.translation();
      this.spawnDebris(p, robot.def, false);
      this.world.removeRigidBody(robot.body);
      robot.body = null;
    }
    disposeTree(robot.visual);
  }

  private destroyRobot(robot: Robot): void {
    if (robot.removed && !robot.body && !robot.limbs.length) return;
    robot.removed = true;
    robot.hp = 0;
    if (robot.body) this.world.removeRigidBody(robot.body);
    robot.body = null;
    for (const limb of robot.limbs) {
      if (limb.joint) this.world.removeImpulseJoint(limb.joint, true);
      this.world.removeRigidBody(limb.body);
      limb.joint = null;
    }
    this.releaseRobotVisual(robot);
    robot.limbs = [];
  }

  private releaseRobotVisual(robot: Robot): void {
    for (const limb of robot.limbs) disposeTree(limb.mesh);
    robot.ragdollRoot?.removeFromParent();
    disposeTree(robot.visual);
  }

  private syncVisuals(dt: number): void {
    for (const prop of this.stage.props) {
      if (prop.removed) continue;
      const p = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(p.x, p.y, p.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const door of this.stage.doors) {
      if (door.mode !== 'hinge') continue;
      const p = door.body.translation();
      const r = door.body.rotation();
      door.mesh.position.set(p.x, p.y, p.z);
      door.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const blade of this.turbines) blade.rotateY(dt * 8);
    const feet = this.playerBody.translation();
    this.bodyVisual.position.set(feet.x, feet.y, feet.z);
    this.bodyVisual.rotation.y = this.yaw;
    this.phase += dt * (Math.hypot(this.hx, this.hz) > 0.5 ? 9 : 1.5);
    poseHumanoid(this.pivots, this.phase, Math.hypot(this.hx, this.hz) > 0.5 ? 1 : 0);
    for (const robot of this.robots) {
      if (robot.removed) continue;
      if (robot.kind === 'drone') {
        robot.visual.traverse((child) => {
          if (child.name === 'rotor') child.rotateY(dt * 28);
        });
      }
      if (robot.body && robot.hp > 0 && !robot.limbs.length) {
        const p = robot.body.translation();
        robot.visual.position.set(p.x, p.y, p.z);
        robot.visual.rotation.y = robot.yaw;
        if (robot.pivots) poseHumanoid(robot.pivots, robot.phase, robot.behavior === 'passive' || robot.behavior === 'dummy' ? 0 : 1);
      }
      for (const limb of robot.limbs) {
        const p = limb.body.translation();
        const r = limb.body.rotation();
        limb.mesh.position.set(p.x, p.y, p.z);
        limb.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
    }
  }

  private updateWaves(dt: number): void {
    if (this.mode === 'survival') {
      for (const robot of this.robots) {
        if (robot.removed || !robot.killed) continue;
        robot.corpse -= dt;
        if (robot.corpse <= 0) this.destroyRobot(robot);
      }
    }
    if (this.mode !== 'survival' || this.down > 0) return;
    const alive = this.robots.some((robot) => !robot.removed && robot.hp > 0 && robot.kind !== 'dummy');
    if (alive) return;
    this.waveTimer -= dt;
    if (this.waveTimer > 0) return;
    this.wave += 1;
    this.hooks.stat('bestWave', this.wave);
    this.hooks.toast(`Wave ${this.wave}`);
    this.hooks.audio.play('alarm');
    const rng = mulberry32(hashString(`${this.mapId}:${this.wave}`));
    const table = ['sentry', 'sentry', 'enforcer', 'drone', 'bruiser'];
    const count = Math.min(this.limits.robots, 2 + Math.floor(this.wave * 0.7));
    const points = this.stage.patrol.length ? this.stage.patrol : [new THREE.Vector3(-8, 0, -8), new THREE.Vector3(8, 0, -8), new THREE.Vector3(0, 0, -12), new THREE.Vector3(-6, 0, 6)];
    for (let i = 0; i < count; i++) {
      const pick = table[Math.min(table.length - 1, Math.floor(rng() * Math.min(table.length, 2 + Math.floor(this.wave / 2))))];
      const point = points[i % points.length];
      this.spawnRobot(SPAWN_BY_ID[pick], point.x + (rng() - 0.5) * 2, this.stage.start.y, point.z + (rng() - 0.5) * 2, 0, 'aggressive');
    }
    this.waveTimer = 7;
  }

  private updatePrompt(): void {
    if (this.down > 0) {
      this.prompt = 'Restoring operator…';
      return;
    }
    if (this.driving) {
      this.prompt = 'E  Exit vehicle';
      return;
    }
    if (this.held) {
      this.prompt = 'Release to throw';
      return;
    }
    const feet = this.feet();
    let text = '';
    for (const door of this.stage.doors) {
      if (door.span === 0) continue;
      if (Math.hypot(door.mesh.position.x - feet.x, door.mesh.position.z - feet.z) < 2.4) {
        text = door.mode === 'hinge' ? 'Push the door' : 'E  Operate';
      }
    }
    for (const prop of this.stage.props) {
      if (prop.removed || !prop.def.vehicle) continue;
      const p = prop.body.translation();
      if (Math.hypot(p.x - feet.x, p.z - feet.z) < 3) text = 'E  Drive';
    }
    if (this.selected && !this.selected.removed) text = text || `Selected ${this.selected.def.label}`;
    this.prompt = text;
  }

  private interact(): void {
    if (this.driving) {
      const fwd = this.flatForward();
      const at = this.playerBody.translation();
      this.playerBody.setTranslation({ x: at.x + fwd.x * 2.2, y: at.y + 0.2, z: at.z + fwd.z * 2.2 }, true);
      this.playerBody.setNextKinematicTranslation({ x: at.x + fwd.x * 2.2, y: at.y + 0.2, z: at.z + fwd.z * 2.2 });
      this.driving = null;
      return;
    }
    const feet = this.feet();
    let doorPick: DoorRig | null = null;
    let doorDist = 2.6;
    for (const door of this.stage.doors) {
      if (door.mode === 'hinge' || door.span === 0) continue;
      const dist = Math.hypot(door.mesh.position.x - feet.x, door.mesh.position.z - feet.z);
      if (dist < doorDist) {
        doorDist = dist;
        doorPick = door;
      }
    }
    if (doorPick) {
      doorPick.target = doorPick.target > 0.5 ? 0 : 1;
      this.hooks.audio.play('door', doorPick.base, 0.7);
      return;
    }
    let vehicle: SimProp | null = null;
    let best = 3.3;
    for (const prop of this.stage.props) {
      if (prop.removed || !prop.def.vehicle) continue;
      const p = prop.body.translation();
      const dist = Math.hypot(p.x - feet.x, p.z - feet.z);
      if (dist < best) {
        best = dist;
        vehicle = prop;
      }
    }
    if (vehicle) {
      this.driving = vehicle;
      this.note('vehicle-drive');
      this.hooks.toast(`Driving ${vehicle.def.label}`);
    }
  }

  private updateThrows(dt: number): void {
    if (!this.throwWatch) return;
    this.throwWatch.time -= dt;
    const body = this.throwWatch.body;
    if (this.throwWatch.time <= 0 || !body.isDynamic()) {
      const p = body.translation();
      this.hooks.stat('throwBest', Math.hypot(p.x - this.throwWatch.x, p.z - this.throwWatch.z));
      this.throwWatch = null;
    }
  }

  private record(dt: number): void {
    this.reelTimer += dt;
    if (this.reelTimer < 0.05) return;
    this.reelTimer = 0;
    const poses: Pose[] = [];
    const feet = this.playerBody.translation();
    poses.push({ kind: 'player', id: 0, name: '', x: feet.x, y: feet.y, z: feet.z, qx: 0, qy: 0, qz: 0, qw: 1, yaw: this.yaw });
    for (const prop of this.stage.props) {
      if (prop.removed) continue;
      const p = prop.body.translation();
      const r = prop.body.rotation();
      poses.push({ kind: 'prop', id: prop.id, name: '', x: p.x, y: p.y, z: p.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w, yaw: 0 });
    }
    for (const robot of this.robots) {
      if (robot.removed) continue;
      if (robot.body) {
        const p = robot.body.translation();
        poses.push({ kind: 'robot', id: robot.id, name: '', x: p.x, y: p.y, z: p.z, qx: 0, qy: 0, qz: 0, qw: 1, yaw: robot.yaw });
      }
      for (const limb of robot.limbs) {
        const p = limb.body.translation();
        const r = limb.body.rotation();
        poses.push({ kind: 'limb', id: robot.id, name: limb.name, x: p.x, y: p.y, z: p.z, qx: r.x, qy: r.y, qz: r.z, qw: r.w, yaw: 0 });
      }
    }
    this.reel.push(poses);
    if (this.reel.length > 160) this.reel.shift();
  }

  private applyPoses(poses: Pose[]): void {
    for (const pose of poses) {
      if (pose.kind === 'player') {
        this.playerBody.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
        this.yaw = pose.yaw;
      } else if (pose.kind === 'prop') {
        const prop = this.propById.get(pose.id);
        if (!prop || prop.removed) continue;
        prop.body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
        prop.body.setRotation({ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw }, true);
      } else if (pose.kind === 'robot') {
        const robot = this.robotById.get(pose.id);
        if (!robot?.body || robot.removed) continue;
        robot.body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
        robot.yaw = pose.yaw;
      } else {
        const robot = this.robotById.get(pose.id);
        const limb = robot?.limbs.find((entry) => entry.name === pose.name);
        if (!limb) continue;
        limb.body.setTranslation({ x: pose.x, y: pose.y, z: pose.z }, true);
        limb.body.setRotation({ x: pose.qx, y: pose.qy, z: pose.qz, w: pose.qw }, true);
      }
    }
    this.syncVisuals(0.016);
  }

  private respawn(): void {
    const start = this.stage.start;
    this.health = 100;
    this.energy = 100;
    this.vy = 0;
    this.hx = 0;
    this.hz = 0;
    this.down = 0;
    this.playerBody.setTranslation({ x: start.x, y: start.y, z: start.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: start.x, y: start.y, z: start.z });
    this.hooks.toast('Operator restored');
  }

  private silentRemove(prop: SimProp): void {
    if (prop.removed) return;
    prop.removed = true;
    if (this.selected === prop) this.selected = null;
    if (this.driving === prop) this.driving = null;
    this.world.removeRigidBody(prop.body);
    disposeTree(prop.mesh);
  }

  private aimedProp(): SimProp | null {
    const hit = this.aimHit(6);
    return hit ? this.propFromBody(hit.collider.parent()) : null;
  }

  private aimedRobot(): Robot | null {
    const hit = this.aimHit(6);
    return hit ? this.robotFromBody(hit.collider.parent()) : null;
  }

  private aimHit(range: number): { collider: RAPIER.Collider } | null {
    const camera = this.aimCamera;
    if (!camera) return null;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    camera.getWorldPosition(origin);
    camera.getWorldDirection(dir);
    return this.raycast(origin, dir, range, this.playerBody);
  }

  private aimPoint(range: number): THREE.Vector3 {
    const camera = this.aimCamera;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3(0, 0, -1);
    if (camera) {
      camera.getWorldPosition(origin);
      camera.getWorldDirection(dir);
    }
    const hit = this.raycast(origin, dir, range, this.playerBody);
    return hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : origin.addScaledVector(dir, Math.min(range, 12));
  }

  private muzzlePoint(): THREE.Vector3 {
    const point = new THREE.Vector3();
    if (this.muzzle) this.muzzle.getWorldPosition(point);
    else if (this.aimCamera) this.aimCamera.getWorldPosition(point);
    return point;
  }

  private shotDirection(spread: number): THREE.Vector3 {
    const camera = this.aimCamera;
    const dir = new THREE.Vector3(0, 0, -1);
    const origin = new THREE.Vector3();
    if (camera) {
      camera.getWorldDirection(dir);
      camera.getWorldPosition(origin);
    }
    const muzzle = this.muzzlePoint();
    const hit = camera ? this.raycast(origin, dir, 120, this.playerBody) : null;
    const aim = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : origin.clone().addScaledVector(dir, 40);
    const shot = aim.sub(muzzle);
    if (shot.lengthSq() < 0.04) shot.copy(dir);
    shot.normalize();
    if (spread > 0) {
      const rx = (Math.random() - 0.5) * 2 * spread;
      const ry = (Math.random() - 0.5) * 2 * spread;
      const right = new THREE.Vector3(-shot.z, 0, shot.x);
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      right.normalize();
      const up = new THREE.Vector3().crossVectors(right, shot).normalize();
      shot.addScaledVector(right, rx).addScaledVector(up, ry).normalize();
    }
    return shot;
  }

  /** Horizontal camera forward. Falls back to the yaw that is written onto the camera. */
  private flatForward(): THREE.Vector3 {
    const fwd = new THREE.Vector3();
    if (this.aimCamera) this.aimCamera.getWorldDirection(fwd);
    else {
      const fallback = forwardFromYaw(this.yaw);
      fwd.set(fallback.x, 0, fallback.z);
    }
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, -1);
    return fwd.normalize();
  }

  private raycast(origin: THREE.Vector3, dir: THREE.Vector3, max: number, exclude: RAPIER.RigidBody | null): { toi: number; x: number; y: number; z: number; collider: RAPIER.Collider } | null {
    if (max <= 0) return null;
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRayAndGetNormal(ray, max, true, undefined, undefined, undefined, exclude ?? undefined);
    if (!hit) return null;
    const point = ray.pointAt(hit.timeOfImpact);
    return { toi: hit.timeOfImpact, x: point.x, y: point.y, z: point.z, collider: hit.collider };
  }

  private dropPoint(distance: number): { x: number; y: number; z: number } {
    const fwd = this.flatForward();
    const feet = this.feet();
    const x = feet.x + fwd.x * distance;
    const z = feet.z + fwd.z * distance;
    const down = this.raycast(new THREE.Vector3(x, feet.y + 3, z), new THREE.Vector3(0, -1, 0), 8, this.playerBody);
    return { x, y: down ? down.y : feet.y, z };
  }

  private push(body: RAPIER.RigidBody, dir: { x: number; y: number; z: number }, force: number, point?: { x: number; y: number; z: number }): void {
    if (!body.isDynamic() || force <= 0) return;
    const mass = Math.min(90, Math.max(1, body.mass()));
    const scale = force * (mass / 40);
    const impulse = { x: dir.x * scale, y: dir.y * scale + force * 0.05, z: dir.z * scale };
    if (point) body.applyImpulseAtPoint(impulse, point, true);
    else body.applyImpulse(impulse, true);
  }

  private propFromBody(body: RAPIER.RigidBody | null | undefined): SimProp | null {
    const id = (body?.userData as { prop?: number } | undefined)?.prop;
    if (id == null) return null;
    const prop = this.propById.get(id);
    return prop && !prop.removed ? prop : null;
  }

  private robotFromBody(body: RAPIER.RigidBody | null | undefined): Robot | null {
    const id = (body?.userData as { robot?: number } | undefined)?.robot;
    if (id == null) return null;
    const robot = this.robotById.get(id);
    return robot && !robot.removed ? robot : null;
  }

  private inside(min: THREE.Vector3, max: THREE.Vector3, x: number, y: number, z: number): boolean {
    return x >= min.x && x <= max.x && y >= min.y && y <= max.y && z >= min.z && z <= max.z;
  }

  private yawPoint(yaw: number, x: number, y: number, z: number, origin: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return { x: origin.x + x * c + z * s, y: origin.y + y, z: origin.z - x * s + z * c };
  }

  private turnYaw(current: number, target: number, dt: number): number {
    let delta = target - current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return current + delta * (1 - Math.exp(-6 * dt));
  }

  private note(id: string): void {
    if (!isInteraction(id) || this.seen.has(id)) return;
    this.seen.add(id);
  }
}
