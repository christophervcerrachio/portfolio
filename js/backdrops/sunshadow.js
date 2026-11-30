// The sun's shadows on the hilltop: where the birches stand between the sun and the meadow (their trunks, their boughs,
// every fluttering leaf), the grass, the flowers and the trees themselves are shaded. While the sun is out, a depth
// picture of the birches as the sun sees them is drawn each frame (the leaves move, so their dapple moves); everything
// on the hilltop reads it (SHADOW_GLSL). Under the cloud there is no sun to cast them, and nothing is drawn.
import * as THREE from 'three';
import { depthMode } from '../depthmode.js';

export const SHADOW_GLSL = /* glsl */`
uniform sampler2D uSunShadow; uniform mat4 uSunShadowM; uniform float uSunShadowOn; uniform float uSunShadowTexel;
uniform sampler2D uSunShadow2; uniform mat4 uSunShadowM2; uniform float uSunShadowOn2; uniform float uSunShadowTexel2;
uniform vec2 uSunShadowB;
// (where p falls in a picture: its uv, its depth, and 0..1 how far inside the picture's edge it is)
vec4 sunPic(mat4 M, vec3 p) {
  vec4 s = M * vec4(p, 1.0); vec3 c = s.xyz / s.w * 0.5 + 0.5;
  float e = min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y));
  return vec4(c, c.z >= 1.0 ? 0.0 : smoothstep(0.0, 0.04, e));
}
// the far picture: everything solid within a few hundred metres (the houses, the woods, the rocks), coarser
float farShade(vec3 p, float taps) {
  if (uSunShadowOn2 < 0.5) return 1.0;
  vec4 c = sunPic(uSunShadowM2, p);
  if (c.w <= 0.0) return 1.0;
  float z = c.z - uSunShadowB.y, r = uSunShadowTexel2 * 1.4;
  float lit = 0.25 * (step(z, texture2D(uSunShadow2, c.xy + vec2(-0.7, -0.3) * r).r) + step(z, texture2D(uSunShadow2, c.xy + vec2(0.7, 0.3) * r).r)
    + step(z, texture2D(uSunShadow2, c.xy + vec2(-0.3, 0.7) * r).r) + step(z, texture2D(uSunShadow2, c.xy + vec2(0.3, -0.7) * r).r));
  return mix(1.0, lit, c.w);
}
// 1 in the sun .. 0 in shadow, at world point p: the near picture (sharp, soft-edged under leaves) where it reaches,
// the far one beyond it, blended across the near one's edge
float treeShade(vec3 p) {
  if (uSunShadowOn < 0.5 && uSunShadowOn2 < 0.5) return 1.0;
  vec4 c = sunPic(uSunShadowM, p);
  float w = uSunShadowOn > 0.5 ? c.w : 0.0, nearLit = 1.0;
  if (w > 0.0) {
    float z = c.z - uSunShadowB.x, r = uSunShadowTexel * 2.8, lit = 0.0;      // (a sunfleck under leaves is soft-edged)
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.94, -0.34) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(0.94, 0.34) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.34, 0.94) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(0.34, -0.94) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.2, -0.1) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(0.62, -0.62) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.62, 0.62) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(0.1, 0.25) * r).r);
    nearLit = lit / 8.0;
    if (w >= 1.0) return nearLit;
  }
  return mix(farShade(p, 4.0), nearLit, w);
}
// (the same two pictures, read with a wide footprint that grows as the sun gets low: for a thing held in the hands,
//  whose whole surface is only a few texels of these pictures wide. The argument "low" is 0 with the sun high and 1 at
//  the horizon - the caller knows it; the other places this file's pictures are read from do not declare the sun's
//  direction, so this function may not either.
//  A shadow crossing a leaf then arrives as a ramp instead of a block: the picture's texel grid is stretched by
//  1/sin(elevation) where it lands on a near-flat page, so the near picture's 3.8 cm texels at a 10-degree sun are
//  ~22 cm steps across a 30 cm leaf, which is what reads as blocky shadow on the pages (his, 21 Nov))
float treeShadeWide(vec3 p, float low) {
  if (uSunShadowOn < 0.5 && uSunShadowOn2 < 0.5) return 1.0;
  vec4 c = sunPic(uSunShadowM, p);
  float w = uSunShadowOn > 0.5 ? c.w : 0.0, nearLit = 1.0;
  if (w > 0.0) {
    float z = c.z - uSunShadowB.x, r = uSunShadowTexel * (3.0 + 26.0 * low), lit = 0.0;
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.94, -0.34) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2( 0.94,  0.34) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.34,  0.94) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2( 0.34, -0.94) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2(-0.62,  0.62) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2( 0.62, -0.62) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2( 0.00,  0.70) * r).r);
    lit += step(z, texture2D(uSunShadow, c.xy + vec2( 0.00, -0.70) * r).r);
    nearLit = lit / 8.0;
    if (w >= 1.0) return nearLit;
  }
  vec4 d = sunPic(uSunShadowM2, p);
  if (d.w <= 0.0) return mix(1.0, nearLit, w);
  float z2 = d.z - uSunShadowB.y, r2 = uSunShadowTexel2 * (1.4 + 9.0 * low);
  float f = 0.25 * (step(z2, texture2D(uSunShadow2, d.xy + vec2(-0.9, -0.4) * r2).r) + step(z2, texture2D(uSunShadow2, d.xy + vec2( 0.9,  0.4) * r2).r)
    + step(z2, texture2D(uSunShadow2, d.xy + vec2(-0.4,  0.9) * r2).r) + step(z2, texture2D(uSunShadow2, d.xy + vec2( 0.4, -0.9) * r2).r));
  return mix(mix(1.0, f, d.w), nearLit, w);
}
// (the same, in four taps: for vertex shaders, run for every blade of grass)
float treeShade4(vec3 p) {
  if (uSunShadowOn < 0.5 && uSunShadowOn2 < 0.5) return 1.0;
  vec4 c = sunPic(uSunShadowM, p);
  float w = uSunShadowOn > 0.5 ? c.w : 0.0, nearLit = 1.0;
  if (w > 0.0) {
    float z = c.z - uSunShadowB.x, r = uSunShadowTexel * 2.2;
    nearLit = 0.25 * (step(z, texture2D(uSunShadow, c.xy + vec2(-0.7, -0.3) * r).r) + step(z, texture2D(uSunShadow, c.xy + vec2(0.7, 0.3) * r).r)
      + step(z, texture2D(uSunShadow, c.xy + vec2(-0.3, 0.7) * r).r) + step(z, texture2D(uSunShadow, c.xy + vec2(0.3, -0.7) * r).r));
    if (w >= 1.0) return nearLit;
  }
  return mix(farShade(p, 4.0), nearLit, w);
}`;

