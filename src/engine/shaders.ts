// Shaders de la escena (GLSL ES 3.00). Todo se calcula en espacio lineal y HDR;
// el pase final comprime los brillos y vuelve a sRGB.
//
// Coordenadas de "rayo": para un píxel, `ray` es la dirección de vista dividida
// por la profundidad (x a la derecha, y hacia arriba, 0 = punto de fuga). El
// horizonte del agua está siempre en ray.y = 0.

const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
`;

const CAMERA = /* glsl */ `
uniform vec4 uCam;   // posición xyz, giro
uniform vec4 uLens;  // foco x, foco y, punto de fuga xy (ndc)
uniform float uTime;

const float NEAR = .08;

vec4 project(vec3 p) {
  vec3 q = p - uCam.xyz;
  float c = cos(uCam.w), s = sin(uCam.w);
  float x = c * q.x + s * q.z;
  float d = s * q.x - c * q.z;
  return vec4(uLens.x * x + uLens.z * d, uLens.y * q.y + uLens.w * d, d - 2. * NEAR, d);
}
`;

const NOISE = /* glsl */ `
float hash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float hash2(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = .5, v = 0.;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; }
  return v;
}
`;

// Agua quieta: pendiente de la superficie en un punto del plano y = 0, con las
// ondas que deja cada cambio de juego (uRipples: x, z, edad, fuerza).
const WATER = /* glsl */ `
uniform vec4 uRipples[4];
uniform float uWater; // agitación

vec2 slope(vec2 p) {
  float t = uTime;
  vec2 q = p + .6 * vec2(noise(p * .7 + t * .11), noise(p * .7 + 9.1 - t * .09));
  vec2 s = vec2(.80, .60) * cos(dot(q, vec2(.80, .60)) * 2.3 + t * .80) * .42;
  s += vec2(-.50, .87) * cos(dot(q, vec2(-.50, .87)) * 4.1 - t * 1.10) * .30;
  s += vec2(.17, -.98) * cos(dot(q, vec2(.17, -.98)) * 7.3 + t * 1.70) * .20;
  s *= .55 + uWater;
  for (int i = 0; i < 4; i++) {
    vec4 r = uRipples[i];
    if (r.w <= 0.) continue;
    vec2 v = p - r.xy;
    float d = length(v) + 1e-4;
    float x = d - r.z * 1.9;
    s += v / d * sin(x * 11.) * exp(-x * x * 3.) * r.w * exp(-r.z * 1.2) * 2.6;
  }
  return s;
}
`;

// Lectura bicúbica (B-spline) de un nivel del mipmap: los niveles más chicos se
// ven como luz difusa y no como cuadros.
const SOFT = /* glsl */ `
vec3 softLevel(sampler2D t, vec2 uv, float level) {
  vec2 size = vec2(textureSize(t, int(level)));
  vec2 p = uv * size - .5, f = fract(p);
  p -= f;
  vec2 f2 = f * f, f3 = f2 * f, g = 1. - f;
  vec2 w0 = g * g * g / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (p + w1 / g0 - .5) / size, h1 = (p + w3 / g1 + 1.5) / size;
  return (textureLod(t, h0, level).rgb * g0.x + textureLod(t, vec2(h1.x, h0.y), level).rgb * g1.x) * g0.y
       + (textureLod(t, vec2(h0.x, h1.y), level).rgb * g0.x + textureLod(t, h1, level).rgb * g1.x) * g1.y;
}
vec3 soft(sampler2D t, vec2 uv, float lod) {
  float l = floor(lod);
  return mix(softLevel(t, uv, l), softLevel(t, uv, l + 1.), lod - l);
}
`;

const COLOR = /* glsl */ `
vec3 tone(vec3 c) {
  // Deja intactos los colores del arte y comprime solo los brillos.
  float p = max(c.r, max(c.g, c.b));
  const float s = .82, d = 1. - s;
  if (p <= s) return c;
  float q = 1. - d * d / (p + d - s);
  c *= q / p;
  return mix(c, vec3(q), 1. - 1. / (.12 * (p - q) + 1.));
}

vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
`;

export const SCREEN_VERTEX = /* glsl */ `${HEAD}
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

/** Fondo: panorama del juego activo, bruma del horizonte y su reflejo en el agua. */
export const WORLD_FRAGMENT = /* glsl */ `${HEAD}${CAMERA}${NOISE}${WATER}${SOFT}
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uPanoA, uPanoB;
uniform vec4 uRectA, uRectB;   // ancho, alto, centro x, base y (en rayos)
uniform vec4 uTops;            // último nivel útil de A y B, mezcla A→B, semilla
uniform vec4 uPano;            // brillo, desenfoque, bruma, reflejo
uniform vec2 uReveal;          // desde dónde entra la imagen nueva
uniform vec3 uVoid, uInk, uTint;
uniform vec3 uPointer;         // punto del agua bajo el cursor (x, z) y fuerza
uniform float uLight;          // 0 oscuro, 1 claro
uniform float uArt;            // de día: 0 = el arte es una bruma, 1 = conserva todo su contraste
uniform float uBeta;           // velocidad (fracción de c)

/** Exposición automática: sobre negro, un arte casi blanco se atenúa para no encandilar. */
float exposure(sampler2D tex) {
  float mean = dot(textureLod(tex, vec2(.5), 20.).rgb, vec3(.2126, .7152, .0722));
  return mix(pow(.28 / max(mean, .28), .75), 1., uLight);
}

vec3 panorama(sampler2D tex, vec4 rect, float top, vec2 ray, float lod, out float inside) {
  lod = min(lod, top);
  vec2 uv = vec2(.5 + (ray.x - rect.z) / rect.x, (ray.y - rect.w) / rect.y);
  vec2 q = clamp(uv, .015, .985);
  q.y = 1. - q.y;
  vec2 over = max(abs(uv - .5) - .5, 0.) * rect.xy / rect.y;
  vec3 halo = soft(tex, clamp(q, .12, .88), max(lod, top - 1.6)) * exp(-dot(over, over) * 5. - length(over) * 1.1);
  vec3 image = lod < .6 ? texture(tex, q).rgb : soft(tex, q, lod);
  inside = smoothstep(0., .2, uv.x) * smoothstep(1., .8, uv.x) * smoothstep(1.02, .62, uv.y) * smoothstep(-.03, .10, uv.y);
  return mix(halo * .62, image, inside) * exposure(tex);
}

// rgb: el arte; a: cuánto de este punto pertenece a la imagen (y no al halo que la rodea).
vec4 sky(vec2 ray, float lod) {
  float a, b;
  float m = uTops.z;
  // La imagen nueva entra como luz: crece desde el juego elegido y refracta el borde.
  vec2 v = ray - uReveal;
  float front = length(v) - .22 * fbm(ray * 5. + uTops.w) ;
  float edge = smoothstep(0., 1., (m * 2.3 - front * 1.35) / .55);
  float ring = edge * (1. - edge) * 4.;
  vec3 from = panorama(uPanoA, uRectA, uTops.x, ray, lod, a);
  vec3 to = panorama(uPanoB, uRectB, uTops.y, ray - v * ring * .10 * (1. - m), lod, b);
  vec3 c = mix(from, to, edge);
  return vec4(c * (1. + ring * .55 * (1. - uLight)), mix(a, b, edge));
}

/**
 * Lo que vería un fotón: al acercarse a c el mundo se agolpa hacia adelante
 * (aberración), se vuelve azul al frente y rojo a los lados (efecto Doppler).
 */
vec3 relativistic(vec2 ray) {
  float r = length(ray), beta = uBeta;
  float seen = 1. / sqrt(1. + r * r);
  float rest = (seen - beta) / (1. - beta * seen);
  float k = r < .002 ? sqrt((1. + beta) / (1. - beta)) : sqrt(max(1. - rest * rest, 0.)) / max(rest, .02) / r;
  float shift = log2(sqrt(1. - beta * beta) / (1. - beta * seen));
  vec3 tint = shift > 0. ? mix(vec3(1.), vec3(.55, .80, 1.6), clamp(shift * .5, 0., 1.))
                         : mix(vec3(1.), vec3(1.5, .35, .25), clamp(-shift * .8, 0., 1.));
  // El frente concentra la luz de todo lo que quedó atrás.
  vec3 col = sky(ray * k, uPano.y + beta * 1.5).rgb * smoothstep(.02, .35, rest) * uPano.x;
  vec3 core = mix(uInk, vec3(.62, .84, 1.5), .5) * beta * beta * (.011 / (r * r * (1. + r * r * 16.) + .012 + .05 * (1. - beta)));
  return col * tint * exp2(shift * 1.3) + core;
}

void main() {
  vec2 ndc = vUv * 2. - 1.;
  vec2 ray = (ndc - uLens.zw) / uLens.xy;
  // Al arrancar y al frenar, el viaje se funde con el paisaje en reposo.
  float fast = smoothstep(0., .14, uBeta);
  vec3 flight = fast > 0. ? uVoid * (1. - uBeta) + relativistic(ray) : vec3(0.);
  if (fast == 1.) {
    outColor = vec4(flight, 1.);
    return;
  }
  float down = -ray.y;
  float t = down > 0. ? uCam.y / max(down, 1e-4) : 1e4;

  // Bruma: la luz del juego posada sobre el horizonte.
  float haze = fbm(vec2(ray.x * 3.2 + uTime * .02, ray.y * 9. - uTime * .03));
  vec3 mist = uTint * uPano.z * (.35 + haze) * (exp(-abs(ray.y) * 15.) * .75 + exp(-abs(ray.y) * 90.) * .5);

  vec4 art;
  float amount = uPano.x;
  vec3 spark = vec3(0.);
  if (down <= 0.) {
    art = sky(ray, uPano.y);
  } else {
    vec3 dir = vec3(sin(uCam.w) + cos(uCam.w) * ray.x, ray.y, -cos(uCam.w) + sin(uCam.w) * ray.x);
    vec2 p = uCam.xz + dir.xz * t;
    vec2 s = slope(p) / (1. + t * .16);
    vec2 mirror = vec2(ray.x + s.x * .030, down + abs(s.y) * .045 + s.y * .022);
    float cosine = down / sqrt(1. + dot(ray, ray));
    float fresnel = .10 + .90 * pow(1. - cosine, 5.);
    art = sky(mirror, max(uPano.y, 1.6 + min(down * 9., 2.6)));
    amount *= uPano.w * fresnel;
    // El cursor también es una luz: brilla en las crestas cercanas.
    vec2 q = p - uPointer.xy;
    float near = exp(-dot(q, q) * 1.1);
    spark = (uInk * .5 + uTint) * near * uPointer.z * (.05 + .55 * pow(clamp(.5 + s.x * .5 + s.y * .35, 0., 1.), 6.));
  }
  mist *= 1. - .55 * uLight;
  vec3 col = art.rgb * amount + spark + mist;

  vec3 veil = mix(uVoid, col, clamp(.72 * max(col.r, max(col.g, col.b)) + .28, 0., 1.));
  vec3 print = mix(uVoid, art.rgb, art.a * min(amount, 1.));
  outColor = vec4(mix(mix(uVoid + col, mix(veil, print, uArt), uLight), flight, fast), 1.);
}`;

