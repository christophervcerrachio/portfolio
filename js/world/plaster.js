// A house front's plaster and brick (v0.0.184). The fronts' pictures are photographs of the wall alone, painted flat
// (openings.js): lit as they were, a wall read as a printed sheet - one even colour and sheen over it, its bricks and
// mortar a pattern on paper, the same at a metre as at a hundred. A wall has a surface and a history: here its own
// picture's relief - its bricks standing out of their mortar, a front's rustication and joints cut into it, read off
// the picture as its light less its blur (a brick's face is lighter than the joint round it), the joints a little
// darker for the light they lose - and the plaster over it: a lime wash laid by hand, lighter and darker in drifts; the
// trowel's strokes, each a hand's breadth, laid every which way; its sand; a gentle waviness a hand or two across; the
// dirt of years at its foot, where the street splashes it, and under its eaves; and a dull finish. Each that has a
// height tilts the light as a height over the wall (in metres along it and up it, from its own tile's corner, so the
// finest of it holds still), never over an opening's paint (the front's openings mask) or a face that looks up or
// down; the finer parts faded out where a pixel is wider than they are (no shimmer far off).
//
//   plaster(mat, { trowel })   after openings(mat) (it reads its mask): chained onto the material's own
//                              onBeforeCompile. trowel 0 for a front of brick and logs, which no trowel touched.
const GLSL = /* glsl */`
varying vec3 vPlW;
float plH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// (value noise and its slope: x the value, yz its rate across and up)
vec3 plN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = plH(i), b = plH(i + vec2(1.0, 0.0)), c = plH(i + vec2(0.0, 1.0)), d = plH(i + vec2(1.0, 1.0));
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
}`;

// (the picture's relief at a point: its light less its light three mip levels more blurred - a brick's face up, the
// joint round it down - with the least of it (the photograph's grain and its packing) let go; at the mip level the
// pixel reads, given, so it may be read where only some pixels need it)
const PARS = /* glsl */`
#ifdef USE_MAP
float plL(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float plRel(vec2 uv, float lod) {
  float h = plL(textureLod(map, uv, lod + 0.7).rgb) - plL(textureLod(map, uv, lod + 3.5).rgb);
  return sign(h) * max(abs(h) - 0.025, 0.0);
}
#endif`;

