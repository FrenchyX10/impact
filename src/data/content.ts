export type SpawnCategory = 'robot' | 'furniture' | 'vehicle' | 'crate' | 'machinery' | 'interactive';

export type RobotKind = 'sentry' | 'enforcer' | 'bruiser' | 'drone' | 'dummy';

export type Behavior = 'passive' | 'patrol' | 'aggressive' | 'defensive' | 'dummy';

export interface SpawnDef {
  id: string;
  label: string;
  category: SpawnCategory;
  mass: number;
  hp: number;
  breakable: boolean;
  explosive: boolean;
  glass: boolean;
  metal: boolean;
  friction: number;
  restitution: number;
  half: [number, number, number];
  ball?: boolean;
  vehicle?: boolean;
  robot?: RobotKind;
}

export const SPAWNS: SpawnDef[] = [
  { id: 'sentry', label: 'Sentry', category: 'robot', mass: 72, hp: 90, breakable: true, explosive: false, glass: false, metal: true, friction: 0.8, restitution: 0.05, half: [0.35, 0.9, 0.25], robot: 'sentry' },
  { id: 'enforcer', label: 'Enforcer', category: 'robot', mass: 120, hp: 170, breakable: true, explosive: false, glass: false, metal: true, friction: 0.9, restitution: 0.04, half: [0.4, 0.95, 0.3], robot: 'enforcer' },
  { id: 'bruiser', label: 'Bruiser', category: 'robot', mass: 180, hp: 300, breakable: true, explosive: false, glass: false, metal: true, friction: 0.95, restitution: 0.02, half: [0.48, 1.05, 0.36], robot: 'bruiser' },
  { id: 'drone', label: 'Survey Drone', category: 'robot', mass: 18, hp: 55, breakable: true, explosive: true, glass: false, metal: true, friction: 0.4, restitution: 0.2, half: [0.35, 0.18, 0.35], robot: 'drone' },
  { id: 'dummy', label: 'Physics Dummy', category: 'robot', mass: 80, hp: 400, breakable: true, explosive: false, glass: false, metal: true, friction: 0.7, restitution: 0.05, half: [0.36, 0.9, 0.26], robot: 'dummy' },
  { id: 'chair', label: 'Chair', category: 'furniture', mass: 9, hp: 30, breakable: true, explosive: false, glass: false, metal: false, friction: 0.6, restitution: 0.05, half: [0.32, 0.48, 0.32] },
  { id: 'desk', label: 'Desk', category: 'furniture', mass: 38, hp: 70, breakable: true, explosive: false, glass: false, metal: true, friction: 0.55, restitution: 0.02, half: [0.8, 0.4, 0.4] },
  { id: 'shelf', label: 'Shelf', category: 'furniture', mass: 46, hp: 80, breakable: true, explosive: false, glass: false, metal: true, friction: 0.6, restitution: 0.02, half: [0.7, 0.9, 0.28] },
  { id: 'locker', label: 'Locker', category: 'furniture', mass: 55, hp: 90, breakable: true, explosive: false, glass: false, metal: true, friction: 0.5, restitution: 0.08, half: [0.4, 0.95, 0.32] },
  { id: 'bench', label: 'Bench', category: 'furniture', mass: 22, hp: 50, breakable: true, explosive: false, glass: false, metal: false, friction: 0.7, restitution: 0.04, half: [0.9, 0.28, 0.32] },
  { id: 'cabinet', label: 'Cabinet', category: 'furniture', mass: 42, hp: 75, breakable: true, explosive: false, glass: false, metal: true, friction: 0.55, restitution: 0.03, half: [0.55, 0.7, 0.32] },
  { id: 'buggy', label: 'Yard Buggy', category: 'vehicle', mass: 420, hp: 260, breakable: true, explosive: false, glass: false, metal: true, friction: 0.85, restitution: 0.05, half: [0.9, 0.55, 1.7], vehicle: true },
  { id: 'truck', label: 'Cargo Truck', category: 'vehicle', mass: 1400, hp: 500, breakable: true, explosive: false, glass: false, metal: true, friction: 0.9, restitution: 0.02, half: [1.15, 0.9, 2.6], vehicle: true },
  { id: 'forklift', label: 'Forklift', category: 'vehicle', mass: 900, hp: 380, breakable: true, explosive: false, glass: false, metal: true, friction: 0.8, restitution: 0.03, half: [0.7, 0.9, 1.35], vehicle: true },
  { id: 'crate', label: 'Shipping Crate', category: 'crate', mass: 18, hp: 40, breakable: true, explosive: false, glass: false, metal: false, friction: 0.62, restitution: 0.08, half: [0.45, 0.45, 0.45] },
  { id: 'metal-crate', label: 'Armored Case', category: 'crate', mass: 70, hp: 140, breakable: true, explosive: false, glass: false, metal: true, friction: 0.45, restitution: 0.12, half: [0.5, 0.4, 0.5] },
  { id: 'supply', label: 'Supply Case', category: 'crate', mass: 14, hp: 28, breakable: true, explosive: false, glass: false, metal: false, friction: 0.6, restitution: 0.1, half: [0.38, 0.22, 0.28] },
  { id: 'pallet', label: 'Pallet Stack', category: 'crate', mass: 30, hp: 45, breakable: true, explosive: false, glass: false, metal: false, friction: 0.7, restitution: 0.04, half: [0.6, 0.35, 0.6] },
  { id: 'barrel', label: 'Drum', category: 'crate', mass: 28, hp: 36, breakable: true, explosive: false, glass: false, metal: true, friction: 0.4, restitution: 0.18, half: [0.34, 0.5, 0.34] },
  { id: 'explosive', label: 'Charge Drum', category: 'crate', mass: 32, hp: 22, breakable: true, explosive: true, glass: false, metal: true, friction: 0.42, restitution: 0.1, half: [0.34, 0.5, 0.34] },
  { id: 'cylinder', label: 'Gas Cylinder', category: 'crate', mass: 24, hp: 34, breakable: true, explosive: true, glass: false, metal: true, friction: 0.35, restitution: 0.25, half: [0.18, 0.62, 0.18] },
  { id: 'generator', label: 'Generator', category: 'machinery', mass: 210, hp: 180, breakable: true, explosive: false, glass: false, metal: true, friction: 0.7, restitution: 0.02, half: [0.7, 0.55, 0.45] },
  { id: 'server', label: 'Server Rack', category: 'machinery', mass: 90, hp: 100, breakable: true, explosive: false, glass: false, metal: true, friction: 0.5, restitution: 0.05, half: [0.4, 1, 0.35] },
  { id: 'turbine', label: 'Turbine', category: 'machinery', mass: 160, hp: 160, breakable: true, explosive: false, glass: false, metal: true, friction: 0.5, restitution: 0.04, half: [0.7, 0.7, 0.4] },
  { id: 'press', label: 'Shop Press', category: 'machinery', mass: 320, hp: 220, breakable: true, explosive: false, glass: false, metal: true, friction: 0.6, restitution: 0.02, half: [0.55, 0.9, 0.45] },
  { id: 'barrier', label: 'Barrier', category: 'interactive', mass: 16, hp: 60, breakable: true, explosive: false, glass: false, metal: true, friction: 0.55, restitution: 0.08, half: [0.9, 0.5, 0.18] },
  { id: 'glass', label: 'Glass Pane', category: 'interactive', mass: 12, hp: 12, breakable: true, explosive: false, glass: true, metal: false, friction: 0.2, restitution: 0.05, half: [0.8, 1.1, 0.04] },
  { id: 'lamp', label: 'Work Lamp', category: 'interactive', mass: 8, hp: 20, breakable: true, explosive: false, glass: true, metal: true, friction: 0.5, restitution: 0.1, half: [0.2, 0.55, 0.2] },
  { id: 'ball', label: 'Iron Ball', category: 'interactive', mass: 40, hp: 200, breakable: false, explosive: false, glass: false, metal: true, friction: 0.35, restitution: 0.45, half: [0.28, 0.28, 0.28], ball: true },
  { id: 'shield', label: 'Deployable Shield', category: 'interactive', mass: 26, hp: 150, breakable: true, explosive: false, glass: false, metal: true, friction: 0.7, restitution: 0.05, half: [0.55, 0.7, 0.08] },
  { id: 'cone', label: 'Marker Cone', category: 'interactive', mass: 1.2, hp: 8, breakable: true, explosive: false, glass: false, metal: false, friction: 0.7, restitution: 0.3, half: [0.16, 0.28, 0.16] },
  { id: 'sandbag', label: 'Sandbag', category: 'interactive', mass: 20, hp: 40, breakable: true, explosive: false, glass: false, metal: false, friction: 0.9, restitution: 0.01, half: [0.35, 0.18, 0.22] },
  { id: 'ramp', label: 'Ramp Block', category: 'interactive', mass: 80, hp: 300, breakable: false, explosive: false, glass: false, metal: true, friction: 0.5, restitution: 0.02, half: [1.2, 0.35, 0.8] },
];

