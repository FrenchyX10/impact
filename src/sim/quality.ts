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
  maxEdge: number;
  shadow: number;
  shadowSoft: boolean;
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
    pixelRatio: 0.75,
    maxEdge: 1280,
    shadow: 0,
    shadowSoft: false,
    bloom: false,
    bloomStrength: 0,
    ssao: false,
    fxaa: false,
    antialias: false,
    maxDebris: 16,
    maxRobots: 6,
    maxProjectiles: 16,
    textureSize: 256,
    pointLights: 1,
    transmission: false,
    physicsHz: 30,
  },
  medium: {
    name: 'medium',
    pixelRatio: 0.9,
    maxEdge: 1600,
    shadow: 1024,
    shadowSoft: false,
    bloom: false,
    bloomStrength: 0,
    ssao: false,
    fxaa: false,
    antialias: false,
    maxDebris: 32,
    maxRobots: 8,
    maxProjectiles: 28,
    textureSize: 256,
    pointLights: 2,
    transmission: false,
    physicsHz: 45,
  },
  high: {
    name: 'high',
    pixelRatio: 1,
    maxEdge: 1920,
    shadow: 1024,
    shadowSoft: false,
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
  ultra: {
    name: 'ultra',
    pixelRatio: 1.15,
    maxEdge: 2200,
    shadow: 2048,
    shadowSoft: true,
    bloom: true,
    bloomStrength: 0.28,
    ssao: false,
    fxaa: true,
    antialias: false,
    maxDebris: 72,
    maxRobots: 14,
    maxProjectiles: 48,
    textureSize: 512,
    pointLights: 4,
    transmission: false,
    physicsHz: 60,
  },
};

const ORDER: QualityName[] = ['low', 'medium', 'high', 'ultra'];

function gpuTier(gpu: string): 'software' | 'weak' | 'mid' | 'strong' | 'unknown' {
  const name = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|microsoft basic/.test(name)) return 'software';
  if (/rtx|rx 7|rx 6|rx 5|arc a7|apple m[1-9]/.test(name)) return 'strong';
  if (/gtx|radeon|adreno [78]/.test(name)) return 'mid';
  if (/hd graphics|uhd|iris|intel|mali|powervr|adreno|apple gpu/.test(name)) return 'weak';
  return 'unknown';
}

export function scoreHardware(info: HardwareInfo): number {
  const tier = gpuTier(info.gpu);
  let score = Math.min(info.memory, 8) * 3 + Math.min(info.cores, 8) * 2;
  if (info.coarse) score -= 12;
  if (tier === 'strong') score += 40;
  else if (tier === 'mid') score += 16;
  else if (tier === 'weak' || tier === 'software') score -= 16;
  return score;
}

export function presetFromScore(score: number, coarse: boolean): QualityName {
  if (coarse) return score >= 34 ? 'medium' : 'low';
  if (score >= 64) return 'ultra';
  if (score >= 42) return 'high';
  if (score >= 18) return 'medium';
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
  if (gpuTier(info.gpu) === 'software') return 'low';
  return presetFromScore(scoreHardware(info), info.coarse);
}
