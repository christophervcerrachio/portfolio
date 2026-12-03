// What comes into the walk after it has begun - a village, a bridge, a landmark, a city's skyline, a tile of its houses
// or of its yards, a street's furniture - is not drawn the moment its file is read. It comes in here, in turn, the
// nearest to the walker first:
//   1. its shaders made in the background (the browser's parallel compiling): the page goes on drawing meanwhile;
//   2. its pictures sent to the graphics card a few a frame;
//   3. its triangles let through within a frame's budget;
//   4. and then it rises out of the ground into its place.
// Before, each piece was drawn the frame it was read, and that frame waited for all of it: the card building its
// programs (on a first visit a city's first frame took 0.9 s), its pictures and its triangles all going up at once -
// the hitches of the walk's first minute.
// Nothing comes in before the walk is shown (openArrivals): what is read under the loading picture waits, and rises
// with the rest when the picture lifts, in a wave out from the walker - the nearest first.
//
// The programs are made for the picture they will be drawn into. three.js makes a different program for a material
// drawn into a picture of its own (the scene's: no tone mapping, linear colour) than for one drawn straight to the
// screen, and a different one again in the reversed depth: a program made for the screen is not the one the scene
// draws with, and the scene's own was then made at its first frame, in that frame. So every program here is made with
// the scene's picture bound (compileView) or the sun's (compileShadow).
import * as THREE from 'three';
import { depthMode } from '../depthmode.js';
import { open as pictureOpen, kept as pictureKept, wants as pictureWants, hold as pictureHold, sent as pictureSent }
  from '../pictures.js';

const A = {
  renderer: null, scene: null, cam: () => null, target: () => null, shadow: null,
  open: false, still: false,
  queue: [], rising: [],
  shown: [],                       // (what has come in: each piece's objects, for the leaving - departAll)
  leaving: false,
  sent: new Set(),                 // (pictures already on the card: their source's uuid)
  shadowMade: new Set(),           // (depth programs made: the depth material's uuid and the kind of object)
  // (a frame's share at sixty frames a second - less of it a frame on a faster screen, more on a slower, so the same
  // comes in each second whatever the screen: programs begun; pictures sent - for so many ms of the frame, and so
  // many bytes; triangles let through, in bytes: they go to the card as the next frame draws them. The bytes are an
  // allowance that fills frame by frame and is drawn on: a picture or a model larger than a frame's share still goes,
  // whole, and the frames after it send nothing until its bytes are paid for - so a large one is followed by frames
  // with time to spare, not by another)
  budget: { ms: 3, tex: 12e6, geo: 6e6, compiles: 3, perSec: 6 },
  // (21 Nov 2026, since the load radius was capped: pieces now cross into reach continuously while the walker
  //  moves, so what is let in is metered per second as well as per frame. `perSec` is programs begun a second while
  //  the walk runs: this engine costs about 50 ms of the card's own work per program, so three a frame - what the
  //  frame rule alone allowed - is a stutter with extra steps, whatever the frame's time budget says.)
  compileAllow: 0,
  last: 0, texAllow: 0, geoAllow: 0,
  // the opening wave: what waits for the walk to be shown rises from the walker outward at this speed (m/s), the last
  // of it at most this long after the first (s)
  wave: { speed: 1400, most: 3.2 },
  far: 4500,                       // (m: past this a thing grows up from its foot rather than rising through the ground)
  // (m: nothing came in farther from the walker than this - a city, a bridge, a landmark waited, unmade and unshown,
  // until he came within it. Since v0.0.92 everything comes in under the loading picture, wherever it stands - the
  // whole world in before the walk is shown, so that from high up every house is there: no reach)
  reach: Infinity,
  pos: null,
  sorted: 0,
  // (pieces still being made, each to come in once it is - a tile of the fronts' relief, built over frames: counted as
  // waiting, so what waits for everything to be in waits for them too - facaderelief.js, makingArrival)
  making: 0,
  // (of those, the ones whose maker counts them itself, and when they are near - the fronts' relief: facaderelief.js
  // pendingNear - and arrivalsNear leaves them to it)
  makingOwn: 0,
};

/** As the walk begins. scene: what everything is drawn in (the lights, the fog); camera, target and shadow: functions
 *  giving the view's camera, the picture the scene is drawn into and the sun's near picture (a SunShadow: its depth
 *  programs), each once it exists; still: a still or a test - nothing rises. */
export function setupArrivals({ renderer, scene, camera, target, shadow = () => null, still = false, budget = null, reach = null }) {
  Object.assign(A, { renderer, scene, cam: camera, target, shadow, still });
  if (budget) Object.assign(A.budget, budget);
  // (metres: how far from the walker a thing may be to come in at all - beyond it a piece stays unmade until he
  //  approaches, and then rises through the ground as it does after any travel. null leaves the module's own, which is
  //  the whole world in. The queue, arrivalsWaiting and arrivalsNear already ignore what is out of reach, so nothing
  //  waits for a piece deliberately left out.)
  if (reach != null && Number.isFinite(reach)) A.reach = reach;
}

/** Under the loading picture (v0.0.92: the whole world comes in there): a frame's share many times the walk's own,
 *  and nothing rises - no one sees it - each thing shown in its place once it is on the card. Off as the picture lifts:
 *  walk.js. */
