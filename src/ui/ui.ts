import { ACHIEVEMENTS, CAREER, MAPS, MODES, SPAWNS, type Behavior, type GameMode } from '../data/content';
import { INTERACTIONS } from '../core/interact';
import { KINDS, WEAPON_BY_ID, WEAPONS, rarityColor, skinsFor } from '../data/weapons';
import { levelProgress, mapUnlocked, upgradeCost, upgradeMods } from '../sim/progress';
import type { SaveData } from '../sim/save';
import type { Input } from '../game/input';

export type Screen = 'boot' | 'menu' | 'deploy' | 'shop' | 'inventory' | 'challenges' | 'achievements' | 'settings' | 'range';

export interface HudModel {
  playing: boolean;
  hp: number;
  energy: number;
  weapon: string;
  rarity: string;
  objective: string;
  prompt: string;
  fps: string;
  showFps: boolean;
  spread: number;
  shape: 'cross' | 'dot' | 'circle';
  color: string;
  size: number;
  opacity: number;
}

export interface ViewModel {
  screen: Screen;
  paused: boolean;
  save: SaveData;
  mode: GameMode;
  mapId: string;
  slot: number;
  shopKind: string;
  preview: string;
  tutorial: number;
  spawnOpen: boolean;
  wheelOpen: boolean;
  notes: string[];
  behavior: Behavior;
  gravity: number;
  timeScale: number;
  revision: number;
  coarse: boolean;
  portrait: boolean;
  portraitDismissed: boolean;
  buttonScale: number;
  featured: string[];
  inMatch: boolean;
}

type Action = (act: string, id: string, value: string) => void;

const TUTORIAL = [
  'Move with WASD or the stick. Shift sprints. Space jumps.',
  'Look with the mouse, or drag the right side of the screen.',
  'Fire with the left button. Aim with the right button, or the on-screen buttons.',
  'B or Spawn opens the bench. Q opens the equipment wheel. Esc pauses.',
];

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

