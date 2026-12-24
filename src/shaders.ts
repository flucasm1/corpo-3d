/**
 * Corpo em GLSL. Tudo aqui é cor linear; a conversão para a tela vem na última passada.
 * Mapas: tNormal = normal do músculo original no espaço do corpo; tDetail = R linha entre músculos,
 * G fibras, B relevo; tId = número do músculo. O lado direito do corpo é o espelho (vSide = -1).
 */
/** Ponto exato do toque: igual na pele e no osso. */
const markHead = /* glsl */ `uniform vec3 uMark; uniform vec3 uMarkColor; uniform float uMarkOn;`;
const markDot = /* glsl */ `
  if (uMarkOn > .5) {
    float r = distance(vPos, uMark);
    float ring = smoothstep(.0028, .0008, abs(r - .0135)), dot_ = smoothstep(.0068, .0042, r), gl = exp(-r * r * 2600.);
    col += uMarkColor * gl * .8 + (mix(uMarkColor, vec3(1.), .55)) * ring * 1.5;
    col = mix(col, vec3(1., .97, .92), dot_);
  }`;

export const bodyVertex = /* glsl */ `
attribute float aSide;
varying vec2 vUv; varying vec3 vPos; varying vec3 vN; varying vec3 vView; varying float vSide;
void main(){
  vUv = uv; vPos = position; vSide = aSide;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vView = -mv.xyz; vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;

export const bodyFragment = /* glsl */ `
precision highp float;
uniform sampler2D tNormal, tDetail, tId, tState;
uniform mat3 uNormalMatrix; uniform vec3 uAccent; uniform float uTime, uSoft;
${markHead}
varying vec2 vUv; varying vec3 vPos; varying vec3 vN; varying vec3 vView; varying float vSide;