// (v0.0.110: no one sees these frames - a picture goes up whole, not in strips over frames, and a frame may spend a
// quarter of a second sending: the walk's surroundings' 63 pieces had taken 3 s at 40 ms a frame)
const BULK = { ms: 250, tex: 2e9, geo: 2e9, compiles: 200 };
let walkBudget = null;
export const inBulk = () => !!A.bulk;
export function bulkArrivals(on) {
  if (on && !walkBudget) { walkBudget = { ...A.budget }; Object.assign(A.budget, BULK); A.bulk = true; }
  else if (!on && walkBudget) { Object.assign(A.budget, walkBudget); walkBudget = null; A.bulk = false; }
}

/** The walk is shown: what has waited comes in now, rising in a wave out from `pos` (the walker). */
export function openArrivals(pos) {
  if (A.open) return;
  A.open = true;
  for (const a of A.queue) {
    const d = Math.hypot(a.x - pos.x, a.z - pos.z);
    if (d > (a.reach ?? A.reach)) continue;            // (beyond the walker's reach: it rises when he comes to it)
    a.delay = Math.max(a.delay, Math.min(A.wave.most, d / A.wave.speed));
  }
}
export const arrivalsOpen = () => A.open;

/** Once the walk is shown (v0.0.103: the picture lifts as soon as the walker's own surroundings are in; the cities, their
 *  landmarks and the far land come in behind): nothing rises - a piece is put in its place, whole, as it comes. One
 *  that would be seen coming - in view and nearer than QUIET.near - waits until the view has turned from it, QUIET.most
 *  at the longest; one farther off is put in at once, small in the haze. The frame's share is the walk's own: no
 *  frame held up. */
const QUIET = { near: 2000, most: 6000, half: 0.95 };   // (m; ms; radians either side of the view's middle - its corners and some)
export function quietArrivals(on) { A.quiet = !!on; }
const camAt = new THREE.Vector3(), fwd = new THREE.Vector3(), toward = new THREE.Vector3();
function seenComing(a, now) {
  const cam = A.cam?.();
  if (!cam) return false;
  if (!a.sph) {
    const b = new THREE.Box3();
    for (const o of a.list) { o.updateMatrixWorld(true); b.expandByObject(o); }
    a.sph = b.isEmpty() ? null : b.getBoundingSphere(new THREE.Sphere());
  }
  if (!a.sph) return false;
  if (now - (a.quietSince ??= now) > QUIET.most) return false;
  cam.getWorldPosition(camAt); cam.getWorldDirection(fwd);
  toward.copy(a.sph.center).sub(camAt);
  const d = toward.length(), r = a.sph.radius;
  if (d - r > QUIET.near) return false;
  if (d <= r) return true;
  const off = Math.acos(Math.min(1, Math.max(-1, toward.dot(fwd) / d))) - Math.asin(Math.min(1, r / d));
  return off < QUIET.half;
}

/** The view's programs for `obj` made in the background, as the scene will draw it: a promise, resolved when the
 *  card has them. o: { camera, scene } to make them as another scene draws them (the sky's, the far land's);
 *  target: the picture they are drawn into, where it is not the scene's own (the sky's panorama). */
export function compileView(obj, o = {}) {
  const r = A.renderer, rt = o.target ?? A.target?.(), cam = o.camera ?? A.cam?.();
  if (!r || !rt || !cam || !r.compileAsync) return Promise.resolve();
  // (three makes a material's program once a compile, for the first thing it finds with it: a material on things of
  // other kinds as well - a single tree and a wood of them drawn as one (instanced), say - had their programs made only
  // as they were first drawn, the page waiting on the card's compiler. Each further kind in a compile of its own)
  const kinds = new Map(), more = [];
  obj.traverse((m) => {
    if (!(m.isMesh || m.isPoints || m.isLine || m.isSprite)) return;
    const k = kindOf(m);
    for (const mat of [].concat(m.material ?? [])) {
      const ks = kinds.get(mat);
      if (!ks) kinds.set(mat, new Set([k]));
      else if (!ks.has(k)) { ks.add(k); more.push(m); }
    }
  });
  const prev = r.getRenderTarget();
  r.setRenderTarget(rt);
  const ps = [];
  try {
    ps.push(r.compileAsync(obj, cam, o.scene ?? A.scene));
    for (const m of more) ps.push(r.compileAsync(m, cam, o.scene ?? A.scene));
  } catch (e) { console.warn('compile', e); } finally { r.setRenderTarget(prev); }
  return Promise.all(ps.map((p) => p.catch(() => {})));
}

// (what of a thing, besides its material, three makes a program for: drawn as one or as many (instanced, with or
// without colours of their own), skinned, batched, its morphs and the attributes it has - the last kept per geometry)
const ATTRS = new WeakMap();
function kindOf(o) {
  const g = o.geometry;
  let at = g ? ATTRS.get(g) : '';
  if (g && at === undefined) {
    at = Object.keys(g.morphAttributes ?? {}).join(',') + '|' + Object.entries(g.attributes).map(([n, a]) => n + a.itemSize).sort().join(',');
    ATTRS.set(g, at);
  }
  return (o.isInstancedMesh ? 'i' + (o.instanceColor ? 'c' : '') + (o.morphTexture ? 'm' : '') : '') + (o.isSkinnedMesh ? 's' : '')
    + (o.isBatchedMesh ? 'b' : '') + '|' + at;
}

