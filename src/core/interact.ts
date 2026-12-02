export interface InteractionDef {
  id: string;
  name: string;
  detail: string;
  demo: boolean;
}

/**
 * Every id is referenced by the simulation or the map builder.
 * Demos can be spawned from the sandbox codex.
 */
export const INTERACTIONS: InteractionDef[] = [
  { id: 'gravity', name: 'Gravity', detail: 'Dynamic bodies fall under the live gravity setting.', demo: false },
  { id: 'adjustable-gravity', name: 'Adjustable gravity', detail: 'Sandbox gravity scales the world and the operator.', demo: false },
  { id: 'character-collision', name: 'Character collision', detail: 'The operator slides, steps, and stands on solid geometry.', demo: false },
  { id: 'dynamic-push', name: 'Dynamic push', detail: 'Moving into a free body transfers momentum.', demo: false },
  { id: 'projectile-impact', name: 'Projectile impact', detail: 'Ballistic rounds impart point impulses.', demo: false },
  { id: 'hitscan-impulse', name: 'Hitscan impulse', detail: 'Precision beams kick the surface they strike.', demo: false },
  { id: 'ragdoll-joints', name: 'Ragdoll joints', detail: 'Robots are built from revolute mechanical joints.', demo: true },
  { id: 'joint-break', name: 'Joint break', detail: 'A hard hit separates limbs into loose components.', demo: false },
  { id: 'mass-variation', name: 'Mass variation', detail: 'Crates, furniture, and vehicles use different masses.', demo: true },
  { id: 'friction-zone', name: 'Ice friction', detail: 'A treated pad drops friction so bodies slide.', demo: true },
  { id: 'bounce-pad', name: 'Spring pad', detail: 'A pad reverses downward velocity into a launch.', demo: true },
  { id: 'glass-break', name: 'Glass break', detail: 'Panes shatter into light, bouncy shards.', demo: true },
  { id: 'furniture-break', name: 'Furniture break', detail: 'Chairs, desks, and lockers come apart under damage.', demo: true },
  { id: 'explosive-chain', name: 'Explosive chain', detail: 'Charged barrels detonate and set off neighbors.', demo: true },
  { id: 'shockwave', name: 'Shockwave', detail: 'Pulse weapons and blasts shove everything in a radius.', demo: false },
  { id: 'gravity-carry', name: 'Gravity carry', detail: 'Gravity tools hold a body in front of the operator.', demo: false },
  { id: 'gravity-throw', name: 'Gravity throw', detail: 'Releasing a held body throws it along the aim.', demo: false },
  { id: 'blade-impulse', name: 'Blade impulse', detail: 'Energy blades cut and knock targets back.', demo: false },
  { id: 'door-hinge', name: 'Hinged door', detail: 'Doors swing on a revolute hinge and can be pushed.', demo: true },
  { id: 'sliding-door', name: 'Sliding door', detail: 'Powered doors translate open and shut.', demo: true },
  { id: 'elevator', name: 'Elevator', detail: 'A kinematic platform carries bodies between floors.', demo: true },
  { id: 'conveyor', name: 'Conveyor', detail: 'A belt adds velocity to anything resting on it.', demo: true },
  { id: 'fan-wind', name: 'Fan wind', detail: 'A fan volume accelerates bodies down its axis.', demo: true },
  { id: 'hanging-pendulum', name: 'Hanging pendulum', detail: 'Lamps hang from a spherical joint and swing.', demo: true },
  { id: 'seesaw', name: 'Seesaw', detail: 'A plank pivots on a revolute fulcrum.', demo: true },
  { id: 'wrecking-ball', name: 'Wrecking ball', detail: 'A dense ball swings from a fixed spherical joint.', demo: true },
  { id: 'turbine-hazard', name: 'Turbine hazard', detail: 'A spinning turbine shoves and damages overlaps.', demo: true },
  { id: 'pressure-plate', name: 'Pressure plate', detail: 'Weight on a plate commands a linked door.', demo: true },
  { id: 'stack-collapse', name: 'Stack collapse', detail: 'Stacked crates fall when their support is moved.', demo: true },
  { id: 'vehicle-drive', name: 'Vehicle drive', detail: 'Chassis accept push and direct drive forces.', demo: true },
  { id: 'debris-shatter', name: 'Debris shatter', detail: 'Destroyed objects spawn simulated fragments.', demo: false },
  { id: 'robot-ragdoll', name: 'Impact ragdoll', detail: 'Robots drop into a limp mechanical ragdoll.', demo: true },
  { id: 'magnet-crane', name: 'Magnetic crane', detail: 'A magnet pulls metal bodies toward its core.', demo: true },
  { id: 'time-freeze', name: 'Time freeze', detail: 'Freeze holds the physics step at zero.', demo: false },
  { id: 'slow-motion', name: 'Slow motion', detail: '0.05×, 0.1×, 0.25×, and 0.5× scale the simulation.', demo: false },
  { id: 'chain-lightning', name: 'Chain arc', detail: 'Arc weapons jump between nearby bodies.', demo: false },
  { id: 'attractor', name: 'Attractor field', detail: 'A temporary well pulls free bodies inward.', demo: false },
  { id: 'cryo-field', name: 'Cryo field', detail: 'A cold field raises damping until motion dies.', demo: false },
  { id: 'mine', name: 'Proximity mine', detail: 'A planted charge waits, then shockwaves.', demo: false },
  { id: 'rail-pierce', name: 'Rail pierce', detail: 'Rail shots travel through several bodies.', demo: false },
  { id: 'player-knockback', name: 'Operator knockback', detail: 'Blasts and melee shove the operator.', demo: false },
  { id: 'domino', name: 'Domino row', detail: 'Thin panels topple into one another.', demo: true },
  { id: 'active-motors', name: 'Joint motors', detail: 'Puppet robots hold a pose until the hit wins.', demo: true },
];

export const INTERACTION_IDS = INTERACTIONS.map((entry) => entry.id);

const KNOWN = new Set(INTERACTION_IDS);

export function isInteraction(id: string): boolean {
  return KNOWN.has(id);
}
