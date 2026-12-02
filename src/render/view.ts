import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Atmosphere } from '../data/content';
import type { QualityPreset } from '../sim/quality';

export type Backend = 'webgl' | 'webgpu';

const GRADE = {
  uniforms: {
    tDiffuse: { value: null },
    contrast: { value: 1.06 },
    saturation: { value: 1.08 },
    vignette: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform float vignette;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      color.rgb = (color.rgb - 0.5) * contrast + 0.5;
      float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      color.rgb = mix(vec3(luma), color.rgb, saturation);
      float dist = distance(vUv, vec2(0.5));
      color.rgb *= mix(1.0, 1.0 - vignette, smoothstep(0.35, 0.9, dist));
      gl_FragColor = color;
    }
  `,
};

export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(78, 1, 0.08, 420);
  readonly sun = new THREE.DirectionalLight('#fff2d6', 2.4);
  readonly hemi = new THREE.HemisphereLight('#d7e4f0', '#6a645c', 0.7);
  readonly fill = new THREE.DirectionalLight('#8fb4d8', 0.35);
  renderer!: THREE.WebGLRenderer;
  backend: Backend = 'webgl';
  webgpuReady = false;
  composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private fxaa: ShaderPass | null = null;
  private ssao: SSAOPass | null = null;
  private sky: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  preset!: QualityPreset;
  private pmrem: THREE.PMREMGenerator | null = null;
  exposure = 1;

  constructor() {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color('#8eb4d4') },
        bottom: { value: new THREE.Color('#d5ddd4') },
        sunDir: { value: new THREE.Vector3(0.35, 0.8, 0.25).normalize() },
        sunColor: { value: new THREE.Color('#fff1d0') },
        stars: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vPos;
        uniform vec3 top;
        uniform vec3 bottom;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float stars;
        float hash(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }
        void main() {
          vec3 dir = normalize(vPos);
          float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 color = mix(bottom, top, pow(h, 0.85));
          float sun = pow(max(dot(dir, sunDir), 0.0), 220.0);
          float halo = pow(max(dot(dir, sunDir), 0.0), 8.0);
          color += sunColor * (sun * 1.6 + halo * 0.18);
          if (stars > 0.0 && dir.y > 0.05) {
            float n = hash(floor(dir * 260.0));
            color += smoothstep(0.996, 1.0, n) * stars;
          }
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 80;
    const span = 16;
    this.sun.shadow.camera.left = -span;
    this.sun.shadow.camera.right = span;
    this.sun.shadow.camera.top = span;
    this.sun.shadow.camera.bottom = -span;
    this.scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.fill);
  }

  async mount(canvas: HTMLCanvasElement, preset: QualityPreset, wantGpu: boolean): Promise<void> {
    this.preset = preset;
    if (wantGpu && 'gpu' in navigator) {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        this.webgpuReady = !!adapter;
      } catch {
        this.webgpuReady = false;
      }
    }
    if (wantGpu && this.webgpuReady) {
      try {
        const mod = await import('three/webgpu');
        const gpu = new mod.WebGPURenderer({ canvas, antialias: preset.antialias });
        await gpu.init();
        this.renderer = gpu as unknown as THREE.WebGLRenderer;
        this.backend = 'webgpu';
      } catch (error) {
        console.warn('WebGPU renderer unavailable, using WebGL2.', error);
        this.backend = 'webgl';
      }
    }
    if (this.backend === 'webgl') {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        powerPreference: 'high-performance',
        stencil: false,
        depth: true,
        alpha: false,
      });
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor('#07090d', 1);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.applyPreset(preset);
    this.resize();
  }

  applyPreset(preset: QualityPreset): void {
    this.preset = preset;
    const shadows = preset.shadow > 0;
    const was = this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = preset.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.castShadow = shadows;
    const size = Math.max(256, preset.shadow);
    if (this.sun.shadow.map && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.shadow.mapSize.set(size, size);
    if (was !== shadows) {
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of list) if (material) material.needsUpdate = true;
      });
    }
    this.rebuildComposer();
    this.resize();
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    let ratio = Math.min(window.devicePixelRatio || 1, this.preset.pixelRatio);
    const longest = Math.max(width, height) * ratio;
    if (longest > this.preset.maxEdge) ratio *= this.preset.maxEdge / longest;
    ratio = Math.max(0.5, Math.round(ratio * 100) / 100);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.composer?.setPixelRatio(1);
    this.composer?.setSize(width * ratio, height * ratio);
    const drawW = Math.max(1, Math.floor(width * ratio));
    const drawH = Math.max(1, Math.floor(height * ratio));
    this.fxaa?.uniforms.resolution.value.set(1 / drawW, 1 / drawH);
    if (this.bloom) this.bloom.setSize(drawW, drawH);
    if (this.ssao) this.ssao.setSize(Math.max(1, Math.floor(drawW / 2)), Math.max(1, Math.floor(drawH / 2)));
  }

  atmosphere(atmo: Atmosphere): void {
    this.scene.fog = new THREE.FogExp2(atmo.fogColor, atmo.fog);
    (this.skyMat.uniforms.top.value as THREE.Color).set(atmo.skyTop);
    (this.skyMat.uniforms.bottom.value as THREE.Color).set(atmo.skyBottom);
    (this.skyMat.uniforms.sunColor.value as THREE.Color).set(atmo.sun);
    this.skyMat.uniforms.stars.value = atmo.stars;
    this.sun.color.set(atmo.sun);
    this.sun.intensity = atmo.sunIntensity;
    this.hemi.color.set(atmo.hemiSky);
    this.hemi.groundColor.set(atmo.hemiGround);
    this.exposure = atmo.exposure;
    this.renderer.toneMappingExposure = atmo.exposure;
  }

  followSun(x: number, z: number): void {
    this.sun.position.set(x + 18, 32, z + 10);
    this.sun.target.position.set(x, 0, z);
    this.fill.position.set(x - 10, 8, z - 12);
    const dir = this.skyMat.uniforms.sunDir.value as THREE.Vector3;
    dir.set(18, 32, 10).normalize();
  }

  render(): void {
    if (this.composer && this.backend === 'webgl') this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private rebuildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    this.fxaa = null;
    this.ssao = null;
    if (this.backend !== 'webgl') return;
    if (!this.preset.bloom && !this.preset.fxaa && !this.preset.ssao) return;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.preset.ssao) {
      const pass = new SSAOPass(this.scene, this.camera, 512, 512);
      pass.kernelRadius = 8;
      pass.minDistance = 0.002;
      pass.maxDistance = 0.12;
      this.ssao = pass;
      composer.addPass(pass);
    }
    if (this.preset.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 256), this.preset.bloomStrength, 0.28, 0.92);
      composer.addPass(this.bloom);
    }
    if (this.preset.fxaa) {
      this.fxaa = new ShaderPass(FXAAShader);
      composer.addPass(this.fxaa);
    }
    composer.addPass(new ShaderPass(GRADE));
    composer.addPass(new OutputPass());
    this.composer = composer;
  }
}

export function disposeTree(root: THREE.Object3D): void {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !mesh.geometry.userData.shared && !mesh.geometry.userData.disposed) geometries.push(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of list) {
      if (material && !material.userData.shared && !material.userData.disposed) materials.push(material);
    }
  });
  root.removeFromParent();
  for (const geometry of geometries) {
    geometry.userData.disposed = true;
    geometry.dispose();
  }
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture && !value.userData.shared && !value.userData.disposed) {
        value.userData.disposed = true;
        value.dispose();
      }
    }
    material.userData.disposed = true;
    material.dispose();
  }
}