/** The uniforms (shared: every material on the hilltop takes them). */
export function shadowUniforms() {
  return { uSunShadow: { value: null }, uSunShadowM: { value: new THREE.Matrix4() }, uSunShadowOn: { value: 0 }, uSunShadowTexel: { value: 1 / 2048 },
    uSunShadow2: { value: null }, uSunShadowM2: { value: new THREE.Matrix4() }, uSunShadowOn2: { value: 0 }, uSunShadowTexel2: { value: 1 / 2048 },
    uSunShadowB: { value: new THREE.Vector2(0.0009, 0.0009) } };
}

/** A plain depth material for whatever has none of its own (a house, a rock, a boat): it only writes depth. */
const PLAIN_DEPTH = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
PLAIN_DEPTH.colorWrite = false;

/**
 * The shadow: an orthographic camera looking down the sun's rays, fitted round boxes, drawing a depth picture of the
 * casters. Two of them: the near one (slot '') sharp round the meadow in view, the far one (slot '2') coarser over a
 * few hundred metres, so the houses, the woods, the rocks and the boats all throw theirs on the land, the grass and
 * each other. U: the shared uniforms (shadowUniforms()).
 */
export class SunShadow {
  constructor(U, { size = 2048, slot = '', bias = 0.15 } = {}) {
    this.U = U; this.slot = slot; this.biasM = bias;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: false });
    this.rt.depthTexture = new THREE.DepthTexture(size, size);
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = THREE.NearestFilter;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    // (the casters of each picture on a layer of its own - the near picture's on 1, the far one's on 2 - and each
    // camera sees only its own: with one layer for both, whatever cast in the near picture alone (the cities' trees,
    // benches, lamps, railings, yards) was drawn into the far one as well, in its full material - 40 to 120 million
    // triangles a frame in the cities)
    this.layer = slot === '2' ? 2 : 1;
    this.cam.layers.set(this.layer);
    U['uSunShadow' + slot].value = this.rt.depthTexture;
    U['uSunShadowTexel' + slot].value = 1 / size;
    this.groups = [];
    this.casters = [];
  }

  /** Fit round boxes ([min, max] Vector3 pairs): what can shade the view. */
  fit(boxes) {
    const sun = this.U.uSunDir.value, c = new THREE.Vector3();
    for (const [a, b] of boxes) c.add(a).add(b);
    c.multiplyScalar(0.5 / boxes.length);
    // (stable: the sun's camera looks from a fixed point in the world, not from the boxes' middle, so the texel grid the
    // picture is snapped to (below) stays put in the world as the boxes move with the walker; and its span is kept the
    // same as the view turns (the largest yet, until the sun has moved), so its texels never change size. Each refit had
    // moved the grid a fraction of a texel and every shadow edge shimmered)
    if (!this._sun || this._sun.angleTo(sun) > 0.02) { this._sun = sun.clone(); this._sx = this._sy = 0; }
    this.anchor ??= new THREE.Vector3(Math.round(c.x / 1000) * 1000, 0, Math.round(c.z / 1000) * 1000);
    if (this.anchor.distanceTo(c) > 20000) this.anchor.set(Math.round(c.x / 1000) * 1000, 0, Math.round(c.z / 1000) * 1000);
    this.cam.position.copy(this.anchor).addScaledVector(sun, 400);
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.anchor);
    this.cam.updateMatrixWorld(true);
    const inv = this.cam.matrixWorldInverse, lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new THREE.Vector3();
    for (const [a, b] of boxes) for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z).applyMatrix4(inv);
      lo.min(v); hi.max(v);
    }
    // (texel-snapped, so the picture does not shimmer as it follows the walker)
    const size = this.rt.width;
    this._sx = Math.max(this._sx || 0, hi.x - lo.x); this._sy = Math.max(this._sy || 0, hi.y - lo.y);
    const sx = this._sx, sy = this._sy, tx = sx / size, ty = sy / size, mx = (lo.x + hi.x) / 2, my = (lo.y + hi.y) / 2;
    lo.x = Math.floor((mx - sx / 2) / tx) * tx; hi.x = lo.x + sx; lo.y = Math.floor((my - sy / 2) / ty) * ty; hi.y = lo.y + sy;
    Object.assign(this.cam, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: -hi.z - 30, far: -lo.z + 2 });
    this.cam.updateProjectionMatrix();
    this.U['uSunShadowM' + this.slot].value.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
    // (the depth bias, a fixed few centimetres whatever the picture's depth)
    const b = this.U.uSunShadowB.value, d = (this.cam.far - this.cam.near) * 0.5;
    if (this.slot === '2') b.y = this.biasM / d; else b.x = this.biasM / d;
  }

  /** The casters: everything solid in `group`, now and as it is added to (a model loaded later): each drawn with its
   *  own depth material (userData.depthMat, which moves with the wind) or a plain one. */
  add(group) { this.groups.push(group); this.casters = null; }

  /** The depth material `o` is drawn with into the sun's pictures, or null if it throws no shadow (made once, kept on it). */
  depthOf(o) {
    if (!o.isMesh || o.userData.noCast) return null;
    if (o.userData.depthMat) return o.userData.depthMat;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    // (only the solid: no water, no mist, no lights, no special shader without a depth form of its own)
    if (!mat || mat.transparent || mat.isShaderMaterial || mat.depthWrite === false) return null;
    return (o.userData.depthMat = mat.alphaTest > 0 && mat.map ? Object.assign(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: mat.map, alphaTest: mat.alphaTest }), { colorWrite: false }) : PLAIN_DEPTH);
  }

  _gather() {
    const out = [];
    for (const g of this.groups) g.traverse((o) => {
      // (noCastFar: into the near picture alone - small things; noCastNear: into the far one alone - trees too far
      // off to shade the ground round the walker, world/woods.js)
      if (!o.isMesh || o.userData.noCast || (this.layer === 2 && o.userData.noCastFar) || (this.layer === 1 && o.userData.noCastNear)) return;
      if (!this.depthOf(o)) return;
      o.layers.enable(this.layer);
      out.push(o);
    });
    return out;
  }

  /** The depth programs of `scene`'s meshes made now, before any of the real ones is drawn (walk.js gives a scene of
   *  small stand-ins, one for each material): each drawn once into this picture with the depth material its real mesh
   *  will cast with, and the picture cleared again. */
  warm(renderer, scene) {
    const groups = this.groups, casters = this.casters;
    this.groups = [scene];
    const cs = this._gather(), mats = cs.map((m) => m.material), prev = renderer.getRenderTarget();
    cs.forEach((m) => { m.material = m.userData.depthMat; });
    renderer.setRenderTarget(this.rt);
    depthMode(renderer, false);
    renderer.render(scene, this.cam);
    renderer.clear(true, true, false);
    depthMode(renderer, true);
    cs.forEach((m, i) => { m.material = mats[i]; });
    renderer.setRenderTarget(prev);
    this.groups = groups; this.casters = casters;
  }

  /** The land in parts (landparts.js): each picture then turns to depth, and draws, only the parts within its reach. */
  useParts(parts) { this.parts = parts; this.byPart = new Map(); }

  /** Whether `o` throws a shadow into this picture (as _gather takes it). */
  _casts(o) {
    return o.isMesh && !o.userData.noCast && !(this.layer === 2 && o.userData.noCastFar) && !(this.layer === 1 && o.userData.noCastNear) && !!this.depthOf(o);
  }
  /** The casters of the land's part `p` in this picture, gathered again whenever the part was measured again. */
  _castOf(p) {
    let e = this.byPart.get(p);
    if (e && e.gen === p.gen) return e.list;
    if (!e) {
      e = { gen: -1, list: [], mine: false };
      for (let a = p.node; a; a = a.parent) if (this.groups.includes(a)) { e.mine = true; break; }
      this.byPart.set(p, e);
    }
    e.list.length = 0;
    if (e.mine) p.node.traverse((o) => { if (this._casts(o)) { o.layers.enable(this.layer); e.list.push(o); } });
    if (e.list.length) p.layers |= 1 << this.layer;
    e.gen = p.gen;
    return e.list;
  }
  /** The depth picture drawn with the land's parts: those holding nothing on this picture's layer, or out of its reach,
   *  hidden while it is drawn; the casters of the rest turned to their depth materials and back. The same casters
   *  drawn, with the same materials, as by going through the whole land. */
  _renderParts(renderer, scene, on, key) {
    if (!on) { this.U[key].value = 0; return; }
    const P = this.parts, mask = this.cam.layers.mask, hid = this._hid ??= [], list = this._list ??= [];
    if (this.byPart.size > P.parts.length * 2 + 256) { const live = new Set(P.parts); for (const k of this.byPart.keys()) if (!live.has(k)) this.byPart.delete(k); }
    P.aim(this.cam);
    let total = 0;
    const shown = P.shownList;
    for (let i = 0, n = shown.length; i < n; i++) {
      const p = shown[i], o = p.node;
      const c = this._castOf(p);
      total += c.length;
      if ((p.layers & mask) !== 0 && P.seen(p)) { for (let i = 0; i < c.length; i++) list.push(c[i]); }
      else if (!p.always) { o.visible = false; hid.push(o); }
    }
    this.U[key].value = total ? 1 : 0;
    if (total) {
      const mats = this._mats ??= [], vis = this._vis ??= [];
      for (let i = 0; i < list.length; i++) { const m = list[i]; mats[i] = m.material; vis[i] = m.visible; m.material = m.userData.depthMat; }
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(this.rt);
      depthMode(renderer, false);
      renderer.clear(true, true, false);
      renderer.render(scene, this.cam);
      depthMode(renderer, true);
      for (let i = 0; i < list.length; i++) { const m = list[i]; m.material = mats[i]; m.visible = vis[i]; }
      mats.length = 0; vis.length = 0;
      renderer.setRenderTarget(prev);
    }
    list.length = 0;
    for (const o of hid) o.visible = true;
    hid.length = 0;
  }

  /** Draw the depth picture (if the sun is out at all), from `scene`. */
  render(renderer, scene, on) {
    const key = 'uSunShadowOn' + this.slot;
    if (this.parts) { this._renderParts(renderer, scene, on, key); return; }
    if (!this.casters || (this.frame = (this.frame ?? 0) + 1) % 30 === 0) this.casters = this._gather();
    this.U[key].value = on && this.casters.length ? 1 : 0;
    if (!this.U[key].value) return;
    const prev = renderer.getRenderTarget(), mats = this.casters.map((m) => m.material), vis = this.casters.map((m) => m.visible);
    this.casters.forEach((m) => { m.material = m.userData.depthMat; });
    renderer.setRenderTarget(this.rt);
    depthMode(renderer, false);                           // (the shadow pictures in the ordinary depth: depthmode.js)
    renderer.clear(true, true, false);
    renderer.render(scene, this.cam);
    depthMode(renderer, true);
    this.casters.forEach((m, i) => { m.material = mats[i]; m.visible = vis[i]; });
    renderer.setRenderTarget(prev);
  }
}