const INSTANCE = /* glsl */ `
layout(location = 0) in vec3 iPos;
layout(location = 1) in vec3 iRight;  // semieje horizontal
layout(location = 2) in vec3 iUp;     // semieje vertical
layout(location = 3) in vec3 iTint;
layout(location = 4) in vec4 iA;      // celda de la hoja (negativa: rótulo), opacidad, brillo, desenfoque
layout(location = 5) in vec4 iB;      // barrido, foco, filo, desaturación
uniform float uMirror;                // 1 = reflejo en el agua
const vec2 CORNERS[4] = vec2[4](vec2(-1, -1), vec2(1, -1), vec2(-1, 1), vec2(1, 1));
`;

/** Portadas: todas en una hoja. El margen evita que se cuelen los bordes de las vecinas. */
const SHEET = /* glsl */ `
uniform sampler2D uCovers;
uniform vec4 uSheet;           // columnas, filas y tamaño de una celda en píxeles
vec2 inSheet(vec2 q, float cell, float lod) {
  vec2 margin = min(.5 * exp2(lod) / uSheet.zw, vec2(.5));
  return (vec2(mod(cell, uSheet.x), floor(cell / uSheet.x)) + clamp(q, margin, 1. - margin)) / uSheet.xy;
}
vec3 coverAt(vec2 q, float cell, float blur) {
  vec2 dx = dFdx(q) * uSheet.zw, dy = dFdy(q) * uSheet.zw;
  float lod = .5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8)) + blur;
  return texture(uCovers, inSheet(q, cell, ceil(max(lod, 0.))), blur).rgb;
}
vec3 coverMist(vec2 q, float cell, float lod) {
  return textureLod(uCovers, inSheet(q, cell, ceil(lod)), lod).rgb;
}
`;

