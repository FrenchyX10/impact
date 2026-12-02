import * as THREE from 'three';

export type Surface =
  | 'concrete'
  | 'concreteDark'
  | 'metal'
  | 'metalPaint'
  | 'metalDark'
  | 'rust'
  | 'rubber'
  | 'sand'
  | 'asphalt'
  | 'hazard'
  | 'plastic'
  | 'ceramic'
  | 'copper'
  | 'trim'
  | 'wood';

export interface SurfaceMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

function hash(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const xf = x - x0;
  const yf = y - y0;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(x0, y0);
  const b = hash(x0 + 1, y0);
  const c = hash(x0, y0 + 1);
  const d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < 5; i++) {
    v += noise(x * f, y * f) * a;
    f *= 2;
    a *= 0.5;
  }
  return v;
}

interface Recipe {
  base: [number, number, number];
  rough: number;
  metal: number;
  panel: number;
  scratch: number;
  grain: number;
  stripe: boolean;
}

const RECIPES: Record<Surface, Recipe> = {
  concrete: { base: [168, 166, 160], rough: 0.88, metal: 0.02, panel: 0.35, scratch: 0.25, grain: 0.55, stripe: false },
  concreteDark: { base: [92, 96, 102], rough: 0.9, metal: 0.04, panel: 0.2, scratch: 0.3, grain: 0.5, stripe: false },
  metal: { base: [176, 184, 190], rough: 0.32, metal: 0.92, panel: 0.7, scratch: 0.45, grain: 0.15, stripe: false },
  metalPaint: { base: [58, 78, 92], rough: 0.48, metal: 0.35, panel: 0.85, scratch: 0.35, grain: 0.12, stripe: false },
  metalDark: { base: [42, 46, 52], rough: 0.4, metal: 0.78, panel: 0.6, scratch: 0.4, grain: 0.1, stripe: false },
  rust: { base: [140, 78, 48], rough: 0.78, metal: 0.25, panel: 0.25, scratch: 0.7, grain: 0.65, stripe: false },
  rubber: { base: [28, 30, 34], rough: 0.92, metal: 0.0, panel: 0.05, scratch: 0.1, grain: 0.2, stripe: false },
  sand: { base: [196, 168, 122], rough: 0.95, metal: 0.0, panel: 0, scratch: 0.05, grain: 0.8, stripe: false },
  asphalt: { base: [58, 58, 60], rough: 0.94, metal: 0.02, panel: 0.05, scratch: 0.2, grain: 0.45, stripe: false },
  hazard: { base: [214, 150, 32], rough: 0.55, metal: 0.15, panel: 0.1, scratch: 0.2, grain: 0.1, stripe: true },
  plastic: { base: [210, 214, 218], rough: 0.42, metal: 0.02, panel: 0.4, scratch: 0.15, grain: 0.05, stripe: false },
  ceramic: { base: [226, 230, 232], rough: 0.28, metal: 0.05, panel: 0.15, scratch: 0.1, grain: 0.08, stripe: false },
  copper: { base: [184, 112, 74], rough: 0.34, metal: 0.95, panel: 0.2, scratch: 0.35, grain: 0.2, stripe: false },
  trim: { base: [210, 214, 218], rough: 0.3, metal: 0.85, panel: 0.1, scratch: 0.2, grain: 0.05, stripe: false },
  wood: { base: [122, 86, 58], rough: 0.72, metal: 0.0, panel: 0.05, scratch: 0.25, grain: 0.35, stripe: false },
};

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D, ImageData] {
  const element = document.createElement('canvas');
  element.width = size;
  element.height = size;
  const ctx = element.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is unavailable.');
  return [element, ctx, ctx.createImageData(size, size)];
}

