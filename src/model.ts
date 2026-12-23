import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { isRegion, spotKey, type RegionKey, type Side, type SpotKey } from './regions';
import { bodyFragment, bodyVertex } from './shaders';

/** Um músculo do modelo Z-Anatomy, com a sua identidade preservada. */
export type Muscle = { id: number; name: string; region: RegionKey | null; side: Side; spot: SpotKey | null; start: number; end: number; box: THREE.Box3 };
export type BodyModel = {
  geometry: THREE.BufferGeometry;
  muscles: Muscle[];
  material: THREE.ShaderMaterial;
  depth: THREE.MeshBasicMaterial;
  state: Uint8Array;
  stateTex: THREE.DataTexture;
  /** Primeiro músculo atingido pelo raio, já no espaço do corpo. */
  pick: (ray: THREE.Ray) => { muscle: Muscle; point: THREE.Vector3 } | null;
  boxOf: (spot: SpotKey) => THREE.Box3;
};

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
    vertexShader: bodyVertex, fragmentShader: bodyFragment, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    uniforms: {
      tNormal: { value: tNormal }, tDetail: { value: tDetail }, tId: { value: tId }, tState: { value: stateTex },
      uNormalMatrix: { value: new THREE.Matrix3() }, uTime: { value: 0 }, uThumb: { value: 0 },
      uMark: { value: new THREE.Vector3() }, uMarkColor: { value: new THREE.Color() }, uMarkOn: { value: 0 },
    },
  });
  // Grava só a profundidade antes: assim a transparência não deixa ver as costas através do peito.
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false });

  return {
    geometry, muscles, material, depth, state, stateTex,
    // Descarta pela caixa de cada músculo antes de testar triângulos: são poucos, em vez dos 92 mil.
    pick(ray) {
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3();
      let best: { muscle: Muscle; point: THREE.Vector3 } | null = null, near = Infinity;
      for (const m of muscles) {
        if (!ray.intersectsBox(m.box)) continue;
        for (let i = m.start * 3; i < m.end * 3; i += 3) {
          if (!ray.intersectTriangle(a.fromArray(pos, index[i] * 3), b.fromArray(pos, index[i + 1] * 3), c.fromArray(pos, index[i + 2] * 3), true, q)) continue;
          const d = q.distanceToSquared(ray.origin); if (d < near) { near = d; best = { muscle: m, point: q.clone() }; }
        }
      }
      return best;
    },
    boxOf(spot) {
      const box = new THREE.Box3();
      for (const m of muscles) if (m.spot === spot) box.union(m.box);
      return box;
    },
  };
}

const slot = (m: Muscle) => m.id + (m.side === 'd' ? 128 : 0);
const srgb = new THREE.Color();

export type Paint = { spots: Map<SpotKey, { color: string; strength: number }>; hover: SpotKey | null; layer: 'musculos' | 'articulacoes'; layerOf: (r: RegionKey) => 'musculos' | 'articulacoes' };

/** Escreve cor de dor, destaque e camada de cada músculo numa textura de 256×2. */
export function paint(model: BodyModel, p: Paint) {
  model.state.fill(0);
  for (const m of model.muscles) {
    const i = slot(m) * 4, j = i + 1024, s = m.spot ? p.spots.get(m.spot) : undefined;
    if (s) {
      srgb.set(s.color); // já em cor linear
      model.state.set([srgb.r * 255, srgb.g * 255, srgb.b * 255, s.strength * 255], i);
    }
    const dim = p.layer === 'articulacoes' && !s && (!m.region || p.layerOf(m.region) !== 'articulacoes');
    const joint = p.layer === 'articulacoes' && !!m.region && p.layerOf(m.region) === 'articulacoes';
    model.state[j] = m.spot && m.spot === p.hover ? 255 : joint ? 70 : 0;
    model.state[j + 1] = dim ? 255 : 0;
  }
  model.stateTex.needsUpdate = true;
}

let thumbs: Partial<Record<RegionKey, string>> | null = null;
/** Miniaturas da lista, tiradas do próprio modelo uma vez só. */
export function renderThumbs(gl: THREE.WebGLRenderer, model: BodyModel, regions: { key: RegionKey; yaw: number; midline: boolean }[], size = 96): Partial<Record<RegionKey, string>> {
  if (thumbs) return thumbs;
  const out: Partial<Record<RegionKey, string>> = {};
  const scene = new THREE.Scene(), g = new THREE.Group();
  const a = new THREE.Mesh(model.geometry, model.depth), b = new THREE.Mesh(model.geometry, model.material);
  a.renderOrder = 0; b.renderOrder = 1; g.add(a, b); scene.add(g);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10), rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  const px = new Uint8Array(size * size * 4), cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(size, size);
  const old = gl.getRenderTarget(), oldClear = gl.getClearColor(new THREE.Color()), oldAlpha = gl.getClearAlpha();
  const box = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3();
  const lut = Uint8ClampedArray.from({ length: 256 }, (_, i) => { const x = i / 255; return 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055); });
  model.material.uniforms.uThumb.value = 1; model.material.uniforms.uMarkOn.value = 0;
  gl.setClearColor(new THREE.Color(.0012, .008, .018), 1);
  for (const r of regions) {
    model.state.fill(0);
    for (const m of model.muscles) { const on = m.region === r.key; model.state[slot(m) * 4 + 1024] = on ? 230 : 0; model.state[slot(m) * 4 + 1025] = on ? 0 : 150; }
    model.stateTex.needsUpdate = true;
    g.rotation.y = -THREE.MathUtils.degToRad(r.yaw); g.updateMatrixWorld(true);
    box.copy(model.boxOf(spotKey(r.key, 'e'))); if (r.midline || ['peitoral', 'trapezio', 'dorsal', 'gluteo'].includes(r.key)) box.union(model.boxOf(spotKey(r.key, 'd')));
    box.applyMatrix4(g.matrixWorld); box.getCenter(c); box.getSize(s);
    const h = Math.max(s.x, s.y, .16) * .60;
    cam.left = cam.bottom = -h; cam.right = cam.top = h; cam.position.set(c.x, c.y, 4); cam.lookAt(c.x, c.y, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    model.material.uniforms.uNormalMatrix.value.getNormalMatrix(g.matrixWorld);
    gl.setRenderTarget(rt); gl.clear(); gl.render(scene, cam); gl.readRenderTargetPixels(rt, 0, 0, size, size, px);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, j = ((size - 1 - y) * size + x) * 4; for (let k = 0; k < 3; k++) img.data[i + k] = lut[px[j + k]]; img.data[i + 3] = 255; }
    ctx.putImageData(img, 0, 0); out[r.key] = cv.toDataURL('image/webp', .85);
  }
  gl.setRenderTarget(old); gl.setClearColor(oldClear, oldAlpha); rt.dispose(); model.material.uniforms.uThumb.value = 0;
  return (thumbs = out);
}
