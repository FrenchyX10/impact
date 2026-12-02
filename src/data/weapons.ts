export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type WeaponKind = 'precision' | 'scatter' | 'blade' | 'gravity' | 'pulse' | 'experimental';

export type FireMode =
  | 'hitscan'
  | 'projectile'
  | 'pellet'
  | 'beam'
  | 'melee'
  | 'gravity'
  | 'pulse'
  | 'rail'
  | 'mine'
  | 'attractor'
  | 'chain'
  | 'cryo';

export interface WeaponDef {
  id: string;
  name: string;
  kind: WeaponKind;
  mode: FireMode;
  rarity: Rarity;
  damage: number;
  rate: number;
  speed: number;
  spread: number;
  pellets: number;
  energy: number;
  recoil: number;
  range: number;
  impulse: number;
  radius: number;
  price: number;
  unlockLevel: number;
  color: string;
  seed: number;
  blurb: string;
}

type Row = [
  id: string,
  name: string,
  kind: WeaponKind,
  mode: FireMode,
  rarity: Rarity,
  damage: number,
  rate: number,
  speed: number,
  spread: number,
  pellets: number,
  energy: number,
  recoil: number,
  range: number,
  impulse: number,
  radius: number,
  price: number,
  unlockLevel: number,
  color: string,
  seed: number,
  blurb: string,
];

