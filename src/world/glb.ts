import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ParsedGlb {
  object: THREE.Object3D;
  half: [number, number, number];
  hull: Float32Array | null;
  label: string;
}

const loader = new GLTFLoader();

/** Parse a user GLB into a scaled object whose bounding-box center is the origin. */
export function parseGlb(data: ArrayBuffer, label: string): Promise<ParsedGlb> {
  return new Promise((resolve, reject) => {
    loader.parse(data, '', (gltf) => {
      const object = gltf.scene;
      object.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      object.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(object);
      const size = bounds.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scale = THREE.MathUtils.clamp(1.8 / maxDim, 0.01, 40);
      object.scale.multiplyScalar(scale);
      object.updateMatrixWorld(true);
      const fitted = new THREE.Box3().setFromObject(object);
      const fittedSize = fitted.getSize(new THREE.Vector3());
      const center = fitted.getCenter(new THREE.Vector3());
      object.position.sub(center);
      const holder = new THREE.Group();
      holder.add(object);
      holder.updateMatrixWorld(true);
      const points: number[] = [];
      const vertex = new THREE.Vector3();
      holder.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const attr = mesh.geometry.getAttribute('position');
        if (!attr) return;
        const stride = Math.max(1, Math.ceil(attr.count / 120));
        for (let i = 0; i < attr.count; i += stride) {
          vertex.fromBufferAttribute(attr, i);
          mesh.localToWorld(vertex);
          points.push(vertex.x, vertex.y, vertex.z);
        }
      });
      const hull = points.length >= 12 && points.length <= 400 * 3 ? new Float32Array(points) : null;
      resolve({
        object: holder,
        half: [
          Math.max(0.08, fittedSize.x / 2),
          Math.max(0.08, fittedSize.y / 2),
          Math.max(0.08, fittedSize.z / 2),
        ],
        hull,
        label: label.replace(/\.glb$/i, '') || 'Imported model',
      });
    }, (error) => {
      reject(error instanceof Error ? error : new Error('Could not read that GLB'));
    });
  });
}
