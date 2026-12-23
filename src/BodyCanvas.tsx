'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { REGIONS, regionOf, parseSpot, type RegionKey, type SpotKey } from './regions';
import { loadBody, paint, renderThumbs, type BodyModel } from './model';
import { floorFragment, floorVertex, skyFragment, skyVertex } from './shaders';

export type Tool = 'selecionar' | 'girar' | 'zoom';
export type Pick = { spot: SpotKey; muscle: string; point: [number, number, number] };
/** Lado que está de frente para quem olha; nulo no meio do caminho. */
export type View = 0 | 90 | 180 | 270 | null;
export type BodyHandle = { face: (deg: number) => void; turnBy: (deg: number) => void; zoomBy: (f: number) => void; center: () => void; focus: (spot: SpotKey) => void };
export type BodyProps = {
  /** Cor da dor por região marcada. */
  spots: { spot: SpotKey; color: string; active: boolean }[];
  mark: { point: [number, number, number]; color: string } | null;
  tool: Tool; layer: 'musculos' | 'articulacoes'; spinning: boolean;
  /** Roda do mouse dá zoom (padrão). Desligue em páginas longas, para a roda rolar a página. */
  wheel?: boolean;
  onPick: (p: Pick) => void; onSpinEnd: () => void;
  /** Só avisa quando o lado muda: avisar a cada grau redesenharia a página inteira durante o giro. */
  onView?: (v: View) => void;
  onThumbs?: (t: Partial<Record<RegionKey, string>>) => void; onReady: () => void; onError: () => void;
};

const FOV = 19, MIN = 1, MAX = 5, H = 1.71;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const layerOf = (r: RegionKey) => regionOf(r).layer;

/** Alvo e posição atual da câmera; muda fora do React para não redesenhar a página a cada quadro. */
type Rig = { yaw: number; yawT: number; zoom: number; zoomT: number; x: number; xT: number; y: number; yT: number; vel: number; held: boolean };

