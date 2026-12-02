import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { damp, clamp } from '../core/math';
import { MAP_BY_ID, MAPS, SPAWN_BY_ID, type Behavior, type GameMode } from '../data/content';
import { WEAPON_BY_ID, rarityColor, type WeaponDef } from '../data/weapons';
import { AudioBus } from '../audio/audio';
import { Materials } from '../render/materials';
import { buildDrone, buildHumanoid, buildProp, buildWeapon, poseHumanoid } from '../render/models';
import { View } from '../render/view';
import { Vfx } from '../render/vfx';
import { Match, type MatchHooks } from './match';
import { Input, type Control } from './input';
import { Shell, type HudModel, type Screen, type ViewModel } from '../ui/ui';
import {
  activeSkin,
  bumpMetric,
  buySkin,
  buyWeapon,
  ensureMapUnlocks,
  equipSkin,
  featuredIds,
  mapUnlocked,
  unlockMap,
  upgradeMods,
  upgradeWeapon,
} from '../sim/progress';
import { PRESETS, detectQuality, stepPreset, type QualityName } from '../sim/quality';
import { defaultSave, loadSave, parseSave, serialize, writeSave, type SaveData, type Settings } from '../sim/save';

const EYE = 1.58;
const MODES: GameMode[] = ['sandbox', 'lab', 'survival', 'challenge'];

function frame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

export class Game {
  private readonly ui: Shell;
  private readonly input: Input;
  private readonly audio = new AudioBus();
  private save: SaveData;
  private view: View | null = null;
  private mats: Materials | null = null;
  private vfx: Vfx | null = null;
  private match: Match | null = null;
  private diorama: THREE.Group | null = null;
  private menuPivots: Record<string, THREE.Object3D> | null = null;
  private studio: THREE.Group | null = null;
  private screen: Screen = 'boot';
  private paused = false;
  private ready = false;
  private detected: QualityName = 'medium';
  private live: QualityName = 'medium';
  private slot = 0;
  private cam: 'first' | 'third' | 'free' = 'first';
  private readonly freePos = new THREE.Vector3(0, 3, 8);
  private freeYaw = 0;
  private freePitch = -0.2;
  private behavior: Behavior = 'passive';
  private mode: GameMode = 'sandbox';
  private mapId = 'grounds';
  private shopKind = 'all';
  private previewId = 'aperture-lance';
  private previewLock = false;
  private featureClock = 0;
  private featureIndex = 0;
  private tutorial = 0;
  private spawnOpen = false;
  private wheelOpen = false;
  private showDebug = false;
  private portraitDismissed = false;
  private coarse = false;
  private portrait = false;
  private revision = 1;
  private propCredits = 0;
  private playAcc = 0;
  private saveTimer = 0;
  private clock = 0;
  private shakeAmp = 0;
  private bad = 0;
  private good = 0;
  private warm = 0;
  private frameAvg = 16;
  private ssaoFell = false;
  private renderFell = false;
  private simFault = false;
  private queued: { map: string; mode: GameMode } | null = null;
  private busy = false;
  private readonly aim = new THREE.Vector3();
  private readonly flat = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly wish = new THREE.Vector3();
  private fpsText = '— FPS';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private last = 0;