// (a stand-in of three corners for a mesh: the same attributes, the same material, the same kind of object - what a
// program is made from - and none of its triangles)
function standIn(o, material) {
  const g = new THREE.BufferGeometry();
  for (const [n, at] of Object.entries(o.geometry.attributes)) {
    const a = new Float32Array(at.itemSize * 3), get = [at.getX, at.getY, at.getZ, at.getW];
    for (let v = 0; v < Math.min(3, at.count); v++) for (let c = 0; c < at.itemSize; c++) a[v * at.itemSize + c] = get[c].call(at, v);
    g.setAttribute(n, new THREE.BufferAttribute(a, at.itemSize));
  }
  const c = o.isInstancedMesh ? new THREE.InstancedMesh(g, material, 1) : new THREE.Mesh(g, material);
  if (o.isInstancedMesh && o.instanceColor) c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  c.frustumCulled = false; c.matrixAutoUpdate = false;
  return c;
}

/** The sun's depth programs for whatever of `obj` throws a shadow, made in the background with the sun's own picture
 *  bound and its ordinary depth: a promise. */
export function compileShadow(obj) {
  const r = A.renderer, S = A.shadow?.();
  if (!r || !S?.depthOf || !r.compileAsync) return Promise.resolve();
  const stands = [];
  obj.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const dm = S.depthOf(o);
    if (!dm) return;
    const k = dm.uuid + kindOf(o);
    if (A.shadowMade.has(k)) return;
    A.shadowMade.add(k);
    stands.push(standIn(o, dm));
  });
  if (!stands.length) return Promise.resolve();
  const prev = r.getRenderTarget();
  r.setRenderTarget(S.rt);
  depthMode(r, false);
  // (each stand-in in a compile of its own: a depth material is shared - the plain one by every solid thing - and three
  // makes a material's program once a compile, for the first thing it finds with it; the rest, a wood's trees drawn as
  // one among them, had theirs made as they first threw a shadow, the page waiting on the card's compiler)
  const ps = [];
  try { for (const c of stands) ps.push(r.compileAsync(c, S.cam, c)); } catch (e) { console.warn('compile', e); } finally { depthMode(r, true); r.setRenderTarget(prev); }
  return Promise.all(ps.map((p) => p.catch(() => {}))).then(() => stands.forEach((c) => c.geometry?.dispose?.()));
}

// ---- the pictures: each sent to the card once, a few a frame
const TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'specularMap'];
function texturesOf(list) {
  const out = new Set();
  const look = (m) => {
    if (!m) return;
    for (const k of TEXKEYS) if (m[k]?.isTexture) out.add(m[k]);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) out.add(u.value);
    for (const t of m.userData?.pictures ?? []) if (t?.isTexture) out.add(t);
  };
  for (const o of list) o.traverse((c) => { if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(look); });
  return [...out];
}
// (a material's shader may take pictures that are not among its own maps - the rooms behind a house front's windows:
// interiors.js lists them in the material's userData.pictures, and they come in with it)

const keyOf = (t) => t.source?.uuid ?? t.uuid;
function pictureReady(t) {
  const im = t.image;
  if (!im) return false;
  // (a picture whose decoded copy may have been let go once the card had it - pictures.js: ready once it is decoded
  // again, or when the card has it already as this texture wants it)
  if (pictureKept(t)) return pictureOpen(t);
  if (im.data) return true;
  if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) return im.complete && im.naturalWidth > 0;
  return (im.width ?? 0) > 0;
}
const pictureBytes = (t) => { const im = t.image; return im ? (im.width || 0) * (im.height || 0) * 4 * (t.generateMipmaps === false ? 1 : 1.33) : 0; };
// (already on the card: a picture something in view uses was sent when that was first drawn)
function onCard(t) {
  const p = A.renderer.properties?.get?.(t);
  return !!p && p.__webglTexture !== undefined && p.__version === t.version;
}

// A large picture goes up a strip at a time. Sent whole, a 2048 px picture holds the page 5 ms and one of 4096 px over
// 20 (measured in Chrome, 12 Nov 2026) - a dropped frame or three each on a fast screen, and the walk takes in some
// sixty such pictures in its first minute. So the card is first asked for the picture's room, with no pixels; its rows
// follow, a few MB at a time within the frame's share (three's copyTextureToTexture, given a strip of the picture's
// own rows), and its smaller copies are made with the last of them. Only a bitmap that goes up as it is - not turned
// over, its alpha not multiplied in - is sent so; any other picture goes whole.
const STRIP = 3.2e6;                 // (bytes of pixels to a strip)
const sBox = new THREE.Box2(), sAt = new THREE.Vector2(), sTo = new THREE.Vector2();
const upping = new Set();           // (pictures part of the way up: another thing that uses one waits for the rest of it)
function inStrips(t) {
  const im = t.image;
  return !A.bulk && typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap && t.version > 0 && !t.flipY && !t.premultiplyAlpha
    && !t.isCompressedTexture && !t.isDataTexture && !t.isCubeTexture && !(t.mipmaps?.length > 0)
    && im.width * im.height * 4 > STRIP * 1.5 && typeof A.renderer.copyTextureToTexture === 'function';
}
/** The next strip of `a`'s first picture (a.upY: the rows already there). Returns the bytes sent; a.upY undefined
 *  once the whole picture is up. */