export const SPAWN_BY_ID: Record<string, SpawnDef> = Object.fromEntries(SPAWNS.map((s) => [s.id, s]));

export interface Atmosphere {
  fog: number;
  fogColor: string;
  skyTop: string;
  skyBottom: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  exposure: number;
  stars: number;
  ambient: 'warehouse' | 'city' | 'lab' | 'desert' | 'roof' | 'grounds';
  gravity: number;
}

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  unlockLevel: number;
  price: number;
  atmosphere: Atmosphere;
}

export const MAPS: MapDef[] = [
  {
    id: 'grounds',
    name: 'Open Testing Grounds',
    blurb: 'A wide pad of ramps, cranes, ice, and targets.',
    unlockLevel: 1,
    price: 0,
    atmosphere: { fog: 0.008, fogColor: '#c5d0d8', skyTop: '#8eb4d4', skyBottom: '#d5ddd4', sun: '#fff0d2', sunIntensity: 3.1, hemiSky: '#d5e6f5', hemiGround: '#8a8478', exposure: 1.05, stars: 0, ambient: 'grounds', gravity: 9.81 },
  },
  {
    id: 'warehouse',
    name: 'Industrial Warehouse',
    blurb: 'Racks, a mezzanine, conveyors, and a loading bay.',
    unlockLevel: 1,
    price: 0,
    atmosphere: { fog: 0.012, fogColor: '#b7c3c8', skyTop: '#9aa8b0', skyBottom: '#d0d4d2', sun: '#fff6e4', sunIntensity: 2.4, hemiSky: '#d7e2ea', hemiGround: '#6d675e', exposure: 1.0, stars: 0, ambient: 'warehouse', gravity: 9.81 },
  },
  {
    id: 'city',
    name: 'Abandoned City',
    blurb: 'A fogged street, wrecks, and a lobby you can enter.',
    unlockLevel: 3,
    price: 800,
    atmosphere: { fog: 0.02, fogColor: '#8d97a0', skyTop: '#66727c', skyBottom: '#b7c0c4', sun: '#ffe6c4', sunIntensity: 1.7, hemiSky: '#aeb8c0', hemiGround: '#5c5852', exposure: 0.92, stars: 0, ambient: 'city', gravity: 9.81 },
  },
  {
    id: 'lab',
    name: 'Underground Laboratory',
    blurb: 'Glass rooms, servers, and a containment hall.',
    unlockLevel: 5,
    price: 1200,
    atmosphere: { fog: 0.018, fogColor: '#1c3040', skyTop: '#10202c', skyBottom: '#243848', sun: '#c6e4ff', sunIntensity: 0.6, hemiSky: '#6e8ca4', hemiGround: '#1a242c', exposure: 1.08, stars: 0.2, ambient: 'lab', gravity: 9.81 },
  },
  {
    id: 'desert',
    name: 'Desert Facility',
    blurb: 'A hangar, solar field, and heat on the concrete.',
    unlockLevel: 7,
    price: 1600,
    atmosphere: { fog: 0.01, fogColor: '#e2c39a', skyTop: '#7eb0d8', skyBottom: '#f0d2a4', sun: '#fff1cf', sunIntensity: 3.4, hemiSky: '#f0ddc0', hemiGround: '#b08a58', exposure: 1.08, stars: 0, ambient: 'desert', gravity: 9.81 },
  },
  {
    id: 'rooftop',
    name: 'Rooftop Arena',
    blurb: 'Night HVAC, a helipad, and a glass skylight.',
    unlockLevel: 9,
    price: 2000,
    atmosphere: { fog: 0.014, fogColor: '#121826', skyTop: '#070b16', skyBottom: '#1b2740', sun: '#9eb6ff', sunIntensity: 0.85, hemiSky: '#22304e', hemiGround: '#141820', exposure: 1.12, stars: 1, ambient: 'roof', gravity: 9.81 },
  },
];

