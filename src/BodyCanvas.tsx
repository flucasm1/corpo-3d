'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { layerOf, regionOf, parseSpot, type Layer, type SpotKey } from './regions';
import { loadBones, type BoneModel } from './bones';
import { loadBody, paint, uAccent, type BodyModel, type Hit } from './model';
import { floorFragment, floorVertex, skyFragment, skyVertex, softOutput } from './shaders';

export type Pick = { spot: SpotKey; muscle: string; point: [number, number, number] };
/** Lado que está de frente para quem olha; nulo no meio do caminho. */
export type View = 0 | 90 | 180 | 270 | null;
export type BodyHandle = {
  face: (deg: number) => void;
  /** Corpo inteiro, de frente. Com `keep`, só afasta e mantém o lado que está à vista. */
  center: (keep?: boolean) => void;
  /** Aproxima da região. Sem `deg`, vira para o melhor lado dela; 'atual' não gira. */
  focus: (spot: SpotKey, deg?: number | 'atual') => void;
};
export type BodyProps = {
  /** Cor da dor por região marcada; sem cor, a de destaque: a variável --color-body (ou --color-lime) do CSS em volta. */
  spots: { spot: SpotKey; color: string | null; active: boolean }[];
  mark: { point: [number, number, number]; color: string | null } | null;
  /** Em 'osso', o corpo vira só o contorno e o esqueleto aparece dentro. */
  layer?: Layer;
  spinning?: boolean;
  /** Roda do mouse dá zoom (padrão). Desligue em páginas longas, para a roda rolar a página. */
  wheel?: boolean;
  /** Deixa folga em cima e embaixo, para botões por cima do corpo. */
  roomy?: boolean;
  onPick: (p: Pick) => void; onSpinEnd?: () => void;
  /** Só avisa quando o lado muda: avisar a cada grau redesenharia a página inteira durante o giro. */
  onView?: (v: View) => void;
  onReady: () => void; onError: () => void;
};

const FOV = 19, MIN = 1, MAX = 5, H = 1.71;
/** Cor de destaque da página em volta (--color-body, ou --color-lime), já aplicada no contorno; sem ela, verde. */
const takeAccent = (el: Element | null) => { const css = el && getComputedStyle(el), c = css?.getPropertyValue('--color-body').trim() || css?.getPropertyValue('--color-lime').trim() || '#A3E635'; uAccent.value.set(c); return c; };
const spotColors = (spots: BodyProps['spots'], accent: string) => new Map(spots.map((s) => [s.spot, { color: s.color ?? accent, strength: s.active ? 1 : .93 }]));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/**
 * Níveis de qualidade durante o movimento; parado, o corpo é sempre desenhado no nível 0.
 * samples 4 = bordas lisas de verdade (é o que mais pesa); 0 = suavização simples no fim.
 * ratio = pontos por pixel da página (0 = o máximo da tela).
 */
const LEVELS = [{ samples: 4, ratio: 0 }, { samples: 4, ratio: 1 }, { samples: 0, ratio: 1 }, { samples: 0, ratio: .75 }];
/** Vale para a visita inteira, para não reaprender a cada tela. */
const quality = { level: -1, locked: false, dpr: 0 };
function startLevel(gl: THREE.WebGLRenderer) {
  const g = gl.getContext(), info = g.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(g.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|basic render/i.test(name)) { quality.dpr = 1; return 2; } // navegador sem placa de vídeo: o processador desenha tudo
  return matchMedia('(pointer: coarse)').matches ? 1 : 0;
}

/** Alvo e posição atual da câmera; muda fora do React para não redesenhar a página a cada quadro. */
type Rig = { yaw: number; yawT: number; zoom: number; zoomT: number; x: number; xT: number; y: number; yT: number; vel: number; held: boolean; spin: boolean };