function sendStrip(a, t) {
  const im = t.image, w = im.width, h = im.height, r = A.renderer;
  if (a.upY === undefined) {
    // (its room on the card, and nothing in it yet)
    t.source.dataReady = false;
    try { r.initTexture(t); } finally { t.source.dataReady = true; }
    a.upY = 0; upping.add(keyOf(t));
    pictureHold(t, true);              // (kept decoded until its last strip is up: pictures.js)
  }
  const y1 = Math.min(h, a.upY + Math.max(16, Math.floor(STRIP / (w * 4)))), last = y1 >= h, mips = t.generateMipmaps;
  if (!last) t.generateMipmaps = false;
  try { r.copyTextureToTexture(t, t, sBox.set(sAt.set(0, a.upY), sTo.set(w, y1)), sAt); } finally { t.generateMipmaps = mips; }
  const b = w * (y1 - a.upY) * 4 * (mips ? 1.33 : 1);
  a.upY = last ? undefined : y1;
  if (last) { upping.delete(keyOf(t)); pictureHold(t, false); pictureSent(t); }
  return b;
}

// ---- the triangles' weight
const counted = new WeakSet();
function bytesOf(list) {
  let b = 0;
  for (const root of list) root.traverse((m) => {
    const g = m.geometry;
    if (!g || counted.has(g)) return;
    counted.add(g);
    for (const a of Object.values(g.attributes)) b += a.array?.byteLength ?? a.data?.array?.byteLength ?? 0;
    if (g.index) b += g.index.array.byteLength;
    if (m.isInstancedMesh) b += m.instanceMatrix.array.byteLength;
  });
  return b;
}

// ---- the triangles sent up ahead (16 Nov 2026). A piece larger than a frame's share went to the card whole the first
// frame it was drawn: a tile of the fronts' relief is 100 to 150 MB of triangles, and its frame took 40 ms of the
// page's time and 50 of the card's - every 200 m of a flight over a city, and again as each of its cells came within
// reach (measured on an RTX 5090 over Moscow). Now such a piece's triangles go up before it is shown, a frame's share
// at a time, each mesh's by a stand-in: a mesh of the same kind, with the same material and the very same arrays but a
// geometry of its own that draws one triangle, put for a frame in a group of the scene's own - drawn with the program
// the mesh itself will be drawn with (made already: the piece's first step), it sends the arrays up and draws nothing
// that can be seen: its triangle has no size and stands far behind the camera. One it must draw: drawn with none, the
// arrays went up but the browser made them the card's own only when something was first drawn from them, and that
// frame still took 30 to 80 ms of the card's (v0.0.132, measured as each row of the relief's cells came within reach).
// Once all of it is on the card the piece is shown, whole, as before: a few frames later.
const UP = { group: null, now: [], done: new WeakSet() };
const _at = new THREE.Vector3(), _back = new THREE.Vector3();
/** Whether `a` will be drawn in the scene's own picture - where its stand-ins are drawn. */
function inScene(a) {
  for (let p = a.gate ? a.list[0]?.parent : a.parent; p; p = p.parent) if (p === A.scene) return true;
  return false;
}
/** The meshes of `a` whose arrays are not on the card yet, each with its bytes. */
function toSend(a) {
  const out = [], seen = new Set();
  for (const root of a.list) root.traverse((m) => {
    if (!m.isMesh || !m.geometry || m.isSkinnedMesh) return;
    // (a mesh whose material is not drawn draws no stand-in either: its arrays go up when it is first drawn, as before)
    if (Array.isArray(m.material) ? !m.material.some((x) => x?.visible) : !m.material?.visible) return;
    const g = m.geometry;
    let b = 0;
    if (!UP.done.has(g) && !seen.has(g)) {
      seen.add(g);
      for (const at of Object.values(g.attributes)) b += at.array?.byteLength ?? at.data?.array?.byteLength ?? 0;
      if (g.index) b += g.index.array?.byteLength ?? 0;
    }
    if (m.isInstancedMesh && !UP.done.has(m.instanceMatrix)) b += m.instanceMatrix.array?.byteLength ?? 0;
    if (b > 0) out.push([m, b]);
  });
  return out;
}
/** Mesh `m`'s stand-in, for a frame, for piece `a`. */
function upStandIn(a, m) {
  if (!UP.group) { UP.group = new THREE.Group(); UP.group.name = 'arrivals: sent up'; A.scene.add(UP.group); }
  const g = m.geometry, pg = new THREE.BufferGeometry();
  pg.index = g.index; pg.attributes = g.attributes; pg.morphAttributes = g.morphAttributes; pg.morphTargetsRelative = g.morphTargetsRelative;
  pg.groups = g.groups;
  pg.setDrawRange(0, 3);
  // (its bounds the mesh's own, or any: three.js sorts by them, and the arrays it would measure are let go as they go up)
  pg.boundingSphere = g.boundingSphere ?? new THREE.Sphere(); pg.boundingBox = g.boundingBox;
  const s = m.isInstancedMesh ? new THREE.InstancedMesh(pg, m.material, 0) : new THREE.Mesh(pg, m.material);
  if (m.isInstancedMesh) { s.instanceMatrix = m.instanceMatrix; s.instanceColor = m.instanceColor; s.count = Math.min(1, m.count); s.boundingSphere = m.boundingSphere ?? new THREE.Sphere(); }
  // (its triangle drawn with no size, 10 km behind the camera: clipped, whatever a shader does to its corners)
  s.matrix.makeScale(0, 0, 0);
  const cam = A.cam?.();
  if (cam) { cam.getWorldPosition(_at); cam.getWorldDirection(_back); s.matrix.setPosition(_at.addScaledVector(_back, -1e4)); }
  else s.matrix.setPosition(0, -1e6, 0);
  s.frustumCulled = false; s.matrixAutoUpdate = false; s.receiveShadow = m.receiveShadow; s.renderOrder = m.renderOrder;
  s.layers.set(0); s.userData.noCast = true;
  s.onAfterRender = () => { s.userData.drawn = true; };
  UP.group.add(s);
  UP.now.push({ a, m, s, n: 0 });
}
/** The stand-ins of the frame before taken out: those drawn - their arrays on the card - done; those not (no picture was
 *  drawn), drawn the next frame; `a`'s all taken out (it is no longer wanted). Its geometry is let go without its arrays:
 *  they are the mesh's own. Never the stand-in itself: an instanced one would take its mesh's instances with it. */
