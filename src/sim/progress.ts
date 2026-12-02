import { ACHIEVEMENTS, CAREER, DAILY_TEMPLATES, MAPS, type ChallengeDef } from '../data/content';
import { ALL_SKINS, WEAPON_BY_ID, WEAPONS, rarityRank, skinsFor, type SkinDef, type WeaponDef } from '../data/weapons';
import { hashString } from '../core/math';
import { mulberry32, utcDay } from '../core/rng';
import type { SaveData } from './save';

export function levelProgress(xp: number): { level: number; into: number; next: number } {
  let level = 1;
  let need = 120;
  let left = Math.max(0, xp);
  while (left >= need && level < 40) {
    left -= need;
    level += 1;
    need = Math.round(need * 1.16 + 30);
  }
  return { level, into: left, next: need };
}

export function upgradeCost(basePrice: number, level: number): number {
  const base = Math.max(180, basePrice);
  return Math.round(base * 0.45 * (level + 1));
}

export function upgradeMods(level: number): { damage: number; rate: number; energy: number; impulse: number } {
  const n = Math.max(0, Math.min(5, level));
  return {
    damage: 1 + n * 0.08,
    rate: 1 + n * 0.04,
    energy: Math.max(0.55, 1 - n * 0.06),
    impulse: 1 + n * 0.07,
  };
}

export function featuredIds(day: string): string[] {
  const rng = mulberry32(hashString(`${day}:featured`));
  const pool = WEAPONS.filter((weapon) => weapon.price > 0);
  const picks: string[] = [];
  const copy = pool.slice();
  while (picks.length < 3 && copy.length) {
    const index = Math.floor(rng() * copy.length);
    picks.push(copy.splice(index, 1)[0].id);
  }
  return picks;
}

export function rollDaily(day: string): ChallengeDef[] {
  const rng = mulberry32(hashString(`${day}:daily`));
  const copy = DAILY_TEMPLATES.slice();
  const out: ChallengeDef[] = [];
  for (let i = 0; i < 3 && copy.length; i++) {
    const index = Math.floor(rng() * copy.length);
    const template = copy.splice(index, 1)[0];
    const scale = 0.85 + rng() * 0.5;
    out.push({
      id: `daily:${day}:${template.metric}`,
      name: template.name,
      blurb: template.blurb,
      metric: template.metric,
      goal: Math.max(1, Math.round(template.base * scale)),
      credits: template.credits,
      xp: template.xp,
      map: template.map,
      daily: true,
    });
  }
  return out;
}

export interface Grant {
  credits: number;
  xp: number;
  text: string;
}

export interface BumpResult {
  grants: Grant[];
  unlockedAchievements: string[];
  completedChallenges: string[];
}

function readStat(save: SaveData, metric: string): number {
  const value = save.stats[metric];
  return typeof value === 'number' ? value : 0;
}

function metricValue(save: SaveData, metric: string): number {
  if (metric === 'ownedWeapons') return save.ownedWeapons.length;
  if (metric === 'mythicOwned') {
    return save.ownedWeapons.some((id) => WEAPON_BY_ID[id]?.rarity === 'mythic') ? 1 : 0;
  }
  if (metric === 'mapsPlayed') return save.stats.mapsPlayed.length;
  return readStat(save, metric);
}

export function bumpMetric(save: SaveData, metric: string, amount: number): BumpResult {
  const result: BumpResult = { grants: [], unlockedAchievements: [], completedChallenges: [] };
  if (metric === 'throwBest' || metric === 'bestWave') {
    save.stats[metric] = Math.max(readStat(save, metric), amount);
  } else if (metric !== 'ownedWeapons' && metric !== 'mythicOwned' && metric !== 'mapsPlayed' && amount !== 0) {
    save.stats[metric] = readStat(save, metric) + amount;
  }

  for (const achievement of ACHIEVEMENTS) {
    const state = save.achievements[achievement.id] ?? { progress: 0, unlocked: false };
    state.progress = metricValue(save, achievement.metric);
    if (!state.unlocked && state.progress >= achievement.goal) {
      state.unlocked = true;
      save.credits += achievement.credits;
      save.xp += achievement.xp;
      result.unlockedAchievements.push(achievement.id);
      result.grants.push({
        credits: achievement.credits,
        xp: achievement.xp,
        text: `Achievement: ${achievement.name}`,
      });
    }
    save.achievements[achievement.id] = state;
  }

  const challenges = [...CAREER, ...save.daily.entries];
  for (const challenge of challenges) {
    const state = save.challenges[challenge.id] ?? { progress: 0, claimed: false };
    if (state.claimed) {
      save.challenges[challenge.id] = state;
      continue;
    }
    if (challenge.daily) {
      if (challenge.metric === metric && amount > 0 && metric !== 'throwBest' && metric !== 'bestWave') {
        state.progress += amount;
      } else if (challenge.metric === metric) {
        state.progress = Math.max(state.progress, amount);
      }
    } else {
      state.progress = Math.max(state.progress, metricValue(save, challenge.metric));
    }
    if (!state.claimed && state.progress >= challenge.goal) {
      state.claimed = true;
      save.credits += challenge.credits;
      save.xp += challenge.xp;
      result.completedChallenges.push(challenge.id);
      result.grants.push({ credits: challenge.credits, xp: challenge.xp, text: challenge.name });
    }
    save.challenges[challenge.id] = state;
  }
  return result;
}