void main(){
  vec3 d = texture2D(tDetail, vUv).rgb;
  vec3 o = texture2D(tNormal, vUv).xyz * 2. - 1.;
  o.x *= vSide;
  vec3 N = normalize(uNormalMatrix * o), G = normalize(vN), V = normalize(vView);
  float nv = clamp(dot(N, V), 0., 1.), gv = clamp(dot(G, V), 0., 1.);

  // Estado do músculo: cor da dor (rgb) + força (a); segunda linha: destaque (r).
  float id = floor(texture2D(tId, vUv).r * 255. + .5) + (vSide < 0. ? 128. : 0.);
  vec4 pain = texture2D(tState, vec2((id + .5) / 256., .25));
  vec4 st = texture2D(tState, vec2((id + .5) / 256., .75));

  // Luz ambiente escura, com uma fonte suave de cima e outra de cada lado.
  float key = 1.12 * pow(clamp(dot(N, normalize(vec3(-.25, .65, .75))) * .5 + .5, 0., 1.), 3.3);
  float side = pow(clamp(abs(N.x) * .9 + .1, 0., 1.), 3.);
  float relief = smoothstep(.12, .82, d.b);
  float body = (.07 + key * .93) * (.30 + relief * .88) + side * .07;

  float fib = smoothstep(.36, .80, d.g) * step(.02, d.g);
  float strand = smoothstep(.60, .92, d.g);
  float core = smoothstep(.74, .94, d.r), halo = d.r * d.r * d.r;
  // Modo leve (uSoft): contorno mais largo e menos intenso; mais fino que um ponto da tela, ele sairia pontilhado.
  float rim = pow(1. - gv, 2.1), edge = mix(pow(1. - gv, 5.5), .34 * pow(1. - gv, 2.4), uSoft), mrim = pow(1. - nv, 2.6);

  // Miolo grafite, linhas claras entre os músculos e contorno na cor de destaque (uAccent).
  vec3 deep = vec3(.006, .009, .016), mid = vec3(.085, .125, .195), steel = vec3(.30, .42, .50);
  vec3 calm = mix(deep, mid, body);
  calm *= .48 + fib * .92;
  calm += steel * strand * (.035 + .34 * body);
  calm += steel * (halo * .13 + core * (.50 + .40 * body)) + .05 * core;
  calm += (uAccent * .43 + vec3(0., 0., .034)) * (rim * .78 + mrim * .16) + uAccent * edge * 2.1;

  // Dor: a mesma anatomia, tingida.
  vec3 c = pain.rgb;
  vec3 hot = c * (.24 + body * .82) * (.62 + fib * .72) + c * strand * .30 + mix(c, vec3(1.), .25) * core * .85
           + c * (halo * .22 + rim * .55) + mix(c, vec3(1.), .30) * edge * 1.1;
  vec3 col = mix(calm, hot, pain.a);

  // Passar o mouse acende.
  col += mix(uAccent, c, pain.a) * st.r * (.06 + body * .22 + core * .35);

  // Varredura lenta e quase imperceptível.
  float scan = sin(vPos.y * 900.) * .5 + .5;
  col *= .965 + scan * .035;
  float band = 1. - smoothstep(0., .035, abs(fract(vPos.y * .5 - uTime * .045) - .5) * 2.);
  col += uAccent * band * .02;

  ${markDot}
  col = min(col, vec3(1.)); // sem estourar: é o que deixa o contorno liso no antialiasing
  // O miolo leva um pouco da cor do fundo, como se fosse translúcido; opaco de verdade, o corpo é desenhado uma vez só.
  gl_FragColor = vec4(mix(vec3(.0070, .0135, .0310), col, mix(.90, 1., clamp(rim + core + pain.a, 0., 1.))), 1.);
}`;

/** Esqueleto: osso claro, com a cor de destaque só na beirada. aSlot = lugar da região na textura de cores. */
export const boneVertex = /* glsl */ `
attribute float aSlot;
varying vec3 vPos; varying vec3 vN; varying vec3 vView; varying float vSlot;
void main(){
  vPos = position; vSlot = aSlot; vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vView = -mv.xyz; gl_Position = projectionMatrix * mv;
}`;

export const boneFragment = /* glsl */ `
precision highp float;
uniform sampler2D tState; uniform vec3 uAccent; ${markHead}
varying vec3 vPos; varying vec3 vN; varying vec3 vView; varying float vSlot;
void main(){
  vec3 N = normalize(vN), V = normalize(vView);
  float nv = clamp(dot(N, V), 0., 1.), x = (floor(vSlot + .5) + .5) / 64.;
  vec4 pain = texture2D(tState, vec2(x, .25)); float over = texture2D(tState, vec2(x, .75)).r;
  float key = pow(clamp(dot(N, normalize(vec3(-.3, .7, .7))) * .5 + .5, 0., 1.), 2.2), rim = pow(1. - nv, 2.4), edge = pow(1. - nv, 5.);
  vec3 bone = vec3(.60, .65, .66), c = pain.rgb;
  vec3 calm = bone * (.02 + key * .95) * (.22 + nv * .78) + uAccent * (rim * .16 + edge * .5);
  vec3 hot = c * (.22 + key * .85) + mix(c, vec3(1.), .3) * edge * .7;
  vec3 col = mix(calm, hot, pain.a) + mix(uAccent, c, pain.a) * over * (.10 + key * .30);
  ${markDot}
  gl_FragColor = vec4(min(col, vec3(1.)), 1.);
}`;

/** Com o esqueleto à vista, o corpo vira só o contorno. */
export const ghostVertex = /* glsl */ `
varying vec3 vN; varying vec3 vView;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vView = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
export const ghostFragment = /* glsl */ `
precision highp float; uniform vec3 uAccent; uniform float uSoft; varying vec3 vN; varying vec3 vView;
void main(){
  float a = 1. - clamp(dot(normalize(vN), normalize(vView)), 0., 1.);
  gl_FragColor = vec4(uAccent * (mix(pow(a, 5.) * .62, pow(a, 2.4) * .16, uSoft) + a * a * .05) + vec3(.007, .012, .018), 1.);
}`;

export const floorVertex = /* glsl */ `
varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

/** Chão: um anel só, com um brilho leve em volta. */
export const floorFragment = /* glsl */ `
precision highp float; uniform vec3 uAccent; varying vec2 vP;
void main(){
  float r = length(vP), a = fwidth(r), ring = 1. - smoothstep(.0028, .0028 + a * 1.4, abs(r - .43));
  gl_FragColor = vec4(uAccent * (ring * .30 + exp(-abs(r - .43) * 40.) * .02), 1.);
}`;

/** Fundo: um clarão no centro que termina na cor da página, para o corpo não parecer dentro de uma caixa. */
export const skyFragment = /* glsl */ `
precision highp float; varying vec2 vP;
void main(){
  float d = length(vP * vec2(1., .92) - vec2(0., .08));
  gl_FragColor = vec4(mix(vec3(.0109, .0222, .0513), vec3(.0033, .0060, .0144), smoothstep(0., .96, d)), 1.);
}`;
export const skyVertex = /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`;

/** Saída do modo leve: converte a cor e alisa o serrilhado na mesma passada, com quatro leituras entre pontos vizinhos. */
export const softOutput = {
  name: 'SaidaSuave', uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }`,
  fragmentShader: /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse;
vec3 at(vec2 p){ return min(texture2D(tDiffuse, vUv + p).rgb, vec3(1.)); }
void main(){
  vec2 q = .5 / vec2(textureSize(tDiffuse, 0));
  vec3 c = (at(vec2(q.x, q.y)) + at(vec2(-q.x, q.y)) + at(vec2(q.x, -q.y)) + at(vec2(-q.x, -q.y))) * .25;
  gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.);
}`,
};