function standDown(a = null) {
  if (!UP.now.length) return;
  const keep = [];
  for (const u of UP.now) {
    if (u.s.userData.drawn) { UP.done.add(u.m.geometry); if (u.m.isInstancedMesh) UP.done.add(u.m.instanceMatrix); }
    // (not drawn yet, and still wanted: drawn the next frame - for a second at most, then left to go up when its mesh is
    // first drawn, as before)
    else if (u.a !== a && ++u.n < 60) { keep.push(u); continue; }
    u.s.removeFromParent();
    const pg = u.s.geometry;
    pg.index = null; pg.attributes = {}; pg.morphAttributes = {}; pg.groups = [];
    pg.dispose();
  }
  UP.now = keep;
}

/**
 * Bring `objs` (an object, or several that come in together: a bridge's deck and piers, a tile's meshes) into the walk.
 * opts:
 *   parent  the group they join when they come in (they are added to it then, not before)
 *   gate    they are in the scene already, hidden; their owner shows them once allowed (reveal.js)
 *   x, z    where they stand (else the middle of their bounds)
 *   rise    false: shown where they stand, at once (a closer copy taking a farther one's place); a function: asked
 *           when they are shown
 *   depth   how far below they start (m; else their own height and a little); dur: how long the rise takes (s)
 *   delay   s before the rise begins
 *   batch, wave   a name shared by the pieces of one thing (a city's skyline) and a speed (m/s): its pieces rise in a
 *           wave from the nearest, each the later the farther it is
 *   cancel  a function: true once they are no longer wanted at all (taken out before they came in)
 *   reach   m: they come in once the walker is within this of them (else A.reach)
 *   own     true: their maker counts them itself while they come (arrivalsNear leaves them out)
 * Returns a promise, resolved once they stand in their place.
 */
export function arrive(objs, opts = {}) {
  const list = (Array.isArray(objs) ? objs : [objs]).filter(Boolean);
  return new Promise((res) => {
    if (!list.length) { res(); return; }
    let { x, z } = opts;
    if (x === undefined || z === undefined) {
      const box = new THREE.Box3();
      for (const o of list) { o.updateMatrixWorld(true); box.expandByObject(o); }
      const c = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
      x = c.x; z = c.z;
    }
    A.queue.push({ list, parent: opts.parent ?? null, gate: !!opts.gate, x, z, rise: opts.rise ?? true, depth: opts.depth, dur: opts.dur,
      delay: opts.delay ?? 0, batch: opts.batch ?? null, wave: opts.wave ?? 2500, stage: 0, tex: null, bytes: -1, res, cancel: opts.cancel ?? null,
      reach: opts.reach, own: !!opts.own });
  });
}

/** How many are waiting to come in or still rising (tests: everything in once this is 0). */
export const arrivalsWaiting = () => A.queue.filter((a) => !beyond(a)).length + A.rising.length + A.making;
/** How far from the walker anything comes in (m): what lies farther waits for him to come within it (Infinity: all). */
export const arrivalsReach = () => A.reach;
/** How many of those stand within `r` metres of (x, z): what a place travelled to waits for. The whole world's queue
 *  (arrivalsWaiting) made every travel wait for tiles on the far side of the map - the world is 40 km across, a
 *  place's own arrivals are a few hundred metres off (the performance research of 19 Nov 2026, item 3). A piece being
 *  made counts as near: the queue is worked nearest first, so what is being made is what the walker stands by. */
export function arrivalsNear(x, z, r = 1500) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return arrivalsWaiting();
  const d2 = (px, pz) => { const dx = px - x, dz = pz - z; return dx * dx + dz * dz <= r * r; };
  // (a piece whose maker counts it itself - arrive's `own`, makingArrival's - is the maker's to count: the fronts'
  //  relief says which of its tiles are near enough to wait for, those drawn from where the walker stands - 22 Nov 2026)
  let n = A.making - A.makingOwn;
  for (const a of A.queue) if (!a.own && !beyond(a) && d2(a.x, a.z)) n++;
  for (const rec of A.rising) { const a = rec.a; if (a?.own) continue; if (!a || d2(a.x, a.z)) n++; }   // (a thing going down has no `a`: it leaves, it does not arrive)
  return n;
}
/** One more piece being made, to come in (arrive) once it is: returns the function that says it is made (or no longer
 *  wanted) - until then it counts as waiting. */
export function makingArrival({ own = false } = {}) {
  A.making++; if (own) A.makingOwn++;
  let open = true;
  return () => { if (open) { open = false; A.making--; if (own) A.makingOwn--; } };
}
/** Whether `a` waits for the walker to come within its reach (arrive's `reach`, else A.reach). */
const beyond = (a) => !!A.pos && a.stage === 0 && Math.hypot(a.x - A.pos.x, a.z - A.pos.z) > (a.reach ?? A.reach);