/** A lit material (MeshStandardMaterial and the like) made to take the sun's shadows: its sunlight is cut wherever
 *  the near or far picture says something stands between it and the sun. Chains any onBeforeCompile it already has.
 *  street: a thing of the cities' streets - what looks down on it is a pavement, not a meadow. The scene's light from
 *  below is the meadow's green (the hemisphere light's ground colour), right under a tree and wrong under a cornice:
 *  the head of every window's opening, the underside of every ledge and awning came out olive. With `street` the more
 *  a face looks down the more that light is drawn to a warm grey of its own brightness, and a little dimmed - the
 *  ledge's own shade; a wall, which looks at the horizon, is lit as it was. */
// (rain on what the sun lights - receiveSun below: how wet, drizzle.js wetAt; a small noise of its own for the runs
// down the walls)
const WET_OFF = { value: 0 };
const WET_GLSL = /* glsl */`
uniform float uWetS;
float wetHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wetNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y); }`;
// (stone, plaster, timber and iron darker wet: what faces the sky all over as soon as it is wet, holding a film that
// shines; a wall in ragged patches a metre or two across that spread and join the longer it rains, dark all over once
// soaked and darker in its patches, and hardly glossier - plaster, stone and timber drink the rain and go dull. A wall's
// rain had come down it in long, soft, even stripes, glossy - a wet wall read as a hanging cloth or wet paper, 25 Nov
// 2026. Under an eave, a sill or a cornice dry. Which way a face looks is read off its shape, never off its grain: a
// brick's or a stone's every little tilt read as facing the sky or under a ledge had wet it in a speckle of salt)
const WET_FRAG = /* glsl */`
  if (uWetS > 0.001) {
#ifdef FLAT_SHADED
    vec3 wNs = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
#else
    vec3 wNs = normalize(vNormal);
#ifdef DOUBLE_SIDED
    wNs *= gl_FrontFacing ? 1.0 : -1.0;
#endif
#endif
    vec3 nW = normalize(inverseTransformDirection(wNs, viewMatrix));
    float wUp = smoothstep(0.35, 0.85, nW.y), wUnder = smoothstep(-0.1, -0.45, nW.y);
    vec2 wTg = vec2(-nW.z, nW.x); float wTl = length(wTg); wTg = wTl > 1e-4 ? wTg / wTl : vec2(1.0, 0.0);
    vec2 wQ = vec2(dot(vShW.xz, wTg), vShW.y);
    vec2 wWarp = vec2(wetNoise(wQ * 0.31 + 1.7), wetNoise(wQ * 0.29 + 8.3)) * 1.6;
    float wP = wetNoise(wQ * 0.62 + wWarp) * 0.62 + wetNoise(wQ * 2.1 + wWarp * 1.7 + 4.4) * 0.38;
    float wWall = max(smoothstep(0.78 - 0.7 * uWetS, 0.92 - 0.45 * uWetS, wP), smoothstep(0.55, 1.0, uWetS) * 0.75);
    float wetK = uWetS * max(wUp, wWall) * (1.0 - wUnder);
    diffuseColor.rgb *= 1.0 - mix(0.3 + 0.12 * wP, 0.4, wUp) * wetK;
    roughnessFactor = mix(roughnessFactor, mix(roughnessFactor * 0.78, roughnessFactor * 0.3 + 0.06, wUp), wetK);
  }`;

