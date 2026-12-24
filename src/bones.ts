import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { isRegion, spotKey } from './regions';
import { boxOfParts, markUniforms, pickPart, uAccent, type Hit, type Paint, type Part } from './model';
import { boneFragment, boneVertex } from './shaders';

/** Esqueleto do Z-Anatomy. É outro arquivo, baixado só quando alguém escolhe "Osso". */
export type BoneModel = {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  pick: (ray: THREE.Ray) => Hit | null;
  boxOf: (spot: string) => THREE.Box3;
  paint: (p: Paint) => void;
};
/** região, lado (m = meio), nome, primeiro índice, quantos índices, primeiro vértice, quantos vértices */
type Row = [string, 'e' | 'd' | 'm', string, number, number, number, number];

const SLOTS = 64;
let cache: Promise<BoneModel> | null = null;
export function loadBones(): Promise<BoneModel> {
  cache ??= build().catch((e) => { cache = null; throw e; });
  return cache;
}

async function build(): Promise<BoneModel> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/3d/ossos.glb');
  gltf.scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
  if (!mesh) throw new Error('Esqueleto vazio.');
  const { geometry: g, matrixWorld, userData, parent } = mesh as THREE.Mesh, { position: P, normal: N } = g.attributes;
  const index = Uint32Array.from(g.index!.array), pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3), slots = new Float32Array(P.count);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrixWorld);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(matrixWorld).toArray(pos, i * 3);
    v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
  }
  const parts: Part[] = [], keys: string[] = [];
  for (const [regiao, lado, name, start, count, v0, nv] of ((userData.ossos ?? parent?.userData.ossos) as Row[])) {
    const side = lado === 'd' ? 'd' : 'e', region = isRegion(regiao) ? regiao : null, spot = region && spotKey(region, side), box = new THREE.Box3();
    for (let i = v0; i < v0 + nv; i++) box.expandByPoint(v.fromArray(pos, i * 3));
    // Cada marcação possível tem um lugar na textura de cores.
    if (spot && !keys.includes(spot)) keys.push(spot);
    slots.fill(spot ? keys.indexOf(spot) : SLOTS - 1, v0, v0 + nv);
    parts.push({ name, region, side, spot, start: start / 3, end: (start + count) / 3, box });
  }
  g.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('aSlot', new THREE.BufferAttribute(slots, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();

  const state = new Uint8Array(SLOTS * 2 * 4), tState = new THREE.DataTexture(state, SLOTS, 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  tState.magFilter = tState.minFilter = THREE.NearestFilter; tState.needsUpdate = true;
  const color = new THREE.Color();
  return {
    geometry,
    material: new THREE.ShaderMaterial({ vertexShader: boneVertex, fragmentShader: boneFragment, uniforms: { tState: { value: tState }, uAccent, ...markUniforms() } }),
    pick: (ray) => pickPart(parts, pos, index, ray),
    boxOf: (spot) => boxOfParts(parts, spot),
    paint({ spots, hover }) {
      state.fill(0);
      keys.forEach((k, i) => {
        const s = spots.get(k);
        if (s) { color.set(s.color); state.set([color.r * 255, color.g * 255, color.b * 255, s.strength * 255], i * 4); }
        state[(SLOTS + i) * 4] = k === hover ? 255 : 0;
      });
      tState.needsUpdate = true;
    },
  };
}