  constructor(root: HTMLElement) {
    this.save = loadSave();
    this.ui = new Shell(root);
    this.input = new Input(() => this.capture());
    this.input.attach(this.ui.canvas);
    this.ui.bind(this.input);
    this.ui.onAction = (act, id, value) => {
      void this.onAction(act, id, value);
    };
    this.ui.canvas.addEventListener('click', () => {
      if (!this.capture() || this.coarse || this.spawnOpen || this.wheelOpen) return;
      if (document.pointerLockElement !== this.ui.canvas) void this.ui.canvas.requestPointerLock();
    });
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (event) => {
      if (event.code === 'F3') event.preventDefault();
    });
    window.addEventListener('pointerdown', () => {
      this.audio.unlock();
      this.audio.setAmbient(this.ambientKind());
    });
    this.installDebug();
  }

  async start(): Promise<void> {
    this.ui.setBoot(0.08, 'Starting physics');
    await frame();
    try {
      await RAPIER.init();
      await frame();
      const named = this.save.settings.quality;
      this.detected = named === 'auto' ? detectQuality() : named;
      this.live = this.detected;
      const preset = PRESETS[this.live];
      this.ui.setBoot(0.4, 'Building surfaces');
      await frame();
      this.mats = new Materials(Math.min(512, preset.textureSize), preset.transmission);
      this.view = new View();
      this.ui.setBoot(0.72, 'Mounting renderer');
      await this.view.mount(this.ui.canvas, preset, this.save.settings.webgpu);
      this.view.camera.near = 0.05;
      this.view.camera.rotation.order = 'YXZ';
      this.view.camera.updateProjectionMatrix();
      this.view.scene.add(this.view.camera);
      this.mats.applyRenderer(this.view.renderer);
      this.syncGlass(preset.transmission);
      this.vfx = new Vfx(this.view.scene, preset.name === 'low' ? 200 : 480);
      this.buildDiorama();
      this.view.atmosphere(MAP_BY_ID.grounds.atmosphere);
      this.audio.setVolumes(this.save.settings.volume, this.save.settings.sfx, this.save.settings.ambient);
      this.audio.setAmbient('menu');
      this.ui.canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        this.toast('Graphics context lost. Reload IMPACT.');
      });
      this.ready = true;
      this.screen = 'menu';
      this.ui.setBoot(1, 'Ready');
      this.ui.hideBoot();
      this.onResize();
      if (this.queued) this.enter(this.queued.map, this.queued.mode);
      this.last = performance.now();
      requestAnimationFrame(this.loop);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'IMPACT failed to start';
      this.ui.fail(message);
    }
  }

  private installDebug(): void {
    const game = this;
    window.__impact = {
      state: () => (game.screen === 'range' && game.paused ? 'pause' : game.screen === 'range' ? 'play' : game.screen),
      playerPos: () => game.match?.feet() ?? { x: 0, y: 0, z: 0 },
      cameraForward: () => {
        const camera = game.view?.camera;
        if (!camera) return { x: 0, y: 0, z: -1 };
        camera.getWorldDirection(game.aim);
        return { x: game.aim.x, y: game.aim.y, z: game.aim.z };
      },
      counts: () => ({
        bodies: game.match?.bodyCount() ?? 0,
        robots: game.match?.robotCount() ?? 0,
        props: game.match?.stage.props.length ?? 0,
        draws: game.view?.renderer.info.render.calls ?? 0,
      }),
      quality: () => game.live,
      ready: () => game.ready,
      step: (seconds: number) => {
        if (!game.match || !game.ready) return;
        game.update(Math.max(0, seconds));
      },
      setMove: (forward: number, strafe: number) => game.input.setMove(forward, strafe),
      play: (mapId: string, mode: string) => {
        const next = MODES.includes(mode as GameMode) ? (mode as GameMode) : 'sandbox';
        if (!game.ready) game.queued = { map: mapId, mode: next };
        else game.enter(mapId, next);
      },
      notes: () => game.match?.notes() ?? [],
    };
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000) || 0);
    this.last = now;
    this.update(dt);
    requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    if (!this.view || !this.ready) return;
    this.clock += dt;
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.3) {
      this.fpsText = `${Math.round(this.fpsFrames / this.fpsAccum)} FPS`;
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }
    this.adapt(dt * 1000);
    const match = this.match;
    const playing = this.screen === 'range' && !!match && !this.paused;
    if (playing && match && !match.replaying) {
      const look = this.input.consumeLook();
      const control = this.input.sample();
      this.readEdges(control);
      const sens = 0.00215 * this.save.settings.sensitivity;
      const invert = this.save.settings.invertY ? -1 : 1;
      if (this.cam === 'free') {
        this.freeYaw -= look.x * sens;
        this.freePitch = clamp(this.freePitch - look.y * sens * invert, -1.25, 1.25);
      } else {
        match.yaw -= look.x * sens;
        match.pitch = clamp(match.pitch - look.y * sens * invert, -1.25, 1.25);
      }
      this.view.camera.rotation.order = 'YXZ';
      this.view.camera.rotation.y = this.cam === 'free' ? this.freeYaw : match.yaw;
      this.view.camera.rotation.x = this.cam === 'free' ? this.freePitch : match.pitch;
      const block = this.spawnOpen || this.wheelOpen;
      const masked: Control = {
        ...control,
        forward: this.cam === 'free' ? 0 : control.forward,
        strafe: this.cam === 'free' ? 0 : control.strafe,
        jump: this.cam === 'free' ? false : control.jump,
        fire: block ? false : control.fire,
        aim: this.cam === 'free' || block ? false : control.aim,
      };
      match.setControl(masked);
      const scale = match.timeScale;
      if (!this.simFault) {
        try {
          match.step(dt * scale, this.view.camera);
        } catch (error) {
          console.error(error);
          this.simFault = true;
          this.paused = true;
          this.toast('Simulation paused after an error');
        }
      }
      this.flyFree(control, dt);
      this.placeCamera(dt, control.aim);
      if (scale > 0 && scale < 1) this.noteStat('slowmo', dt);
      this.playAcc += dt;
      if (this.playAcc >= 1) {
        const whole = Math.floor(this.playAcc);
        this.playAcc -= whole;
        this.noteStat('playTime', whole);
      }
    } else if (match?.replaying) {
      this.input.sample();
      this.input.consumeLook();
      match.advanceReplay(dt);
      if (match.replaying) this.orbitReplay();
      else this.placeCamera(dt, false);
    } else if (!match && (this.screen === 'shop' || this.screen === 'inventory')) {
      this.shopCamera(dt);
    } else if (!match) {
      this.menuCamera(dt);
    }
    this.vfx?.update(playing && match ? dt * match.timeScale : dt, 9.81 * (match?.gravityScale ?? 1));
    const ear = this.view.camera.position;
    this.view.camera.getWorldDirection(this.aim);
    this.audio.follow(ear, this.aim, { x: 0, y: 1, z: 0 });
    const focus = match ? match.feet() : { x: 0, y: 0, z: 0 };
    this.view.followSun(focus.x, focus.z);
    this.draw();
    this.ui.paintHud(this.hud());
    this.ui.present(this.model());
    this.ui.setDebug(this.debugText(), this.showDebug);
    if (this.saveTimer > 0) {
      this.saveTimer -= dt;
      if (this.saveTimer <= 0) writeSave(this.save);
    }
  }

  private readEdges(control: Control): void {
    for (const edge of control.edges) {
      if (edge === 'Digit1') this.setSlot(0);
      else if (edge === 'Digit2') this.setSlot(1);
      else if (edge === 'Digit3') this.setSlot(2);
      else if (edge === 'Digit4') this.setSlot(3);
      else if (edge === 'Digit5') this.setScale(0.5);
      else if (edge === 'Digit6') this.setScale(0.25);
      else if (edge === 'Digit7') this.setScale(0.1);
      else if (edge === 'Digit8') this.setScale(0.05);
      else if (edge === 'Digit9') this.setScale(0);
      else if (edge === 'Digit0') this.setScale(1);
      else if (edge === 'KeyQ') this.toggleWheel();
      else if (edge === 'KeyB' || edge === 'Tab') this.toggleSpawn();
      else if (edge === 'KeyF') this.cycleCamera();
      else if (edge === 'KeyC') this.match?.beginReplay();
      else if (edge === 'F3') this.showDebug = !this.showDebug;
      else if (edge === 'Escape') this.onEscape();
    }
  }

  private onEscape(): void {
    if (this.ui.confirming) {
      this.ui.cancelConfirm();
      return;
    }
    if (this.wheelOpen) {
      this.wheelOpen = false;
      this.revision += 1;
      return;
    }
    if (this.spawnOpen) {
      this.spawnOpen = false;
      this.revision += 1;
      return;
    }
    if (this.tutorial > 0) {
      this.tutorial = 0;
      this.save.tutorialDone = true;
      this.queueSave();
      this.revision += 1;
      return;
    }
    if (this.screen === 'range') {
      this.paused = !this.paused;
      if (this.paused) void document.exitPointerLock?.();
      this.revision += 1;
      return;
    }
    if (this.screen !== 'menu') {
      this.screen = this.match ? 'range' : 'menu';
      if (this.match) this.paused = true;
      this.clearStudio();
      this.revision += 1;
    }
  }

  private flyFree(control: Control, dt: number): void {
    if (this.cam !== 'free' || !this.view) return;
    const speed = (control.sprint ? 14 : 7) * dt;
    this.view.camera.getWorldDirection(this.aim);
    this.flat.set(this.aim.x, 0, this.aim.z);
    if (this.flat.lengthSq() < 1e-8) this.flat.set(0, 0, -1);
    else this.flat.normalize();
    this.right.set(-this.flat.z, 0, this.flat.x);
    this.freePos.addScaledVector(this.aim, control.forward * speed);
    this.freePos.addScaledVector(this.right, control.strafe * speed);
    if (control.jump) this.freePos.y += speed;
    if (control.aim) this.freePos.y -= speed;
  }

  private placeCamera(dt: number, aim: boolean): void {
    const match = this.match;
    const view = this.view;
    if (!match || !view) return;
    const feet = match.feet();
    this.eye.set(feet.x, feet.y + EYE, feet.z);
    const kick = match.kick * 0.65;
    view.camera.rotation.order = 'YXZ';
    const fov = this.save.settings.fov - (aim && this.cam !== 'free' ? 8 : 0);
    view.camera.fov = damp(view.camera.fov, fov, 10, dt);
    view.camera.updateProjectionMatrix();
    if (this.cam === 'first') {
      match.setBodyVisible(false);
      view.camera.position.copy(this.eye);
      view.camera.rotation.y = match.yaw;
      view.camera.rotation.x = match.pitch + kick;
      if (match.viewmodel.parent !== view.camera) view.camera.add(match.viewmodel);
      match.viewmodel.position.set(0.24, -0.28, -0.52 - kick * 0.18);
      match.viewmodel.rotation.set(0, match.inspect > 0 ? this.clock * 0.9 : 0, 0);
    } else if (this.cam === 'third') {
      match.setBodyVisible(true);
      view.camera.rotation.y = match.yaw;
      view.camera.rotation.x = match.pitch + kick;
      view.camera.updateMatrixWorld();
      view.camera.getWorldDirection(this.flat);
      this.flat.y = 0;
      if (this.flat.lengthSq() < 1e-8) this.flat.set(0, 0, -1);
      else this.flat.normalize();
      this.right.set(-this.flat.z, 0, this.flat.x);
      this.wish.copy(this.eye).addScaledVector(this.flat, -3.6);
      this.wish.y += 0.5;
      this.aim.copy(this.wish).sub(this.eye);
      const dist = Math.max(0.001, this.aim.length());
      this.aim.multiplyScalar(1 / dist);
      const hit = match.blockDistance(this.eye, this.aim, dist);
      const travel = hit !== null ? clamp(hit - 0.25, 0.45, dist) : dist;
      view.camera.position.copy(this.eye).addScaledVector(this.aim, travel);
      if (match.viewmodel.parent !== view.scene) view.scene.add(match.viewmodel);
      match.viewmodel.position.copy(this.eye).addScaledVector(this.flat, 0.55).addScaledVector(this.right, 0.32);
      match.viewmodel.position.y -= 0.35;
      match.viewmodel.rotation.set(match.pitch * 0.35, match.yaw, 0);
    } else {
      match.setBodyVisible(true);
      view.camera.position.copy(this.freePos);
      view.camera.rotation.y = this.freeYaw;
      view.camera.rotation.x = this.freePitch + kick;
      if (match.viewmodel.parent !== view.camera) view.camera.add(match.viewmodel);
      match.viewmodel.position.set(0.24, -0.28, -0.52);
      match.viewmodel.rotation.set(0, 0, 0);
    }
    if (this.shakeAmp > 0.001) {
      view.camera.position.x += (Math.random() - 0.5) * this.shakeAmp * 0.12;
      view.camera.position.y += (Math.random() - 0.5) * this.shakeAmp * 0.08;
      this.shakeAmp = damp(this.shakeAmp, 0, 7, dt);
    }
  }

  private orbitReplay(): void {
    const match = this.match;
    const view = this.view;
    if (!match || !view) return;
    const feet = match.feet();
    const ang = this.clock * 0.35;
    view.camera.position.set(feet.x + Math.sin(ang) * 4.4, feet.y + 2.2, feet.z + Math.cos(ang) * 4.4);
    view.camera.lookAt(feet.x, feet.y + 1.1, feet.z);
  }

  private menuCamera(dt: number): void {
    const view = this.view;
    if (!view || !this.diorama) return;
    this.diorama.visible = true;
    const t = this.clock * 0.16;
    view.camera.position.set(Math.sin(t) * 8.4, 2.55, Math.cos(t) * 8.4);
    view.camera.lookAt(0, 1.15, 0);
    if (this.menuPivots) poseHumanoid(this.menuPivots, this.clock * 2.2, 1);
    this.diorama.traverse((child) => {
      if (child.name === 'rotor') child.rotateY(dt * 18);
    });
  }

  private shopCamera(dt: number): void {
    const view = this.view;
    if (!view) return;
    if (this.diorama) this.diorama.visible = false;
    view.camera.position.set(0.85, 1.35, 2.2);
    view.camera.lookAt(0, 1.12, 0);
    if (this.studio) this.studio.rotation.y += dt * 0.65;
    if (this.screen === 'shop' && !this.previewLock) {
      this.featureClock += dt;
      if (this.featureClock > 6) {
        this.featureClock = 0;
        const ids = featuredIds(this.save.daily.day);
        if (ids.length) {
          this.featureIndex = (this.featureIndex + 1) % ids.length;
          this.previewId = ids[this.featureIndex];
          this.showStudio(this.previewId);
          this.revision += 1;
        }
      }
    }
  }

  private draw(): void {
    const view = this.view;
    if (!view) return;
    try {
      if (this.renderFell) view.renderer.render(view.scene, view.camera);
      else view.render();
    } catch (error) {
      console.error(error);
      if (!this.renderFell) {
        this.renderFell = true;
        this.ssaoFell = true;
        this.applyQuality(this.live);
        this.toast('Post-processing disabled after a render error.');
        view.renderer.render(view.scene, view.camera);
      }
    }
  }

  private capture(): boolean {
    return this.ready && this.screen === 'range' && !this.paused;
  }

  private ambientKind(): 'menu' | 'warehouse' | 'city' | 'lab' | 'desert' | 'roof' | 'grounds' {
    if (this.match) return MAP_BY_ID[this.match.mapId]?.atmosphere.ambient ?? 'grounds';
    return 'menu';
  }

  private enter(mapId: string, mode: GameMode): void {
    const map = MAP_BY_ID[mapId];
    const view = this.view;
    const mats = this.mats;
    const vfx = this.vfx;
    if (!map || !view || !mats || !vfx) {
      this.toast('That range is not available');
      return;
    }
    if (!mapUnlocked(this.save, map.id)) {
      this.toast(`Locked until level ${map.unlockLevel} or ${map.price} credits`);
      return;
    }
    ensureMapUnlocks(this.save);
    this.leaveSim();
    this.propCredits = 0;
    this.playAcc = 0;
    this.simFault = false;
    this.warm = 0;
    this.bad = 0;
    this.good = 0;
    this.slot = 0;
    this.cam = 'first';
    this.paused = false;
    this.spawnOpen = false;
    this.wheelOpen = false;
    this.mode = mode;
    this.mapId = map.id;
    this.behavior = mode === 'sandbox' ? 'passive' : mode === 'lab' ? 'dummy' : 'aggressive';
    if (this.diorama) this.diorama.visible = false;
    this.clearStudio();
    view.atmosphere(map.atmosphere);
    this.audio.setAmbient(map.atmosphere.ambient);
    const preset = PRESETS[this.live];
    const hooks: MatchHooks = {
      weapon: () => this.weaponHook(),
      audio: this.audio,
      vfx,
      stat: (metric, amount) => this.noteStat(metric, amount),
      shake: (amount) => {
        this.shakeAmp = Math.min(1.4, this.shakeAmp + amount * this.save.settings.shake);
      },
      toast: (text) => this.toast(text),
      onDead: () => {
        if (this.save.settings.killcam) this.match?.beginReplay();
      },
    };
    try {
      this.match = new Match(view.scene, view.camera, mats, hooks, {
        debris: preset.maxDebris,
        robots: preset.maxRobots,
        projectiles: preset.maxProjectiles,
        lights: preset.pointLights,
        physicsHz: preset.physicsHz,
      }, map.id, mode, this.behavior);
    } catch (error) {
      console.error(error);
      this.toast(error instanceof Error ? error.message : 'The range failed to build');
      this.screen = 'menu';
      if (this.diorama) this.diorama.visible = true;
      return;
    }
    this.match.setGravity(1);
    this.refreshWeapon();
    if (!this.save.stats.mapsPlayed.includes(map.id)) this.save.stats.mapsPlayed.push(map.id);
    bumpMetric(this.save, 'mapsPlayed', 0);
    this.screen = 'range';
    this.tutorial = this.save.tutorialDone ? 0 : 1;
    this.audio.play('equip');
    this.revision += 1;
    this.queueSave();
  }

  private leaveSim(): void {
    this.match?.dispose();
    this.match = null;
    this.vfx?.clear();
  }

  private leave(): void {
    this.leaveSim();
    this.paused = false;
    this.spawnOpen = false;
    this.wheelOpen = false;
    this.screen = 'menu';
    this.clearStudio();
    if (this.diorama) this.diorama.visible = true;
    this.view?.atmosphere(MAP_BY_ID.grounds.atmosphere);
    this.audio.setAmbient('menu');
    void document.exitPointerLock?.();
    this.revision += 1;
  }

  private weaponHook(): { def: WeaponDef; mods: ReturnType<typeof upgradeMods> } {
    const id = this.save.loadout[this.slot] ?? this.save.loadout[0] ?? 'aperture-lance';
    const def = WEAPON_BY_ID[id] ?? WEAPON_BY_ID['aperture-lance'];
    if (!def) throw new Error('Missing starter weapon');
    return { def, mods: upgradeMods(this.save.upgrades[def.id] ?? 0) };
  }

  private refreshWeapon(): void {
    if (!this.match) return;
    const { def } = this.weaponHook();
    this.match.mountWeapon(buildWeapon(def, activeSkin(this.save, def)));
  }

  private showStudio(id: string): void {
    const view = this.view;
    const def = WEAPON_BY_ID[id];
    if (!view || !def || this.match) return;
    this.clearStudio();
    const group = buildWeapon(def, activeSkin(this.save, def));
    group.position.set(0, 1.12, 0);
    view.scene.add(group);
    this.studio = group;
    this.previewId = id;
  }

  private clearStudio(): void {
    this.studio?.removeFromParent();
    this.studio = null;
  }

  private setSlot(index: number): void {
    if (!this.save.loadout[index]) return;
    this.slot = index;
    this.wheelOpen = false;
    this.refreshWeapon();
    this.audio.play('equip');
    this.revision += 1;
  }

  private setScale(scale: number): void {
    this.match?.setTimeScale(scale);
    this.toast(scale === 0 ? 'Time frozen' : scale === 1 ? 'Time restored' : `Time ${scale}×`);
    this.revision += 1;
  }

  private toggleWheel(): void {
    this.wheelOpen = !this.wheelOpen;
    if (this.wheelOpen) this.spawnOpen = false;
    this.revision += 1;
  }

  private toggleSpawn(): void {
    this.spawnOpen = !this.spawnOpen;
    if (this.spawnOpen) {
      this.wheelOpen = false;
      this.shopKind = 'robot';
      void document.exitPointerLock?.();
    }
    this.revision += 1;
  }

  private cycleCamera(): void {
    const match = this.match;
    const view = this.view;
    if (!match || !view) return;
    this.cam = this.cam === 'first' ? 'third' : this.cam === 'third' ? 'free' : 'first';
    if (this.cam === 'free') {
      this.freePos.copy(view.camera.position);
      this.freeYaw = match.yaw;
      this.freePitch = match.pitch;
    }
    this.toast(this.cam === 'first' ? 'First person' : this.cam === 'third' ? 'Third person' : 'Free camera');
  }

  private noteStat(metric: string, amount: number): void {
    const result = bumpMetric(this.save, metric, amount);
    let paid = false;
    if (metric === 'kills' && amount > 0) {
      const sandbox = this.match?.mode === 'sandbox';
      this.save.credits += sandbox ? 15 : 40;
      this.save.xp += sandbox ? 12 : 28;
      paid = true;
    } else if (metric === 'props' && amount > 0) {
      const room = 200 - this.propCredits;
      const pay = Math.min(6 * amount, Math.max(0, room));
      if (pay > 0) {
        this.save.credits += pay;
        this.propCredits += pay;
        paid = true;
      }
    } else if (metric === 'glass' && amount > 0) {
      this.save.credits += 4 * amount;
      paid = true;
    } else if (metric === 'explosions' && amount > 0) {
      this.save.credits += 9 * amount;
      paid = true;
    } else if (metric === 'bestWave') {
      this.save.credits += 35;
      this.save.xp += 20;
      paid = true;
    }
    for (const grant of result.grants) this.toast(`${grant.text} +${grant.credits} cr`);
    if (paid || result.grants.length) this.queueSave();
  }

  private queueSave(): void {
    this.saveTimer = 0.45;
  }

  private toast(text: string): void {
    this.audio.play('ui');
    this.ui.toast(text);
  }

  private buildDiorama(): void {
    const mats = this.mats;
    const view = this.view;
    if (!mats || !view) return;
    const group = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 36), mats.tiled('concrete', 8, 8));
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    group.add(floor);
    const columnGeo = new THREE.CylinderGeometry(0.34, 0.42, 3.6, 12);
    columnGeo.userData.shared = true;
    for (const [x, z] of [[-6, -4], [6, -4], [-6, 5], [6, 5]] as const) {
      const column = new THREE.Mesh(columnGeo, mats.get('metal'));
      column.position.set(x, 1.6, z);
      column.castShadow = true;
      group.add(column);
    }
    const human = buildHumanoid('enforcer', mats);
    human.group.position.set(-1.8, 0, -1.2);
    human.group.rotation.y = 0.6;
    group.add(human.group);
    this.menuPivots = human.pivots;
    const drone = buildDrone(mats);
    drone.position.set(2.4, 1.55, -1.8);
    group.add(drone);
    for (const [id, x, z] of [['crate', -3.2, 1.4], ['barrel', 3.1, 1.2], ['chair', 0.4, 2.2]] as const) {
      const prop = buildProp(SPAWN_BY_ID[id], mats);
      prop.position.set(x, SPAWN_BY_ID[id].half[1], z);
      group.add(prop);
    }
    const lance = WEAPON_BY_ID['aperture-lance'];
    const shown = buildWeapon(lance, activeSkin(this.save, lance));
    shown.position.set(1.1, 1.15, 0.2);
    shown.rotation.y = -0.7;
    group.add(shown);
    view.scene.add(group);
    this.diorama = group;
  }

  private applyQuality(name: QualityName): void {
    this.live = name;
    const preset = { ...PRESETS[name] };
    if (this.ssaoFell) {
      preset.ssao = false;
      preset.bloom = false;
    }
    this.view?.applyPreset(preset);
    this.view?.resize();
    this.syncGlass(preset.transmission && !this.ssaoFell);
  }

  private syncGlass(transmission: boolean): void {
    if (!this.mats) return;
    this.mats.transmission = transmission;
    this.mats.glass.transmission = transmission ? 0.92 : 0;
    this.mats.glass.opacity = transmission ? 1 : 0.46;
    this.mats.glass.needsUpdate = true;
  }

  private adapt(ms: number): void {
    if (this.save.settings.quality !== 'auto') return;
    this.frameAvg = this.frameAvg * 0.85 + ms * 0.15;
    if (this.warm < 40) {
      this.warm += 1;
      return;
    }
    if (this.frameAvg > 20) {
      this.bad += 1;
      this.good = 0;
    } else if (this.frameAvg < 14) {
      this.good += 1;
      this.bad = 0;
    } else {
      this.bad = 0;
      this.good = 0;
    }
    if (this.bad > 12) {
      this.bad = 0;
      const next = stepPreset(this.live, -1);
      if (next !== this.live) this.applyQuality(next);
    }
    if (this.good > 180) {
      this.good = 0;
      const next = stepPreset(this.live, 1);
      const order: QualityName[] = ['low', 'medium', 'high', 'ultra'];
      if (order.indexOf(next) <= order.indexOf(this.detected) && next !== this.live) this.applyQuality(next);
    }
  }

  private onResize(): void {
    this.coarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 860;
    this.portrait = window.innerHeight > window.innerWidth + 40;
    this.view?.resize();
    this.revision += 1;
  }

  private hud(): HudModel {
    const match = this.match;
    const { def } = this.ready ? this.weaponHook() : { def: WEAPON_BY_ID['aperture-lance'] };
    const settings = this.save.settings;
    let objective = '';
    if (match) {
      if (match.mode === 'survival') objective = `Wave ${match.wave} · ${match.robotCount()} live`;
      else if (match.mode === 'lab') objective = 'Physics lab · dummies hold until a heavy hit';
      else if (match.mode === 'challenge') objective = 'Drop the sentries';
      else objective = 'Sandbox · B spawn · Q equipment';
      if (this.cam === 'free') objective = `${objective} · free camera`;
      if (match.replaying) objective = 'Replay';
    }
    return {
      playing: this.screen === 'range' && !this.paused,
      hp: match?.health ?? 100,
      energy: match?.energy ?? 100,
      weapon: def.name,
      rarity: rarityColor(def.rarity),
      objective,
      prompt: match?.prompt ?? '',
      fps: this.fpsText,
      showFps: settings.showFps,
      spread: match?.crossSpread ?? 0.02,
      shape: settings.crosshair,
      color: settings.crossColor,
      size: settings.crossSize,
      opacity: settings.crossOpacity,
    };
  }

  private model(): ViewModel {
    return {
      screen: this.screen,
      paused: this.paused,
      save: this.save,
      mode: this.mode,
      mapId: this.mapId,
      slot: this.slot,
      shopKind: this.shopKind,
      preview: this.previewId,
      tutorial: this.tutorial,
      spawnOpen: this.spawnOpen,
      wheelOpen: this.wheelOpen,
      notes: this.match?.notes() ?? [],
      behavior: this.behavior,
      gravity: this.match?.gravityScale ?? 1,
      timeScale: this.match?.timeScale ?? 1,
      revision: this.revision,
      coarse: this.coarse,
      portrait: this.portrait,
      portraitDismissed: this.portraitDismissed,
      buttonScale: this.save.settings.buttonScale,
      featured: featuredIds(this.save.daily.day),
      inMatch: !!this.match,
    };
  }

  private debugText(): string {
    const info = this.view?.renderer.info;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return [
      this.fpsText,
      `draws ${info?.render.calls ?? 0}`,
      `tris ${info?.render.triangles ?? 0}`,
      `bodies ${this.match?.bodyCount() ?? 0}`,
      `colliders ${this.match?.colliderCount() ?? 0}`,
      `robots ${this.match?.robotCount() ?? 0}`,
      `heap ${memory ? `${Math.round(memory.usedJSHeapSize / 1048576)} MB` : 'n/a'}`,
      `quality ${this.live}`,
      `backend ${this.view?.backend ?? 'webgl'}`,
      `time ${this.match?.timeScale ?? 1}`,
    ].join('\n');
  }

  private async onAction(act: string, id: string, value: string): Promise<void> {
    if (!this.ready) return;
    if (act === 'toast') {
      this.toast(value);
      return;
    }
    if (act === 'nav') {
      if (id === 'shop' && this.match) {
        this.toast('Leave the range');
        return;
      }
      this.screen = id as Screen;
      if (this.match && id !== 'range') this.paused = true;
      if (!this.match && (id === 'shop' || id === 'inventory')) {
        this.previewLock = false;
        this.featureClock = 0;
        const featured = featuredIds(this.save.daily.day);
        this.previewId = id === 'shop' ? featured[0] ?? this.save.loadout[0] : this.save.loadout[this.slot] ?? this.previewId;
        this.showStudio(this.previewId);
        if (this.diorama) this.diorama.visible = false;
      } else if (!this.match) {
        this.clearStudio();
        if (this.diorama) this.diorama.visible = true;
      } else this.clearStudio();
      this.audio.play('ui');
      this.revision += 1;
      return;
    }
    if (act === 'mode' && MODES.includes(id as GameMode)) {
      this.mode = id as GameMode;
      this.revision += 1;
      return;
    }
    if (act === 'pick-map' && MAP_BY_ID[id]) {
      this.mapId = id;
      this.revision += 1;
      return;
    }
    if (act === 'enter') {
      this.enter(this.mapId, this.mode);
      return;
    }
    if (act === 'resume') {
      this.paused = false;
      this.screen = 'range';
      this.revision += 1;
      return;
    }
    if (act === 'leave') {
      if (this.busy) return;
      this.busy = true;
      const ok = await this.ui.confirm('Leave the range?', 'The room resets. Credits already earned stay on this device.', 'Leave');
      this.busy = false;
      if (ok) this.leave();
      return;
    }
    if (act === 'kind') {
      this.shopKind = id;
      this.revision += 1;
      return;
    }
    if (act === 'preview') {
      this.previewId = id;
      this.previewLock = true;
      if (!this.match) this.showStudio(id);
      this.revision += 1;
      return;
    }
    if (act === 'slot') {
      const index = Number(id);
      if (Number.isInteger(index)) this.slot = index;
      this.previewId = this.save.loadout[this.slot] ?? this.previewId;
      if (!this.match) this.showStudio(this.previewId);
      this.revision += 1;
      return;
    }
    if (act === 'equip') {
      if (!this.save.ownedWeapons.includes(id)) return;
      this.save.loadout[this.slot] = id;
      this.previewId = id;
      this.refreshWeapon();
      if (!this.match) this.showStudio(id);
      this.audio.play('equip');
      this.revision += 1;
      this.queueSave();
      return;
    }
    if (act === 'wheel') {
      this.setSlot(Number(id));
      return;
    }
    if (act === 'buy-weapon') await this.purchaseWeapon(id);
    else if (act === 'buy-skin') await this.purchaseSkin(id);
    else if (act === 'upgrade') await this.purchaseUpgrade(id);
    else if (act === 'unlock-map') await this.purchaseMap(id);
    else if (act === 'skin') {
      const weaponId = id.split(':')[0];
      equipSkin(this.save, weaponId, id);
      this.refreshWeapon();
      if (!this.match) this.showStudio(weaponId);
      this.revision += 1;
      this.queueSave();
    } else if (act === 'tutorial') {
      this.tutorial += 1;
      if (this.tutorial > 4) {
        this.tutorial = 0;
        this.save.tutorialDone = true;
        this.queueSave();
      }
      this.revision += 1;
    } else if (act === 'close-spawn') {
      this.spawnOpen = false;
      this.revision += 1;
    } else if (act === 'spawn') {
      this.match?.spawn(id);
      this.audio.play('ui');
    } else if (act === 'tool') this.tool(id);
    else if (act === 'time') this.setScale(Number(value));
    else if (act === 'set') this.applySetting(id, value);
    else if (act === 'fullscreen') this.fullscreen();
    else if (act === 'export') this.exportSave();
    else if (act === 'import-file') this.ui.openImporter();
    else if (act === 'import-text') this.importSave(value || this.ui.importText());
    else if (act === 'reset') await this.resetSave();
    else if (act === 'dismiss-portrait') {
      this.portraitDismissed = true;
      this.revision += 1;
    } else if (act === 'glb-ready' && this.match && this.ui.glbBuffer) {
      await this.match.importGlb(this.ui.glbBuffer, this.ui.glbName || id);
      this.ui.glbBuffer = null;
    }
  }

  private tool(id: string): void {
    const match = this.match;
    if (!match) return;
    if (id === 'duplicate') match.duplicate();
    else if (id === 'rotate') match.rotateSelected();
    else if (id === 'delete') match.removeSelected();
    else if (id === 'reset') this.enter(match.mapId, match.mode);
    else if (id === 'replay') match.beginReplay();
    else if (id === 'inspect') match.inspect = 1.35;
    else if (id === 'glb') this.ui.openGlb();
  }

  private async purchaseWeapon(id: string): Promise<void> {
    const weapon = WEAPON_BY_ID[id];
    if (!weapon || this.busy) return;
    this.busy = true;
    const price = weapon.price === 0 ? 'Issued at no cost' : `${weapon.price} credits`;
    const ok = await this.ui.confirm(`Acquire ${weapon.name}?`, `${price}. Requires level ${weapon.unlockLevel}. ${weapon.blurb}`, 'Acquire');
    this.busy = false;
    if (!ok) return;
    const reason = buyWeapon(this.save, id);
    this.toast(reason ?? `${weapon.name} added`);
    if (!reason) {
      this.revision += 1;
      this.queueSave();
    }
  }

  private async purchaseSkin(id: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const ok = await this.ui.confirm('Apply this finish?', 'The credit cost is taken from the range account on this device.', 'Buy skin');
    this.busy = false;
    if (!ok) return;
    const reason = buySkin(this.save, id);
    this.toast(reason ?? 'Finish equipped');
    if (!reason) {
      const weaponId = id.split(':')[0];
      this.refreshWeapon();
      if (!this.match) this.showStudio(weaponId);
      this.revision += 1;
      this.queueSave();
    }
  }

  private async purchaseUpgrade(id: string): Promise<void> {
    const weapon = WEAPON_BY_ID[id];
    if (!weapon || this.busy) return;
    const level = this.save.upgrades[id] ?? 0;
    this.busy = true;
    const ok = await this.ui.confirm(`Upgrade ${weapon.name}?`, `Rank ${level + 1} costs credits from this device. Damage, rate, and impulse rise.`, 'Upgrade');
    this.busy = false;
    if (!ok) return;
    const reason = upgradeWeapon(this.save, id);
    this.toast(reason ?? `${weapon.name} rank ${level + 1}`);
    if (!reason) {
      this.refreshWeapon();
      this.revision += 1;
      this.queueSave();
    }
  }

  private async purchaseMap(id: string): Promise<void> {
    const map = MAPS.find((entry) => entry.id === id);
    if (!map || this.busy) return;
    this.busy = true;
    const ok = await this.ui.confirm(`Open ${map.name}?`, `${map.price} credits. Reaching level ${map.unlockLevel} opens it without a charge.`, 'Unlock');
    this.busy = false;
    if (!ok) return;
    const reason = unlockMap(this.save, id);
    this.toast(reason ?? `${map.name} open`);
    if (!reason) {
      this.mapId = id;
      this.revision += 1;
      this.queueSave();
    }
  }

  private applySetting(key: string, value: string): void {
    const settings: Settings = this.save.settings;
    if (key === 'behavior') {
      if (value === 'passive' || value === 'patrol' || value === 'defensive' || value === 'aggressive') {
        this.behavior = value;
        this.match?.setBehavior(value);
      }
      return;
    }
    if (key === 'gravity') {
      this.match?.setGravity(clamp(Number(value), 0.15, 3));
      return;
    }
    if (key === 'quality' && (value === 'auto' || value === 'low' || value === 'medium' || value === 'high' || value === 'ultra')) {
      settings.quality = value;
      this.bad = 0;
      this.good = 0;
      this.warm = 0;
      this.applyQuality(value === 'auto' ? this.detected : value);
    } else if (key === 'sensitivity') settings.sensitivity = clamp(Number(value), 0.2, 2.5);
    else if (key === 'fov') settings.fov = clamp(Number(value), 60, 100);
    else if (key === 'volume') settings.volume = clamp(Number(value), 0, 1);
    else if (key === 'sfx') settings.sfx = clamp(Number(value), 0, 1);
    else if (key === 'ambient') settings.ambient = clamp(Number(value), 0, 1);
    else if (key === 'shake') settings.shake = clamp(Number(value), 0, 1);
    else if (key === 'buttonScale') settings.buttonScale = clamp(Number(value), 0.7, 1.6);
    else if (key === 'crossSize') settings.crossSize = clamp(Number(value), 0.6, 1.8);
    else if (key === 'crossOpacity') settings.crossOpacity = clamp(Number(value), 0.2, 1);
    else if (key === 'crossColor') settings.crossColor = value.slice(0, 32) || '#e8f6ff';
    else if (key === 'crosshair' && (value === 'cross' || value === 'dot' || value === 'circle')) settings.crosshair = value;
    else if (key === 'invertY' || key === 'showFps' || key === 'killcam' || key === 'webgpu') {
      settings[key] = value === '1';
      if (key === 'webgpu') this.toast('WebGPU applies the next time IMPACT loads.');
    }
    this.audio.setVolumes(settings.volume, settings.sfx, settings.ambient);
    this.revision += 1;
    this.queueSave();
  }

  private fullscreen(): void {
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen().catch(() => this.toast('Fullscreen was blocked'));
    else void document.exitFullscreen();
  }

  private exportSave(): void {
    const blob = new Blob([serialize(this.save)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'impact-save.json';
    link.click();
    URL.revokeObjectURL(url);
    this.toast('Save exported');
  }

  private importSave(text: string): void {
    try {
      const settings = this.save.settings;
      this.save = parseSave(text);
      if (!text.includes('"settings"')) this.save.settings = settings;
      this.toast('Save imported');
      this.revision += 1;
      writeSave(this.save);
      const quality = this.save.settings.quality;
      this.detected = quality === 'auto' ? detectQuality() : quality;
      this.applyQuality(quality === 'auto' ? this.detected : quality);
      this.audio.setVolumes(this.save.settings.volume, this.save.settings.sfx, this.save.settings.ambient);
    } catch (error) {
      this.toast(error instanceof Error ? error.message : 'Import failed');
    }
  }

  private async resetSave(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const ok = await this.ui.confirm('Reset progress?', 'Credits, equipment, and unlocks return to the starter kit. This cannot be undone.', 'Reset');
    this.busy = false;
    if (!ok) return;
    const settings = this.save.settings;
    this.save = defaultSave();
    this.save.settings = settings;
    writeSave(this.save);
    this.toast('Progress reset');
    this.revision += 1;
  }
}