/** For tests: how many wait at each step (to be begun, shaders being made, pictures, triangles), how many are rising,
 *  and what the first few held at their pictures are waiting for. */
export function arrivalsState() {
  const steps = [0, 0, 0, 0];
  for (const a of A.queue) steps[Math.min(3, a.stage)]++;
  const held = A.queue.filter((a) => a.stage === 2 && a.tex?.length).slice(0, 4).map((a) => {
    const t = a.tex[0], im = t.image;
    return { of: a.list[0]?.name || a.list[0]?.type, picture: t.name || t.uuid.slice(0, 8),
      image: im ? `${im.constructor?.name} ${im.width ?? '?'}x${im.height ?? '?'}${im.src ? ' ' + String(im.src).slice(-70) : ''}${im.complete === false ? ' (coming)' : ''}` : 'none yet' };
  });
  return { open: A.open, waiting: A.queue.length, rising: A.rising.length, making: A.making, steps, held };
}

/** What the last frame's turn let in, for the walk's own record of its heavy frames (walk.js `heavy`): ms spent here,
 *  programs begun, pictures sent (how many, bytes, ms), things shown and their triangles' bytes. */
export const lastPump = { ms: 0, began: 0, tex: 0, texBytes: 0, texMs: 0, shown: 0, geo: 0, big: '' };