export const MAP_BY_ID: Record<string, MapDef> = Object.fromEntries(MAPS.map((map) => [map.id, map]));

export const FREE_MAPS = ['grounds', 'warehouse'];

export interface AchievementDef {
  id: string;
  name: string;
  blurb: string;
  metric: string;
  goal: number;
  credits: number;
  xp: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-blood', name: 'First Impact', blurb: 'Drop a robot.', metric: 'kills', goal: 1, credits: 80, xp: 40 },
  { id: 'scrapper', name: 'Scrapper', blurb: 'Destroy 25 props.', metric: 'props', goal: 25, credits: 150, xp: 80 },
  { id: 'glazier', name: 'Glazier', blurb: 'Break 10 panes of glass.', metric: 'glass', goal: 10, credits: 120, xp: 60 },
  { id: 'walker', name: 'Long Shift', blurb: 'Travel 500 meters.', metric: 'distance', goal: 500, credits: 100, xp: 70 },
  { id: 'bullet-time', name: 'Bullet Time', blurb: 'Spend 30 seconds in slow motion.', metric: 'slowmo', goal: 30, credits: 140, xp: 80 },
  { id: 'porter-club', name: 'Porter Club', blurb: 'Throw 15 held objects.', metric: 'throws', goal: 15, credits: 120, xp: 60 },
  { id: 'long-throw', name: 'Long Throw', blurb: 'Throw something 18 meters.', metric: 'throwBest', goal: 18, credits: 160, xp: 90 },
  { id: 'survivor', name: 'Still Standing', blurb: 'Clear wave 5 in survival.', metric: 'bestWave', goal: 5, credits: 250, xp: 140 },
  { id: 'cartographer', name: 'Cartographer', blurb: 'Play every map.', metric: 'mapsPlayed', goal: 6, credits: 300, xp: 160 },
  { id: 'arsenal', name: 'Arsenal', blurb: 'Own 12 weapons.', metric: 'ownedWeapons', goal: 12, credits: 200, xp: 100 },
  { id: 'mythic-hands', name: 'Mythic Hands', blurb: 'Own a mythic weapon.', metric: 'mythicOwned', goal: 1, credits: 400, xp: 200 },
  { id: 'damage-dealer', name: 'Measured Force', blurb: 'Deal 5,000 damage.', metric: 'damage', goal: 5000, credits: 180, xp: 90 },
  { id: 'driver', name: 'Yard License', blurb: 'Drive a vehicle for 20 seconds.', metric: 'driveTime', goal: 20, credits: 100, xp: 50 },
  { id: 'chain', name: 'Chain Reaction', blurb: 'Detonate 8 explosives.', metric: 'explosions', goal: 8, credits: 160, xp: 80 },
  { id: 'ragdoll', name: 'Loose Parts', blurb: 'Break 20 robot joints.', metric: 'joints', goal: 20, credits: 150, xp: 80 },
  { id: 'hours', name: 'Range Time', blurb: 'Play for 20 minutes.', metric: 'playTime', goal: 1200, credits: 200, xp: 100 },
];

