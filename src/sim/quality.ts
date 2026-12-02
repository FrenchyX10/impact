export type QualityName = 'low' | 'medium' | 'high' | 'ultra';

export interface HardwareInfo {
  memory: number;
  cores: number;
  gpu: string;
  coarse: boolean;
}

export interface QualityPreset {
  name: QualityName;
  pixelRatio: number;
  shadow: number;
  bloom: boolean;
  bloomStrength: number;
  ssao: boolean;
  fxaa: boolean;
  antialias: boolean;
  maxDebris: number;
  maxRobots: number;
  maxProjectiles: number;
  textureSize: number;
  pointLights: number;
  transmission: boolean;
  physicsHz: number;
}

export const PRESETS: Record<QualityName, QualityPreset> = {
  low: {
    name: 'low',
    pixelRatio: 0.7,
    shadow: 512,
    bloom: false,
    bloomStrength: 0,
    ssao: false,
    fxaa: false,
    antialias: false,
    maxDebris: 24,
    maxRobots: 8,
    maxProjectiles: 24,
    textureSize: 256,
    pointLights: 1,
    transmission: false,
    physicsHz: 45,
  },
  medium: {
    name: 'medium',
    pixelRatio: 1,
    shadow: 1024,
    bloom: true,
    bloomStrength: 0.22,
    ssao: false,
    fxaa: true,
    antialias: false,
    maxDebris: 48,
    maxRobots: 12,
    maxProjectiles: 40,
    textureSize: 512,
    pointLights: 3,
    transmission: false,
    physicsHz: 60,
  },
  high: {
    name: 'high',
    pixelRatio: 1.25,
    shadow: 2048,
    bloom: true,
    bloomStrength: 0.32,
    ssao: false,
    fxaa: true,
    antialias: true,
    maxDebris: 72,
    maxRobots: 16,
    maxProjectiles: 56,
    textureSize: 512,
    pointLights: 4,
    transmission: true,
    physicsHz: 60,
  },
  ultra: {
    name: 'ultra',
    pixelRatio: 1.5,
    shadow: 2048,
    bloom: true,
    bloomStrength: 0.4,
    ssao: true,
    fxaa: true,
    antialias: true,
    maxDebris: 100,
    maxRobots: 20,
    maxProjectiles: 72,
    textureSize: 1024,
    pointLights: 6,
    transmission: true,
    physicsHz: 60,
  },
};

const ORDER: QualityName[] = ['low', 'medium', 'high', 'ultra'];

export function scoreHardware(info: HardwareInfo): number {
  let score = 0;
  score += Math.min(info.memory, 16) * 4;
  score += Math.min(info.cores, 16) * 3;
  if (info.coarse) score -= 18;
  const gpu = info.gpu.toLowerCase();
  if (/rtx|rx 7|rx 6|apple m|m1 pro|m2|m3|m4/.test(gpu)) score += 30;
  else if (/gtx|iris xe|radeon|adreno [67]|mali-g7|mali-g8/.test(gpu)) score += 12;
  else if (/intel|uhd|hd graphics|mali|adreno|powervr|swiftshader|llvmpipe/.test(gpu)) score -= 16;
  return score;
}

export function presetFromScore(score: number, coarse: boolean): QualityName {
  if (score >= 78 && !coarse) return 'ultra';
  if (score >= 55) return 'high';
  if (score >= 34) return 'medium';
  return 'low';
}

export function stepPreset(name: QualityName, direction: -1 | 1): QualityName {
  const index = Math.max(0, Math.min(ORDER.length - 1, ORDER.indexOf(name) + direction));
  return ORDER[index];
}

export function readHardware(): HardwareInfo {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const memory = (nav as Navigator & { deviceMemory?: number } | undefined)?.deviceMemory ?? 4;
  const cores = nav?.hardwareConcurrency ?? 4;
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : false;
  let gpu = '';
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (gl) {
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      if (debug) gpu = String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? '');
    }
  }
  return { memory, cores, gpu, coarse };
}

export function detectQuality(info = readHardware()): QualityName {
  return presetFromScore(scoreHardware(info), info.coarse);
}
