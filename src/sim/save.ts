import { FREE_MAPS } from '../data/content';
import { STARTER_WEAPONS, WEAPONS, skinsFor } from '../data/weapons';
import { syncDaily } from './progress';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'impact.save.v1';

export interface Settings {
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra';
  sensitivity: number;
  fov: number;
  volume: number;
  sfx: number;
  ambient: number;
  invertY: boolean;
  crosshair: 'cross' | 'dot' | 'circle';
  crossColor: string;
  crossSize: number;
  crossOpacity: number;
  shake: number;
  showFps: boolean;
  buttonScale: number;
  webgpu: boolean;
  killcam: boolean;
}

export interface SaveStats {
  mapsPlayed: string[];
  [metric: string]: number | string[];
}

export interface SaveData {
  version: number;
  credits: number;
  xp: number;
  ownedWeapons: string[];
  ownedSkins: string[];
  loadout: string[];
  equippedSkins: Record<string, string>;
  upgrades: Record<string, number>;
  unlockedMaps: string[];
  settings: Settings;
  achievements: Record<string, { progress: number; unlocked: boolean }>;
  challenges: Record<string, { progress: number; claimed: boolean }>;
  stats: SaveStats;
  daily: { day: string; entries: import('../data/content').ChallengeDef[] };
  tutorialDone: boolean;
}

export function defaultSettings(): Settings {
  return {
    quality: 'auto',
    sensitivity: 1,
    fov: 78,
    volume: 0.8,
    sfx: 0.9,
    ambient: 0.55,
    invertY: false,
    crosshair: 'cross',
    crossColor: '#e8f6ff',
    crossSize: 1,
    crossOpacity: 0.9,
    shake: 0.7,
    showFps: true,
    buttonScale: 1,
    webgpu: false,
    killcam: true,
  };
}

