/** Regiões do corpo e a chave de cada marcação. Uso informativo, sem diagnóstico. */
export type Side = 'e' | 'd';

type Region = {
  name: string;
  /** Regiões do meio do corpo não têm esquerda e direita. */
  midline?: true;
  limb?: 'Braço' | 'Perna';
  /** Camada em que a região ganha destaque. */
  layer: 'musculos' | 'articulacoes';
  /** Giro, em graus, que deixa a região de frente (lado esquerdo do corpo; o direito é o espelho). */
  yaw: number;
};

export const REGIONS = {
  trapezio: { name: 'Trapézio', layer: 'musculos', yaw: 180 },
  pescoco: { name: 'Pescoço', midline: true, layer: 'musculos', yaw: 20 },
  peitoral: { name: 'Peitoral', layer: 'musculos', yaw: 0 },
  dorsal: { name: 'Dorsal', layer: 'musculos', yaw: 180 },
  escapula: { name: 'Escápula (infraespinal)', layer: 'musculos', yaw: 160 },
  deltoide: { name: 'Ombro (deltoide)', limb: 'Braço', layer: 'musculos', yaw: 50 },
  biceps: { name: 'Bíceps', limb: 'Braço', layer: 'musculos', yaw: 10 },
  triceps: { name: 'Tríceps', limb: 'Braço', layer: 'musculos', yaw: 160 },
  cotovelo: { name: 'Cotovelo', limb: 'Braço', layer: 'articulacoes', yaw: 160 },
  antebraco: { name: 'Antebraço', limb: 'Braço', layer: 'musculos', yaw: 30 },
  punho: { name: 'Punho', limb: 'Braço', layer: 'articulacoes', yaw: 10 },
  mao: { name: 'Mão', limb: 'Braço', layer: 'articulacoes', yaw: 10 },
  abdome: { name: 'Abdômen', midline: true, layer: 'musculos', yaw: 0 },
  obliquo: { name: 'Oblíquo', layer: 'musculos', yaw: 45 },
  lombar: { name: 'Lombar', midline: true, layer: 'musculos', yaw: 180 },
  gluteo: { name: 'Glúteo', limb: 'Perna', layer: 'musculos', yaw: 180 },
  quadril: { name: 'Quadril', limb: 'Perna', layer: 'articulacoes', yaw: 75 },
  quadriceps: { name: 'Quadríceps (coxa)', limb: 'Perna', layer: 'musculos', yaw: 10 },
  adutores: { name: 'Adutores (parte interna da coxa)', limb: 'Perna', layer: 'musculos', yaw: -15 },
  iliotibial: { name: 'Lateral da coxa (trato iliotibial)', limb: 'Perna', layer: 'musculos', yaw: 90 },
  posterior: { name: 'Posterior de coxa', limb: 'Perna', layer: 'musculos', yaw: 180 },
  joelho: { name: 'Joelho', limb: 'Perna', layer: 'articulacoes', yaw: 5 },
  canela: { name: 'Canela', limb: 'Perna', layer: 'musculos', yaw: 20 },
  panturrilha: { name: 'Panturrilha', limb: 'Perna', layer: 'musculos', yaw: 180 },
  aquiles: { name: 'Tendão de Aquiles', limb: 'Perna', layer: 'articulacoes', yaw: 170 },
  tornozelo: { name: 'Tornozelo', limb: 'Perna', layer: 'articulacoes', yaw: 60 },
  calcanhar: { name: 'Calcanhar', limb: 'Perna', layer: 'articulacoes', yaw: 130 },
  pe: { name: 'Dorso do pé', limb: 'Perna', layer: 'articulacoes', yaw: 25 },
  planta: { name: 'Planta do pé', limb: 'Perna', layer: 'articulacoes', yaw: 40 },
} satisfies Record<string, Region>;

export type RegionKey = keyof typeof REGIONS;
export const regionOf = (key: RegionKey): Region => REGIONS[key];
export const isRegion = (key: string): key is RegionKey => Object.hasOwn(REGIONS, key);

/** Chave de uma marcação: região + lado ("quadriceps_e") ou só a região no meio do corpo ("lombar"). */
export type SpotKey = string;
export const spotKey = (region: RegionKey, side: Side): SpotKey => (regionOf(region).midline ? region : `${region}_${side}`);
export function parseSpot(spot: SpotKey): { region: RegionKey; side: Side | null } | null {
  const m = /^([a-z]+)(?:_([ed]))?$/.exec(spot);
  if (!m || !isRegion(m[1])) return null;
  const mid = !!regionOf(m[1]).midline;
  if (mid !== !m[2]) return null;
  return { region: m[1], side: (m[2] as Side | undefined) ?? null };
}
