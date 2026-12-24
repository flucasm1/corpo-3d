import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { isRegion, spotKey, type RegionKey, type Side, type SpotKey } from './regions';
import { bodyFragment, bodyVertex, ghostFragment, ghostVertex } from './shaders';

/** Um músculo ou osso do modelo Z-Anatomy, com a sua identidade preservada. `start` e `end` contam triângulos. */
export type Part = { name: string; region: RegionKey | null; side: Side; spot: SpotKey | null; start: number; end: number; box: THREE.Box3 };
export type Hit = { part: Part; point: THREE.Vector3; distance: number };
export type Muscle = Part & { id: number };
export type BodyModel = {
  geometry: THREE.BufferGeometry;
  muscles: Muscle[];
  material: THREE.ShaderMaterial;
  /** Só o contorno, para o esqueleto aparecer dentro. */
  ghost: THREE.ShaderMaterial;
  state: Uint8Array;
  stateTex: THREE.DataTexture;
  /** Primeiro músculo atingido pelo raio, já no espaço do corpo. */
  pick: (ray: THREE.Ray) => Hit | null;
  boxOf: (spot: SpotKey) => THREE.Box3;
};

/** Cor de destaque: contorno, chão e realce do mouse. Um valor só, dividido por todos os materiais. */
export const uAccent = { value: new THREE.Color('#A3E635') };
/** Ponto exato do toque, desenhado por cima da pele ou do osso. */
export const markUniforms = () => ({ uMark: { value: new THREE.Vector3() }, uMarkColor: { value: new THREE.Color() }, uMarkOn: { value: 0 } });

/** Descarta pela caixa de cada parte antes de testar triângulos: são poucos, em vez dos quase 100 mil. */
export function pickPart(parts: Part[], pos: Float32Array, index: Uint32Array, ray: THREE.Ray): Hit | null {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
  let best: Hit | null = null;
  for (const m of parts) {
    if (!ray.intersectsBox(m.box)) continue;
    for (let i = m.start * 3; i < m.end * 3; i += 3) {
      if (!ray.intersectTriangle(a.fromArray(pos, index[i] * 3), b.fromArray(pos, index[i + 1] * 3), c.fromArray(pos, index[i + 2] * 3), true, q)) continue;
      const distance = q.distanceTo(ray.origin); if (!best || distance < best.distance) best = { part: m, point: q.clone(), distance };
    }
  }
  return best;
}
export function boxOfParts(parts: Part[], spot: SpotKey): THREE.Box3 {
  const box = new THREE.Box3();
  for (const m of parts) if (m.spot === spot) box.union(m.box);
  return box;
}

const BASE = '/3d/';
let cache: Promise<BodyModel> | null = null;

/** Baixa uma vez só e reaproveita ao voltar para a aba. Se falhar, a próxima tentativa começa do zero. */
export function loadBody(): Promise<BodyModel> {
  cache ??= build().catch((e) => { cache = null; throw e; });
  return cache;
}

async function build(): Promise<BodyModel> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader();
  const tex = async (file: string, nearest = false) => {
    const t = await tl.loadAsync(BASE + file);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = nearest ? 1 : 8;
    if (nearest) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    return t;
  };
  const [gltf, tNormal, tDetail, tId] = await Promise.all([loader.loadAsync(BASE + 'corpo.glb'), tex('normal.webp'), tex('detalhe.webp'), tex('id.png', true)]);
  gltf.scene.updateMatrixWorld(true);

  // Junta tudo em uma malha (um desenho só) e guarda a faixa de triângulos de cada músculo.
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index!.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), sideA = new Float32Array(nv), index = new Uint32Array(ni);
  const muscles: Muscle[] = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let vo = 0, io = 0;
  for (const m of meshes) {
    const { position: P, normal: N, uv: U } = m.geometry.attributes, ix = m.geometry.index!, info = { ...m.parent?.userData, ...m.userData } as { musculo?: string; regiao?: string; lado?: string; indice?: number };
    const side: Side = info.lado === 'direito' ? 'd' : 'e', region = info.regiao && isRegion(info.regiao) ? info.regiao : null;
    nm.getNormalMatrix(m.matrixWorld);
    const box = new THREE.Box3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); box.expandByPoint(v); v.toArray(pos, (vo + i) * 3);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (vo + i) * 3);
      uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); sideA[vo + i] = side === 'e' ? 1 : -1;
    }
    for (let i = 0; i < ix.count; i++) index[io + i] = ix.getX(i) + vo;
    muscles.push({ id: info.indice ?? 255, name: info.musculo ?? '', region, side, spot: region && spotKey(region, side), start: io / 3, end: (io + ix.count) / 3, box });
    vo += P.count; io += ix.count;
    m.geometry.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('aSide', new THREE.BufferAttribute(sideA, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();

  const state = new Uint8Array(256 * 2 * 4);
  const stateTex = new THREE.DataTexture(state, 256, 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  stateTex.magFilter = stateTex.minFilter = THREE.NearestFilter; stateTex.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    vertexShader: bodyVertex, fragmentShader: bodyFragment,
    uniforms: {
      tNormal: { value: tNormal }, tDetail: { value: tDetail }, tId: { value: tId }, tState: { value: stateTex },
      uNormalMatrix: { value: new THREE.Matrix3() }, uTime: { value: 0 }, uSoft: { value: 0 }, uAccent,
      ...markUniforms(),
    },
  });

  return {
    geometry, muscles, material, state, stateTex,
    ghost: new THREE.ShaderMaterial({ vertexShader: ghostVertex, fragmentShader: ghostFragment, uniforms: { uSoft: { value: 0 }, uAccent }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    pick: (ray) => pickPart(muscles, pos, index, ray),
    boxOf: (spot) => boxOfParts(muscles, spot),
  };
}

const slot = (m: Muscle) => m.id + (m.side === 'd' ? 128 : 0);
const srgb = new THREE.Color();

export type Paint = { spots: Map<SpotKey, { color: string; strength: number }>; hover: SpotKey | null };

/** Escreve cor de dor e destaque de cada músculo numa textura de 256×2. */
export function paint(model: BodyModel, p: Paint) {
  model.state.fill(0);
  for (const m of model.muscles) {
    const i = slot(m) * 4, s = m.spot ? p.spots.get(m.spot) : undefined;
    if (s) {
      srgb.set(s.color); // já em cor linear
      model.state.set([srgb.r * 255, srgb.g * 255, srgb.b * 255, s.strength * 255], i);
    }
    model.state[i + 1024] = m.spot && m.spot === p.hover ? 255 : 0;
  }
  model.stateTex.needsUpdate = true;
}