function Scene({ model, bones, props, rig, hover }: { model: BodyModel; bones: BoneModel | null; props: BodyProps; rig: Rig; hover: React.RefObject<THREE.Mesh | null> }) {
  const { gl, scene, camera, size, invalidate, viewport } = useThree();
  const turn = useRef<THREE.Group>(null), view = useRef<View | undefined>(undefined);
  const live = useRef(props); live.current = props;

  // Um desenho pronto por nível usado: trocar de um para o outro não realoca memória no meio do giro.
  const fx = useMemo(() => {
    const pipes: { c: EffectComposer; ratio: number }[] = [];
    const now = { w: 1, h: 1, dpr: 1 };
    const fit = (p: (typeof pipes)[number]) => { p.c.setPixelRatio(p.ratio || now.dpr); p.c.setSize(now.w, now.h); };
    const at = (level: number) => {
      if (pipes[level]) return pipes[level].c;
      const { samples, ratio } = LEVELS[level];
      const c = new EffectComposer(gl, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }));
      c.addPass(new RenderPass(scene, camera)); c.addPass(samples ? new OutputPass() : new ShaderPass(softOutput));
      fit(pipes[level] = { c, ratio });
      return c;
    };
    if (quality.level < 0) quality.level = startLevel(gl);
    return {
      at,
      resize(w: number, h: number, dpr: number) { Object.assign(now, { w, h, dpr }); pipes.forEach(fit); },
      dispose() { pipes.forEach((p) => p.c.dispose()); pipes.length = 0; },
    };
  }, [gl, scene, camera]);
  useEffect(() => () => fx.dispose(), [fx]);
  useEffect(() => { fx.resize(size.width, size.height, viewport.dpr); invalidate(); }, [fx, size, viewport.dpr, invalidate]);

  const pace = useRef({ moving: false, sharp: true, ms: [] as number[], before: 0, rest: 0 });
  useEffect(() => { const s = pace.current; return () => clearTimeout(s.rest); }, []);
  /** Mede o ritmo pela mediana de poucos quadros: um tranco isolado (abertura da tela, por exemplo) não conta. */
  const adapt = (ms: number) => {
    const s = pace.current; if (quality.locked || document.hidden) { s.ms.length = 0; return; }
    s.ms.push(ms); if (s.ms.length < 7) return;
    const mid = s.ms.sort((a, b) => a - b)[3]; s.ms.length = 0;
    // Baixou e não adiantou (tela travada em 30 quadros, por exemplo): volta um nível e não mexe mais.
    if (s.before && mid > s.before * .85) { quality.level--; quality.locked = true; return; }
    if (mid > 24 && quality.level < LEVELS.length - 1) { s.before = mid; quality.level++; } else s.before = 0;
  };

  useFrame((s, dtRaw) => {
    const p = pace.current; if (p.moving) adapt(dtRaw * 1000);
    // Com o dedo na tela o corpo acompanha na hora; a suavização fica para botões e zoom.
    const dt = Math.min(dtRaw, .12), k = 1 - Math.exp(-dt * (rig.held ? 60 : 9));
    if (rig.spin) { rig.yawT += dt * 42; rig.vel = 0; }
    else if (Math.abs(rig.vel) > 2) { rig.yawT += rig.vel * dt; rig.vel *= Math.exp(-dt * 4.2); }
    rig.yaw += (rig.yawT - rig.yaw) * k; rig.zoom += (rig.zoomT - rig.zoom) * k; rig.x += (rig.xT - rig.x) * k; rig.y += (rig.yT - rig.y) * k;

    const cam = s.camera as THREE.PerspectiveCamera, a = size.width / size.height, t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const air = !live.current.roomy ? 1.15 : a < .95 ? 1.36 : size.height < 620 ? 1.28 : 1.17;
    const dist = Math.max((H * air) / (2 * t), .98 / (2 * t * a)) / rig.zoom;
    const pitch = THREE.MathUtils.degToRad(9 / Math.sqrt(rig.zoom));
    cam.position.set(rig.x, rig.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(rig.x, rig.y, 0); cam.updateMatrixWorld();
    if (turn.current) {
      turn.current.rotation.y = -THREE.MathUtils.degToRad(rig.yaw); turn.current.updateMatrixWorld(true);
      model.material.uniforms.uNormalMatrix.value.getNormalMatrix(new THREE.Matrix4().multiplyMatrices(cam.matrixWorldInverse, turn.current.matrixWorld));
    }
    model.material.uniforms.uTime.value = s.clock.elapsedTime;
    const v = ([0, 90, 180, 270] as const).find((d) => Math.abs((((rig.yaw - d + 180) % 360) + 360) % 360 - 180) < 30) ?? null;
    if (v !== view.current) { view.current = v; live.current.onView?.(v); }
    const moving = rig.spin || Math.abs(rig.vel) > 2 || Math.abs(rig.yawT - rig.yaw) > .05 || Math.abs(rig.zoomT - rig.zoom) > .001 || Math.abs(rig.yT - rig.y) + Math.abs(rig.xT - rig.x) > .0004;
    if (moving) { clearTimeout(p.rest); p.rest = 0; p.sharp = quality.level === 0; }
    else if (!p.sharp && !p.rest) p.rest = window.setTimeout(() => { p.rest = 0; p.sharp = !rig.held; s.invalidate(); }, 200);
    p.moving = moving;
    const level = p.sharp ? 0 : quality.level; model.material.uniforms.uSoft.value = model.ghost.uniforms.uSoft.value = LEVELS[level].samples ? 0 : 1;
    fx.at(level).render(dt);
    if (moving) s.invalidate();
  }, 1);

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-10}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial vertexShader={skyVertex} fragmentShader={skyFragment} depthTest={false} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-z={-.02} renderOrder={-5}>
        <planeGeometry args={[7, 7]} />
        <shaderMaterial vertexShader={floorVertex} fragmentShader={floorFragment} uniforms={{ uAccent }} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <group ref={turn}>
        {props.layer === 'osso' && bones && <mesh geometry={bones.geometry} material={bones.material} />}
        <mesh ref={hover} geometry={model.geometry} material={props.layer === 'osso' ? model.ghost : model.material} renderOrder={props.layer === 'osso' ? 5 : 0} />
      </group>
    </>
  );
}