function Scene({ model, props, rig, hover }: { model: BodyModel; props: BodyProps; rig: Rig; hover: React.RefObject<THREE.Mesh | null> }) {
  const { gl, scene, camera, size, invalidate, viewport } = useThree();
  const turn = useRef<THREE.Group>(null), floorMat = useRef<THREE.ShaderMaterial>(null), view = useRef<View | undefined>(undefined);
  const live = useRef(props); live.current = props;

  // Bloom seletivo: só o que o shader emite acima do limiar (contorno, linhas, dor, plataforma) espalha luz.
  const fx = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, rt);
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .55, .74, .42);
    c.addPass(new RenderPass(scene, camera)); c.addPass(bloom); c.addPass(new OutputPass());
    return { c, bloom };
  }, [gl, scene, camera]);
  useEffect(() => () => { fx.bloom.dispose(); fx.c.dispose(); }, [fx]);
  // Resolução durante o movimento: baixa sozinha em aparelho lento e volta à máxima quando o corpo para.
  const q = useRef({ now: 1, move: matchMedia('(pointer: coarse)').matches ? .8 : 1, moving: false, sum: 0, n: 0, before: 0, locked: false, rest: 0 });
  const scale = (v: number) => { if (q.current.now !== v) { q.current.now = v; fx.c.setPixelRatio(viewport.dpr * v); } };
  useEffect(() => { fx.c.setPixelRatio(viewport.dpr * q.current.now); fx.c.setSize(size.width, size.height); invalidate(); }, [fx, size, viewport.dpr, invalidate]);
  useEffect(() => { const s = q.current; return () => clearTimeout(s.rest); }, []);
  const adapt = (ms: number) => {
    const s = q.current; if (s.locked || ms > 250) return; // acima disso a aba estava parada
    s.sum += ms; if (++s.n < 14) return;
    const avg = s.sum / s.n; s.sum = s.n = 0;
    // Baixou e não adiantou (tela travada em 30 fps, por exemplo): volta e não mexe mais.
    if (s.before && avg > s.before * .92) { s.move = Math.min(1, s.move / .78); s.locked = true; return; }
    if (avg > 21 && s.move > .5) { s.before = avg; s.move = Math.max(.5, s.move * .78); } else s.before = 0;
  };

  useFrame((s, dtRaw) => {
    if (q.current.moving) adapt(dtRaw * 1000);
    // Com o dedo na tela o corpo acompanha na hora; a suavização fica para botões e zoom.
    const dt = Math.min(dtRaw, .12), k = 1 - Math.exp(-dt * (rig.held ? 60 : 9));
    if (live.current.spinning) { rig.yawT += dt * 42; rig.vel = 0; }
    else if (Math.abs(rig.vel) > 2) { rig.yawT += rig.vel * dt; rig.vel *= Math.exp(-dt * 4.2); }
    rig.yaw += (rig.yawT - rig.yaw) * k; rig.zoom += (rig.zoomT - rig.zoom) * k; rig.x += (rig.xT - rig.x) * k; rig.y += (rig.yT - rig.y) * k;

    const cam = s.camera as THREE.PerspectiveCamera, a = size.width / size.height, t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const tight = a < .95; // celular: sobra espaço para os botões de cima e de baixo
    const dist = Math.max((H * (tight ? 1.36 : size.height < 620 ? 1.28 : 1.17)) / (2 * t), .98 / (2 * t * a)) / rig.zoom;
    const pitch = THREE.MathUtils.degToRad(9 / Math.sqrt(rig.zoom));
    cam.position.set(rig.x, rig.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(rig.x, rig.y, 0); cam.updateMatrixWorld();
    if (turn.current) {
      turn.current.rotation.y = -THREE.MathUtils.degToRad(rig.yaw); turn.current.updateMatrixWorld(true);
      model.material.uniforms.uNormalMatrix.value.getNormalMatrix(new THREE.Matrix4().multiplyMatrices(cam.matrixWorldInverse, turn.current.matrixWorld));
    }
    model.material.uniforms.uTime.value = s.clock.elapsedTime; if (floorMat.current) floorMat.current.uniforms.uTime.value = s.clock.elapsedTime;
    const v = ([0, 90, 180, 270] as const).find((d) => Math.abs((((rig.yaw - d + 180) % 360) + 360) % 360 - 180) < 30) ?? null;
    if (v !== view.current) { view.current = v; live.current.onView?.(v); }
    const moving = live.current.spinning || Math.abs(rig.vel) > 2 || Math.abs(rig.yawT - rig.yaw) > .05 || Math.abs(rig.zoomT - rig.zoom) > .001 || Math.abs(rig.yT - rig.y) + Math.abs(rig.xT - rig.x) > .0004;
    if (moving) { clearTimeout(q.current.rest); q.current.rest = 0; scale(q.current.move); }
    else if (q.current.now < 1 && !q.current.rest) q.current.rest = window.setTimeout(() => { q.current.rest = 0; if (!rig.held) scale(1); s.invalidate(); }, 160);
    q.current.moving = moving;
    fx.c.render(dt);
    if (moving) s.invalidate();
  }, 1);

  const floorU = useMemo(() => ({ uTime: { value: 0 } }), []);
  return (
    <>
      <mesh frustumCulled={false} renderOrder={-10}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} depthTest={false} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-z={-.02} renderOrder={-5}>
        <planeGeometry args={[7, 7]} />
        <shaderMaterial ref={floorMat} vertexShader={floorVertex} fragmentShader={floorFragment} uniforms={floorU} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <group ref={turn}>
        <mesh geometry={model.geometry} material={model.depth} renderOrder={0} />
        <mesh ref={hover} geometry={model.geometry} material={model.material} renderOrder={1} />
      </group>
    </>
  );
}