const ROWS: Row[] = [
  ['aperture-lance', 'Aperture Lance', 'precision', 'hitscan', 'common', 18, 6.2, 0, 0.008, 1, 6, 0.012, 90, 5, 0, 0, 1, '#9fd7ff', 11, 'A narrow beam for measured taps at range.'],
  ['vector-needle', 'Vector Needle', 'precision', 'projectile', 'common', 16, 7.4, 96, 0.012, 1, 5, 0.01, 70, 4, 0, 0, 1, '#b7f0ff', 12, 'A fast dart that still carries a visible trail.'],
  ['caliber-spike', 'Caliber Spike', 'precision', 'hitscan', 'rare', 30, 3.1, 0, 0.004, 1, 10, 0.02, 110, 8, 0, 680, 3, '#7ec8ff', 13, 'Slow, heavy, and almost perfectly straight.'],
  ['glassbow', 'Glassbow', 'precision', 'projectile', 'rare', 24, 4.2, 72, 0.006, 1, 8, 0.014, 80, 6, 0, 720, 3, '#d5f6ff', 14, 'A crystalline bolt with a long hang time.'],
  ['meridian-rail', 'Meridian Rail', 'precision', 'rail', 'epic', 48, 1.05, 0, 0.002, 1, 18, 0.04, 140, 20, 0, 1500, 6, '#8eb6ff', 15, 'Pierces a line of bodies and keeps going.'],
  ['quiet-theorem', 'Quiet Theorem', 'precision', 'projectile', 'epic', 14, 11, 120, 0.01, 1, 4, 0.008, 60, 3, 0, 1600, 6, '#c9e7ff', 16, 'A whisper-fast stream of light darts.'],
  ['halo-bore', 'Halo Bore', 'precision', 'hitscan', 'legendary', 36, 4.6, 0, 0.003, 1, 12, 0.018, 120, 10, 0, 2900, 10, '#fff1c2', 17, 'A bright bore sight with serious recoil.'],
  ['white-kiln', 'White Kiln', 'precision', 'rail', 'mythic', 74, 0.65, 0, 0.001, 1, 26, 0.05, 160, 32, 0, 5400, 14, '#ffffff', 18, 'One shot. It goes through the room.'],
  ['gravel-mouth', 'Gravel Mouth', 'scatter', 'pellet', 'common', 7, 1.35, 70, 0.18, 8, 10, 0.03, 22, 3, 0, 0, 1, '#ffbf86', 21, 'A short fan of hot fragments.'],
  ['cinder-fan', 'Cinder Fan', 'scatter', 'pellet', 'common', 6, 1.7, 64, 0.28, 10, 9, 0.028, 16, 2.4, 0, 360, 1, '#ff9966', 22, 'Wide, close, and rude.'],
  ['buckram', 'Buckram', 'scatter', 'pellet', 'rare', 9, 1.25, 78, 0.12, 7, 12, 0.032, 28, 4, 0, 740, 3, '#ffd0a1', 23, 'A tighter pattern for the next room.'],
  ['hornet-nest', 'Hornet Nest', 'scatter', 'pellet', 'rare', 5, 2.3, 88, 0.16, 14, 11, 0.026, 24, 2, 0, 800, 4, '#ffe08a', 24, 'Many small stings, fired quickly.'],
  ['storm-basket', 'Storm Basket', 'scatter', 'pellet', 'epic', 8, 1.45, 74, 0.22, 12, 14, 0.034, 26, 3.5, 1.4, 1650, 7, '#ffb15a', 25, 'Pellets pop with a small pressure burst.'],
  ['festival', 'Festival', 'scatter', 'pellet', 'legendary', 11, 1.05, 80, 0.2, 16, 18, 0.04, 30, 4, 0, 3100, 11, '#ffcf70', 26, 'A celebration of debris.'],
  ['keel', 'Keel', 'blade', 'melee', 'common', 30, 1.7, 0, 0, 1, 8, 0.01, 2.5, 9, 0, 0, 1, '#9fffe1', 31, 'A short energy edge with a clean arc.'],
  ['shear-line', 'Shear Line', 'blade', 'melee', 'common', 22, 2.7, 0, 0, 1, 6, 0.008, 2.3, 7, 0, 0, 1, '#7dffe0', 32, 'Faster cuts, lighter knockback.'],
  ['hot-filament', 'Hot Filament', 'blade', 'melee', 'rare', 16, 6.5, 0, 0, 1, 4, 0.006, 2.7, 5, 0, 760, 3, '#ff8fbf', 33, 'A buzzing wire that keeps contact.'],
  ['vow', 'Vow', 'blade', 'melee', 'rare', 42, 1.15, 0, 0, 1, 12, 0.02, 2.6, 15, 0, 820, 4, '#ffd0e4', 34, 'One heavy promise per swing.'],
  ['red-meridian', 'Red Meridian', 'blade', 'melee', 'epic', 34, 2.05, 0, 0, 1, 10, 0.016, 2.8, 13, 0, 1700, 7, '#ff4d6d', 35, 'A long red edge that throws bodies aside.'],
  ['pale-saint', 'Pale Saint', 'blade', 'melee', 'legendary', 50, 1.55, 0, 0, 1, 14, 0.02, 3, 18, 0, 3200, 11, '#f4f7ff', 36, 'A pale arc with serious follow-through.'],
  ['monarch-cutter', 'Monarch Cutter', 'blade', 'melee', 'mythic', 44, 2.4, 0, 0, 1, 12, 0.014, 3.3, 22, 0, 5600, 15, '#e7c2ff', 37, 'The longest cutter on the rack.'],
  ['porter', 'Porter', 'gravity', 'gravity', 'common', 0, 8, 0, 0, 1, 3, 0, 18, 7, 0, 0, 1, '#c9b6ff', 41, 'Pick up, hold, and throw almost anything.'],
  ['bailiff', 'Bailiff', 'gravity', 'gravity', 'rare', 0, 8, 0, 0, 1, 4, 0, 22, 12, 0, 780, 3, '#b69cff', 42, 'A stronger hold for dense chassis.'],
  ['wellhook', 'Wellhook', 'gravity', 'gravity', 'rare', 8, 2, 40, 0, 1, 8, 0.01, 24, 14, 2.2, 840, 4, '#9eb6ff', 43, 'Carry as usual. Alt fire is a gravity shove.'],
  ['soft-anchor', 'Soft Anchor', 'gravity', 'gravity', 'epic', 0, 8, 0, 0, 1, 5, 0, 20, 9, 3.5, 1750, 7, '#9fffff', 44, 'Held bodies are chilled and lose their spin.'],
  ['mass-courtesy', 'Mass Courtesy', 'gravity', 'gravity', 'legendary', 0, 8, 0, 0, 1, 6, 0, 28, 18, 0, 3300, 11, '#e6d2ff', 45, 'Treats a truck like a parcel.'],
  ['event-horizon', 'Event Horizon', 'gravity', 'gravity', 'mythic', 0, 6, 0, 0, 1, 16, 0, 30, 20, 6, 5800, 15, '#d0b0ff', 46, 'Carry with primary. Alt fire plants a well.'],
  ['knock', 'Knock', 'pulse', 'pulse', 'common', 22, 1.15, 0, 0, 1, 12, 0.03, 14, 14, 3.2, 0, 1, '#ffd27a', 51, 'A polite shock that still moves furniture.'],
  ['drum', 'Drum', 'pulse', 'pulse', 'rare', 30, 0.9, 0, 0, 1, 16, 0.04, 16, 18, 4.6, 860, 4, '#ffbe55', 52, 'A round pressure drum with a wide radius.'],
  ['civic', 'Civic', 'pulse', 'pulse', 'epic', 24, 0.75, 0, 0, 1, 14, 0.028, 20, 16, 6.4, 1800, 7, '#ffe29a', 53, 'Clears a hallway without asking.'],
  ['heartpress', 'Heartpress', 'pulse', 'pulse', 'legendary', 52, 0.85, 0, 0, 1, 20, 0.05, 12, 24, 3.4, 3400, 11, '#ff8a5b', 54, 'Short range. Very personal.'],
  ['threadcount', 'Threadcount', 'experimental', 'beam', 'rare', 28, 16, 0, 0, 1, 7, 0.004, 26, 2, 0, 900, 4, '#80f0ff', 61, 'A continuous thread of heat.'],
  ['courtesy-mine', 'Courtesy Mine', 'experimental', 'mine', 'rare', 64, 0.8, 0, 0, 1, 14, 0, 16, 20, 4.8, 940, 4, '#ff7a8a', 62, 'Sticks a charge to the surface you aim at.'],
  ['minutes', 'Minutes', 'experimental', 'cryo', 'epic', 8, 0.7, 0, 0, 1, 16, 0, 18, 4, 5.5, 1850, 8, '#b8fff2', 63, 'A cold volume that thickens motion.'],
  ['arc-family', 'Arc Family', 'experimental', 'chain', 'epic', 32, 1.6, 0, 0, 1, 13, 0.02, 28, 8, 4.2, 1900, 8, '#d2b0ff', 64, 'The first hit introduces its neighbors.'],
  ['apology', 'Apology', 'experimental', 'projectile', 'epic', 26, 1.3, 38, 0.02, 1, 16, 0.03, 40, 16, 3.6, 1950, 8, '#ff9d7a', 65, 'A slow lob that apologizes with a blast.'],
  ['borrowed-sun', 'Borrowed Sun', 'experimental', 'attractor', 'legendary', 12, 0.55, 0, 0, 1, 22, 0.01, 22, 10, 6.5, 3600, 12, '#ffb45a', 66, 'Opens a short-lived gravity well.'],
  ['still-life', 'Still Life', 'experimental', 'cryo', 'mythic', 6, 0.5, 0, 0, 1, 24, 0, 20, 2, 7, 6000, 16, '#e8fbff', 67, 'Almost stops a room, then lets it breathe.'],
];

