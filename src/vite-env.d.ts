/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly BASE_URL: string;
}

interface Window {
  __impact?: ImpactDebugApi;
}

interface ImpactDebugApi {
  state: () => string;
  playerPos: () => { x: number; y: number; z: number };
  cameraForward: () => { x: number; y: number; z: number };
  counts: () => { bodies: number; robots: number; props: number; draws: number };
  quality: () => string;
  ready: () => boolean;
  step: (seconds: number) => void;
  setMove: (forward: number, strafe: number) => void;
  play: (mapId: string, mode: string) => void;
  notes: () => string[];
}

declare module 'three/webgpu' {
  export class WebGPURenderer {
    constructor(params?: {
      canvas?: HTMLCanvasElement;
      antialias?: boolean;
    });
    init(): Promise<void>;
    domElement: HTMLCanvasElement;
  }
}