/** Portadas y rótulos: láminas de vidrio con la imagen dentro. */
export const COVER_VERTEX = /* glsl */ `${HEAD}${CAMERA}${INSTANCE}
out vec2 vUv;
out vec2 vSize;
out vec3 vWorld;
flat out vec4 vA;
flat out vec4 vB;
flat out vec3 vTint;

void main() {
  vec2 half_ = vec2(length(iRight), length(iUp));
  vec2 grow = 1. + (.02 + iA.w * .03) / max(half_, vec2(.01));
  vec2 c = CORNERS[gl_VertexID] * grow;
  vec3 p = iPos + iRight * c.x + iUp * c.y;
  if (uMirror > .5) p.y = -p.y;
  vUv = c * .5 + .5;
  vSize = half_;
  vWorld = p;
  vA = iA;
  vB = iB;
  vTint = iTint;
  gl_Position = project(p);
}`;

export const COVER_FRAGMENT = /* glsl */ `${HEAD}${CAMERA}${NOISE}${WATER}${COLOR}${SHEET}
in vec2 vUv;
in vec2 vSize;
in vec3 vWorld;
flat in vec4 vA;
flat in vec4 vB;
flat in vec3 vTint;
out vec4 outColor;

uniform sampler2DArray uLabels;
uniform sampler2D uSharp;      // portada en alta del juego enfocado
uniform float uSharpMix;
uniform float uMirror;
uniform vec3 uInk, uFog;
uniform vec4 uAir;             // inicio de la niebla, densidad, reflejo, brillo del destello
uniform float uSheen;          // posición de la franja de luz sobre el foco
uniform float uLight;
uniform float uSurface;       // 1 = hay agua en y = 0
uniform vec2 uDirect;         // dibujo directo en pantalla (sin pase final) y su opacidad

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
vec3 band(float d, float w, float split) {
  // Filo de vidrio: cada color se dobla un poco distinto.
  vec3 x = (vec3(d + split, d, d - split) + w) / w;
  return exp(-x * x);
}

void main() {
  if (uSurface > .5 && (uMirror > .5 ? vWorld.y > 0. : vWorld.y < 0.)) discard;
  vec2 uv = vUv;
  float dist = distance(vWorld, uCam.xyz);
  float alpha = vA.y, blur = vA.w, sink = 0., gloss = 1.;
  if (uMirror > .5) {
    // Punto del agua donde rebota este rayo.
    float k = uCam.y / max(uCam.y - vWorld.y, 1e-3);
    vec2 hit = mix(uCam.xz, vWorld.xz, k);
    vec2 s = slope(hit) / (1. + dist * .12);
    sink = -vWorld.y;
    uv += s * vec2(.034, .020) * (.35 + sink) / max(vSize, vec2(.2));
    vec3 view = normalize(vWorld - uCam.xyz);
    float fresnel = .10 + .90 * pow(1. - abs(view.y), 5.);
    // Un reflejo tapa lo que tiene detrás, igual que el objeto: se atenúa el color, no la silueta.
    gloss = uAir.z * fresnel * exp(-sink * .55);
    alpha *= exp(-sink * .4);
    blur += .9 + sink * 1.9;
  }

  if (vA.x < 0.) {
    float ink = texture(uLabels, vec3(uv.x, 1. - uv.y, -vA.x - 1.), blur).r;
    float a = clamp(ink * alpha, 0., 1.);
    outColor = vec4((uInk * .55 + vTint * .45) * vA.z * a, a * mix(.35, 1., uLight));
    return;
  }

  vec2 p = (uv * 2. - 1.) * vSize;
  float r = min(min(vSize.x, vSize.y) * .16, .055);
  float d = box(p, vSize, r);
  float aa = max(fwidth(d) * .75, .0008) + blur * .008;
  float body = 1. - smoothstep(-aa, aa, d);
  if (body * alpha < .002) discard;

  vec2 q = vec2(mix(uv.x, .5, vB.x), 1. - uv.y);
  vec3 col = coverAt(q, vA.x, blur);
  if (vB.x > 0.) {
    vec3 trail = coverMist(vec2(q.x, mix(.12, .88, q.y)), vA.x, 5.4);
    trail = mix(trail, vTint, .55) + vTint * .35;
    col = mix(col, trail, vB.x);
  }
  if (vB.y > 0. && uMirror < .5) col = mix(col, texture(uSharp, q).rgb, uSharpMix * step(.5, vB.y));
  col = mix(col, vec3(dot(col, vec3(.2126, .7152, .0722))), vB.w);
  // De noche lo que está en segundo plano se apaga; de día se aclara hacia el papel.
  vec3 paper = mix(uFog, col * mix(1., .6, vB.x), clamp(.72 + .28 * vA.z, 0., 1.));
  col = mix(col * vA.z, paper, uLight);

  // Filo: atrapa la luz de arriba y se dispersa en el espectro.
  float up = smoothstep(-1.2, 1.1, p.y / vSize.y + .35 * p.x / vSize.x);
  col += band(d + .002, .0046 + blur * .006, .0026) * vB.z * (.10 + up) * (uInk * .5 + vTint * 1.1) * (1. - vB.x) / (1. + blur * 2.);

  // Franja de luz que cruza la lámina enfocada.
  if (vB.y > 0.) {
    float x = uv.x * .82 + uv.y * .42;
    vec3 sheen = vec3(x - uSheen + .035, x - uSheen, x - uSheen - .035) * 5.2;
    col += exp(-sheen * sheen) * uAir.w * vB.y;
  }

  float fog = 1. - exp(-max(dist - uAir.x, 0.) * uAir.y);
  col = mix(col, uFog, fog * .8) * gloss;
  alpha *= body * (1. - fog * fog * .85);
  if (vB.x > 0.) alpha *= mix(1., smoothstep(0., .22, uv.x) * smoothstep(1., .78, uv.x), vB.x * step(vSize.y, vSize.x));
  if (uDirect.x > .5) {
    alpha *= uDirect.y;
    col = encode(tone(col));
  }
  outColor = vec4(col * alpha, alpha);
}`;