function rowToWeapon(row: Row): WeaponDef {
  return {
    id: row[0],
    name: row[1],
    kind: row[2],
    mode: row[3],
    rarity: row[4],
    damage: row[5],
    rate: row[6],
    speed: row[7],
    spread: row[8],
    pellets: row[9],
    energy: row[10],
    recoil: row[11],
    range: row[12],
    impulse: row[13],
    radius: row[14],
    price: row[15],
    unlockLevel: row[16],
    color: row[17],
    seed: row[18],
    blurb: row[19],
  };
}

export const WEAPONS: WeaponDef[] = ROWS.map(rowToWeapon);

export const WEAPON_BY_ID: Record<string, WeaponDef> = Object.fromEntries(
  WEAPONS.map((weapon) => [weapon.id, weapon]),
);

export const STARTER_WEAPONS = [
  'aperture-lance',
  'gravel-mouth',
  'keel',
  'porter',
  'knock',
];

export const KINDS: WeaponKind[] = ['precision', 'scatter', 'blade', 'gravity', 'pulse', 'experimental'];

export interface SkinDef {
  id: string;
  weaponId: string;
  name: string;
  rarity: Rarity;
  price: number;
  unlockLevel: number;
  primary: string;
  secondary: string;
  emissive: string;
  metal: number;
  rough: number;
}

const SKIN_TONES: Record<string, [string, string, string, number, number]> = {
  stock: ['#8d97a5', '#2a313a', '', 0.82, 0.38],
  night: ['#1b2430', '#10151c', '', 0.7, 0.45],
  hazard: ['#c4552a', '#24180f', '#ffb15a', 0.55, 0.42],
  prestige: ['#d6b15e', '#241c12', '#ffe1a8', 0.9, 0.28],
};

export function skinsFor(weapon: WeaponDef): SkinDef[] {
  const tones: Array<[string, string, Rarity, number, number]> = [
    ['stock', 'Factory', 'common', 0, 1],
    ['night', 'Night Ops', 'rare', 280, 2],
    ['hazard', 'Hazard', 'epic', 760, 5],
    ['prestige', 'Prestige', 'legendary', 1900, 9],
  ];
  return tones.map(([suffix, name, rarity, price, level]) => {
    const tone = SKIN_TONES[suffix];
    return {
      id: `${weapon.id}:${suffix}`,
      weaponId: weapon.id,
      name,
      rarity,
      price,
      unlockLevel: level,
      primary: tone[0],
      secondary: tone[1],
      emissive: tone[2] || weapon.color,
      metal: tone[3],
      rough: tone[4],
    };
  });
}

export function skinById(id: string): SkinDef | undefined {
  const weaponId = id.split(':')[0];
  const weapon = WEAPON_BY_ID[weaponId];
  if (!weapon) return undefined;
  return skinsFor(weapon).find((skin) => skin.id === id);
}

export const ALL_SKINS: SkinDef[] = WEAPONS.flatMap(skinsFor);

export function rarityRank(rarity: Rarity): number {
  switch (rarity) {
    case 'common':
      return 0;
    case 'rare':
      return 1;
    case 'epic':
      return 2;
    case 'legendary':
      return 3;
    case 'mythic':
      return 4;
  }
}

export function rarityColor(rarity: Rarity): string {
  switch (rarity) {
    case 'common':
      return '#b7c0cc';
    case 'rare':
      return '#3aa0ff';
    case 'epic':
      return '#c084fc';
    case 'legendary':
      return '#f0a035';
    case 'mythic':
      return '#ff4d6d';
  }
}
