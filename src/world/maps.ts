import * as THREE from 'three';
import { mulberry32 } from '../core/rng';
import { hashString } from '../core/math';
import type { Stage } from './stage';

export function buildMap(id: string, stage: Stage): void {
  switch (id) {
    case 'warehouse':
      warehouse(stage);
      break;
    case 'city':
      city(stage);
      break;
    case 'lab':
      lab(stage);
      break;
    case 'desert':
      desert(stage);
      break;
    case 'rooftop':
      rooftop(stage);
      break;
    default:
      grounds(stage);
      break;
  }
  stage.flush();
}

function grounds(stage: Stage): void {
  stage.slab(0, 0, 0, 86, 86, 'concrete', 0.35);
  stage.slab(0, -0.02, 0, 120, 120, 'asphalt', 0.2);
  for (let i = -38; i <= 38; i += 19) {
    stage.block(i, 1.2, -40, 8, 2.4, 0.6, 'concreteDark');
    stage.block(i, 1.2, 40, 8, 2.4, 0.6, 'concreteDark');
    stage.block(-40, 1.2, i, 0.6, 2.4, 8, 'concreteDark');
    stage.block(40, 1.2, i, 0.6, 2.4, 8, 'concreteDark');
  }
  stage.column(-14, -14, 6);
  stage.column(14, -14, 6);
  stage.column(-14, 8, 6);
  stage.column(14, 8, 6);
  stage.seesaw(-8, 2);
  stage.wreckingBall(12, 7, -6);
  stage.conveyor(-16, -8, 8);
  stage.fan(18, -10, 0);
  stage.ice(0, -16, 8, 8);
  stage.spring(6, 8);
  stage.spring(-6, 8);
  stage.magnet(0, 5.5, 4);
  stage.turbine(-20, 12);
  stage.slideDoor('gate', -28, 1.3, 0, 'z', 2.4);
  stage.pressure(-28, 4, 'gate');
  stage.elevator('lift', 24, 16, 0.2, 4.5);
  stage.dominos(-4, 14, 9);
  stage.stack(10, 14, 5);
  stage.pendulumLamp(0, 5.2, -4);
  for (let i = 0; i < 5; i++) stage.spawn('glass', -18, 1.2, 8 - i * 1.8, Math.PI / 2, true);
  stage.spawn('explosive', 16, 0.5, 2);
  stage.spawn('explosive', 16.8, 0.5, 2.4);
  stage.spawn('barrel', 15, 0.5, 4);
  stage.spawn('buggy', -10, 0.7, 18, 0.4);
  stage.spawn('crate', 4, 0.45, 2);
  stage.spawn('metal-crate', 5, 0.4, 3.2);
  stage.spawn('ball', 2, 0.4, -2);
  stage.spawn('chair', -2, 0.5, 6);
  stage.block(0, 0.4, -28, 8, 0.8, 0.4, 'rubber');
  stage.block(0, 1.6, -28.2, 6, 1.6, 0.2, 'hazard');
  stage.ramp(0, 0, -8);
  stage.start = { x: 0, y: 0.05, z: 24, yaw: 0 };
  remember(stage, [[-12, 8], [12, 8], [12, -12], [-12, -12]]);
  stage.light(0, 6, 0, '#fff4d2', 30, 28);
  stage.light(-16, 5, -8, '#ffd7a8', 18, 16);
  stage.light(16, 5, 10, '#d0e6ff', 18, 16);
}