/** Halo: cada portada ilumina el aire que la rodea con sus propios colores. */
export const GLOW_VERTEX = /* glsl */ `${HEAD}${CAMERA}${INSTANCE}
out vec2 vP;
out vec2 vSize;
flat out vec4 vA;
flat out vec4 vB;
uniform float uSpread;
void main() {
  vec2 half_ = vec2(length(iRight), length(iUp));
  vec2 c = CORNERS[gl_VertexID];
  vec2 grow = (half_ + uSpread) / max(half_, vec2(.001));
  vP = c * (half_ + uSpread);
  vSize = half_;
  vA = iA;
  vB = iB;
  gl_Position = iA.x < 0. ? vec4(2., 2., 2., 1.) : project(iPos + iRight * c.x * grow.x + iUp * c.y * grow.y);
}`;

export const GLOW_FRAGMENT = /* glsl */ `${HEAD}${SHEET}
in vec2 vP;
in vec2 vSize;
flat in vec4 vA;
flat in vec4 vB;
out vec4 outColor;
uniform vec3 uGlow; // fuerza general, fuerza del foco, color/sombra
uniform float uSpread;
void main() {
  vec2 q = max(abs(vP) - vSize * .86, 0.);
  float d = length(q) / uSpread;
  float g = pow(clamp(1. - d, 0., 1.), 2.6);
  vec2 uv = clamp(vP / vSize * .5 + .5, .12, .88);
  uv.x = mix(uv.x, .5, vB.x);
  vec3 c = coverMist(vec2(uv.x, 1. - uv.y), vA.x, 5.2);
  // Sobre papel una línea tiñe el aire con su color; una portada deja sombra.
  c = mix(c, c / max(max(c.r, max(c.g, c.b)), .02) * .8, vB.x * min(uGlow.z * 1.25, 1.));
  float k = g * vA.y * (uGlow.x + uGlow.y * vB.y) * vA.z;
  outColor = vec4(c * k, k * uGlow.z);
}`;

