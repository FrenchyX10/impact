import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { INTERACTIONS } from '../src/core/interact';
import {
  cameraDirection,
  forwardFromYaw,
  quatFromYaw,
  rightFromForward,
  wishDir,
  yawFromForward,
} from '../src/core/math';
import { MAPS, SPAWNS } from '../src/data/content';
import { ALL_SKINS, STARTER_WEAPONS, WEAPONS, skinsFor } from '../src/data/weapons';
import { buyWeapon, featuredIds, levelProgress, rollDaily, upgradeCost, upgradeMods } from '../src/sim/progress';
import { detectQuality, presetFromScore, scoreHardware, PRESETS } from '../src/sim/quality';
import { defaultSave, migrate, parseSave, serialize } from '../src/sim/save';

describe('frames', () => {
  it('maps yaw 0 to forward -Z and right +X', () => {
    const forward = forwardFromYaw(0);
    expect(forward.z).toBeLessThan(-0.99);
    expect(Math.abs(forward.x)).toBeLessThan(0.01);
    const right = rightFromForward(forward);
    expect(right.x).toBeGreaterThan(0.99);
    expect(Math.abs(right.z)).toBeLessThan(0.01);
  });

  it('round-trips yaw and matches Three.js', () => {
    for (const yaw of [0, 0.4, -1.2, Math.PI / 2, -Math.PI / 2]) {
      const forward = forwardFromYaw(yaw);
      expect(yawFromForward(forward)).toBeCloseTo(Math.atan2(-forward.x, -forward.z), 5);
      const object = new THREE.Object3D();
      object.rotation.y = yaw;
      object.updateMatrixWorld(true);
      const faced = new THREE.Vector3(0, 0, -1).applyQuaternion(object.quaternion);
      expect(faced.x).toBeCloseTo(forward.x, 5);
      expect(faced.z).toBeCloseTo(forward.z, 5);
      const q = quatFromYaw(yaw);
      const threeQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      expect(q.w).toBeCloseTo(threeQ.w, 5);
      expect(q.y).toBeCloseTo(threeQ.y, 5);
    }
  });

  it('matches measured camera pitch', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.rotation.order = 'YXZ';
    camera.rotation.y = 0.3;
    camera.rotation.x = 0.4;
    camera.updateMatrixWorld(true);
    const actual = new THREE.Vector3();
    camera.getWorldDirection(actual);
    const expected = cameraDirection(0.3, 0.4);
    expect(actual.x).toBeCloseTo(expected.x, 5);
    expect(actual.y).toBeCloseTo(expected.y, 5);
    expect(actual.z).toBeCloseTo(expected.z, 5);
    expect(expected.y).toBeGreaterThan(0);
  });

  it('strafes right on +X when facing -Z', () => {
    const wish = wishDir(0, 0, 1);
    expect(wish.x).toBeGreaterThan(0.99);
    const ahead = wishDir(0, 1, 0);
    expect(ahead.z).toBeLessThan(-0.99);
  });
});

describe('content', () => {
  it('ships 35+ weapons, 6 maps, and 30+ interactions', () => {
    expect(WEAPONS.length).toBeGreaterThanOrEqual(35);
    expect(new Set(WEAPONS.map((weapon) => weapon.id)).size).toBe(WEAPONS.length);
    expect(MAPS).toHaveLength(6);
    expect(INTERACTIONS.length).toBeGreaterThanOrEqual(30);
    expect(SPAWNS.length).toBeGreaterThanOrEqual(30);
    for (const weapon of WEAPONS) {
      expect(skinsFor(weapon)).toHaveLength(4);
      expect(weapon.rate).toBeGreaterThan(0);
      expect(weapon.blurb.length).toBeGreaterThan(8);
    }
    expect(ALL_SKINS.length).toBe(WEAPONS.length * 4);
    expect(STARTER_WEAPONS.length).toBeGreaterThanOrEqual(4);
  });

  it('rolls a stable daily trio and featured rack', () => {
    const a = rollDaily('2026-04-02');
    const b = rollDaily('2026-04-02');
    expect(a.map((entry) => entry.id)).toEqual(b.map((entry) => entry.id));
    expect(a).toHaveLength(3);
    expect(new Set(a.map((entry) => entry.metric)).size).toBe(3);
    expect(featuredIds('2026-04-02')).toEqual(featuredIds('2026-04-02'));
    expect(featuredIds('2026-04-02')).toHaveLength(3);
  });
});

describe('save and economy', () => {
  it('round-trips and migrates a partial save', () => {
    const save = defaultSave();
    save.credits = 42;
    const parsed = parseSave(serialize(save));
    expect(parsed.credits).toBe(42);
    expect(parsed.version).toBe(1);
    const migrated = migrate({ credits: 9, ownedWeapons: ['keel', 'nope'] });
    expect(migrated.credits).toBe(9);
    expect(migrated.ownedWeapons).toContain('keel');
    expect(migrated.ownedWeapons).toContain('aperture-lance');
    expect(() => migrate({ version: 99 })).toThrow(/newer IMPACT/);
  });

  it('sells, refuses, and upgrades', () => {
    const save = defaultSave();
    save.credits = 100000;
    save.xp = 50000;
    expect(buyWeapon(save, 'white-kiln')).toBeNull();
    expect(save.ownedWeapons).toContain('white-kiln');
    expect(buyWeapon(save, 'white-kiln')).toMatch(/Already/);
    const poor = defaultSave();
    expect(buyWeapon(poor, 'festival')).toMatch(/credits|level/);
    const cost = upgradeCost(0, 0);
    expect(cost).toBeGreaterThan(0);
    expect(upgradeMods(5).damage).toBeGreaterThan(upgradeMods(0).damage);
    expect(levelProgress(0).level).toBe(1);
    expect(levelProgress(100000).level).toBeGreaterThan(5);
  });
});

describe('quality', () => {
  it('orders presets and scores phones below desktops', () => {
    const phone = scoreHardware({ memory: 4, cores: 8, gpu: 'adreno 610', coarse: true });
    const desk = scoreHardware({ memory: 16, cores: 8, gpu: 'nvidia rtx 4070', coarse: false });
    expect(presetFromScore(phone, true)).not.toBe('ultra');
    expect(['high', 'ultra']).toContain(presetFromScore(desk, false));
    expect(PRESETS.low.pixelRatio).toBeLessThan(PRESETS.high.pixelRatio);
    expect(PRESETS.low.maxEdge).toBeLessThan(PRESETS.ultra.maxEdge);
    expect(PRESETS.low.maxDebris).toBeLessThan(PRESETS.ultra.maxDebris);
    expect(PRESETS.ultra.ssao).toBe(false);
    expect(PRESETS.ultra.transmission).toBe(false);
    expect(detectQuality({ memory: 32, cores: 16, gpu: 'rtx 4090', coarse: false })).toBe('ultra');
    expect(['low', 'medium']).toContain(detectQuality({ memory: 16, cores: 16, gpu: 'Intel(R) Iris(R) Xe Graphics', coarse: false }));
    expect(detectQuality({ memory: 16, cores: 8, gpu: 'Google SwiftShader', coarse: false })).toBe('low');
  });
});
