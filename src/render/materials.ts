import * as THREE from 'three';
import { makeSurface, setAnisotropy, type Surface, type SurfaceMaps } from './textures';

export class Materials {
  readonly library = new Map<Surface, THREE.MeshStandardMaterial>();
  private maps = new Map<Surface, SurfaceMaps>();
  readonly glass: THREE.MeshPhysicalMaterial;
  readonly glowCache = new Map<string, THREE.MeshStandardMaterial>();
  readonly size: number;
  transmission: boolean;

  constructor(size: number, transmission: boolean) {
    this.size = size;
    this.transmission = transmission;
    const kinds: Surface[] = [
      'concrete', 'concreteDark', 'metal', 'metalPaint', 'metalDark', 'rust', 'rubber',
      'sand', 'asphalt', 'hazard', 'plastic', 'ceramic', 'copper', 'trim', 'wood',
    ];
    for (const kind of kinds) {
      const maps = makeSurface(kind, size);
      this.maps.set(kind, maps);
      const material = new THREE.MeshStandardMaterial({
        map: maps.map,
        roughnessMap: maps.roughnessMap,
        metalnessMap: maps.metalnessMap,
        normalMap: maps.normalMap,
        aoMap: maps.aoMap,
        roughness: 1,
        metalness: 1,
        envMapIntensity: 1,
      });
      material.userData.shared = true;
      material.userData.surface = kind;
      for (const texture of [maps.map, maps.roughnessMap, maps.metalnessMap, maps.normalMap, maps.aoMap]) {
        texture.userData.shared = true;
      }
      this.library.set(kind, material);
    }
    this.glass = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c5e8ff'),
      metalness: 0,
      roughness: 0.06,
      transmission: transmission ? 0.92 : 0,
      thickness: 0.08,
      transparent: true,
      opacity: transmission ? 1 : 0.46,
      envMapIntensity: 1.2,
      ior: 1.45,
      side: THREE.DoubleSide,
    });
    this.glass.userData.shared = true;
  }

  get(kind: Surface): THREE.MeshStandardMaterial {
    const material = this.library.get(kind);
    if (!material) throw new Error(`Missing material ${kind}`);
    return material;
  }

  glow(hex: string, intensity = 2.6): THREE.MeshStandardMaterial {
    const key = `${hex}:${intensity.toFixed(2)}`;
    const cached = this.glowCache.get(key);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      emissive: new THREE.Color(hex),
      emissiveIntensity: intensity,
      roughness: 0.32,
      metalness: 0.15,
    });
    material.userData.shared = true;
    this.glowCache.set(key, material);
    return material;
  }

  paint(primary: string, secondary: string, emissive: string, metal: number, rough: number): THREE.MeshStandardMaterial {
    const key = `p:${primary}:${secondary}:${emissive}:${metal}:${rough}`;
    const cached = this.glowCache.get(key);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(primary),
      roughness: rough,
      metalness: metal,
      emissive: new THREE.Color(emissive),
      emissiveIntensity: 0.18,
      envMapIntensity: 1,
    });
    material.userData.shared = true;
    this.glowCache.set(key, material);
    return material;
  }

  applyRenderer(renderer: THREE.WebGLRenderer): void {
    const samples = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    for (const maps of this.maps.values()) setAnisotropy(maps, samples);
  }

  tiled(kind: Surface, repeatX: number, repeatY: number): THREE.MeshStandardMaterial {
    const source = this.get(kind);
    const material = source.clone();
    if (material.map) {
      material.map = material.map.clone();
      material.map.repeat.set(repeatX, repeatY);
      material.map.needsUpdate = true;
    }
    for (const key of ['roughnessMap', 'metalnessMap', 'normalMap', 'aoMap'] as const) {
      const texture = material[key];
      if (texture) {
        material[key] = texture.clone();
        material[key]!.repeat.set(repeatX, repeatY);
        material[key]!.needsUpdate = true;
      }
    }
    return material;
  }
}