/** Fotones: polvo luminoso que se estira en trazos cuando la cámara acelera. */
export const PHOTON_VERTEX = /* glsl */ `${HEAD}${CAMERA}${NOISE}
uniform vec4 uFlow;  // avance acumulado, largo del trazo, brillo, radio del túnel
uniform vec2 uPixel; // tamaño de un píxel en ndc
uniform vec3 uTint, uInk;
out vec2 vP;
flat out vec3 vColor;
const vec2 QUAD[4] = vec2[4](vec2(-1, -1), vec2(1, -1), vec2(-1, 1), vec2(1, 1));

void main() {
  float id = float(gl_InstanceID);
  vec3 h = vec3(hash(id * .731 + .1), hash(id * 1.379 + 7.7), hash(id * 2.113 + 3.3));
  vec3 span = vec3(24., 8.5, 52.);
  vec3 p = h * span;
  p.x += uTime * .06 * (h.y - .5) + sin(uTime * .23 + id) * .12;
  p.y += uTime * (.02 + .05 * h.z);
  p.z += uFlow.x * (.7 + .6 * h.x);
  p = mod(p - vec3(uCam.x, 0., uCam.z), span) - vec3(span.x * .5, 0., span.z - 1.5);
  if (uFlow.w > 0.) {
    // A gran velocidad el polvo se ordena en un túnel alrededor del eje de avance.
    float a = h.x * 6.2832, r = 1.1 + uFlow.w * (.4 + 5.5 * h.y);
    p.xy = mix(p.xy, vec2(cos(a), sin(a)) * r + vec2(0., uCam.y), clamp(uFlow.w, 0., 1.));
  }
  p += vec3(uCam.x, 0., uCam.z);
  if (uFlow.w <= 0.) p.y = max(p.y, .02);

  vec4 a = project(p), b = project(p - vec3(0., 0., uFlow.y * (.6 + h.y)));
  vec2 pa = a.xy / a.w, pb = b.xy / b.w;
  vec2 along = (pa - pb) / uPixel;
  float len = length(along);
  vec2 dir = len > .5 ? along / len : vec2(0., 1.);
  vec2 side = vec2(-dir.y, dir.x);
  float px = max(uLens.y * .0065 * (.4 + h.z) / max(a.w, .3) / uPixel.y, .8);
  vec2 c = QUAD[gl_VertexID];
  vec2 at = mix(pb, pa, c.y * .5 + .5) + (side * c.x * px + dir * c.y * px) * uPixel;
  vP = c;
  float twinkle = .55 + .45 * sin(uTime * (.4 + h.x) + id * 2.4);
  float fade = smoothstep(.5, 2.2, a.w) * smoothstep(span.z, span.z * .45, a.w);
  vec3 hue = mix(uInk, uTint * 2.2, h.x * .75);
  vColor = hue * twinkle * fade * uFlow.z * min(1., 5. / (px + len * .22));
  gl_Position = a.w < .3 ? vec4(2., 2., 2., 1.) : vec4(at, 0., 1.);
}`;

