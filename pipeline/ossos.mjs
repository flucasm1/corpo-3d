// Extrai o esqueleto do Z-Anatomy, simplifica e grava ossos.glb: uma malha só, com a lista de ossos (região, lado, nome em português e faixa de triângulos)
import { abre } from './blend.mjs'; import fs from 'fs';
import { MeshoptSimplifier as S, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { Document, NodeIO } from '@gltf-transform/core'; import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'; import { quantize } from '@gltf-transform/functions';
const t0 = Date.now(), B = abre('baixado/Z-Anatomy/Startup.blend'), { b, blocos, por, val, nome, St } = B;
// nome no original → [região, osso em português]
const REGRAS = [
  [/^(Frontal|Parietal|Occipital|Temporal|Sphenoid|Zygomatic|Nasal|Ethmoid|Lacrimal) bone$|^(Maxilla|Mandible|Vomer)$/, 'cranio'],
  [/^(Atlas \(C1\)|Axis \(C2\)|Vertebra C\d|Intervertebral disc C\d)/, 'cervical'], [/^(Vertebra T\d|Intervertebral disc T\d)/, 'toracica'], [/^(Vertebra L\d|Intervertebral disc L\d)/, 'lombar'], [/^(Sacrum|Coccyx)$/, 'sacro'],
  [/^(Body of sternum|Manubrium of sternum|Xiphoid process)$/, 'esterno'], [/^(\w+ rib|Costal cartilage of \w+ rib)$/, 'costelas'], [/^Clavicle$/, 'clavicula'], [/^Scapula$/, 'escapula'],
  [/^Humerus$/, 'umero'], [/^Radius$/, 'radio'], [/^Ulna$/, 'ulna'], [/^(Scaphoid|Lunate|Triquetrum|Pisiform|Trapezium|Trapezoid|Capitate|Hamate) bone$/, 'punho'], [/metacarpal bone$|phalanx of \w+ finger of hand$/, 'mao'],
  [/^Hip bone$/, 'quadril'], [/^Femur$/, 'femur'], [/^Patella$/, 'patela'], [/^Tibia$/, 'tibia'], [/^Fibula$/, 'fibula'], [/^Talus$/, 'talus'], [/^Calcaneus$/, 'calcaneo'],
  [/^(Cuboid|Navicular|\w+ cuneiform) bone$/, 'tarso'], [/metatarsal bone$|^Sesamoid bones of foot$/, 'metatarso'], [/phalanx of \w+ finger of foot$/, 'dedospe'],
];
const ORD = { First: 1, Second: 2, Third: 3, Fourth: 4, Fifth: 5, Sixth: 6, Seventh: 7, Eighth: 8, Ninth: 9, Tenth: 10, Eleventh: 11, Twelfth: 12 };
const NOMES = { 'Frontal bone': 'Osso frontal', 'Parietal bone': 'Osso parietal', 'Occipital bone': 'Osso occipital', 'Temporal bone': 'Osso temporal', 'Sphenoid bone': 'Osso esfenoide', 'Zygomatic bone': 'Osso zigomático', 'Nasal bone': 'Osso nasal', 'Ethmoid bone': 'Osso etmoide', 'Lacrimal bone': 'Osso lacrimal', Vomer: 'Vômer', Maxilla: 'Maxila', Mandible: 'Mandíbula',
  'Atlas (C1)': 'Vértebra C1', 'Axis (C2)': 'Vértebra C2', Sacrum: 'Sacro', Coccyx: 'Cóccix', 'Body of sternum': 'Corpo do esterno', 'Manubrium of sternum': 'Manúbrio do esterno', 'Xiphoid process': 'Processo xifoide', Clavicle: 'Clavícula', Scapula: 'Escápula', Humerus: 'Úmero', Radius: 'Rádio', Ulna: 'Ulna',
  'Scaphoid bone': 'Escafoide', 'Lunate bone': 'Semilunar', 'Triquetrum bone': 'Piramidal', 'Pisiform bone': 'Pisiforme', 'Trapezium bone': 'Trapézio (osso)', 'Trapezoid bone': 'Trapezoide', 'Capitate bone': 'Capitato', 'Hamate bone': 'Hamato',
  'Hip bone': 'Osso do quadril', Femur: 'Fêmur', Patella: 'Patela', Tibia: 'Tíbia', Fibula: 'Fíbula', Talus: 'Tálus', Calcaneus: 'Calcâneo', 'Cuboid bone': 'Cuboide', 'Navicular bone': 'Navicular', 'Medial cuneiform bone': 'Cuneiforme medial', 'Intermediate cuneiform bone': 'Cuneiforme intermédio', 'Lateral cuneiform bone': 'Cuneiforme lateral', 'Sesamoid bones of foot': 'Sesamoides do pé' };
const emPortugues = n => { let m;
  if (NOMES[n]) return NOMES[n];
  if ((m = /^Vertebra (\w+)$/.exec(n))) return 'Vértebra ' + m[1];
  if ((m = /^Intervertebral disc (.+)$/.exec(n))) return 'Entre ' + m[1].replace('-', ' e ');
  if ((m = /^Costal cartilage of (\w+) rib$/.exec(n))) return ORD[m[1][0].toUpperCase() + m[1].slice(1)] + 'ª costela';
  if ((m = /^(\w+) rib$/.exec(n))) return ORD[m[1]] + 'ª costela';
  if ((m = /^(\w+) metacarpal bone$/.exec(n))) return ORD[m[1]] + 'º metacarpo';
  if ((m = /^(\w+) metatarsal bone$/.exec(n))) return ORD[m[1]] + 'º metatarso';
  if ((m = /^\w+ phalanx of (\w+) finger of (foot|hand)$/.exec(n))) return `${ORD[m[1][0].toUpperCase() + m[1].slice(1)]}º dedo${m[2] === 'hand' ? ' da mão' : ''}`;
  throw Error('sem nome em português: ' + n); };
// O corpo do site tem braços e pernas um pouco mais abertos que o original (molda.mjs): os ossos acompanham.
const suave = x => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const ajusta = (reg, p) => { const lado = Math.sign(p[0]) || 1;
  if (['radio', 'ulna', 'punho', 'mao'].includes(reg)) p[0] += lado * .021;
  else if (reg === 'umero') p[0] += lado * .021 * suave((1.42 - p[1]) / .2);
  else if (['femur', 'patela', 'tibia', 'fibula', 'talus', 'calcaneo', 'tarso', 'metatarso', 'dedospe'].includes(reg)) p[0] += lado * .012 * Math.max(0, Math.min(1, (.87 - p[1]) / .11));
  return p; };
const idx = new Map(blocos.map((k, i) => [k.ptr + '@' + k.o, i]));
const local = m => { const L = new Map(); for (let i = idx.get(m.ptr + '@' + m.o) + 1; i < blocos.length && blocos[i].code === 'DATA'; i++) if (!L.has(blocos[i].ptr)) L.set(blocos[i].ptr, blocos[i]); return L; };
const camada = (o, campo, tipo, L) => { const q = o + St.Mesh.f[campo].off, F = St.CustomData.f, lp = L.get(b.readBigUInt64LE(q + F.layers.off)), n = b.readInt32LE(q + F.totlayer.off); if (!lp) return null; for (let i = 0; i < n; i++) { const l = lp.o + i * St.CustomDataLayer.s; if (val(l, 'CustomDataLayer', 'type') === tipo) return L.get(val(l, 'CustomDataLayer', 'data')); } return null; };
await S.ready; await MeshoptEncoder.ready;
const grupos = {}, vistos = new Set(); let antes = 0, depois = 0;
for (const k of blocos) if (k.code === 'OB' && val(k.o, 'Object', 'type') === 1) {
  const n = nome(k.o), base = n.replace(/\.(l|r)$/, '').trim(), lado = /\.r$/.test(n) ? 'd' : /\.l$/.test(n) ? 'e' : 'm', r = REGRAS.find(([re]) => re.test(base)); if (!r || vistos.has(n)) continue; vistos.add(n);
  const m = por.get(val(k.o, 'Object', 'data')), nv = val(m.o, 'Mesh', 'totvert'), np = val(m.o, 'Mesh', 'totpoly'); if (np < 40) continue;
  const L = local(m), mv = camada(m.o, 'vdata', 0, L), lo = camada(m.o, 'ldata', 26, L), po = camada(m.o, 'pdata', 25, L); if (!mv || !lo || !po) { console.log('falhou', n); continue; }
  const M = val(k.o, 'Object', 'obmat'), P = new Float32Array(nv * 3), I = [];
  for (let i = 0; i < nv; i++) { const q = mv.o + i * St.MVert.s, x = b.readFloatLE(q), y = b.readFloatLE(q + 4), z = b.readFloatLE(q + 8), w = [0, 1, 2].map(a => M[a] * x + M[4 + a] * y + M[8 + a] * z + M[12 + a]); P.set(ajusta(r[1], [w[0], w[2], -w[1]]), i * 3); }
  const det = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]);
  for (let i = 0; i < np; i++) { const q = po.o + i * St.MPoly.s, ls = b.readInt32LE(q), tl = b.readInt32LE(q + 4), f = []; for (let j = 0; j < tl; j++) f.push(b.readInt32LE(lo.o + (ls + j) * St.MLoop.s)); for (let j = 1; j < tl - 1; j++) I.push(...(det < 0 ? [f[0], f[j + 1], f[j]] : [f[0], f[j], f[j + 1]])); }
  // solda vértices repetidos, para a simplificação não abrir frestas
  const mapa = new Map(), q3 = [], id = new Uint32Array(nv); for (let i = 0; i < nv; i++) { const c = [0, 1, 2].map(a => Math.round(P[i * 3 + a] * 2e4)).join(); if (!mapa.has(c)) { mapa.set(c, q3.length / 3); q3.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } id[i] = mapa.get(c); }
  const Q = new Float32Array(q3), J = []; for (let i = 0; i < I.length; i += 3) { const [x, y, z] = [id[I[i]], id[I[i + 1]], id[I[i + 2]]]; if (x !== y && y !== z && x !== z) J.push(x, y, z); }
  const N = new Float32Array(Q.length); for (let i = 0; i < J.length; i += 3) { const p = [J[i], J[i + 1], J[i + 2]].map(v => [Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]]), u = p[1].map((v, a) => v - p[0][a]), w = p[2].map((v, a) => v - p[0][a]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) N[J[i + j] * 3 + a] += c[a]; }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const [K] = S.simplifyWithAttributes(new Uint32Array(J), Q, 3, N, 3, [.0012, .0012, .0012], null, 0, .0006, ['ErrorAbsolute']); antes += J.length / 3; depois += K.length / 3;
  const pt = emPortugues(base), g = grupos[r[1] + '_' + lado + '_' + pt] ??= { reg: r[1], lado, pt, P: [], N: [], I: [], n: 0 }, m2 = new Map(); for (const v of K) { if (!m2.has(v)) { m2.set(v, g.P.length / 3); g.P.push(Q[v * 3], Q[v * 3 + 1], Q[v * 3 + 2]); g.N.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); } g.I.push(m2.get(v)); } g.n++;
}
const d = new Document(); d.getRoot().getAsset().copyright = 'Z-Anatomy (Gauthier Kervyn e colaboradores), CC BY-SA 4.0 | BodyParts3D, The Database Center for Life Science, CC BY 4.0. Esqueleto simplificado e reunido por região.';
const buf = d.createBuffer(), cena = d.createScene('esqueleto'), ac = (t, A) => d.createAccessor().setType(t).setArray(A).setBuffer(buf);
// Um desenho só: junta tudo e guarda onde começa e termina cada osso.
const G = Object.values(grupos), nv = G.reduce((s, g) => s + g.P.length / 3, 0), ni = G.reduce((s, g) => s + g.I.length, 0), PP = new Float32Array(nv * 3), NN = new Float32Array(nv * 3), II = new Uint32Array(ni), ossos = [];
let vo = 0, io = 0; for (const g of G) {
  const I = new Uint32Array(g.I), [rm, n] = MeshoptEncoder.reorderMesh(I, true, true); // ordem que comprime melhor
  for (let v = 0; v < rm.length; v++) if (rm[v] !== 0xffffffff) for (let a = 0; a < 3; a++) { PP[(vo + rm[v]) * 3 + a] = g.P[v * 3 + a]; NN[(vo + rm[v]) * 3 + a] = g.N[v * 3 + a]; }
  for (let k = 0; k < I.length; k++) II[io + k] = I[k] + vo;
  ossos.push(['osso-' + g.reg, g.lado, g.pt, io, I.length, vo, n]); vo += n; io += I.length; }
cena.addChild(d.createNode('esqueleto').setMesh(d.createMesh('esqueleto').addPrimitive(d.createPrimitive().setAttribute('POSITION', ac('VEC3', PP.slice(0, vo * 3))).setAttribute('NORMAL', ac('VEC3', NN.slice(0, vo * 3))).setIndices(ac('SCALAR', II)))).setExtras({ ossos }));
await d.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizationVolume: 'scene' })); d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: 'filter' });
await new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }).write('ossos.glb', d);
let y0 = 9, y1 = -9; for (const g of Object.values(grupos)) for (let i = 1; i < g.P.length; i += 3) { y0 = Math.min(y0, g.P[i]); y1 = Math.max(y1, g.P[i]); }
console.log('ossos', vistos.size, 'grupos', Object.keys(grupos).length, 'triângulos', antes, '→', depois, (fs.statSync('ossos.glb').size / 1024).toFixed(0) + ' KB', 'altura', y0.toFixed(3), y1.toFixed(3), Date.now() - t0, 'ms');
const porReg = {}; for (const g of Object.values(grupos)) (porReg[g.reg] ??= new Set()).add(g.pt); console.log(Object.entries(porReg).map(([k, s]) => k + ': ' + [...s].join(', ')).join('\n'));