export function receiveSun(mat, U, { street = false, wide = false, dry = false } = {}) {
  if (!mat || mat.userData.sunRecv || mat.isShaderMaterial) return mat;
  mat.userData.sunRecv = true;
  const prev = mat.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey.bind(mat) : null;
  const keyBase = own ? own() : String(prev ?? '');
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    for (const k of Object.keys(shadowUniforms())) sh.uniforms[k] = U[k];
    sh.uniforms.uSunDir = U.uSunDir;
    sh.uniforms.uWetS = U.uWet ?? WET_OFF;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 shw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
    shw = instanceMatrix * shw;
#endif
    vShW = (modelMatrix * shw).xyz; }`);
    // (wide: a thing held in the hands, whose whole surface is a few texels of these pictures wide - read the pictures
    //  with a footprint that grows as the sun gets low, so a shadow crosses it as a ramp rather than in blocks; dry: a
    //  thing the rain never wets - the book the walker holds, and the glove holding it)
    const shad = wide ? 'treeShadeWide(vShW + uSunDir * 0.15, 1.0 - clamp(abs(uSunDir.y) * 2.2, 0.0, 1.0))' : 'treeShade(vShW + uSunDir * 0.15)';
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vShW;\n#ifndef SUN_DIR_DECL\nuniform vec3 uSunDir;\n#endif\n${SHADOW_GLSL}\n${WET_GLSL}`)
      .replace('#include <lights_physical_fragment>', `${mat.transparent || dry ? '' : WET_FRAG}\n#include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { float shS = ${shad}; reflectedLight.directDiffuse *= shS; reflectedLight.directSpecular *= shS; }`);
    if (street) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_pars_begin>', `#include <lights_pars_begin>
#if ( NUM_HEMI_LIGHTS > 0 )
vec3 streetHemi( in HemisphereLight hemiLight, in vec3 normal ) {
  float d = dot( normal, hemiLight.direction ), down = 1.0 - smoothstep( -0.75, -0.05, d );
  vec3 street = dot( hemiLight.groundColor, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 1.05, 1.0, 0.93 );
  return mix( mix( hemiLight.groundColor, street, down ), hemiLight.skyColor, 0.5 * d + 0.5 ) * ( 1.0 - 0.2 * down );
}
#endif`).replace('#include <lights_fragment_begin>', `#if ( NUM_HEMI_LIGHTS > 0 )
#define getHemisphereLightIrradiance streetHemi
#endif
#include <lights_fragment_begin>
#undef getHemisphereLightIrradiance`);
  };
  // (a held thing's own program: wide and dry in its name, so it is never one made for the street's)
  mat.customProgramCacheKey = () => keyBase + (street ? '-sunrecv-street' : '-sunrecv') + (wide ? '-wide' : '') + (dry ? '-dry' : '');
  mat.needsUpdate = true;
  return mat;
}