export function defaultSave(): SaveData {
  const ownedSkins = STARTER_WEAPONS.flatMap((id) => {
    const weapon = WEAPONS.find((entry) => entry.id === id);
    return weapon ? [skinsFor(weapon)[0].id] : [];
  });
  const equippedSkins: Record<string, string> = {};
  for (const id of STARTER_WEAPONS) equippedSkins[id] = `${id}:stock`;
  const save: SaveData = {
    version: SAVE_VERSION,
    credits: 500,
    xp: 0,
    ownedWeapons: STARTER_WEAPONS.slice(),
    ownedSkins,
    loadout: ['aperture-lance', 'gravel-mouth', 'keel', 'porter'],
    equippedSkins,
    upgrades: {},
    unlockedMaps: FREE_MAPS.slice(),
    settings: defaultSettings(),
    achievements: {},
    challenges: {},
    stats: { mapsPlayed: [] },
    daily: { day: '', entries: [] },
    tutorialDone: false,
  };
  syncDaily(save);
  return save;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function migrate(raw: unknown): SaveData {
  const base = defaultSave();
  if (!isRecord(raw)) return base;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version > SAVE_VERSION) {
    throw new Error('This save was written by a newer IMPACT.');
  }
  const next = defaultSave();
  if (typeof raw.credits === 'number' && Number.isFinite(raw.credits)) next.credits = Math.max(0, Math.floor(raw.credits));
  if (typeof raw.xp === 'number' && Number.isFinite(raw.xp)) next.xp = Math.max(0, Math.floor(raw.xp));
  if (Array.isArray(raw.ownedWeapons)) {
    next.ownedWeapons = raw.ownedWeapons.filter((id): id is string => typeof id === 'string' && WEAPONS.some((w) => w.id === id));
  }
  if (Array.isArray(raw.ownedSkins)) {
    next.ownedSkins = raw.ownedSkins.filter((id): id is string => typeof id === 'string');
  }
  if (Array.isArray(raw.loadout)) {
    const loadout = raw.loadout.filter((id): id is string => typeof id === 'string' && next.ownedWeapons.includes(id)).slice(0, 4);
    while (loadout.length < 4) {
      const fill = next.ownedWeapons.find((id) => !loadout.includes(id));
      if (!fill) break;
      loadout.push(fill);
    }
    if (loadout.length) next.loadout = loadout;
  }
  if (isRecord(raw.equippedSkins)) {
    for (const [key, value] of Object.entries(raw.equippedSkins)) {
      if (typeof value === 'string') next.equippedSkins[key] = value;
    }
  }
  if (isRecord(raw.upgrades)) {
    for (const [key, value] of Object.entries(raw.upgrades)) {
      if (typeof value === 'number') next.upgrades[key] = Math.max(0, Math.min(5, Math.floor(value)));
    }
  }
  if (Array.isArray(raw.unlockedMaps)) {
    const maps = raw.unlockedMaps.filter((id): id is string => typeof id === 'string');
    next.unlockedMaps = Array.from(new Set([...FREE_MAPS, ...maps]));
  }
  if (isRecord(raw.settings)) {
    next.settings = { ...next.settings, ...(raw.settings as Partial<Settings>) };
    next.settings.quality = ['auto', 'low', 'medium', 'high', 'ultra'].includes(String(next.settings.quality))
      ? next.settings.quality
      : 'auto';
    next.settings.sensitivity = clampNum(next.settings.sensitivity, 0.2, 2.5, 1);
    next.settings.fov = clampNum(next.settings.fov, 60, 100, 78);
    next.settings.volume = clampNum(next.settings.volume, 0, 1, 0.8);
    next.settings.sfx = clampNum(next.settings.sfx, 0, 1, 0.9);
    next.settings.ambient = clampNum(next.settings.ambient, 0, 1, 0.55);
    next.settings.shake = clampNum(next.settings.shake, 0, 1, 0.7);
    next.settings.buttonScale = clampNum(next.settings.buttonScale, 0.7, 1.6, 1);
    next.settings.crossSize = clampNum(next.settings.crossSize, 0.6, 1.8, 1);
    next.settings.crossOpacity = clampNum(next.settings.crossOpacity, 0.2, 1, 0.9);
  }
  if (isRecord(raw.achievements)) next.achievements = raw.achievements as SaveData['achievements'];
  if (isRecord(raw.challenges)) next.challenges = raw.challenges as SaveData['challenges'];
  if (isRecord(raw.stats)) {
    const stats = raw.stats;
    const mapsPlayed = Array.isArray(stats.mapsPlayed)
      ? stats.mapsPlayed.filter((id): id is string => typeof id === 'string')
      : [];
    const merged: SaveStats = { mapsPlayed };
    for (const [key, value] of Object.entries(stats)) {
      if (key === 'mapsPlayed') continue;
      if (typeof value === 'number' && Number.isFinite(value)) merged[key] = value;
    }
    next.stats = merged;
  }
  if (typeof raw.tutorialDone === 'boolean') next.tutorialDone = raw.tutorialDone;
  if (isRecord(raw.daily) && typeof raw.daily.day === 'string' && Array.isArray(raw.daily.entries)) {
    next.daily = raw.daily as SaveData['daily'];
  }
  next.version = SAVE_VERSION;
  for (const id of STARTER_WEAPONS) {
    if (!next.ownedWeapons.includes(id)) next.ownedWeapons.push(id);
  }
  syncDaily(next);
  return next;
}

function clampNum(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function serialize(save: SaveData): string {
  return JSON.stringify({ ...save, version: SAVE_VERSION });
}

export function parseSave(text: string): SaveData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  return migrate(raw);
}

export function loadSave(): SaveData {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return defaultSave();
    return parseSave(text);
  } catch (error) {
    console.warn('Save ignored', error);
    return defaultSave();
  }
}

export function writeSave(save: SaveData): void {
  localStorage.setItem(SAVE_KEY, serialize(save));
}