function warehouse(stage: Stage): void {
  stage.slab(0, 0, 0, 48, 36, 'concrete', 0.4);
  wallBox(stage, 48, 36, 8, [{ side: 's', at: 0, width: 3.2, height: 3.6 }]);
  stage.block(0, 7.85, 0, 46, 0.2, 34, 'concreteDark');
  for (let x = -16; x <= 16; x += 8) {
    stage.column(x, -10, 7.6, 0.22);
    stage.column(x, 6, 7.6, 0.22);
  }
  for (let z = -8; z <= 4; z += 2.2) {
    stage.block(-14, 2.2, z, 1.4, 4.2, 0.8, 'metalDark');
    stage.spawn('crate', -14, 4.6, z);
    stage.spawn('metal-crate', -10, 0.4, z);
  }
  stage.block(12, 4.2, -8, 14, 0.2, 10, 'concrete');
  stage.trim(12, 4.35, -3.2, 14, 0.12, 0.2);
  stage.stairs(6, -4, 16, Math.PI / 2);
  stage.spawn('glass', 12, 5.4, -3.1, 0, true);
  stage.spawn('glass', 15, 5.4, -3.1, 0, true);
  stage.slideDoor('office', 8.2, 5.2, -8, 'x', 1.8);
  stage.conveyor(2, 2, 10);
  stage.spawn('forklift', 6, 0.9, 8, -0.6);
  stage.spawn('barrel', -2, 0.5, 8);
  stage.spawn('explosive', -3, 0.5, 9);
  stage.spawn('pallet', 8, 0.4, 4);
  stage.spawn('desk', 12, 4.8, -10);
  stage.spawn('chair', 13.2, 5.2, -8.5, 1);
  stage.hingeDoor('bay', 0, 1.3, 17.4, 0, 2.4, 3.2);
  stage.elevator('dock', -20, 12, 0.25, 4.3);
  stage.pendulumLamp(-4, 6.5, -2);
  stage.pendulumLamp(4, 6.5, -2);
  stage.light(0, 6.4, 0, '#fff1d0', 40, 24);
  stage.light(-12, 6, 4, '#ffd0a0', 20, 14);
  stage.light(12, 6.2, -8, '#d5e8ff', 16, 12);
  stage.start = { x: 0, y: 0.05, z: 14, yaw: 0 };
  remember(stage, [[-6, 0], [6, -6], [12, 4.2], [-14, 8]]);
}

function city(stage: Stage): void {
  stage.slab(0, 0, 0, 24, 78, 'asphalt', 0.25);
  stage.slab(-18, 0.02, 0, 10, 78, 'concrete', 0.3);
  stage.slab(18, 0.02, 0, 10, 78, 'concrete', 0.3);
  const windows: Array<[number, number, number, number, number]> = [];
  for (let i = 0; i < 5; i++) {
    const z = -28 + i * 14;
    stage.block(-22, 6, z, 8, 12, 10, i % 2 ? 'concreteDark' : 'concrete');
    stage.block(22, 5 + (i % 3), z, 8, 10 + (i % 3) * 2, 10, 'concrete');
    for (let y = 2; y < 10; y += 2.2) {
      windows.push([-18.05, y, z - 2, Math.PI / 2, 1.1], [-18.05, y, z + 2, Math.PI / 2, 1.1]);
      windows.push([18.05, y, z - 2, -Math.PI / 2, 1.1], [18.05, y, z + 2, -Math.PI / 2, 1.1]);
    }
  }
  stage.windows(windows, '#ffd7a8');
  stage.block(-22, 1.5, 8, 8, 3, 10, 'concreteDark');
  stage.block(-18.2, 1.4, 6.2, 0.4, 2.6, 0.4, 'metalDark');
  stage.block(-18.2, 1.4, 9.8, 0.4, 2.6, 0.4, 'metalDark');
  stage.block(-18.2, 2.55, 8, 0.4, 0.35, 2.6, 'metalDark');
  stage.spawn('glass', -18, 1.5, 6, Math.PI / 2, true);
  stage.spawn('glass', -18, 1.5, 10, Math.PI / 2, true);
  stage.hingeDoor('lobby', -18, 1.2, 8, Math.PI / 2);
  stage.spawn('truck', 2.2, 1, -6, 0.15);
  stage.spawn('buggy', -2, 0.7, 6, 2.6);
  stage.spawn('barrel', 4, 0.5, 12);
  stage.spawn('crate', -4, 0.45, -14);
  stage.spawn('crate', -4.2, 1.35, -14);
  stage.spawn('barrier', 5, 0.5, 16, 0.2);
  for (let z = -24; z <= 24; z += 12) {
    stage.column(-10, z, 5.5, 0.12);
    stage.light(-10, 5.2, z, '#ffb15a', 18, 14);
  }
  stage.fan(0, -20, Math.PI);
  stage.start = { x: 0, y: 0.05, z: 28, yaw: 0 };
  remember(stage, [[0, 10], [-16, 8], [0, -10], [6, 18]]);
}

