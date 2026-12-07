// The houses' roofs, each its own paint (v0.0.193). The cities' roofs had been painted two or three ways by a hash of
// each house's number, over one picture of tin: from the air whole quarters read as one green or grey sheet. Now every
// house's roof carries its own paint in its vertices' colour - the green of verdigris, the red-brown of iron minium,
// the grey of plain iron, each in its shades and weathered its own way, no two neighbours alike (dev\world\site194:
// roofpaint.py, city_blender.py --roofpaint) - over one picture of painted sheet iron whose paint is grey: its seams,
// its grime and its wear are the picture's light. Its rust is the picture's own colour, never painted over.
//
//   roofPaint(mat)   the roof's material (the library's roof-iron): its vertex colours on, the paint laid over the
//                    picture's light over K - the mean light of the picture's paint (site194\roof\tile\roof-iron.json),
//                    so a roof's mean is its paint; chained onto the material's own onBeforeCompile.
//   paintWarm(geo)   a geometry the walk makes the roof's programs from before the first tile (the library's own small
//                    triangles): the colours the tiles carry (four a vertex) given to it, so its program is theirs.
import * as THREE from 'three';

const K = 0.6164;

export function roofPaint(mat) {
  if (!mat || mat.userData.roofPaint || !mat.isMeshStandardMaterial) return mat;
  mat.userData.roofPaint = true;
  mat.vertexColors = true;
  const prev = mat.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
  const keyBase = own ? own() : String(prev ?? '');
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    if (!sh.fragmentShader.includes('#include <color_fragment>')) return;
    // (the picture's paint, grey, times the house's paint over K; its rust - a colour well away from grey - its own)
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
#if defined( USE_COLOR_ALPHA ) || defined( USE_COLOR )
  { vec3 rpT = diffuseColor.rgb;
    float rpMx = max(rpT.r, max(rpT.g, rpT.b)), rpMn = min(rpT.r, min(rpT.g, rpT.b));
    float rpRust = smoothstep(0.30, 0.55, (rpMx - rpMn) / max(rpMx, 1e-4));
    diffuseColor.rgb = mix(rpT * vColor.rgb * ${(1 / K).toFixed(4)}, rpT, rpRust); }
#endif`);
  };
  mat.customProgramCacheKey = () => keyBase + '-roofpaint';
  mat.needsUpdate = true;
  return mat;
}

export function paintWarm(geo) {
  if (!geo?.attributes?.position || geo.attributes.color) return geo;
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 4).fill(1), 4));
  return geo;
}