function tex(source: HTMLCanvasElement, color: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(source);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function makeSurface(kind: Surface, size: number): SurfaceMaps {
  const recipe = RECIPES[kind];
  const [albedoCanvas, albedoCtx, albedo] = canvas(size);
  const [, roughCtx, rough] = canvas(size);
  const [, metalCtx, metalImg] = canvas(size);
  const [, aoCtx, ao] = canvas(size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let n = fbm(u * 6, v * 6);
      const fine = fbm(u * 28, v * 28);
      let h = n * recipe.grain + fine * 0.25;
      const panelX = (u * (2 + recipe.panel * 4)) % 1;
      const panelY = (v * (2 + recipe.panel * 4)) % 1;
      const seam = recipe.panel > 0 && (panelX < 0.035 || panelY < 0.035 || panelX > 0.965 || panelY > 0.965);
      if (seam) h -= 0.45;
      const rivet = recipe.panel > 0.4 && panelX > 0.08 && panelX < 0.14 && panelY > 0.08 && panelY < 0.14;
      if (rivet) h += 0.55;
      if (recipe.scratch > 0 && hash(x, 3) > 0.992) h -= recipe.scratch;
      if (recipe.stripe && Math.floor(u * 8) % 2 === 0) n += 0.35;
      if (kind === 'wood') h += Math.sin(v * 90 + n * 4) * 0.08;
      if (kind === 'asphalt') h += (hash(Math.floor(x / 3), Math.floor(y / 3)) - 0.5) * 0.3;
      height[y * size + x] = h;
      const shade = 0.78 + h * 0.35 + (seam ? -0.18 : 0) + (rivet ? 0.12 : 0);
      const i = (y * size + x) * 4;
      let r = recipe.base[0] * shade;
      let g = recipe.base[1] * shade;
      let b = recipe.base[2] * shade;
      if (recipe.stripe && Math.floor(u * 8) % 2 === 0) {
        r = 28;
        g = 28;
        b = 30;
      }
      if (kind === 'rust' && fine > 0.62) {
        r = 90;
        g = 92;
        b = 96;
      }
      albedo.data[i] = Math.max(0, Math.min(255, r));
      albedo.data[i + 1] = Math.max(0, Math.min(255, g));
      albedo.data[i + 2] = Math.max(0, Math.min(255, b));
      albedo.data[i + 3] = 255;
      const roughV = Math.max(0, Math.min(255, (recipe.rough + (1 - h) * 0.12) * 255));
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = roughV;
      rough.data[i + 3] = 255;
      const metalV = Math.max(0, Math.min(255, recipe.metal * (seam ? 40 : 255)));
      metalImg.data[i] = metalImg.data[i + 1] = metalImg.data[i + 2] = metalV;
      metalImg.data[i + 3] = 255;
      const aoV = seam ? 150 : rivet ? 210 : 235 - Math.max(0, -h) * 40;
      ao.data[i] = ao.data[i + 1] = ao.data[i + 2] = Math.max(0, Math.min(255, aoV));
      ao.data[i + 3] = 255;
    }
  }
  albedoCtx.putImageData(albedo, 0, 0);
  roughCtx.putImageData(rough, 0, 0);
  metalCtx.putImageData(metalImg, 0, 0);
  aoCtx.putImageData(ao, 0, 0);
  const [normalCanvas, normalCtx, normal] = canvas(size);
  const strength = kind === 'sand' || kind === 'concrete' ? 2.4 : 1.3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hl = height[y * size + ((x - 1 + size) % size)];
      const hr = height[y * size + ((x + 1) % size)];
      const hd = height[((y + 1) % size) * size + x];
      const hu = height[((y - 1 + size) % size) * size + x];
      const dx = (hl - hr) * strength;
      const dy = (hd - hu) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      normal.data[i] = (dx / len * 0.5 + 0.5) * 255;
      normal.data[i + 1] = (dy / len * 0.5 + 0.5) * 255;
      normal.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      normal.data[i + 3] = 255;
    }
  }
  normalCtx.putImageData(normal, 0, 0);
  const roughCanvas = roughCtx.canvas;
  const metalCanvas = metalCtx.canvas;
  const aoCanvas = aoCtx.canvas;
  return {
    map: tex(albedoCanvas, true),
    roughnessMap: tex(roughCanvas, false),
    metalnessMap: tex(metalCanvas, false),
    normalMap: tex(normalCanvas, false),
    aoMap: tex(aoCanvas, false),
  };
}

export function setAnisotropy(maps: SurfaceMaps, samples: number): void {
  for (const texture of [maps.map, maps.roughnessMap, maps.metalnessMap, maps.normalMap, maps.aoMap]) {
    texture.anisotropy = samples;
  }
}