export class Shell {
  readonly canvas: HTMLCanvasElement;
  readonly root: HTMLElement;
  onAction: Action = () => {};
  confirming = false;
  private readonly boot: HTMLElement;
  private readonly bootFill: HTMLElement;
  private readonly bootLabel: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly veil: HTMLElement;
  private readonly toasts: HTMLElement;
  private readonly modal: HTMLElement;
  private readonly debug: HTMLElement;
  private readonly portrait: HTMLElement;
  private readonly hp: HTMLElement;
  private readonly energy: HTMLElement;
  private readonly weapon: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly fps: HTMLElement;
  private readonly cross: HTMLElement;
  private key = '';
  private hudWeapon = '';
  private hudObjective = '';
  private hudPrompt = '';
  private hudFps = '';
  private pending: ((value: boolean) => void) | null = null;
  private input: Input | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = `
      <canvas id="view"></canvas>
      <div id="boot"><div><h1>IMPACT</h1><div class="bar"><div id="boot-fill"></div></div><p id="boot-label" class="muted">Starting</p></div></div>
      <div id="hud" hidden>
        <div id="fps"></div>
        <div id="objective"></div>
        <div id="prompt" hidden></div>
        <div id="cross" data-shape="cross"><i class="arm n"></i><i class="arm e"></i><i class="arm s"></i><i class="arm w"></i><i class="dot"></i></div>
        <div id="weapon-readout"></div>
        <div id="bars"><div class="track"><span id="hp-fill"></span></div><div class="track"><span id="en-fill"></span></div></div>
      </div>
      <div id="veil"></div>
      <div id="touch">
        <div id="stick" class="stick"><div class="knob"></div></div>
        <div class="actions">
          <button type="button" data-edge="Escape">Pause</button>
          <button type="button" data-edge="KeyQ">Gear</button>
          <button type="button" data-edge="KeyB">Spawn</button>
          <button type="button" data-edge="KeyE">Use</button>
          <button type="button" data-hold="sprint">Sprint</button>
          <button type="button" data-hold="jump">Jump</button>
          <button type="button" data-hold="aim">Aim</button>
          <button type="button" class="primary" data-hold="fire">Fire</button>
        </div>
      </div>
      <div id="toasts"></div>
      <div id="modal" hidden></div>
      <div id="debug" hidden></div>
      <div id="portrait" hidden><div class="modal-card"><h2>Landscape</h2><p>Turn the device sideways. The range is built for a wide view.</p><button type="button" data-act="dismiss-portrait">Continue anyway</button></div></div>
      <input id="import-file" type="file" accept="application/json,.json" hidden />
      <input id="glb-file" type="file" accept=".glb,model/gltf-binary" hidden />
    `;
    this.canvas = root.querySelector('#view') as HTMLCanvasElement;
    this.boot = root.querySelector('#boot') as HTMLElement;
    this.bootFill = root.querySelector('#boot-fill') as HTMLElement;
    this.bootLabel = root.querySelector('#boot-label') as HTMLElement;
    this.hud = root.querySelector('#hud') as HTMLElement;
    this.veil = root.querySelector('#veil') as HTMLElement;
    this.toasts = root.querySelector('#toasts') as HTMLElement;
    this.modal = root.querySelector('#modal') as HTMLElement;
    this.debug = root.querySelector('#debug') as HTMLElement;
    this.portrait = root.querySelector('#portrait') as HTMLElement;
    this.hp = root.querySelector('#hp-fill') as HTMLElement;
    this.energy = root.querySelector('#en-fill') as HTMLElement;
    this.weapon = root.querySelector('#weapon-readout') as HTMLElement;
    this.objective = root.querySelector('#objective') as HTMLElement;
    this.prompt = root.querySelector('#prompt') as HTMLElement;
    this.fps = root.querySelector('#fps') as HTMLElement;
    this.cross = root.querySelector('#cross') as HTMLElement;
    this.veil.addEventListener('click', (event) => this.click(event));
    this.portrait.addEventListener('click', (event) => this.click(event));
    this.veil.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement;
      if (!target.dataset.set) return;
      const value = target.type === 'checkbox' ? (target.checked ? '1' : '0') : target.value;
      this.onAction('set', target.dataset.set, value);
    });
    this.veil.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.dataset.live) this.onAction('set', target.dataset.live, target.value);
    });
  }

  bind(input: Input): void {
    this.input = input;
    this.arm(this.root);
    const stick = this.root.querySelector('#stick');
    if (stick instanceof HTMLElement) input.bindStick(stick);
    const importer = this.root.querySelector('#import-file') as HTMLInputElement;
    const glb = this.root.querySelector('#glb-file') as HTMLInputElement;
    importer.addEventListener('change', () => {
      const file = importer.files?.[0];
      importer.value = '';
      if (!file) return;
      void file.text().then((text) => this.onAction('import-text', '', text));
    });
    glb.addEventListener('change', () => {
      const file = glb.files?.[0];
      glb.value = '';
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.glb')) {
        this.onAction('toast', '', 'Choose a .glb file');
        return;
      }
      void file.arrayBuffer().then((data) => {
        this.glbBuffer = data;
        this.glbName = file.name;
        this.onAction('glb-ready', file.name, '');
      });
    });
  }

  glbBuffer: ArrayBuffer | null = null;
  glbName = '';

  setBoot(progress: number, label: string): void {
    this.boot.hidden = false;
    this.bootFill.style.width = `${Math.round(progress * 100)}%`;
    this.bootLabel.textContent = label;
  }

  hideBoot(): void {
    this.boot.hidden = true;
  }

  fail(message: string): void {
    this.boot.hidden = true;
    const fatal = document.createElement('div');
    fatal.id = 'fatal';
    fatal.innerHTML = `<div><h1>IMPACT</h1><p>${esc(message)}</p><button type="button" id="reload">Reload</button></div>`;
    this.root.append(fatal);
    fatal.querySelector('#reload')?.addEventListener('click', () => window.location.reload());
  }

  toast(text: string): void {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = text;
    this.toasts.append(node);
    window.setTimeout(() => node.remove(), 3200);
  }

  confirm(title: string, body: string, ok: string): Promise<boolean> {
    this.confirming = true;
    this.modal.hidden = false;
    this.modal.innerHTML = `<div class="modal-card"><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="row"><button type="button" data-no class="ghost">Cancel</button><button type="button" data-ok class="primary">${esc(ok)}</button></div></div>`;
    return new Promise((resolve) => {
      this.pending = (value) => {
        this.pending = null;
        this.confirming = false;
        this.modal.hidden = true;
        this.modal.innerHTML = '';
        resolve(value);
      };
      this.modal.querySelector('[data-ok]')?.addEventListener('click', () => this.pending?.(true));
      this.modal.querySelector('[data-no]')?.addEventListener('click', () => this.pending?.(false));
    });
  }

  cancelConfirm(): void {
    this.pending?.(false);
  }

  importText(): string {
    const node = this.root.querySelector('#import-text') as HTMLTextAreaElement | null;
    return node?.value ?? '';
  }

  openImporter(): void {
    (this.root.querySelector('#import-file') as HTMLInputElement).click();
  }

  openGlb(): void {
    (this.root.querySelector('#glb-file') as HTMLInputElement).click();
  }

  setDebug(text: string, visible: boolean): void {
    this.debug.hidden = !visible;
    this.debug.textContent = text;
  }

  paintHud(model: HudModel): void {
    this.hud.hidden = !model.playing;
    const hp = `${Math.max(0, Math.min(100, model.hp))}%`;
    const energy = `${Math.max(0, Math.min(100, model.energy))}%`;
    if (this.hp.style.width !== hp) this.hp.style.width = hp;
    if (this.energy.style.width !== energy) this.energy.style.width = energy;
    const weapon = `${model.rarity}|${model.weapon}`;
    if (weapon !== this.hudWeapon) {
      this.hudWeapon = weapon;
      this.weapon.innerHTML = `<b style="color:${esc(model.rarity)}">${esc(model.weapon)}</b>`;
    }
    if (model.objective !== this.hudObjective) {
      this.hudObjective = model.objective;
      this.objective.textContent = model.objective;
    }
    this.prompt.hidden = !model.prompt;
    if (model.prompt !== this.hudPrompt) {
      this.hudPrompt = model.prompt;
      this.prompt.textContent = model.prompt;
    }
    this.fps.hidden = !model.showFps;
    if (model.fps !== this.hudFps) {
      this.hudFps = model.fps;
      this.fps.textContent = model.fps;
    }
    if (this.cross.dataset.shape !== model.shape) this.cross.dataset.shape = model.shape;
    if (this.cross.style.color !== model.color) this.cross.style.color = model.color;
    const opacity = String(model.opacity);
    if (this.cross.style.opacity !== opacity) this.cross.style.opacity = opacity;
    this.cross.style.setProperty('--gap', `${6 + model.spread * 220}px`);
    this.cross.style.scale = String(model.size);
  }

  present(model: ViewModel): void {
    this.root.style.setProperty('--button-scale', String(model.buttonScale));
    const touch = model.coarse && model.screen === 'range' && !model.paused && model.tutorial === 0 && !model.spawnOpen && !model.wheelOpen;
    this.root.classList.toggle('show-touch', touch);
    const portrait = model.portrait && model.screen === 'range' && !model.portraitDismissed;
    this.portrait.hidden = !portrait;
    const key = [
      model.screen, model.paused ? 1 : 0, model.revision, model.mode, model.mapId, model.slot,
      model.shopKind, model.preview, model.tutorial, model.spawnOpen ? 1 : 0, model.wheelOpen ? 1 : 0,
      model.timeScale, model.behavior, model.spawnOpen ? model.notes.join(',') : '',
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.veil.innerHTML = this.markup(model);
    this.veil.hidden = this.veil.innerHTML.trim() === '';
    if (this.input) this.arm(this.veil);
  }

  private arm(root: ParentNode): void {
    if (!this.input) return;
    root.querySelectorAll<HTMLElement>('[data-hold],[data-edge]').forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = '1';
      this.input?.watch(el);
    });
  }

  private click(event: Event): void {
    const el = (event.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    this.onAction(el.dataset.act ?? '', el.dataset.id ?? '', el.dataset.value ?? '');
  }

  private markup(model: ViewModel): string {
    if (model.screen === 'boot') return '';
    if (model.screen === 'range') return this.range(model);
    return this.menuChrome(model);
  }

  private header(model: ViewModel, back: Screen): string {
    const level = levelProgress(model.save.xp);
    return `<div class="toprow"><button type="button" class="ghost" data-act="nav" data-id="${back}">Back</button><div><b>${model.save.credits}</b> cr · Lv ${level.level}</div></div>`;
  }

  private menuChrome(model: ViewModel): string {
    const level = levelProgress(model.save.xp);
    const nav = [
      ['deploy', 'Play'],
      ['shop', 'Shop'],
      ['inventory', 'Inventory'],
      ['challenges', 'Challenges'],
      ['achievements', 'Achievements'],
      ['settings', 'Settings'],
    ].map(([id, label]) => `<button type="button" data-act="nav" data-id="${id}" class="${model.screen === id ? 'on' : ''}">${label}</button>`).join('');
    let body = '';
    if (model.screen === 'menu') {
      body = `<h1>IMPACT</h1><p class="muted">Physics combat sandbox. Credits stay on this device.</p><div class="nav">${nav}</div><p class="muted">Lv ${level.level} · ${model.save.credits} credits</p><div class="meter"><span style="width:${Math.round((level.into / level.next) * 100)}%"></span></div>`;
    } else if (model.screen === 'deploy') body = this.deploy(model);
    else if (model.screen === 'shop') body = this.shop(model);
    else if (model.screen === 'inventory') body = this.inventory(model);
    else if (model.screen === 'challenges') body = this.challenges(model);
    else if (model.screen === 'achievements') body = this.achievements(model);
    else body = this.settings(model);
    const side = model.screen === 'shop' || model.screen === 'inventory' ? 'right' : 'left';
    const head = model.screen === 'menu' ? '' : this.header(model, model.inMatch ? 'range' : 'menu');
    return `<section class="dock ${side}"><div class="scroll">${head}${body}</div></section>`;
  }

  private deploy(model: ViewModel): string {
    const modes = MODES.map((mode) => `<button type="button" data-act="mode" data-id="${mode.id}" class="${model.mode === mode.id ? 'on' : ''}">${esc(mode.name)}</button>`).join('');
    const blurb = MODES.find((mode) => mode.id === model.mode)?.blurb ?? '';
    const maps = MAPS.map((map) => {
      const open = mapUnlocked(model.save, map.id);
      const selected = model.mapId === map.id;
      return `<article class="card ${selected ? 'on' : ''}" data-map="${esc(map.id)}"><b>${esc(map.name)}</b><span class="muted">${esc(map.blurb)}</span><div class="row"><button type="button" data-act="pick-map" data-id="${esc(map.id)}">${selected ? 'Selected' : 'Select'}</button>${open ? '' : `<button type="button" class="primary" data-act="unlock-map" data-id="${esc(map.id)}">${map.price} cr or Lv ${map.unlockLevel}</button>`}</div></article>`;
    }).join('');
    return `<h2>Range</h2><div class="seg">${modes}</div><p class="muted">${esc(blurb)}</p><div class="list">${maps}</div><button type="button" class="primary" data-act="enter">Enter range</button>`;
  }

  private shop(model: ViewModel): string {
    const kinds = ['all', ...KINDS].map((kind) => `<button type="button" data-act="kind" data-id="${kind}" class="${model.shopKind === kind ? 'on' : ''}">${kind}</button>`).join('');
    const preview = WEAPON_BY_ID[model.preview];
    const list = WEAPONS.filter((weapon) => model.shopKind === 'all' || weapon.kind === model.shopKind)
      .map((weapon) => `<button type="button" class="item ${weapon.id === model.preview ? 'on' : ''}" data-act="preview" data-id="${weapon.id}"><b style="color:${rarityColor(weapon.rarity)}">${esc(weapon.name)}</b><span class="muted">${weapon.rarity} · ${weapon.price === 0 ? 'Issued' : `${weapon.price} cr`}</span></button>`)
      .join('');
    return `<h2>Shop</h2><p class="muted">Featured stock rotates each day. No real-money purchases.</p><div class="seg">${kinds}</div><div class="list">${this.featured(model)}${list}</div>${preview ? this.weaponDetail(model, preview.id, true) : ''}`;
  }

  private featured(model: ViewModel): string {
    return model.featured.map((id) => {
      const weapon = WEAPON_BY_ID[id];
      if (!weapon) return '';
      return `<button type="button" class="item ${id === model.preview ? 'on' : ''}" data-act="preview" data-id="${id}"><b style="color:${rarityColor(weapon.rarity)}">Featured · ${esc(weapon.name)}</b></button>`;
    }).join('');
  }

  private inventory(model: ViewModel): string {
    const slots = model.save.loadout.map((id, index) => {
      const weapon = WEAPON_BY_ID[id];
      return `<button type="button" data-act="slot" data-id="${index}" class="${index === model.slot ? 'on' : ''}">${index + 1} ${esc(weapon?.name ?? 'Empty')}</button>`;
    }).join('');
    const owned = model.save.ownedWeapons.map((id) => {
      const weapon = WEAPON_BY_ID[id];
      if (!weapon) return '';
      return `<button type="button" class="item ${id === model.preview ? 'on' : ''}" data-act="equip" data-id="${id}"><b style="color:${rarityColor(weapon.rarity)}">${esc(weapon.name)}</b><span class="muted">${weapon.kind}</span></button>`;
    }).join('');
    return `<h2>Inventory</h2><div class="seg">${slots}</div><div class="list">${owned}</div>${this.weaponDetail(model, model.save.loadout[model.slot] ?? '', false)}`;
  }

  private weaponDetail(model: ViewModel, id: string, shop: boolean): string {
    const weapon = WEAPON_BY_ID[id];
    if (!weapon) return '';
    const owned = model.save.ownedWeapons.includes(weapon.id);
    const level = model.save.upgrades[weapon.id] ?? 0;
    const mods = upgradeMods(level);
    const skins = skinsFor(weapon).map((skin) => {
      const have = model.save.ownedSkins.includes(skin.id) || skin.price === 0;
      const equipped = model.save.equippedSkins[weapon.id] === skin.id;
      const act = have ? 'skin' : 'buy-skin';
      return `<button type="button" data-act="${act}" data-id="${esc(skin.id)}" class="${equipped ? 'on' : ''}" style="border-color:${skin.primary}">${esc(skin.name)}${have ? '' : ` · ${skin.price} cr`}</button>`;
    }).join('');
    const cost = level >= 5 ? 'Max' : `${upgradeCost(weapon.price, level)} cr`;
    const buy = owned ? '' : `<button type="button" class="primary" data-act="buy-weapon" data-id="${weapon.id}">${weapon.price === 0 ? 'Take' : `Buy ${weapon.price} cr`}</button>`;
    const upgrade = owned ? `<button type="button" data-act="upgrade" data-id="${weapon.id}" ${level >= 5 ? 'disabled' : ''}>Upgrade ${cost}</button>` : '';
    return `<div class="card"><b style="color:${rarityColor(weapon.rarity)}">${esc(weapon.name)}</b><p class="muted">${esc(weapon.blurb)}</p>
      <div class="statline"><span>Damage</span><b>${Math.round(weapon.damage * mods.damage)}</b></div>
      <div class="statline"><span>Rate</span><b>${(weapon.rate * mods.rate).toFixed(2)}</b></div>
      <div class="statline"><span>Energy</span><b>${Math.round(weapon.energy * mods.energy)}</b></div>
      <div class="statline"><span>Impulse</span><b>${(weapon.impulse * mods.impulse).toFixed(1)}</b></div>
      <div class="statline"><span>Range</span><b>${weapon.range}</b></div>
      <div class="statline"><span>Rarity</span><b style="color:${rarityColor(weapon.rarity)}">${weapon.rarity}</b></div>
      <div class="statline"><span>Unlock</span><b>Lv ${weapon.unlockLevel}</b></div>
      <div class="chips">${skins}</div><div class="row">${buy}${upgrade}${shop ? '' : ''}</div></div>`;
  }

  private challenges(model: ViewModel): string {
    const blocks = [...CAREER, ...model.save.daily.entries].map((challenge) => {
      const state = model.save.challenges[challenge.id];
      const progress = state?.progress ?? 0;
      const done = state?.claimed ?? false;
      return `<article class="card"><b>${esc(challenge.name)}</b><span class="muted">${esc(challenge.blurb)} · ${esc(challenge.map)}</span><div class="meter"><span style="width:${Math.min(100, (progress / challenge.goal) * 100)}%"></span></div><div class="statline"><span>${Math.floor(progress)} / ${challenge.goal}</span><b>${done ? 'Claimed' : `+${challenge.credits} cr`}</b></div></article>`;
    }).join('');
    return `<h2>Challenges</h2><p class="muted">Daily set for ${esc(model.save.daily.day)}. Rewards apply as soon as the goal is met.</p><div class="list">${blocks}</div>`;
  }

  private achievements(model: ViewModel): string {
    const blocks = ACHIEVEMENTS.map((achievement) => {
      const state = model.save.achievements[achievement.id];
      const progress = state?.progress ?? 0;
      return `<article class="card ${state?.unlocked ? 'on' : ''}"><b>${esc(achievement.name)}</b><span class="muted">${esc(achievement.blurb)}</span><div class="meter"><span style="width:${Math.min(100, (progress / achievement.goal) * 100)}%"></span></div><div class="statline"><span>${Math.floor(progress)} / ${achievement.goal}</span><b>${state?.unlocked ? 'Unlocked' : `+${achievement.credits} cr`}</b></div></article>`;
    }).join('');
    return `<h2>Achievements</h2><div class="list">${blocks}</div>`;
  }

  private settings(model: ViewModel): string {
    const s = model.save.settings;
    const opt = (value: string, label: string, current: string) => `<option value="${value}" ${value === current ? 'selected' : ''}>${label}</option>`;
    return `<h2>Settings</h2>
      <label class="field">Quality<select data-set="quality">${opt('auto', 'Auto', s.quality)}${opt('low', 'Low', s.quality)}${opt('medium', 'Medium', s.quality)}${opt('high', 'High', s.quality)}${opt('ultra', 'Ultra', s.quality)}</select></label>
      <label class="field">Look sensitivity ${s.sensitivity.toFixed(2)}<input data-set="sensitivity" type="range" min="0.2" max="2.5" step="0.05" value="${s.sensitivity}" /></label>
      <label class="field">Field of view ${s.fov}<input data-set="fov" type="range" min="60" max="100" step="1" value="${s.fov}" /></label>
      <label class="field">Master volume<input data-set="volume" type="range" min="0" max="1" step="0.01" value="${s.volume}" /></label>
      <label class="field">Effects<input data-set="sfx" type="range" min="0" max="1" step="0.01" value="${s.sfx}" /></label>
      <label class="field">Ambient<input data-set="ambient" type="range" min="0" max="1" step="0.01" value="${s.ambient}" /></label>
      <label class="field">Shake<input data-set="shake" type="range" min="0" max="1" step="0.01" value="${s.shake}" /></label>
      <label class="field">Button size<input data-set="buttonScale" type="range" min="0.7" max="1.6" step="0.05" value="${s.buttonScale}" /></label>
      <label class="field">Crosshair<select data-set="crosshair">${opt('cross', 'Cross', s.crosshair)}${opt('dot', 'Dot', s.crosshair)}${opt('circle', 'Circle', s.crosshair)}</select></label>
      <label class="field">Crosshair color<input data-set="crossColor" type="text" value="${esc(s.crossColor)}" /></label>
      <label class="field">Crosshair size<input data-set="crossSize" type="range" min="0.6" max="1.8" step="0.05" value="${s.crossSize}" /></label>
      <label class="field">Crosshair opacity<input data-set="crossOpacity" type="range" min="0.2" max="1" step="0.05" value="${s.crossOpacity}" /></label>
      <label class="check"><input data-set="invertY" type="checkbox" ${s.invertY ? 'checked' : ''} /> Invert look</label>
      <label class="check"><input data-set="showFps" type="checkbox" ${s.showFps ? 'checked' : ''} /> FPS counter</label>
      <label class="check"><input data-set="killcam" type="checkbox" ${s.killcam ? 'checked' : ''} /> Replay on down</label>
      <label class="check"><input data-set="webgpu" type="checkbox" ${s.webgpu ? 'checked' : ''} /> WebGPU on next load</label>
      <div class="row"><button type="button" data-act="fullscreen">Fullscreen</button><button type="button" data-act="export">Export save</button><button type="button" data-act="import-file">Import file</button></div>
      <label class="field">Paste a save<textarea id="import-text"></textarea></label>
      <div class="row"><button type="button" data-act="import-text">Import text</button><button type="button" class="warn" data-act="reset">Reset progress</button></div>`;
  }

  private range(model: ViewModel): string {
    if (model.tutorial > 0 && !model.paused && !model.spawnOpen && !model.wheelOpen) {
      const step = TUTORIAL[model.tutorial - 1] ?? TUTORIAL[0];
      return `<section class="dock center tutorial"><h2>Range brief ${model.tutorial}/4</h2><p>${esc(step)}</p><button type="button" class="primary" data-act="tutorial">${model.tutorial === 4 ? 'Start' : 'Next'}</button></section>`;
    }
    if (model.wheelOpen) {
      const slots = model.save.loadout.map((id, index) => {
        const weapon = WEAPON_BY_ID[id];
        return `<button type="button" class="${index === model.slot ? 'on' : ''}" data-act="wheel" data-id="${index}"><b>${index + 1}</b> ${esc(weapon?.name ?? '')}</button>`;
      }).join('');
      return `<section class="dock center"><h2>Equipment</h2><div class="wheel">${slots}</div><p class="muted">Keys 1–4 switch without opening this wheel.</p></section>`;
    }
    if (model.spawnOpen) return this.spawn(model);
    if (!model.paused) return '';
    return `<section class="dock center"><h2>Paused</h2><div class="list">
      <button type="button" class="primary" data-act="resume">Resume</button>
      <button type="button" data-act="nav" data-id="inventory">Inventory</button>
      <button type="button" data-act="nav" data-id="challenges">Challenges</button>
      <button type="button" data-act="nav" data-id="achievements">Achievements</button>
      <button type="button" data-act="nav" data-id="settings">Settings</button>
      <button type="button" class="warn" data-act="leave">Leave range</button>
    </div><p class="muted">5–8 slow time. 9 freezes. 0 restores. C replays. F cycles the camera. F3 debug.</p></section>`;
  }

  private spawn(model: ViewModel): string {
    const categories = ['robot', 'furniture', 'vehicle', 'crate', 'machinery', 'interactive'];
    const kind = (model.shopKind === 'all' || !(categories as string[]).includes(model.shopKind) ? 'robot' : model.shopKind) as typeof categories[number];
    const tabs = categories.map((category) => `<button type="button" data-act="kind" data-id="${category}" class="${kind === category ? 'on' : ''}">${category}</button>`).join('');
    const items = SPAWNS.filter((spawn) => spawn.category === kind).map((spawn) => `<button type="button" data-act="spawn" data-id="${esc(spawn.id)}">${esc(spawn.label)}</button>`).join('');
    const times = [1, 0.5, 0.25, 0.1, 0.05, 0].map((scale) => `<button type="button" data-act="time" data-value="${scale}" class="${model.timeScale === scale ? 'on' : ''}">${scale === 0 ? 'Freeze' : scale === 1 ? '1×' : `${scale}×`}</button>`).join('');
    const behaviors: Behavior[] = ['passive', 'patrol', 'defensive', 'aggressive'];
    const behavior = behaviors.map((entry) => `<option value="${entry}" ${entry === model.behavior ? 'selected' : ''}>${entry}</option>`).join('');
    const seen = new Set(model.notes);
    const codex = INTERACTIONS.map((entry) => `<li class="${seen.has(entry.id) ? 'on' : ''}"><b>${esc(entry.name)}</b><div class="muted">${esc(entry.detail)}</div></li>`).join('');
    return `<section class="dock right"><div class="scroll"><div class="toprow"><h2>Bench</h2><button type="button" class="ghost" data-act="close-spawn">Close</button></div>
      <div class="seg">${tabs}</div><div class="grid">${items}</div>
      <div class="row"><button type="button" data-act="tool" data-id="duplicate">Duplicate</button><button type="button" data-act="tool" data-id="rotate">Rotate</button><button type="button" data-act="tool" data-id="delete">Remove</button><button type="button" data-act="tool" data-id="reset">Reset map</button></div>
      <div class="row"><button type="button" data-act="tool" data-id="glb">Import GLB</button><button type="button" data-act="tool" data-id="replay">Replay</button><button type="button" data-act="tool" data-id="inspect">Inspect</button></div>
      <label class="field">Gravity ${model.gravity.toFixed(2)}×<input data-live="gravity" type="range" min="0.15" max="3" step="0.05" value="${model.gravity}" /></label>
      <label class="field">Robot behavior<select data-set="behavior">${behavior}</select></label>
      <div class="seg">${times}</div>
      <h3>Interactions ${seen.size}/${INTERACTIONS.length}</h3><ul class="codex">${codex}</ul></div></section>`;
  }
}
