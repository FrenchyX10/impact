import * as THREE from 'three';

interface Particle {
  life: number;
  max: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  r: number;
  g: number;
  b: number;
  smoke: boolean;
}

export class Vfx {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly parts: Particle[] = [];
  private readonly capacity: number;
  private cursor = 0;
  readonly tracers: THREE.Line[] = [];
  shake = 0;

  constructor(private scene: THREE.Scene, capacity = 480) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    const material = new THREE.PointsMaterial({
      size: 0.08,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    for (let i = 0; i < capacity; i++) this.parts.push({ life: 0, max: 1, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, size: 0, r: 1, g: 1, b: 1, smoke: false });
  }

  burst(kind: 'spark' | 'smoke' | 'dust', origin: THREE.Vector3, color: string, count: number): void {
    const col = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const part = this.parts[this.cursor];
      this.cursor = (this.cursor + 1) % this.capacity;
      const spread = kind === 'smoke' ? 0.6 : kind === 'dust' ? 1.4 : 3.2;
      part.life = part.max = kind === 'smoke' ? 0.9 : kind === 'dust' ? 0.55 : 0.28;
      part.x = origin.x;
      part.y = origin.y;
      part.z = origin.z;
      part.vx = (Math.random() - 0.5) * spread;
      part.vy = kind === 'spark' ? Math.random() * 2.4 : 0.4 + Math.random() * 0.8;
      part.vz = (Math.random() - 0.5) * spread;
      part.size = kind === 'smoke' ? 0.22 : 0.06;
      part.smoke = kind !== 'spark';
      part.r = col.r;
      part.g = col.g;
      part.b = col.b;
    }
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, color: string): void {
    const geometry = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(geometry, material);
    line.userData.life = 0.08;
    this.scene.add(line);
    this.tracers.push(line);
  }

  update(dt: number, gravity: number): void {
    const positions = this.positions;
    const colors = this.colors;
    const sizes = this.sizes;
    for (let i = 0; i < this.capacity; i++) {
      const part = this.parts[i];
      const o = i * 3;
      if (part.life <= 0) {
        positions[o + 1] = -80;
        sizes[i] = 0;
        continue;
      }
      part.life -= dt;
      part.vy -= (part.smoke ? 0.2 : gravity * 0.35) * dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.z += part.vz * dt;
      if (part.smoke) {
        part.vx *= 0.98;
        part.vz *= 0.98;
      }
      positions[o] = part.x;
      positions[o + 1] = part.y;
      positions[o + 2] = part.z;
      const fade = Math.max(0, part.life / part.max);
      colors[o] = part.r * fade;
      colors[o + 1] = part.g * fade;
      colors[o + 2] = part.b * fade;
      sizes[i] = part.size * (part.smoke ? 1 + (1 - fade) : fade);
    }
    const geometry = this.points.geometry;
    (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const line = this.tracers[i];
      line.userData.life -= dt;
      (line.material as THREE.LineBasicMaterial).opacity = Math.max(0, line.userData.life * 10);
      if (line.userData.life <= 0) {
        line.removeFromParent();
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const part of this.parts) part.life = 0;
    for (const line of this.tracers) {
      line.removeFromParent();
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.tracers.length = 0;
  }
}