export const PHOTON_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vP;
flat in vec3 vColor;
out vec4 outColor;
void main() {
  float g = exp(-vP.x * vP.x * 3.2) * smoothstep(1., .35, abs(vP.y));
  outColor = vec4(vColor * g, 0.);
}`;

/** Tres haces (Steam, Epic, GOG) que se juntan en un solo rayo blanco. */
export const BEAM_FRAGMENT = /* glsl */ `${HEAD}${CAMERA}${NOISE}${WATER}
in vec2 vUv;
out vec4 outColor;
uniform vec4 uBeams; // Steam, Epic, GOG, unión
uniform vec3 uBeamColor[3];
uniform vec3 uInk;
uniform vec2 uFrom[3]; // origen de cada haz (en rayos)
uniform vec2 uMeet;    // punto de encuentro
uniform float uAspect;

float beam(vec2 p, vec2 a, vec2 b, float w) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  float d = length(pa - ba * h) / w;
  return exp(-d * d) + .22 * exp(-d * .55) ;
}

vec3 light(vec2 p) {
  vec3 c = vec3(0.);
  float air = .55 + .9 * fbm(p * vec2(5., 9.) + vec2(-uTime * .10, uTime * .03));
  for (int i = 0; i < 3; i++) {
    float on = uBeams[i];
    if (on <= .001) continue;
    vec2 a = uFrom[i], b = mix(a, uMeet, clamp(on * 1.3, 0., 1.));
    c += uBeamColor[i] * beam(p, a, b, .0046) * on * air * 1.5;
  }
  float m = uBeams.w;
  if (m > .001) {
    vec2 b = mix(uMeet, uMeet + vec2(2.6 * uAspect, 0.), clamp(m * 3., 0., 1.));
    c += uInk * beam(p, uMeet, b, .0075) * m * air * 2.6;
    vec2 q = p - uMeet;
    c += uInk * m * .035 / (dot(q, q) * 90. + .03);
  }
  return c;
}

void main() {
  vec2 ray = (vUv * 2. - 1. - uLens.zw) / uLens.xy;
  if (ray.y >= 0.) {
    outColor = vec4(light(ray), 0.);
  } else {
    float t = uCam.y / max(-ray.y, 1e-4);
    vec2 s = slope(uCam.xz + vec2(ray.x, -1.) * t) / (1. + t * .16);
    outColor = vec4(light(vec2(ray.x + s.x * .03, -ray.y + s.y * .05)) * .42 * exp(ray.y * 5.), 0.);
  }
}`;

export const DOWN_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform vec3 uStep; // píxel de la fuente, 1 = primer nivel
uniform float uKnee;
vec3 tap(vec2 o) { return min(texture(uSource, vUv + o * uStep.xy).rgb, vec3(24.)); }
void main() {
  // Filtro de 13 lecturas (Jimenez): sin parpadeos en brillos pequeños.
  vec3 a = tap(vec2(-1, 1)) + tap(vec2(1, 1)) + tap(vec2(-1, -1)) + tap(vec2(1, -1));
  vec3 b = tap(vec2(-2, 2)) + tap(vec2(2, 2)) + tap(vec2(-2, -2)) + tap(vec2(2, -2));
  vec3 c = tap(vec2(0, 2)) + tap(vec2(-2, 0)) + tap(vec2(2, 0)) + tap(vec2(0, -2));
  vec3 col = tap(vec2(0)) * .125 + a * .125 + b * .03125 + c * .0625;
  if (uStep.z > .5) {
    float l = max(col.r, max(col.g, col.b));
    col *= max(l - uKnee, 0.) / max(l, 1e-4);
  }
  outColor = vec4(col, 1.);
}`;