export interface ChallengeDef {
  id: string;
  name: string;
  blurb: string;
  metric: string;
  goal: number;
  credits: number;
  xp: number;
  map: string;
  daily?: boolean;
}

export const CAREER: ChallengeDef[] = [
  { id: 'career-damage', name: 'Calibrate', blurb: 'Deal 200 damage in one outing.', metric: 'runDamage', goal: 200, credits: 120, xp: 60, map: 'grounds' },
  { id: 'career-props', name: 'Scrap Line', blurb: 'Destroy 12 props.', metric: 'props', goal: 12, credits: 140, xp: 70, map: 'warehouse' },
  { id: 'career-glass', name: 'Clear Glass', blurb: 'Break 6 panes.', metric: 'glass', goal: 6, credits: 130, xp: 60, map: 'lab' },
  { id: 'career-walk', name: 'Perimeter', blurb: 'Travel 150 meters.', metric: 'distance', goal: 150, credits: 100, xp: 50, map: 'city' },
  { id: 'career-throw', name: 'Yard Toss', blurb: 'Land a 12 meter throw.', metric: 'throwBest', goal: 12, credits: 150, xp: 70, map: 'grounds' },
  { id: 'career-slow', name: 'Hold the Second', blurb: 'Use 15 seconds of slow motion.', metric: 'slowmo', goal: 15, credits: 130, xp: 60, map: 'rooftop' },
  { id: 'career-wave', name: 'Third Wave', blurb: 'Reach survival wave 3.', metric: 'bestWave', goal: 3, credits: 200, xp: 100, map: 'warehouse' },
  { id: 'career-kills', name: 'Decommission', blurb: 'Defeat 8 robots.', metric: 'kills', goal: 8, credits: 180, xp: 90, map: 'desert' },
];