export const BodyCanvas = forwardRef<BodyHandle, BodyProps>(function BodyCanvas(props, ref) {
  const [model, setModel] = useState<BodyModel | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; sub: string } | null>(null);
  const [over, setOver] = useState<SpotKey | null>(null);
  const box = useRef<HTMLDivElement>(null), turning = useRef<THREE.Mesh>(null), three = useRef<{ gl: THREE.WebGLRenderer; camera: THREE.Camera; invalidate: () => void } | null>(null);
  const [rig] = useState<Rig>(() => ({ yaw: 0, yawT: 0, zoom: 1, zoomT: 1, x: 0, xT: 0, y: .865, yT: .865, vel: 0, held: false }));
  const live = useRef(props); live.current = props;
  const go = () => three.current?.invalidate();

  useEffect(() => { let on = true; loadBody().then((m) => { if (on) setModel(m); }).catch(() => { if (on) live.current.onError(); }); return () => { on = false; }; }, []);

  // Cor da dor, destaque e camada.
  const { spots, mark, layer, spinning } = props;
  const look = JSON.stringify([spots, mark]); // só repinta quando o conteúdo muda, não a cada redesenho da página
  useEffect(() => {
    if (!model) return;
    paint(model, { spots: new Map(spots.map((s) => [s.spot, { color: s.color, strength: s.active ? 1 : .93 }])), hover: over, layer, layerOf });
    const u = model.material.uniforms; u.uMarkOn.value = mark ? 1 : 0;
    if (mark) { u.uMark.value.set(...mark.point); u.uMarkColor.value.set(mark.color); }
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, look, over, layer]);
  useEffect(() => { if (spinning) go(); }, [spinning]);

  const limit = () => { const f = 1 - 1 / rig.zoomT; rig.xT = clamp(rig.xT, -.34 * f, .34 * f); rig.yT = clamp(rig.yT, .865 - .86 * f, .865 + .86 * f); };
  // Sem zoom, arrastar na vertical rola a página no celular; com zoom, move o corpo.
  const touch = () => { if (box.current) box.current.style.touchAction = rig.zoomT > 1.02 ? 'none' : 'pan-y'; };
  const face = (deg: number) => { rig.vel = 0; rig.yawT += ((((deg - rig.yawT) % 360) + 540) % 360) - 180; go(); };
  const zoomBy = (f: number) => { rig.zoomT = clamp(rig.zoomT * f, MIN, MAX); if (rig.zoomT < 1.02) { rig.zoomT = 1; rig.xT = 0; rig.yT = .865; } limit(); touch(); go(); };
  useImperativeHandle(ref, () => ({
    face, zoomBy,
    turnBy: (deg) => { rig.vel = 0; rig.yawT += deg; go(); },
    center: () => { rig.zoomT = 1; rig.xT = 0; rig.yT = .865; touch(); face(0); },
    focus: (spot) => {
      const p = parseSpot(spot); if (!p || !model) return;
      const yaw = regionOf(p.region).yaw * (p.side === 'd' ? -1 : 1), b = model.boxOf(spot).clone(), c = new THREE.Vector3(), s = new THREE.Vector3();
      b.applyMatrix4(new THREE.Matrix4().makeRotationY(-THREE.MathUtils.degToRad(yaw))); b.getCenter(c); b.getSize(s);
      rig.zoomT = clamp(.62 / Math.max(s.y, s.x, .1), 1, 2.6); rig.xT = c.x * (rig.zoomT > 1.4 ? .8 : 0); rig.yT = c.y; limit(); touch(); face(yaw);
    },
  }));

  // ---- toque e mouse: arrastar gira, clique parado seleciona, pinça e roda dão zoom ----
  const ptr = useRef(new Map<number, { x: number; y: number }>()), drag = useRef({ moved: 0, t: 0, x: 0, pinch: 0, touch: false }), wait = useRef(0);
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const hit = (cx: number, cy: number) => {
    if (!model || !turning.current || !three.current || !box.current) return null;
    const r = box.current.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), three.current.camera);
    const h = model.pick(ray.ray.applyMatrix4(turning.current.matrixWorld.clone().invert())), m = h?.muscle;
    if (!h || !m?.spot || !m.region) return null;
    return { m, spot: m.spot, region: m.region, point: h.point.toArray() as [number, number, number] };
  };
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    ptr.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); box.current?.setPointerCapture(e.pointerId);
    const d = drag.current; if (ptr.current.size === 1) { d.moved = 0; d.touch = e.pointerType !== 'mouse'; rig.vel = 0; } else d.moved = 99;
    d.t = e.timeStamp; d.pinch = 0; rig.held = true;
  };
  const move = (e: React.PointerEvent) => {
    const p = ptr.current.get(e.pointerId), d = drag.current, w = box.current?.clientWidth || 1;
    if (!p) {
      if (e.pointerType !== 'mouse' || wait.current) return;
      const { clientX, clientY } = e;
      wait.current = requestAnimationFrame(() => {
        wait.current = 0; const h = live.current.tool === 'girar' ? null : hit(clientX, clientY), r = box.current?.getBoundingClientRect();
        setOver(h?.spot ?? null);
        setTip(h && r ? { x: clamp(clientX - r.left, 90, r.width - 90), y: clientY - r.top, title: REGIONS[h.region].name, sub: h.m.name } : null);
      });
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptr.current.size === 2) {
      const [a, b] = [...ptr.current.values()], g = Math.hypot(a.x - b.x, a.y - b.y); if (d.pinch) zoomBy(g / d.pinch); d.pinch = g;
      rig.yT += dy / (box.current?.clientHeight || 1) / rig.zoomT; limit(); return;
    }
    d.moved += Math.hypot(dx, dy); if (d.moved < 5) return;
    if (live.current.spinning) live.current.onSpinEnd();
    cancelAnimationFrame(wait.current); wait.current = 0; setTip(null); setOver(null);
    const turnBy = (-dx / w) * 300 / Math.sqrt(rig.zoomT), dt = Math.max(8, e.timeStamp - d.t); d.t = e.timeStamp;
    rig.yawT += turnBy; rig.vel = rig.vel * .6 + (turnBy / dt) * 1000 * .4;
    if (rig.zoomT > 1.02) { rig.yT += (dy / (box.current?.clientHeight || 1)) * 1.9 / rig.zoomT; limit(); }
    go();
  };
  const up = (e: React.PointerEvent) => {
    if (!ptr.current.delete(e.pointerId)) return;
    rig.held = ptr.current.size > 0;
    const d = drag.current; if (e.timeStamp - d.t > 90) rig.vel = 0; rig.vel = clamp(rig.vel, -420, 420); go();
    if (e.type !== 'pointerup' || d.moved >= 5 || ptr.current.size) return;
    const t = live.current.tool; if (t === 'girar') return;
    if (t === 'zoom') { const r = box.current!.getBoundingClientRect(); rig.yT += (.5 - (e.clientY - r.top) / r.height) * 1.9 / rig.zoomT; rig.xT += ((e.clientX - r.left) / r.width - .5) * 1.9 * (r.width / r.height) / rig.zoomT; zoomBy(rig.zoomT > 3.4 ? .01 : 1.7); return; }
    const h = hit(e.clientX, e.clientY); if (h) { if (live.current.spinning) live.current.onSpinEnd(); live.current.onPick({ spot: h.spot, muscle: h.m.name, point: h.point }); }
  };
  useEffect(() => {
    const el = box.current; if (!el || props.wheel === false) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * .0016)); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  });
  useEffect(() => () => cancelAnimationFrame(wait.current), []);

  return (
    <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setTip(null); setOver(null); }}
      className={`absolute inset-0 touch-pan-y select-none overflow-hidden ${over && props.tool === 'selecionar' ? 'cursor-pointer' : props.tool === 'zoom' ? 'cursor-zoom-in' : 'cursor-grab active:cursor-grabbing'}`}>
      {model && (
        <Canvas frameloop="demand" dpr={[1.5, 2]} flat gl={{ antialias: false, powerPreference: 'high-performance' }} camera={{ fov: FOV, near: .1, far: 40, position: [0, 1.4, 6] }}
          onCreated={(s) => {
            three.current = { gl: s.gl, camera: s.camera, invalidate: s.invalidate };
            live.current.onThumbs?.(renderThumbs(s.gl, model, (Object.keys(REGIONS) as RegionKey[]).map((key) => ({ key, yaw: regionOf(key).yaw, midline: !!regionOf(key).midline }))));
            const p = live.current; paint(model, { spots: new Map(p.spots.map((x) => [x.spot, { color: x.color, strength: x.active ? 1 : .93 }])), hover: null, layer: p.layer, layerOf });
            live.current.onReady();
          }}>
          <Scene model={model} props={props} rig={rig} hover={turning} />
        </Canvas>
      )}
      {tip && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-[#1f6f96] bg-[#04121f]/95 px-3 py-1.5 text-center shadow-[0_0_18px_rgba(34,211,238,.25)]" style={{ left: tip.x, top: tip.y - 14 }}>
          <span className="block whitespace-nowrap text-[13px] font-semibold text-white">{tip.title}</span>
          {tip.sub !== tip.title && <span className="block whitespace-nowrap text-[11px] text-[#7fb7d2]">{tip.sub}</span>}
        </div>
      )}
    </div>
  );
});