// (where on the wall, which way along it, how much of it is wall, how wide a pixel is on it: after the picture is
// read; then the picture's relief as a slope per metre of wall, and its joints' lost light; then the plaster's colour)
const MAP = /* glsl */`
  vec3 plNW = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix));
  vec2 plT2 = vec2(-plNW.z, plNW.x); float plTl = length(plT2); plT2 = plTl > 1e-4 ? plT2 / plTl : vec2(1.0, 0.0);
  vec2 plQ = vec2(dot(vPlW.xz, plT2), vPlW.y);
  float plWall = 1.0 - smoothstep(0.45, 0.8, abs(plNW.y));
  float plPx = max(fwidth(plQ.x), fwidth(plQ.y));
  vec2 plRg = vec2(0.0);
  float plFoot = 0.0, plEave = 0.0;
#ifdef USE_MAP
  plWall *= 1.0 - smoothstep(0.02, 0.5, texture2D(uOpenMask, vMapUv).r);
  {
    vec2 ts = vec2(textureSize(map, 0)), px = 1.0 / ts;
    vec2 dUx = dFdx(vMapUv), dUy = dFdy(vMapUv), dQx = dFdx(plQ), dQy = dFdy(plQ);
    // (a texel against a pixel: the relief is whole while a texel covers a pixel or more, gone at three to a pixel)
    float tpp = sqrt(max(dot(dUx * ts, dUx * ts), dot(dUy * ts, dUy * ts)));
    float fade = (1.0 - smoothstep(1.2, 3.0, tpp)) * plWall;
    float det = dQx.x * dQy.y - dQx.y * dQy.x;
    if (fade > 0.0 && abs(det) > 1e-12) {
      float lod = max(log2(max(tpp, 1e-4)), 0.0);
      float h0 = plRel(vMapUv, lod);
      vec2 dhdu = vec2(plRel(vMapUv + vec2(px.x, 0.0), lod) - h0, plRel(vMapUv + vec2(0.0, px.y), lod) - h0) * ts;
      // (the picture's axes against the wall's metres, from how both change across the screen)
      vec2 dudQ = vec2(dUx.x * dQy.y - dUy.x * dQx.y, dUy.x * dQx.x - dUx.x * dQy.x) / det;
      vec2 dvdQ = vec2(dUx.y * dQy.y - dUy.y * dQx.y, dUy.y * dQx.x - dUx.y * dQy.x) / det;
      // (a light-step of 0.1 stands 3 mm: a brick's face over its joint)
      plRg = (dhdu.x * dudQ + dhdu.y * dvdQ) * 0.03 * fade;
      diffuseColor.rgb *= 1.0 - clamp(-h0 * 0.6, 0.0, 0.35) * fade;
    }
  }
  // (the picture runs from the eaves, at its top, down to the ground: its lowest fifth the front's foot, its top
  // fourteenth the shade of the eaves)
  plFoot = smoothstep(0.8, 0.99, vMapUv.y);
  plEave = 1.0 - smoothstep(0.0, 0.07, vMapUv.y);
#endif
  // (the lime wash: lighter and darker in drifts a metre or two across, wandering, a hand's breadth within them - the
  // hand's breadth evened out far off)
  vec2 plWp = vec2(plN(plQ * 0.37 + 3.7).x, plN(plQ * 0.33 + 11.3).x);
  float plM = plN(plQ * 0.85 + plWp * 1.5).x * 0.55 + plN(plQ * 2.4 + plWp * 0.8 + 5.3).x * 0.3
    + mix(plN(plQ * 7.0 + 1.9).x, 0.5, smoothstep(0.02, 0.05, plPx)) * 0.15;
  // (the trowel's strokes: long along the stroke, sharp across it, which way each lies wandering over a metre)
  float plA = plN(plQ * 1.1 + 17.0).x * 6.2832;
  vec2 plSd = vec2(cos(plA), sin(plA)), plSn = vec2(-plSd.y, plSd.x);
  vec3 plSt = plN(vec2(dot(plQ, plSd), dot(plQ, plSn)) * vec2(4.0, 18.0) + 7.7);
  float plStK = plTrowel * (1.0 - smoothstep(0.015, 0.04, plPx));
  // (its sand, a centimetre: near, only)
  vec3 plSa = plN(plQ * 90.0 + 0.7);
  float plSaK = 1.0 - smoothstep(0.003, 0.009, plPx);
  diffuseColor.rgb *= 1.0 + plWall * ((plM - 0.5) * 0.32 + (plSt.x - 0.5) * 0.07 * plStK
    + (plSa.x - 0.5) * 0.08 * plSaK);
  // (the dirt of years: thick at the foot and broken, thinner up under the eaves)
  float plDirt = plFoot * (0.35 + 0.75 * plN(plQ * vec2(0.7, 1.9) + 23.0).x) + plEave * (0.25 + 0.5 * plM);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.71, 0.66), clamp(plDirt, 0.0, 1.0) * 0.55 * plWall);`;

// (plaster and brick are dull, a little duller here and there)
const ROUGH = /* glsl */`
  roughnessFactor = mix(roughnessFactor, clamp(max(roughnessFactor, 0.88) + (plM - 0.5) * 0.1, 0.0, 1.0), plWall);`;

// (the surface's slope: waves of 0.43 m and 8 mm; the trowel's strokes half a millimetre proud across their 6 cm; the
// sand a sixth of a millimetre over its centimetre - each its height times its rate - and the picture's relief on it)
const NORMAL = /* glsl */`
  {
    vec2 plG = plN(plQ * 2.3 + 1.3).yz * (2.3 * 0.008);
    vec2 plGs = plSt.yz * vec2(4.0, 18.0);
    plG += (plGs.x * plSd + plGs.y * plSn) * (0.0005 * plStK);
    plG += plSa.yz * (90.0 * 0.00015 * plSaK);
    plG = plG * plWall + plRg;
    vec3 plD = -(plG.x * vec3(plT2.x, 0.0, plT2.y) + vec3(0.0, plG.y, 0.0));
    normal = normalize(normal + (viewMatrix * vec4(plD, 0.0)).xyz);
  }`;

export function plaster(mat, { trowel = 1 } = {}) {
  if (!mat || mat.userData.plaster || !mat.isMeshStandardMaterial || !mat.userData.openings) return mat;
  mat.userData.plaster = true;
  const prev = mat.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
  const keyBase = own ? own() : String(prev ?? '');
  const tr = trowel ? 1 : 0;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    if (!sh.fragmentShader.includes('#include <normal_fragment_maps>') || !sh.fragmentShader.includes('#include <map_fragment>')) return;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlW;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
  { vec4 plw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
    plw = instanceMatrix * plw;
#endif
    vPlW = mat3(modelMatrix) * plw.xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nconst float plTrowel = ${tr}.0;\n${GLSL}`)
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + ROUGH)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NORMAL);
  };
  mat.customProgramCacheKey = () => keyBase + '-plaster' + tr;
  mat.needsUpdate = true;
  return mat;
}

export const PLASTER_GLSL = { GLSL, PARS, MAP, ROUGH, NORMAL };