/** Once a frame, before the scene's places are worked out: the waiting let in by turns, the rising raised. */
export function pumpArrivals(pos, now = performance.now()) {
  raise(now);
  standDown();
  lastPump.ms = lastPump.began = lastPump.tex = lastPump.texBytes = lastPump.texMs = lastPump.shown = lastPump.geo = 0; lastPump.big = '';
  // (the frame's share by the clock: a frame of a 144 a second screen takes 0.4 of a sixtieth's, one of 30 a second 2)
  const dt = A.last ? now - A.last : 16.7;
  // (the frame's share by the clock: a frame of a 144 a second screen takes 0.4 of a sixtieth's. It used to grow on a
  //  slow frame, up to 2.5 - so a 40 ms frame was answered with two and a half frames' worth of loading, which is the
  //  stutter feeding itself. While the walk runs the share is now never more than one frame's, whatever the last frame
  //  took: a stream, not a catch-up. Only the loading picture's own bulk mode (bulkArrivals: a book's travel, walk.js
  //  carry, under its picture) may still take more than a frame's share.)
  const k = Math.min(A.bulk ? 2.5 : 1, Math.max(0.3, dt / 16.7));
  A.last = now;
  if (pos) A.pos = { x: pos.x, z: pos.z };
  if (!A.open || A.leaving || !A.queue.length || !A.renderer) return;
  // (nearest first; sorted again every few frames, or when the walker has moved on)
  // (what has come in and has since been taken out of the walk - a tile left behind - forgotten now and then)
  if (A.sorted % 600 === 599) A.shown = A.shown.filter((l) => l.some((o) => o.parent));
  if (++A.sorted % (A.bulk ? 60 : 8) === 1) A.queue.sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z));
  let geo = 0, tex = 0, began = 0;
  const t0 = performance.now(), B = A.budget;
  // (programs begun fill a bucket by the second and are drawn on one at a time - never a burst of them in one frame,
  //  and none at all in a frame that follows one that already ran long)
  A.compileAllow = Math.min(B.perSec * 0.5, A.compileAllow + dt * B.perSec / 1000);
  A.texAllow = Math.min(B.tex * 2, A.texAllow + B.tex * k); A.geoAllow = Math.min(B.geo * 2, A.geoAllow + B.geo * k);
  for (const a of A.queue) {
    if (a.cancel?.()) {
      // (no longer wanted, with a picture part of the way up: that picture sent again, whole, when it is next used)
      if (a.upY !== undefined && a.tex?.[0]) {
        upping.delete(keyOf(a.tex[0])); pictureHold(a.tex[0], false); a.tex[0].needsUpdate = true; a.upY = undefined;
      }
      if (a.sendUp) standDown(a);
      a.stage = 9; a.res(); continue;
    }
    if (a.stage === 0) {
      if (beyond(a)) continue;           // (not yet within the walker's reach)
      // (a program's making is begun here and goes on in the background, but the beginning is the page's own work -
      // each material's shader written out: no more begun once this frame's time is spent)
      const cap = A.bulk ? Math.max(1, Math.round(B.compiles * k)) : Math.min(1, Math.floor(A.compileAllow));
      if (cap < 1 || (!A.bulk && dt > 33) || began >= cap || (began > 0 && performance.now() - t0 > B.ms)) continue;
      // (the walk's programs a second are its own: what the loading picture's bulk begins, hundreds in a frame, is not
      //  taken from them. It had been, since v0.0.154 began a travel's place under its picture in bulk: the allowance
      //  went hundreds below nothing and filled again at six a second, and for minutes after the picture lifted nothing
      //  came in at all - at Kazan ten tiles of the fronts' mouldings, built after the lift, stood waiting, 22 Nov 2026)
      began++; if (!A.bulk) A.compileAllow -= 1; a.stage = 1;
      Promise.all(a.list.flatMap((o) => [compileView(o), compileShadow(o)])).then(() => { a.stage = 2; }, () => { a.stage = 2; });
      continue;
    }
    if (a.stage === 2) {
      // (a picture whose decoded copy is let go once the card has it - pictures.js - is looked at texture by texture,
      // whatever went up of it before: each texture that would send it up when first drawn - new to the card, or with
      // settings the card has no copy for - sends it up here, decoded again first should it have been let go)
      if (!a.tex) {
        a.tex = texturesOf(a.list).filter((t) => (pictureKept(t) ? pictureWants(t) : !A.sent.has(keyOf(t))));
        // (those let go, decoded again all together, not one by one as the gate comes to each)
        for (const t of a.tex) if (pictureKept(t)) pictureOpen(t);
      }
      while (a.tex.length) {
        const t = a.tex[0];
        // (its file still coming: wait for it, ten seconds at most - by the clock, not by frames: at a few frames a
        // second six hundred frames were minutes; a picture being decoded again - its file came long since - thirty)
        if (!pictureReady(t)) {
          if (now - (a.waitPic ??= now) < (pictureKept(t) ? 30000 : 10000)) break;
          a.tex.shift(); continue;
        }
        // (a picture part of the way up, this piece's own: its strips go on)
        const done = pictureKept(t) ? !pictureWants(t) : A.sent.has(keyOf(t));
        if (a.upY === undefined && done) { a.tex.shift(); continue; }
        if (a.upY === undefined && upping.has(keyOf(t))) break;         // (another's, part of the way up: wait for it)
        if (a.upY === undefined && onCard(t)) { A.sent.add(keyOf(t)); a.tex.shift(); continue; }
        if (A.texAllow <= 0 || (tex > 0 && performance.now() - t0 > B.ms)) break;
        const u0 = performance.now();
        let b = 0, whole = true;
        try {
          // (a picture part of the way up goes on a strip at a time whatever the mode: a book's travel turns the bulk on
          // (walk.js carry), and a picture then half up had been sent whole - which sends nothing, the card having its
          // room already - its lower rows never sent and its place among the pictures part of the way up never given
          // back, so every other piece that uses it waited for it for good: St Peter and Paul's granite after a travel
          // to the palace, never come in, 2 Dec 2026)
          if (a.upY !== undefined || inStrips(t)) { b = sendStrip(a, t); whole = a.upY === undefined; }
          else { b = pictureBytes(t); A.renderer.initTexture(t); }
        } catch {
          if (a.upY !== undefined) pictureHold(t, false);
          a.upY = undefined; upping.delete(keyOf(t)); whole = true; /* (drawn as it can be, then) */
        }
        const du = performance.now() - u0;
        tex += b; A.texAllow -= b;
        lastPump.texMs += du;
        if (du > 8) lastPump.big += `${t.image?.width}x${t.image?.height} ${t.image?.constructor?.name ?? ''} ${du.toFixed(0)}ms; `;
        if (!whole) continue;              // (its next strip, if this frame has the time and the share for it)
        A.sent.add(keyOf(t)); a.tex.shift();
        lastPump.tex++;
      }
      if (a.tex.length) continue;
      a.stage = 3;
    }
    if (a.stage === 3) {
      if (A.quiet && !A.bulk && !A.still && seenComing(a, now)) continue;
      if (a.bytes < 0) a.bytes = bytesOf(a.list);
      // (larger than a frame's share and drawn in the scene's picture: its triangles sent up first, a share a frame, and
      // the piece shown once the last of them is on the card)
      if (a.sendUp === undefined) a.sendUp = !A.bulk && a.bytes > B.geo * 1.5 && inScene(a) ? toSend(a) : null;
      if (a.sendUp) {
        if (a.sendUp.length) {
          if (A.geoAllow <= 0 || (geo > 0 && performance.now() - t0 > B.ms * 2)) continue;
          let sent = 0;
          while (a.sendUp.length && (sent === 0 || sent + a.sendUp[0][1] <= A.geoAllow)) { const [m, b] = a.sendUp.shift(); upStandIn(a, m); sent += b; }
          geo += sent; A.geoAllow -= sent;
          continue;
        }
        if (UP.now.some((u) => u.a === a)) continue;
        a.bytes = 0;
      }
      if (A.geoAllow <= 0 || (geo > 0 && performance.now() - t0 > B.ms * 2)) continue;
      geo += a.bytes; A.geoAllow -= a.bytes;
      show(a, pos, now);
      lastPump.shown++;
      if (a.bytes > 8e6) lastPump.big += `${a.list[0]?.name || a.list[0]?.type} ${(a.bytes / 1e6).toFixed(0)}MB; `;
    }
  }
  if (A.queue.some((a) => a.stage >= 4)) A.queue = A.queue.filter((a) => a.stage < 4);
  lastPump.ms = performance.now() - t0; lastPump.began = began; lastPump.texBytes = tex; lastPump.geo = geo;
}

const batches = new Map();
function show(a, pos, now) {
  a.stage = 4;
  A.shown.push(a.list);
  for (const o of a.list) {
    if (a.gate) delete o.userData.gate;
    else if (a.parent && o.parent !== a.parent) a.parent.add(o);
  }
  const rise = typeof a.rise === 'function' ? a.rise() : a.rise;
  if (!rise || A.still || A.bulk || A.quiet) { a.res(); return; }
  // (a piece of a larger thing: later the farther it is from where the thing's first piece rose - a skyline rising
  // in a wave across the city, not all at once)
  if (a.batch) {
    const d = Math.hypot(a.x - pos.x, a.z - pos.z);
    let b = batches.get(a.batch);
    if (!b || now - b.t0 > 8000) batches.set(a.batch, (b = { t0: now, d0: d }));
    a.delay = Math.max(a.delay, Math.min(4, Math.max(0, (d - b.d0) / a.wave - (now - b.t0) / 1000)));
  }
  startRise(a, pos, now);
}