export const UP_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uSource;
uniform vec3 uStep;
uniform float uGain;
vec3 tap(vec2 o) { return texture(uSource, vUv + o * uStep.xy).rgb; }
void main() {
  vec3 c = tap(vec2(0)) * 4.;
  c += (tap(vec2(-1, 0)) + tap(vec2(1, 0)) + tap(vec2(0, -1)) + tap(vec2(0, 1))) * 2.;
  c += tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1));
  outColor = vec4(c / 16. * uGain, 1.);
}`;

/** Pase final: óptica (aberración, Doppler, dispersión), brillo, contraste para el texto y color. */
export const FINAL_FRAGMENT = /* glsl */ `${HEAD}${COLOR}
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene, uBloom;
uniform vec4 uLens;
uniform vec3 uOptics;  // desenfoque radial, dispersión, brillo difuso
uniform vec4 uScrim;   // borde izquierdo (0..1), suavidad, fuerza, fuerza abajo
uniform vec4 uFrame;   // viñeta, grano, fuerza arriba, tiempo
uniform vec4 uFlash;   // color y fuerza del destello
uniform vec3 uVoid;
uniform float uLight;

float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

vec3 sampleScene(vec2 ray) {
  return textureLod(uScene, clamp((ray * uLens.xy + uLens.zw) * .5 + .5, 0., 1.), 0.).rgb;
}

void main() {
  vec2 ray = (vUv * 2. - 1. - uLens.zw) / uLens.xy;
  float grain = dither(gl_FragCoord.xy + fract(uFrame.w) * 61.);

  vec3 col;
  float spread = uOptics.y;
  if (uOptics.x > .002) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + grain) / 12.;
      vec2 at = ray * (1. - uOptics.x * t);
      vec3 s = sampleScene(at);
      // El recorrido del desenfoque también separa los colores.
      vec3 w = clamp(vec3(1.6 - t * 1.7, 1.25 - abs(t - .5) * 1.4, t * 1.7 - .1), 0., 2.);
      sum += s * mix(vec3(1.), w, clamp(spread * 24., 0., 1.));
    }
    col = sum / 12.;
  } else {
    float k = spread * smoothstep(.1, 1., length(vUv - .5) * 1.5);
    col = vec3(sampleScene(ray * (1. - k)).r, sampleScene(ray).g, sampleScene(ray * (1. + k)).b);
  }

  col += texture(uBloom, vUv).rgb * uOptics.z;

  // Zonas de texto: la escena se apaga (o se aclara) para que siempre se lea.
  float left = (1. - smoothstep(uScrim.x, uScrim.x + uScrim.y, vUv.x)) * uScrim.z;
  float low = (1. - smoothstep(0., .30, vUv.y)) * uScrim.w;
  float high = smoothstep(.80, 1., vUv.y) * uFrame.z;
  float zone = 1. - (1. - left) * (1. - low) * (1. - high);
  // Los brillos se comprimen más que las sombras: la imagen sigue ahí, pero nunca compite con el texto.
  vec3 night = mix(col / (1. + dot(col, vec3(.2126, .7152, .0722)) * 9. * zone), uVoid, zone * .5);
  col = mix(night, mix(col, uVoid, zone * .94), uLight);
  vec2 v = vUv - .5;
  col = mix(col, uVoid, smoothstep(.25, 1.05, dot(v, v) * 2.) * uFrame.x);
  col = mix(col, uFlash.rgb, uFlash.w);

  vec3 outc = encode(tone(col));
  outc += (grain - .5) * uFrame.y;
  outColor = vec4(outc, 1.);
}`;