export const BodyCanvas = forwardRef<BodyHandle, BodyProps>(function BodyCanvas(props, ref) {
  const [model, setModel] = useState<BodyModel | null>(null), [bones, setBones] = useState<BoneModel | null>(null), [noBones, setNoBones] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number; title: string; sub: string } | null>(null);
  const [over, setOver] = useState<SpotKey | null>(null);
  const [dpr, setDpr] = useState<number | [number, number]>(() => quality.dpr || [1.5, 2]);
  const box = useRef<HTMLDivElement>(null), turning = useRef<THREE.Mesh>(null), three = useRef<{ gl: THREE.WebGLRenderer; camera: THREE.Camera; invalidate: () => void } | null>(null);
  const [rig] = useState<Rig>(() => ({ yaw: 0, yawT: 0, zoom: 1, zoomT: 1, x: 0, xT: 0, y: .865, yT: .865, vel: 0, held: false, spin: false }));
  const live = useRef(props); live.current = props;
  const go = () => three.current?.invalidate();

  useEffect(() => { let on = true; loadBody().then((m) => { if (on) setModel(m); }).catch(() => { if (on) live.current.onError(); }); return () => { on = false; }; }, []);

  // Esqueleto: baixado na primeira vez que a camada aparece; se falhar, tenta de novo ao voltar para ela.
  const { spots, mark, spinning = false, layer = 'musculo' } = props;
  useEffect(() => {
    if (layer !== 'osso' || bones) return;
    let on = true; setNoBones(false);
    loadBones().then((m) => { if (on) setBones(m); }).catch(() => { if (on) setNoBones(true); });
    return () => { on = false; };
  }, [layer, bones]);

  // Cor da dor e destaque.
  const look = JSON.stringify([spots, mark]); // só repinta quando o conteúdo muda, não a cada redesenho da página
  useEffect(() => {
    if (!model) return;
    const accent = takeAccent(box.current), look = { spots: spotColors(spots, accent), hover: over };
    paint(model, look); bones?.paint(look);
    for (const m of [model, bones]) if (m) {
      const u = m.material.uniforms; u.uMarkOn.value = mark ? 1 : 0;
      if (mark) { u.uMark.value.set(...mark.point); u.uMarkColor.value.set(mark.color ?? accent); }
    }
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, bones, look, over]);
  // Direto no rig: pelas props da cena o aviso pode chegar depois do quadro, e em aparelho lento o giro nem começava.
  useEffect(() => { rig.spin = spinning; if (spinning) go(); }, [spinning, rig]);

  const limit = () => { const f = 1 - 1 / rig.zoomT; rig.xT = clamp(rig.xT, -.34 * f, .34 * f); rig.yT = clamp(rig.yT, .865 - .86 * f, .865 + .86 * f); };
  // Sem zoom, arrastar na vertical rola a página no celular; com zoom, move o corpo.
  const touch = () => { if (box.current) box.current.style.touchAction = rig.zoomT > 1.02 ? 'none' : 'pan-y'; };
  const face = (deg: number) => { rig.vel = 0; rig.yawT += ((((deg - rig.yawT) % 360) + 540) % 360) - 180; go(); };
  const zoomBy = (f: number) => { rig.zoomT = clamp(rig.zoomT * f, MIN, MAX); if (rig.zoomT < 1.02) { rig.zoomT = 1; rig.xT = 0; rig.yT = .865; } limit(); touch(); go(); };
  // Pedido que chegou antes do esqueleto: a câmera vai para lá assim que ele abre.
  const later = useRef<Parameters<BodyHandle['focus']> | null>(null);
  const focus: BodyHandle['focus'] = (spot, deg) => {
    const p = parseSpot(spot), m = layerOf(spot) === 'osso' ? bones : model; later.current = null;
    if (!p) return; if (!m) { later.current = [spot, deg]; return; }
    const yaw = deg === 'atual' ? rig.yawT : deg ?? regionOf(p.region).yaw * (p.side === 'd' ? -1 : 1), b = m.boxOf(spot).clone(), c = new THREE.Vector3(), s = new THREE.Vector3();
    b.applyMatrix4(new THREE.Matrix4().makeRotationY(-THREE.MathUtils.degToRad(yaw))); b.getCenter(c); b.getSize(s);
    // Num quadro baixo, como o da última etapa no celular, chega mais perto para a região não virar um pontinho. Osso pequeno também pede mais zoom.
    rig.zoomT = clamp(.62 / Math.max(s.y, s.x, .1), 1, clamp(900 / (box.current?.clientHeight || 1), m === bones ? 3 : 2, MAX)); rig.xT = c.x * (rig.zoomT > 1.4 ? .8 : 0); rig.yT = c.y; limit(); touch(); face(yaw);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (bones && later.current) focus(...later.current); }, [bones]);
  useImperativeHandle(ref, () => ({
    face, focus,
    center: (keep) => { later.current = null; rig.zoomT = 1; rig.xT = 0; rig.yT = .865; touch(); if (keep) go(); else face(0); },
  }));

  // ---- toque e mouse: arrastar gira, clique parado seleciona, pinça e roda dão zoom ----
  const ptr = useRef(new Map<number, { x: number; y: number }>()), drag = useRef({ moved: 0, t: 0, x: 0, pinch: 0, touch: false }), wait = useRef(0);
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const hit = (cx: number, cy: number) => {
    const target = live.current.layer === 'osso' ? bones : model;
    if (!target || !turning.current || !three.current || !box.current) return null;
    const r = box.current.getBoundingClientRect(), { camera } = three.current, back = turning.current.matrixWorld.clone().invert();
    const at = (x: number, y: number) => { ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), camera); return target.pick(ray.ray.applyMatrix4(back)); };
    let h: Hit | null = null;
    if (target === model) h = at(cx, cy);
    else {
      // Osso é fino e tem vão no meio: procura também em volta do toque. Cada ponto de distância pesa 8 mm de
      // profundidade, então tocar entre duas costelas pega a costela da frente, e não a coluna lá atrás.
      let score = Infinity;
      for (const d of drag.current.touch ? [0, 8, 16, 24] : [0, 6, 12]) for (let i = 0; i < (d ? 8 : 1); i++) {
        const t = at(cx + d * Math.cos(i * Math.PI / 4), cy + d * Math.sin(i * Math.PI / 4)), s = t ? t.distance + d * .008 : Infinity;
        if (s < score) { score = s; h = t; }
      }
    }
    const m = h?.part;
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
        wait.current = 0; const h = hit(clientX, clientY), r = box.current?.getBoundingClientRect();
        setOver(h?.spot ?? null);
        setTip(h && r ? { x: clamp(clientX - r.left, 90, r.width - 90), y: clientY - r.top, title: regionOf(h.region).name, sub: h.m.name } : null);
      });
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptr.current.size === 2) {
      const [a, b] = [...ptr.current.values()], g = Math.hypot(a.x - b.x, a.y - b.y); if (d.pinch) zoomBy(g / d.pinch); d.pinch = g;
      rig.yT += dy / (box.current?.clientHeight || 1) / rig.zoomT; limit(); return;
    }
    d.moved += Math.hypot(dx, dy); if (d.moved < 5) return;
    if (live.current.spinning) live.current.onSpinEnd?.();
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
    const h = hit(e.clientX, e.clientY); if (h) { if (live.current.spinning) live.current.onSpinEnd?.(); live.current.onPick({ spot: h.spot, muscle: h.m.name, point: h.point }); }
  };
  useEffect(() => {
    const el = box.current; if (!el || props.wheel === false) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * .0016)); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  });
  useEffect(() => () => cancelAnimationFrame(wait.current), []);

  return (
    <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setTip(null); setOver(null); }}
      className={`absolute inset-0 touch-pan-y select-none overflow-hidden ${over ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}`}>
      {model && (
        <Canvas frameloop="demand" dpr={dpr} flat gl={{ antialias: false, powerPreference: 'high-performance' }} camera={{ fov: FOV, near: .1, far: 40, position: [0, 1.4, 6] }}
          onCreated={(s) => {
            if (quality.dpr) setDpr(quality.dpr);
            three.current = { gl: s.gl, camera: s.camera, invalidate: s.invalidate };
            paint(model, { spots: spotColors(live.current.spots, takeAccent(box.current)), hover: null });
            live.current.onReady();
          }}>
          <Scene model={model} bones={bones} props={props} rig={rig} hover={turning} />
        </Canvas>
      )}
      {model && layer === 'osso' && !bones && (
        <p role={noBones ? 'alert' : 'status'} className="pointer-events-none absolute left-1/2 top-1/2 w-max max-w-[min(280px,86%)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-night/90 px-4 py-2.5 text-center text-sm text-slate-200">{noBones ? 'Não deu para abrir o esqueleto.' : 'Carregando o esqueleto…'}</p>
      )}
      {tip && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-slate-600 bg-night/95 px-3 py-1.5 text-center" style={{ left: tip.x, top: tip.y - 14 }}>
          <span className="block whitespace-nowrap text-[13px] font-semibold text-white">{tip.title}</span>
          {tip.sub !== tip.title && <span className="block whitespace-nowrap text-[11px] text-slate-300">{tip.sub}</span>}
        </div>
      )}
    </div>
  );
});