function lab(stage: Stage): void {
  stage.slab(0, 0, 0, 40, 28, 'ceramic', 0.6);
  wallBox(stage, 40, 28, 5.2);
  stage.block(0, 5.05, 0, 39, 0.16, 27, 'metalDark');
  stage.block(0, 2.4, 0, 0.2, 4.6, 16, 'trim');
  for (let z = -6; z <= 6; z += 4) {
    stage.spawn('glass', -6, 1.6, z, Math.PI / 2, true);
    stage.spawn('glass', 6, 1.6, z, Math.PI / 2, true);
    stage.spawn('server', -12, 1, z);
    stage.spawn('desk', 12, 0.5, z, Math.PI);
  }
  stage.spawn('cylinder', 0, 0.7, -8);
  stage.column(-0.75, -8.75, 2.3, 0.08);
  stage.column(0.75, -8.75, 2.3, 0.08);
  stage.column(-0.75, -7.25, 2.3, 0.08);
  stage.column(0.75, -7.25, 2.3, 0.08);
  stage.block(0, 2.35, -8, 1.7, 0.12, 1.7, 'metal');
  stage.slideDoor('lab-a', -6, 1.3, 10, 'x');
  stage.slideDoor('lab-b', 6, 1.3, 10, 'x');
  stage.pressure(-6, 12, 'lab-a');
  stage.elevator('cage', 0, 11, 0.2, 4.2);
  stage.conveyor(0, 2, 6);
  stage.spawn('explosive', -2, 0.5, 2);
  stage.spawn('chair', 12, 0.5, 8, 1);
  stage.light(0, 4.4, 0, '#9fd7ff', 28, 20);
  stage.light(-12, 4, 0, '#7ee0ff', 14, 10);
  stage.light(12, 4, 0, '#d0fff4', 14, 10);
  stage.start = { x: 0, y: 0.05, z: 10, yaw: Math.PI };
  remember(stage, [[-12, 0], [12, 0], [0, -6], [0, 6]]);
}

function desert(stage: Stage): void {
  stage.slab(0, 0, 0, 140, 140, 'sand', 0.15);
  stage.slab(0, 0.04, -4, 46, 34, 'concrete', 0.35);
  stage.block(-16, 3, -10, 0.4, 6, 22, 'concrete');
  stage.block(16, 3, -10, 0.4, 6, 22, 'concrete');
  stage.block(0, 3, -20.8, 32, 6, 0.4, 'concrete');
  stage.block(0, 6.1, -10, 32, 0.25, 22, 'metalDark');
  stage.column(-10, -4, 6, 0.3);
  stage.column(10, -4, 6, 0.3);
  const panels: Array<[number, number, number, number, number]> = [];
  const rng = mulberry32(hashString('desert-solar'));
  for (let x = -40; x <= -24; x += 4) {
    for (let z = -20; z <= 20; z += 5) {
      stage.block(x, 0.7, z, 2.4, 0.08, 1.2, 'metalDark', -0.4);
      panels.push([x, 0.9, z, -0.4, 1.6]);
      if (rng() > 0.82) stage.spawn('crate', x, 0.5, z + 2);
    }
  }
  stage.windows(panels, '#1c3d66');
  stage.spawn('truck', 6, 1, -6, 0.4);
  stage.spawn('barrel', -4, 0.5, 2);
  stage.spawn('explosive', -5, 0.5, 3);
  stage.spawn('generator', 8, 0.6, 6);
  stage.stack(2, 8, 3);
  stage.fan(12, -8, Math.PI / 2);
  stage.hingeDoor('hangar', 0, 1.4, -9.6, 0, 3, 3.4);
  for (let i = -50; i <= 50; i += 10) {
    stage.block(i, 0.6, 48, 0.15, 1.2, 8, 'metal');
    stage.block(i, 0.6, -48, 0.15, 1.2, 8, 'metal');
  }
  stage.light(0, 5, -8, '#fff0d2', 24, 22);
  stage.start = { x: 0, y: 0.05, z: 16, yaw: 0 };
  remember(stage, [[0, -8], [8, 4], [-30, 0], [0, 8]]);
}