// ---- the rise
const box = new THREE.Box3(), mid = new THREE.Vector3();
const ease = (t) => 1 - Math.pow(1 - t, 3.2);          // (quick out of the ground, slowing into its place)
function startRise(a, pos, now) {
  box.makeEmpty();
  for (const o of a.list) { o.updateMatrixWorld(true); box.expandByObject(o); }
  if (box.isEmpty()) { a.res(); return; }
  const h = Math.max(0.3, box.max.y - box.min.y);
  box.getCenter(mid);
  const far = Math.hypot(mid.x - pos.x, mid.z - pos.z) > A.far;
  const rec = {
    a, t0: now + a.delay * 1000,
    dur: 1000 * (a.dur ?? Math.min(2.6, 0.85 + 0.21 * Math.sqrt(h))),
    depth: a.depth ?? Math.min(h + 0.6, 140), far, base: box.min.y,
    items: a.list.map((o) => ({ o, auto: o.matrixAutoUpdate, y: o.position.y, sy: o.scale.y, m: o.matrixAutoUpdate ? null : o.matrix.clone() })),
  };
  place(rec, 0);
  A.rising.push(rec);
}
// (each of its objects lowered by the same amount - or, far off, drawn up from its foot - in its parent's terms: the
// groups things stand in are at the world's origin)
function place(rec, e) {
  for (const it of rec.items) {
    const o = it.o;
    if (rec.far) {
      const k = Math.max(1e-3, e);
      if (it.auto) { o.scale.y = it.sy * k; o.position.y = rec.base + (it.y - rec.base) * k; }
      else { const E = o.matrix.copy(it.m).elements; E[1] *= k; E[5] *= k; E[9] *= k; E[13] = rec.base + (E[13] - rec.base) * k; o.matrixWorldNeedsUpdate = true; }
    } else {
      const off = -rec.depth * (1 - e);
      if (it.auto) o.position.y = it.y + off;
      else { o.matrix.copy(it.m); o.matrix.elements[13] += off; o.matrixWorldNeedsUpdate = true; }
    }
  }
}
function settle(rec) {
  for (const it of rec.items) {
    if (it.auto) { it.o.position.y = it.y; it.o.scale.y = it.sy; }
    else { it.o.matrix.copy(it.m); it.o.matrixWorldNeedsUpdate = true; }
  }
}
function raise(now) {
  if (!A.rising.length) return;
  let done = false;
  for (const rec of A.rising) {
    if (rec.down) {
      // (going back into the ground: slow out of its place, quicker as it goes; kept down once there)
      const t = Math.min(1, Math.max(0, (now - rec.t0) / rec.dur));
      place(rec, 1 - t * t * t);
      if (t >= 1) { for (const it of rec.items) it.o.visible = false; rec.done = true; done = true; rec.res(); }
      continue;
    }
    // (taken out of the walk while rising - a tile left behind: put back as it was, and done)
    const gone = !rec.items.some((it) => it.o.parent);
    const t = (now - rec.t0) / rec.dur;
    if (gone || t >= 1) { settle(rec); rec.done = true; done = true; rec.a.res(); continue; }
    place(rec, t <= 0 ? 0 : ease(t));
  }
  if (done) A.rising = A.rising.filter((r) => !r.done);
}

/** Everything still rising put in its place at once (a jump in the walk's time: a still, a test). */
export function settleAll() {
  for (const rec of A.rising) { if (rec.down) rec.res(); else { settle(rec); rec.a.res(); } }
  A.rising.length = 0;
}

/** The walk is leaving - its look changed in the menu, the page about to load again in the new one: nothing more comes
 *  in, and everything that has come in goes back into the ground, in a wave out from `pos` (the walker), the nearest
 *  first, as it rose (sinking things rather than dropping the picture: the change of look reads as the walk's own, and
 *  the page that loads next brings it all up again, in the new look). A promise, resolved once all of it is down. */
export function departAll(pos, { speed = 2600, most = 0.7 } = {}) {
  A.leaving = true;
  const now = performance.now();
  settleAll();
  const all = [];
  for (const list of A.shown) {
    const live = list.filter((o) => o.parent && o.visible !== false);
    if (!live.length) continue;
    box.makeEmpty();
    for (const o of live) { o.updateMatrixWorld(true); box.expandByObject(o); }
    if (box.isEmpty()) continue;
    const h = Math.max(0.3, box.max.y - box.min.y);
    box.getCenter(mid);
    const d = Math.hypot(mid.x - pos.x, mid.z - pos.z);
    all.push(new Promise((res) => {
      A.rising.push({
        down: true, res, t0: now + 1000 * Math.min(most, d / speed),
        dur: 1000 * Math.min(1.1, 0.5 + 0.12 * Math.sqrt(h)),
        depth: Math.min(h + 0.6, 140), far: d > A.far, base: box.min.y,
        items: live.map((o) => ({ o, auto: o.matrixAutoUpdate, y: o.position.y, sy: o.scale.y, m: o.matrixAutoUpdate ? null : o.matrix.clone() })),
      });
    }));
  }
  A.shown.length = 0;
  return Promise.all(all);
}