export interface DailyTemplate {
  metric: string;
  name: string;
  blurb: string;
  base: number;
  credits: number;
  xp: number;
  map: string;
}

export const DAILY_TEMPLATES: DailyTemplate[] = [
  { metric: 'kills', name: 'Daily Decommission', blurb: 'Defeat robots.', base: 6, credits: 160, xp: 80, map: 'warehouse' },
  { metric: 'damage', name: 'Daily Force', blurb: 'Deal damage.', base: 400, credits: 150, xp: 70, map: 'grounds' },
  { metric: 'props', name: 'Daily Scrap', blurb: 'Destroy props.', base: 10, credits: 140, xp: 70, map: 'city' },
  { metric: 'distance', name: 'Daily Patrol', blurb: 'Travel meters.', base: 200, credits: 120, xp: 60, map: 'desert' },
  { metric: 'slowmo', name: 'Daily Time', blurb: 'Spend seconds in slow motion.', base: 12, credits: 150, xp: 70, map: 'rooftop' },
  { metric: 'throws', name: 'Daily Porter', blurb: 'Throw held objects.', base: 8, credits: 140, xp: 70, map: 'grounds' },
  { metric: 'glass', name: 'Daily Glass', blurb: 'Break panes.', base: 5, credits: 150, xp: 70, map: 'lab' },
  { metric: 'explosions', name: 'Daily Charges', blurb: 'Detonate drums.', base: 4, credits: 170, xp: 80, map: 'warehouse' },
];

export type GameMode = 'sandbox' | 'lab' | 'survival' | 'challenge';

export const MODES: { id: GameMode; name: string; blurb: string }[] = [
  { id: 'sandbox', name: 'Free Sandbox', blurb: 'Spawn, pose, and break the room. Robots wait until you change them.' },
  { id: 'lab', name: 'Physics Lab', blurb: 'Dummies, readouts, and the full time bench.' },
  { id: 'survival', name: 'Robot Survival', blurb: 'Waves of machines. Credits pay out between waves.' },
  { id: 'challenge', name: 'Challenges', blurb: 'A tracked objective with a payout at the end.' },
];
