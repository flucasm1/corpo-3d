/** Regiões do corpo e a chave de cada marcação. Uso informativo, sem diagnóstico. */
export type Side = 'e' | 'd';

type Region = {
  name: string;
  /** Regiões do meio do corpo não têm esquerda e direita. */
  midline?: true;
  limb?: 'Braço' | 'Perna';
  /** Giro, em graus, que deixa a região de frente (lado esquerdo do corpo; o direito é o espelho). */
  yaw: number;
};

/** Músculos e articulações. */
export const REGIONS = {
  trapezio: { name: 'Trapézio', yaw: 180 },
  pescoco: { name: 'Pescoço', midline: true, yaw: 20 },
  peitoral: { name: 'Peitoral', yaw: 0 },
  dorsal: { name: 'Dorsal', yaw: 180 },
  escapula: { name: 'Escápula (infraespinal)', yaw: 160 },
  deltoide: { name: 'Ombro (deltoide)', limb: 'Braço', yaw: 50 },
  biceps: { name: 'Bíceps', limb: 'Braço', yaw: 10 },
  triceps: { name: 'Tríceps', limb: 'Braço', yaw: 160 },
  cotovelo: { name: 'Cotovelo', limb: 'Braço', yaw: 160 },
  antebraco: { name: 'Antebraço', limb: 'Braço', yaw: 30 },
  punho: { name: 'Punho', limb: 'Braço', yaw: 10 },
  mao: { name: 'Mão', limb: 'Braço', yaw: 10 },
  abdome: { name: 'Abdômen', midline: true, yaw: 0 },
  obliquo: { name: 'Oblíquo', yaw: 45 },
  lombar: { name: 'Lombar', midline: true, yaw: 180 },
  gluteo: { name: 'Glúteo', limb: 'Perna', yaw: 180 },
  quadril: { name: 'Quadril', limb: 'Perna', yaw: 75 },
  quadriceps: { name: 'Quadríceps (coxa)', limb: 'Perna', yaw: 10 },
  adutores: { name: 'Adutores (parte interna da coxa)', limb: 'Perna', yaw: -15 },
  iliotibial: { name: 'Lateral da coxa (trato iliotibial)', limb: 'Perna', yaw: 90 },
  posterior: { name: 'Posterior de coxa', limb: 'Perna', yaw: 180 },
  joelho: { name: 'Joelho', limb: 'Perna', yaw: 5 },
  canela: { name: 'Canela', limb: 'Perna', yaw: 20 },
  panturrilha: { name: 'Panturrilha', limb: 'Perna', yaw: 180 },
  aquiles: { name: 'Tendão de Aquiles', limb: 'Perna', yaw: 170 },
  tornozelo: { name: 'Tornozelo', limb: 'Perna', yaw: 60 },
  calcanhar: { name: 'Calcanhar', limb: 'Perna', yaw: 130 },
  pe: { name: 'Dorso do pé', limb: 'Perna', yaw: 25 },
  planta: { name: 'Planta do pé', limb: 'Perna', yaw: 40 },
} satisfies Record<string, Region>;

/** Esqueleto, começando pelo que mais importa para quem corre. */
export const BONES = {
  'osso-tibia': { name: 'Tíbia', limb: 'Perna', yaw: 15 },
  'osso-fibula': { name: 'Fíbula', limb: 'Perna', yaw: 70 },
  'osso-patela': { name: 'Patela', limb: 'Perna', yaw: 5 },
  'osso-femur': { name: 'Fêmur', limb: 'Perna', yaw: 10 },
  'osso-quadril': { name: 'Bacia', yaw: 20 },
  'osso-talus': { name: 'Tálus', limb: 'Perna', yaw: 40 },
  'osso-calcaneo': { name: 'Calcâneo', limb: 'Perna', yaw: 130 },
  'osso-tarso': { name: 'Meio do pé', limb: 'Perna', yaw: 30 },
  'osso-metatarso': { name: 'Metatarso', limb: 'Perna', yaw: 25 },
  'osso-dedospe': { name: 'Dedos do pé', limb: 'Perna', yaw: 15 },
  'osso-sacro': { name: 'Sacro e cóccix', midline: true, yaw: 180 },
  'osso-lombar': { name: 'Coluna lombar', midline: true, yaw: 180 },
  'osso-toracica': { name: 'Coluna torácica', midline: true, yaw: 180 },
  'osso-cervical': { name: 'Coluna cervical', midline: true, yaw: 180 },
  'osso-costelas': { name: 'Costelas', yaw: 30 },
  'osso-esterno': { name: 'Esterno', midline: true, yaw: 0 },
  'osso-clavicula': { name: 'Clavícula', yaw: 5 },
  'osso-escapula': { name: 'Escápula', yaw: 165 },
  'osso-umero': { name: 'Úmero', limb: 'Braço', yaw: 20 },
  'osso-radio': { name: 'Rádio', limb: 'Braço', yaw: 20 },
  'osso-ulna': { name: 'Ulna', limb: 'Braço', yaw: 160 },
  'osso-punho': { name: 'Punho', limb: 'Braço', yaw: 10 },
  'osso-mao': { name: 'Mão', limb: 'Braço', yaw: 10 },
  'osso-cranio': { name: 'Crânio e face', midline: true, yaw: 20 },
} satisfies Record<`osso-${string}`, Region>;

/** O corpo tem duas camadas para marcar: músculo ou osso. */
export type Layer = 'musculo' | 'osso';
export type RegionKey = keyof typeof REGIONS | keyof typeof BONES;
const ALL: Record<RegionKey, Region> = { ...REGIONS, ...BONES };
export const regionOf = (key: RegionKey): Region => ALL[key];
export const isRegion = (key: string): key is RegionKey => Object.hasOwn(ALL, key);
export const regionsOf = (layer: Layer) => Object.keys(layer === 'osso' ? BONES : REGIONS) as RegionKey[];
export const layerOf = (spot: string): Layer => (spot.startsWith('osso-') ? 'osso' : 'musculo');

/** Chave de uma marcação: região + lado ("quadriceps_e", "osso-tibia_d") ou só a região no meio do corpo ("lombar"). */
export type SpotKey = string;
export const spotKey = (region: RegionKey, side: Side): SpotKey => (regionOf(region).midline ? region : `${region}_${side}`);
export function parseSpot(spot: SpotKey): { region: RegionKey; side: Side | null } | null {
  const m = /^((?:osso-)?[a-z]+)(?:_([ed]))?$/.exec(spot);
  if (!m || !isRegion(m[1])) return null;
  const mid = !!regionOf(m[1]).midline;
  if (mid !== !m[2]) return null;
  return { region: m[1], side: (m[2] as Side | undefined) ?? null };
}
