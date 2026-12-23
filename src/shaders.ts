/**
 * Holograma em GLSL. Tudo aqui é cor linear: o que passa de 1.0 é o que o bloom acende.
 * Mapas: tNormal = normal do músculo original no espaço do corpo; tDetail = R linha entre músculos,
 * G fibras, B relevo; tId = número do músculo. O lado direito do corpo é o espelho (vSide = -1).
 */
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
uniform mat3 uNormalMatrix; uniform float uTime, uThumb, uSoft;
uniform vec3 uMark; uniform vec3 uMarkColor; uniform float uMarkOn;
varying vec2 vUv; varying vec3 vPos; varying vec3 vN; varying vec3 vView; varying float vSide;

void main(){
  vec3 d = texture2D(tDetail, vUv).rgb;
  vec3 o = texture2D(tNormal, vUv).xyz * 2. - 1.;
  o.x *= vSide;
  vec3 N = normalize(uNormalMatrix * o), G = normalize(vN), V = normalize(vView);
  float nv = clamp(dot(N, V), 0., 1.), gv = clamp(dot(G, V), 0., 1.);

  // Estado do músculo: cor da dor (rgb) + força (a); segunda linha: destaque (r) e apagado (g).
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

  vec3 deep = vec3(.0008, .0075, .021), mid = vec3(.0045, .195, .46), cyan = vec3(.065, .72, 1.);
  vec3 blue = mix(deep, mid, body);
  blue *= .48 + fib * .92;
  blue += cyan * strand * (.035 + .34 * body);
  blue += cyan * (halo * .13 + core * (.50 + .40 * body));
  blue += vec3(.10, .16, .10) * core;
  blue += vec3(.006, .30, .62) * (rim * .78 + mrim * .16) + cyan * edge * 2.3;

  // Dor: a mesma anatomia, tingida.
  vec3 c = pain.rgb;
  vec3 hot = c * (.13 + body * .62) * (.62 + fib * .72) + c * strand * .30 + mix(c, vec3(1.), .25) * core * .85
           + c * (halo * .22 + rim * .55) + mix(c, vec3(1.), .30) * edge * 1.1;
  vec3 col = mix(blue, hot, pain.a);

  // Passar o mouse acende; a camada que não está ativa fica discreta.
  col += mix(cyan, c, pain.a) * st.r * (.10 + body * .22 + core * .35);
  col *= 1. - st.g * .72;

  // Varredura lenta e quase imperceptível do holograma.
  float scan = sin(vPos.y * 900.) * .5 + .5;
  col *= .965 + scan * .035;
  float band = 1. - smoothstep(0., .035, abs(fract(vPos.y * .5 - uTime * .045) - .5) * 2.);
  col += cyan * band * .035 * (1. - uThumb);

  // Ponto exato do toque.
  if (uMarkOn > .5) {
    float r = distance(vPos, uMark);
    float ring = smoothstep(.0028, .0008, abs(r - .0135)), dot_ = smoothstep(.0068, .0042, r), gl = exp(-r * r * 2600.);
    col += uMarkColor * gl * .8 + (mix(uMarkColor, vec3(1.), .55)) * ring * 1.5;
    col = mix(col, vec3(1., .97, .92), dot_);
  }
  col = min(col, vec3(1.)); // sem estourar: é o que deixa o contorno liso no antialiasing
  // O miolo leva um pouco da cor do fundo, como se fosse translúcido; opaco de verdade, o corpo é desenhado uma vez só.
  gl_FragColor = vec4(mix(vec3(.0012, .0085, .019), col, mix(.90, 1., clamp(rim + core + pain.a, 0., 1.))), 1.);
}`;

export const floorVertex = /* glsl */ `
varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

/** Plataforma circular: anéis, traços, quadriculado e o brilho no centro. */
export const floorFragment = /* glsl */ `
precision highp float; varying vec2 vP; uniform float uTime;
float line(float d, float w){ float a = fwidth(d); return 1. - smoothstep(w, w + a * 1.4, abs(d)); }
void main(){
  float r = length(vP), a = atan(vP.y, vP.x);
  vec3 c = vec3(.05, .62, 1.); float g = 0.;
  g += line(r - .56, .0022) * 1.25; g += line(r - .505, .0012) * .55; g += line(r - .66, .0010) * .30; g += line(r - .33, .0008) * .22;
  float t = fract(a / 6.2831853 * 72.); g += line(r - .605, .010) * step(.42, t) * step(t, .58) * .42;
  float arc = smoothstep(.55, 1., cos(a - uTime * .35)); g += line(r - .56, .0040) * arc * 1.4;
  vec2 q = abs(fract(vP / .115 - .5) - .5) * .115; float gr = max(1. - smoothstep(.0004, .0004 + fwidth(vP.x) * 1.4, q.x), 1. - smoothstep(.0004, .0004 + fwidth(vP.y) * 1.4, q.y));
  g += gr * .13 * smoothstep(1.7, .25, r);
  float glow = exp(-r * r * 9.) * .34 + exp(-abs(r - .56) * 26.) * .20 + exp(-r * r * 1.7) * .055;
  gl_FragColor = vec4(c * (g + glow), 1.);
}`;

export const skyFragment = /* glsl */ `
precision highp float; varying vec2 vP;
void main(){
  float d = length(vP * vec2(.9, .75) - vec2(0., .05));
  vec3 c = mix(vec3(.0016, .0125, .027), vec3(.0007, .0030, .0085), smoothstep(0., 1.05, d));
  gl_FragColor = vec4(c, 1.);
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