function rooftop(stage: Stage): void {
  stage.slab(0, 0, 0, 40, 30, 'concreteDark', 0.4);
  stage.block(0, 0.6, -14.6, 40, 1.2, 0.3, 'concrete');
  stage.block(0, 0.6, 14.6, 40, 1.2, 0.3, 'concrete');
  stage.block(-19.7, 0.6, 0, 0.3, 1.2, 30, 'concrete');
  stage.block(19.7, 0.6, 0, 0.3, 1.2, 30, 'concrete');
  stage.block(-8, 1.1, -4, 3.2, 1.6, 2.2, 'metal');
  stage.block(6, 0.9, 3, 2.4, 1.2, 1.6, 'metalDark');
  stage.block(8, 1.3, -6, 2, 2, 2, 'metalPaint');
  stage.block(0, 0.04, 4, 8, 0.04, 8, 'hazard');
  for (let i = -2; i <= 2; i++) stage.spawn('glass', i * 1.7, 0.5, -2, 0, true);
  stage.column(-12, 8, 4.5, 0.5);
  stage.block(-12, 4.6, 8, 2.2, 0.3, 2.2, 'metal');
  stage.elevator('roof-lift', -14, -10, 0.2, 3.2);
  stage.spawn('generator', 12, 0.6, 8);
  stage.spawn('barrier', -4, 0.5, 8, 0.4);
  stage.spring(4, 6);
  stage.turbine(14, -4);
  const skyline: Array<[number, number, number, number, number]> = [];
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const radius = 48 + (i % 3) * 6;
    const height = 10 + (i % 5) * 6;
    stage.block(Math.cos(angle) * radius, height / 2 - 4, Math.sin(angle) * radius, 6, height, 6, i % 2 ? 'metalDark' : 'concreteDark');
    skyline.push([Math.cos(angle) * radius, height * 0.3, Math.sin(angle) * radius + 3.1, 0, 1.2]);
  }
  stage.windows(skyline, '#7ec8ff');
  stage.light(0, 3, 4, '#9fd0ff', 16, 18);
  stage.light(-8, 2.4, -4, '#ff8a5b', 10, 8);
  stage.start = { x: 0, y: 0.05, z: 8, yaw: 0 };
  remember(stage, [[-8, -4], [8, 4], [0, -8], [12, 6]]);
}

interface Opening {
  side: 'n' | 's' | 'e' | 'w';
  at: number;
  width: number;
  height: number;
}

function wallBox(stage: Stage, width: number, depth: number, height: number, openings: Opening[] = []): void {
  const t = 0.4;
  layWall(stage, 'n', width, -depth / 2, height, t, openings);
  layWall(stage, 's', width, depth / 2, height, t, openings);
  layWall(stage, 'w', depth, -width / 2, height, t, openings);
  layWall(stage, 'e', depth, width / 2, height, t, openings);
  stage.trim(0, height - 0.15, -depth / 2 + 0.3, Math.max(0.2, width - 1), 0.12, 0.12);
}

function layWall(
  stage: Stage,
  side: Opening['side'],
  length: number,
  fixed: number,
  height: number,
  thick: number,
  openings: Opening[],
): void {
  const gaps = openings.filter((opening) => opening.side === side).sort((a, b) => a.at - b.at);
  let cursor = -length / 2;
  const end = length / 2;
  const place = (a: number, b: number, y0: number, h: number) => {
    if (b - a < 0.2 || h < 0.15) return;
    const mid = (a + b) / 2;
    const y = y0 + h / 2;
    if (side === 'n' || side === 's') stage.block(mid, y, fixed, b - a, h, thick, 'concrete');
    else stage.block(fixed, y, mid, thick, h, b - a, 'concrete');
  };
  for (const gap of gaps) {
    const a = Math.max(cursor, gap.at - gap.width / 2);
    const b = Math.min(end, gap.at + gap.width / 2);
    place(cursor, a, 0, height);
    place(a, b, gap.height, height - gap.height);
    cursor = Math.max(cursor, b);
  }
  place(cursor, end, 0, height);
}

function remember(stage: Stage, points: Array<[number, number]>): void {
  for (const [x, z] of points) stage.patrol.push(new THREE.Vector3(x, 0, z));
}