export function canAfford(save: SaveData, price: number, level: number): string | null {
  const current = levelProgress(save.xp).level;
  if (current < level) return `Requires level ${level}`;
  if (save.credits < price) return 'Not enough credits';
  return null;
}

export function buyWeapon(save: SaveData, id: string): string | null {
  const weapon = WEAPON_BY_ID[id];
  if (!weapon) return 'Unknown equipment';
  if (save.ownedWeapons.includes(id)) return 'Already owned';
  const reason = canAfford(save, weapon.price, weapon.unlockLevel);
  if (reason) return reason;
  save.credits -= weapon.price;
  save.ownedWeapons.push(id);
  const stock = `${id}:stock`;
  if (!save.ownedSkins.includes(stock)) save.ownedSkins.push(stock);
  save.equippedSkins[id] = save.equippedSkins[id] ?? stock;
  bumpMetric(save, 'ownedWeapons', 0);
  if (weapon.rarity === 'mythic') bumpMetric(save, 'mythicOwned', 0);
  return null;
}

export function buySkin(save: SaveData, id: string): string | null {
  const skin = ALL_SKINS.find((entry) => entry.id === id);
  if (!skin) return 'Unknown skin';
  if (!save.ownedWeapons.includes(skin.weaponId)) return 'Own the equipment first';
  if (save.ownedSkins.includes(id)) return 'Already owned';
  const reason = canAfford(save, skin.price, skin.unlockLevel);
  if (reason) return reason;
  save.credits -= skin.price;
  save.ownedSkins.push(id);
  save.equippedSkins[skin.weaponId] = id;
  return null;
}

export function upgradeWeapon(save: SaveData, id: string): string | null {
  const weapon = WEAPON_BY_ID[id];
  if (!weapon) return 'Unknown equipment';
  if (!save.ownedWeapons.includes(id)) return 'Not owned';
  const level = save.upgrades[id] ?? 0;
  if (level >= 5) return 'Fully upgraded';
  const cost = upgradeCost(weapon.price, level);
  if (save.credits < cost) return 'Not enough credits';
  save.credits -= cost;
  save.upgrades[id] = level + 1;
  return null;
}

export function unlockMap(save: SaveData, id: string): string | null {
  const map = MAPS.find((entry) => entry.id === id);
  if (!map) return 'Unknown map';
  if (mapUnlocked(save, id)) return 'Already open';
  if (save.credits < map.price) return 'Not enough credits';
  if (map.price > 0) save.credits -= map.price;
  save.unlockedMaps.push(id);
  return null;
}

export function mapUnlocked(save: SaveData, id: string): boolean {
  if (save.unlockedMaps.includes(id)) return true;
  const map = MAPS.find((entry) => entry.id === id);
  if (!map) return false;
  return map.price === 0 || levelProgress(save.xp).level >= map.unlockLevel;
}

export function ensureMapUnlocks(save: SaveData): void {
  for (const map of MAPS) {
    if (mapUnlocked(save, map.id) && !save.unlockedMaps.includes(map.id)) {
      save.unlockedMaps.push(map.id);
    }
  }
}

export function equipSkin(save: SaveData, weaponId: string, skinId: string): void {
  if (!save.ownedSkins.includes(skinId) && !skinId.endsWith(':stock')) return;
  save.equippedSkins[weaponId] = skinId;
}

export function activeSkin(save: SaveData, weapon: WeaponDef): SkinDef {
  const chosen = save.equippedSkins[weapon.id];
  const skins = skinsFor(weapon);
  return skins.find((skin) => skin.id === chosen) ?? skins[0];
}

export function syncDaily(save: SaveData, day = utcDay()): void {
  if (save.daily.day === day && save.daily.entries.length === 3) return;
  save.daily.day = day;
  save.daily.entries = rollDaily(day);
  for (const entry of save.daily.entries) {
    save.challenges[entry.id] = { progress: 0, claimed: false };
  }
}

export function weaponSort(a: WeaponDef, b: WeaponDef): number {
  const rarity = rarityRank(a.rarity) - rarityRank(b.rarity);
  if (rarity !== 0) return rarity;
  return a.name.localeCompare(b.name);
}
