// The cities' yards made gardens, and the furniture of their yards and streets: each yard's gravel, lawn, clipped hedge
// and flower beds (assets/world/cities/<city>-tiles/g_<i>_<j>.glb, dev\world\cityground.py, built in Blender), and its
// fountain, benches, lamps, trees and the iron gate of its passage (between two houses a rail from wall to wall, in a
// garden's wall two piers; each leaf a model of its own, opened as far as the wall beside it allows), with oil lamps
// along the centre's main streets (<city>-props.json, each [x, y, z, yaw(, scale along, scale up | model)]; the models
// assets/world/props/prop-*.glb, Blender). And the streets' pavements (in the same tiles: granite slabs, kerbs and
// posts in the centres, boardwalks beyond, from 1817 on Petersburg's main streets), the shops on their ground floors,
// sentry boxes at the bridges, the yards' firewood, barrels and (in Moscow) wells.
// The furniture is drawn in tiles of TILE m, only those within NEAR m of the camera: tens of thousands of benches and
// lamps, never all at once. Every tile is made under the loading picture (v0.0.92), and the yards' and pavements'
// tiles all read then: nothing of the cities is made or read once the walk is shown.
import * as THREE from 'three';
import { firstSight } from './firstsight.js';
import { gltfLoader } from '../gltf.js';
import { timed } from '../loadreport.js';
import { tileStream } from './citytiles.js';
import { arrive, inBulk } from './arrive.js';
import { breathe } from './reveal.js';
import { packProps } from './props-pack.js';
import { DefaultLoadingManager as LM } from 'three';
import { receiveSun } from '../backdrops/sunshadow.js';
import { placeCopies } from '../backdrops/models.js';
import { parallax } from './parallax.js';
import { drapeArrays, describe, readLayer, writeLayer } from './drape.js';

const DIR = 'assets/world/cities/', PDIR = 'assets/world/props/';
const TILE = 160, NEAR = 600, TREE_NEAR = 700, FOOT_NEAR = 900, YARD_NEAR = 1400;
const KINDS = { fountain: 'prop-fountain', bench: 'prop-bench', lamp: 'prop-lamp', gate: 'prop-gate', 'gate-top': 'prop-gate-top', 'gate-side': 'prop-gate-side', 'gate-leaf': 'prop-gate-leaf', bollard: 'prop-bollard',
  sentry: 'prop-sentry', firewood: 'prop-firewood', barrel: 'prop-barrel', well: 'prop-well',
  stall: 'prop-stall', 'shop-bakery': 'prop-shop-bakery', 'shop-boots': 'prop-shop-boots', 'shop-grocer': 'prop-shop-grocer',
  // (Moscow's own: the mansions' porticos, one and two storeys - each four columns, each on a pier of the front, and
  // the top over them, stretched to the span, or a porch of two columns over the door: dev\world\city_blender.py
  // places them, <city>-porticos.json - and the plank fences between the houses, grey and green - dev\world\city_kits.py)
  // (the canals' cast iron: a railing bay between two pedestals and a gate of two leaves, stretched to the bay ([4]) -
  // dev\world\canals.py)
  railing: 'prop-railing', 'canal-gate': 'prop-canal-gate',
  'portico-col-1': 'prop-portico-col-1', 'portico-col-2': 'prop-portico-col-2', 'portico-top-1': 'prop-portico-top-1', 'portico-top-2': 'prop-portico-top-2',
  'portico-top-1s': 'prop-portico-top-1s',
  'fence-grey': 'prop-fence-grey', 'fence-green': 'prop-fence-green',
  // (the public gardens' own - dev\world\parks.py, 13 Nov 2026: their railing and gates the canals' cast iron, their
  // statues TRELLIS.2's from FLUX.2 pictures (props\statue_blender.py), the rest Blender's from props.py)
  'park-railing': 'prop-railing', 'park-gate': 'prop-canal-gate',
  // (a garden's gate opened: each of its leaves a model of its own, hung at its hinge - the canals' gate's, shut, its
  // hinge at the origin: dev\world\site190\tools\park_leaves_blender.py - and swung into the garden: parkLeaves)
  'park-leaf-l': 'prop-park-leaf-l', 'park-leaf-r': 'prop-park-leaf-r',
  'statue-a': 'prop-statue-a', 'statue-b': 'prop-statue-b', bust: 'prop-bust', pedestal: 'prop-pedestal',
  urn: 'prop-urn', 'urn-ped': 'prop-urn-ped', 'topiary-cone': 'prop-topiary-cone', pavilion: 'prop-pavilion', kiosk: 'prop-kiosk',
  // (a lantern on an iron bracket on a garden wall along a Moscow street - dev\world\cities\street_lamps.py, 13 Nov 2026)
  'lamp-wall': 'prop-lamp-wall' };

/** A city's furniture lists, read and packed off the page's own thread (props-worker.js): a promise of packProps's
 *  result, or null. Where no worker can be made, read and packed here. */
function readProps(url, porticos) {
  const abs = (u) => (u ? new URL(u, location.href).href : null);
  return new Promise((res) => {
    let w = null;
    const here = () => Promise.all([fetch(url).then((r) => r.json()), porticos ? fetch(porticos).then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : {}])
      .then(([J, P]) => res(packProps(J, P, TILE))).catch(() => res(null));
    try { w = new Worker(new URL('./props-worker.js', import.meta.url), { type: 'module' }); } catch { here(); return; }
    w.onmessage = (e) => { w.terminate(); if (e.data?.error) here(); else res(e.data); };
    w.onerror = () => { w.terminate(); here(); };
    w.postMessage({ url: abs(url), porticos: abs(porticos), tile: TILE });
  });
}

/** The parts of a model: each mesh's geometry with its node's transform applied, and its material. */
async function partsOf(url, U) {
  const g = await gltfLoader().loadAsync(url);
  g.scene.updateMatrixWorld(true);
  const parts = [];
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld);
    const mat = o.material;
    mat.side = THREE.FrontSide;
    if (mat.map) mat.map.anisotropy = 4;
    if (mat.metalness > 0.5) { mat.metalness = 0.6; mat.roughness = Math.max(0.45, mat.roughness ?? 0.5); }
    // (TRELLIS.2's models come with a half-gloss everywhere: painted wood, stone and cloth read as plastic; matt them)
    else if (!/glass/i.test(mat.name || '')) { mat.metalness = Math.min(mat.metalness ?? 0, 0.1); mat.roughness = Math.max(0.72, mat.roughness ?? 0.8); }
    if (/glass/i.test(mat.name || '')) { mat.emissive = new THREE.Color(0x3a2a10); }
    receiveSun(mat, U, { street: true });
    parts.push({ geo, mat });
  });
  return parts;
}

/** The flower beds fade into the lawn under them: each corner of the bed's sheet carries how much bed it is (its vertex
 * colour, cityhouses.py beds()), and a noise in the world's own coordinates makes the border ragged, a metre or two of
 * soil and plants thinning into grass. Blended over the lawn, no depth written. */
function softBed(mat) {
  if (mat.userData.softBed) return;
  mat.userData.softBed = true;
  mat.vertexColors = true; mat.transparent = true; mat.depthWrite = false;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBedW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vBedW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBedW;
float bedHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bedNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bedHash(i), bedHash(i + vec2(1, 0)), f.x), mix(bedHash(i + vec2(0, 1)), bedHash(i + vec2(1, 1)), f.x), f.y); }`)
      // (two samplings of the bed's picture, one turned and scaled, mixed by a slow noise: no repeat to be seen)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  { vec4 t1 = texture2D(map, vMapUv); vec4 t2 = texture2D(map, mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 1.17 + 0.37);
    diffuseColor *= mix(t1, t2, smoothstep(0.3, 0.7, bedNoise(vBedW.xz * 0.21 + 3.7))); }
#endif`)
      .replace('#include <color_fragment>', `{
  float n = bedNoise(vBedW.xz * 0.9) * 0.6 + bedNoise(vBedW.xz * 3.1 + 7.3) * 0.4;
  float a = smoothstep(0.3, 0.7, vColor.r + (n - 0.5) * 0.55);
  diffuseColor.a *= a;
  if (diffuseColor.a < 0.01) discard;
}`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|softBed';
  mat.needsUpdate = true;
}

/** A wall's picture drawn without its repeat showing: two samplings of it, the second larger and shifted, mixed by a
 * slow noise in the world's own coordinates - the garden walls' plaster had one broken patch every 2 m along every wall
 * (10 Nov 2026). */
function detile(mat) {
  if (mat.userData.detile) return;
  mat.userData.detile = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDtW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vDtW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vDtW;
float dtHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dtNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dtHash(i), dtHash(i + vec2(1, 0)), f.x), mix(dtHash(i + vec2(0, 1)), dtHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
  { vec4 t1 = texture2D(map, vMapUv); vec4 t2 = texture2D(map, vMapUv * 0.71 + vec2(0.37, 0.61));
    diffuseColor *= mix(t1, t2, smoothstep(0.35, 0.65, dtNoise(vec2(vDtW.x + vDtW.z, vDtW.y) * 0.45 + 3.7))); }
#endif`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|detile';
  mat.needsUpdate = true;
}

// How far each kind of furniture is drawn, of the machine's `near` (600 m on a graphics card): a bench, a barrel or a
// stack of firewood is a few pixels at 250 m, and each is thousands of triangles - drawn to 600 m they were most of the
// cities' furniture cost (10 Nov 2026: 19 million triangles a frame, and twice that again in the sun's pictures).
const REACH = { bench: 0.42, barrel: 0.35, firewood: 0.4, bollard: 0.42, well: 0.6, sentry: 0.7, 'window-box': 0.3, gate: 0.8, 'gate-top': 0.6, 'gate-side': 0.5, 'gate-leaf': 0.5, 'canal-gate': 0.8, railing: 0.75, lamp: 0.85,
  'fence-grey': 0.7, 'fence-green': 0.7,   // (Moscow's yard fences: 130,000 pieces, a thin line at 400 m)
  'park-railing': 0.75, 'park-gate': 0.8, 'park-leaf-l': 0.8, 'park-leaf-r': 0.8, 'statue-a': 0.6, 'statue-b': 0.6, bust: 0.55, pedestal: 0.6, urn: 0.5, 'urn-ped': 0.55,
  'topiary-cone': 0.45, kiosk: 0.8 };

// The models that have a light copy (prop-<name>.lod.glb, dev\world\props\lod_blender.py: a tenth of the triangles,
// no pictures of its own - dressed in the full model's materials by name): drawn in place of the full one in every tile
// whose middle is further than `full` m (hardware.js propsFull).
// (the yard gate's parts have none: a few hundred triangles each)
const LIGHT = ['bench', 'lamp', 'railing', 'barrel', 'firewood', 'well', 'fountain', 'canal-gate', 'stall', 'portico-col-1', 'portico-col-2', 'portico-top-1', 'portico-top-2', 'portico-top-1s',
  'park-railing', 'park-gate', 'park-leaf-l', 'park-leaf-r', 'statue-a', 'statue-b', 'bust', 'pavilion', 'kiosk'];

// The public gardens' gates opened (his of 29 Nov 2026, 20:44: the walker passed through a gate that stood shut). A
// garden's gate had been the canals' cast-iron gate whole, one leaf shut across the way and one ajar; here each gate
// in a city's list (its 'park-gate') is its two leaves, each hung at its hinge - the left 1.053, the right 1.051 of the
// gate's own length from its middle, times its stretch - and turned into the garden (the gate's -z) as far as
// dev\world\site185\tools\gates2.py found clear of the furniture, the hedges, the garden walls and the railing's
// granite: 90 degrees for most, less, or out to the street where nothing inside was clear. G: the city's
// <city>-park-gates.json, [x, z, left, right] in degrees for each gate, found by where it stands (within 5 cm); a gate
// it does not name keeps its leaves shut. R: the city's lists as readProps gives them; returned with the gates' block
// of numbers made two, one for each leaf kind, in the same tiles.
const HINGE_L = 1.053, HINGE_R = 1.051;
export function parkLeaves(R, G) {
  const K = R?.kinds?.find((k) => k.kind === 'park-gate');
  if (!K || !Array.isArray(G?.gates)) return R;
  const cells = new Map(), C = 4, cell = (x, z) => Math.floor(x / C) + ',' + Math.floor(z / C);
  for (const g of G.gates) { const k = cell(g[0], g[1]); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(g); }
  const find = (x, z) => {
    let best = null, bd = 0.05;
    const i0 = Math.floor(x / C), j0 = Math.floor(z / C);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
      for (const g of cells.get(i + ',' + j) ?? []) { const d = Math.hypot(g[0] - x, g[1] - z); if (d < bd) { bd = d; best = g; } }
    }
    return best;
  };
  const D = K.data, n = D.length / 6, left = new Float32Array(D.length), right = new Float32Array(D.length);
  const rad = Math.PI / 180, st = { gates: n, named: 0, open: 0, out: 0, shut: 0 };
  for (let k = 0; k < n; k++) {
    const o = k * 6, x = D[o], z = D[o + 2], yaw = D[o + 3], along = D[o + 4], g = find(x, z);
    if (g) st.named++;
    const aL = g?.[2] ?? 0, aR = g?.[3] ?? 0;
    for (const a of [aL, aR]) st[a > 0 ? 'open' : a < 0 ? 'out' : 'shut']++;
    // (the gate's own +x in the world, its line: three.js turns +x to (cos yaw, -sin yaw) about +y)
    const dx = Math.cos(yaw), dz = -Math.sin(yaw);
    left.set([x - dx * HINGE_L * along, D[o + 1], z - dz * HINGE_L * along, yaw + aL * rad, along, D[o + 5]], o);
    right.set([x + dx * HINGE_R * along, D[o + 1], z + dz * HINGE_R * along, yaw - aR * rad, along, D[o + 5]], o);
  }
  return { ...R, gates: st, kinds: [...R.kinds.filter((k) => k !== K), { kind: 'park-leaf-l', data: left, tiles: K.tiles },
    { kind: 'park-leaf-r', data: right, tiles: K.tiles }] };
}

export function buildCityProps(U, models = {}, { base = '', cities = ['spb', 'moscow'], heightAt = null, near = NEAR, footNear = FOOT_NEAR, yardNear = YARD_NEAR, addTrees = null, changed = null, full = 130, ground = null, lateModels = null, land = null } = {}) {
  const group = new THREE.Group(); group.name = 'cityprops';
  const tiles = new Map();               // 'i,j' -> { g: Group, c: [x, z], trees: Group | null }
  const tileOf = (x, z) => {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), k = i + ',' + j;
    let t = tiles.get(k);
    // (a tile is in the scene only while near the camera (update, below): out of it, not hidden - the scene's every
    // object is visited each frame for its place, hidden or not, and the cities' 4,700 tiles of furniture cost 30 ms)
    if (!t) { t = { g: new THREE.Group(), c: [(i + 0.5) * TILE, (j + 0.5) * TILE], trees: null, treeItems: [], lists: [], built: false }; t.g.matrixAutoUpdate = false; tiles.set(k, t); }
    return t;
  };
  // (one small copy of every model's every part, never in the scene: what the walk makes the furniture's shaders
  // from before any tile is built - allTiles, below)
  const samples = new THREE.Group(); samples.name = 'cityprops-samples';
  const sampled = new Set();
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  const models_ = {};
  const streams = [];                     // the yards' and pavements' tiles, a city each (citytiles.js)
  // (where the cities' own ground lies over the land's - the yards' gravel, the lawns and beds, the pavements' slabs,
  // kerbs and planks: each tile's flat triangles kept as they come in, in centimetres from the corner of their piece's
  // box, sixteen bits each, for the walker's feet - a puddle the land's shader lays under them is not one he can step
  // in: walk.js underfoot)
  const COVER = new Map(), CC = 64;
  const keepCover = (o) => {
    const pa = o.geometry.attributes.position, ix = o.geometry.index, e = o.matrixWorld.elements;
    if (!pa?.array && !pa?.data?.array) return;
    const n = ix ? ix.count : pa.count, W = new Float32Array(n * 2);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const v = ix ? ix.getX(k) : k, x = pa.getX(v), y = pa.getY(v), z = pa.getZ(v);
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      W[2 * k] = wx; W[2 * k + 1] = wz;
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx; if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
    }
    if (!(x1 - x0 < 650 && z1 - z0 < 650)) return;
    const keep = [];
    for (let k = 0; k + 2 < n; k += 3) {
      const ax = W[2 * k], az = W[2 * k + 1], bx = W[2 * k + 2], bz = W[2 * k + 3], cx = W[2 * k + 4], cz = W[2 * k + 5];
      if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) < 0.02) continue;     // (a kerb's face, standing up)
      keep.push(ax, az, bx, bz, cx, cz);
    }
    if (!keep.length) return;
    const q = new Uint16Array(keep.length);
    for (let i = 0; i < keep.length; i += 2) { q[i] = Math.round((keep[i] - x0) * 100); q[i + 1] = Math.round((keep[i + 1] - z0) * 100); }
    const E = { x0, z0, x1, z1, q };
    for (let i = Math.floor(x0 / CC); i <= Math.floor(x1 / CC); i++) for (let j = Math.floor(z0 / CC); j <= Math.floor(z1 / CC); j++) {
      const k = i + ',' + j; let l = COVER.get(k); if (!l) COVER.set(k, (l = [])); l.push(E);
    }
  };
  // (the layers laid on the land between their corners: drape.js - in a worker of its own, drape-worker.js, so the walk's
  // thread does none of it: each layer's arrays sent with the land's height picture round it, a few dozen texels a
  // side, and the layer laid there taken back as its new geometry. Where no worker can be made, or it cannot lay one,
  // here, as before. What it did, for tests: the meshes looked at and those changed, their triangles before and after,
  // where each was laid, the ms of the walk's own thread it took, the worker's)
  const DRAPED = new Set(['gravel', 'sand', 'lawn', 'parterre']);
  const draped = { meshes: 0, changed: 0, t0: 0, t1: 0, ms: 0, worker: 0, here: 0, workerMs: 0, sums: {} };
  // (a layer's new geometry, its bounds the file's, a metre taller)
  const laidOn = (o, L) => {
    const g = o.geometry, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(L.pos, 3));
    for (const a of L.attrs) geo.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
    geo.setIndex(new THREE.BufferAttribute(L.index, 1));
    if (g.boundingSphere) { geo.boundingSphere = g.boundingSphere.clone(); geo.boundingSphere.radius += 1; }
    if (g.boundingBox) { geo.boundingBox = g.boundingBox.clone(); geo.boundingBox.max.y += 1; }
    g.dispose();
    o.geometry = geo;
  };
  // (for the test: each layer as laid, a sum of its corners' bits - dev\tests\test190.js lays the same layers on its
  // page and sums them alike)
  const sumOf = (L) => { let h = 2166136261; for (const v of new Uint32Array(L.pos.buffer, L.pos.byteOffset, L.pos.length)) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };
  const keyOf = (o, d) => `${d.off[0].toFixed(1)},${d.off[2].toFixed(1)}:${o.name}:${d.attrs.find((q) => q.name === 'position').count}`;
  const layHere = (o, d) => {
    const r = drapeArrays(readLayer(d), land.at, land);
    draped.here++;
    if (!r) return;
    const L = writeLayer(r, d);
    draped.sums[keyOf(o, d)] = sumOf(L);
    laidOn(o, L);
    draped.changed++;
  };
  // (the land round a layer, a window of the three pictures landAt reads - two texels past its bounds each way)
  const C = land?.core;
  const windowOf = (d) => {
    const n = C.px, cell = C.span / n;
    const i0 = Math.max(0, Math.floor((d.box[0] - C.x0) / cell - 0.5) - 2), i1 = Math.min(n - 1, Math.floor((d.box[2] - C.x0) / cell - 0.5) + 3);
    const j0 = Math.max(0, Math.floor((d.box[1] - C.z0) / cell - 0.5) - 2), j1 = Math.min(n - 1, Math.floor((d.box[3] - C.z0) / cell - 0.5) + 3);
    const ni = i1 - i0 + 1, nj = j1 - j0 + 1, h = new Float32Array(ni * nj), w = new Uint8Array(ni * nj), t = new Uint8Array(ni * nj);
    for (let j = 0; j < nj; j++) {
      const k = (j0 + j) * n + i0;
      h.set(land.h.subarray(k, k + ni), j * ni); w.set(land.w.subarray(k, k + ni), j * ni); t.set(land.town.subarray(k, k + ni), j * ni);
    }
    return { i0, j0, ni, nj, h, w, t };
  };
  let worker = null, jobs = 0;
  const waiting = new Map();
  const drapeWorker = () => {
    if (worker !== null) return worker;
    if (!C || !land.h || !land.w || !land.town) return (worker = false);
    try { worker = new Worker(new URL('./drape-worker.js', import.meta.url), { type: 'module' }); } catch { return (worker = false); }
    worker.onmessage = (e) => { const r = waiting.get(e.data.id); waiting.delete(e.data.id); r?.(e.data); };
    // (a worker that cannot be made - its file not there: every layer waiting for it laid here, and the rest too)
    worker.onerror = (e) => {
      e.preventDefault?.();
      const was = worker; worker = false; was.terminate();
      for (const r of waiting.values()) r(null);
      waiting.clear();
    };
    return worker;
  };
  const drape = (o) => {
    const t = performance.now();
    const d = describe(o);
    draped.meshes++; draped.t0 += (o.geometry.index?.count ?? 0) / 3;
    const done = () => { draped.t1 += (o.geometry.index?.count ?? 0) / 3; };
    if (!d) { done(); draped.ms += performance.now() - t; return null; }
    const w = drapeWorker();
    if (!w) { layHere(o, d); done(); draped.ms += performance.now() - t; return null; }
    const id = ++jobs;
    const back = new Promise((res) => waiting.set(id, res)).then((m) => {
      const t2 = performance.now();
      if (!m || m.error) layHere(o, d);
      else {
        draped.worker++; draped.workerMs += m.ms;
        if (m.laid) { draped.sums[keyOf(o, d)] = sumOf(m.laid); laidOn(o, m.laid); draped.changed++; }
      }
      done();
      draped.ms += performance.now() - t2;
    });
    w.postMessage({ id, layer: d, win: windowOf(d), core: C });
    draped.ms += performance.now() - t;
    return back;
  };
  group.userData.draped = () => ({ ...draped, ms: +draped.ms.toFixed(1), workerMs: +draped.workerMs.toFixed(1), sums: { ...draped.sums } });
  /** Whether the cities' own ground - a yard, a garden, a pavement - is laid over the land's at (x, z). */
  group.userData.coveredAt = (x, z) => {
    const l = COVER.get(Math.floor(x / CC) + ',' + Math.floor(z / CC));
    if (!l) return false;
    for (const E of l) {
      if (x < E.x0 || x > E.x1 || z < E.z0 || z > E.z1) continue;
      const px = (x - E.x0) * 100, pz = (z - E.z0) * 100, q = E.q;
      for (let i = 0; i < q.length; i += 6) {
        const d1 = (px - q[i + 2]) * (q[i + 1] - q[i + 3]) - (q[i] - q[i + 2]) * (pz - q[i + 3]);
        const d2 = (px - q[i + 4]) * (q[i + 3] - q[i + 5]) - (q[i + 2] - q[i + 4]) * (pz - q[i + 5]);
        const d3 = (px - q[i]) * (q[i + 5] - q[i + 1]) - (q[i + 4] - q[i]) * (pz - q[i + 1]);
        if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
      }
    }
    return false;
  };
  const light_ = {};
  const ready = Promise.all(Object.entries(KINDS).map(async ([k, f]) => {
    models_[k] = await partsOf(base + PDIR + f + '.glb', U).catch(() => null);
    if (!models_[k] || !LIGHT.includes(k)) return;
    // (the light copy's geometry, in the full model's own materials: by name, or the model's first)
    light_[k] = await gltfLoader().loadAsync(base + PDIR + f + '.lod.glb').then((g) => {
      g.scene.updateMatrixWorld(true); const parts = [];
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const own = models_[k].find((p) => p.mat.name === o.material.name) ?? models_[k][0];
        parts.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: own.mat }); o.material.dispose?.();
      });
      return parts.length ? parts : null;
    }).catch(() => null);
  }));
  for (const city of cities) {
    // the yards' ground (gravel, lawn, hedges, beds, garden walls) and the pavements (granite slabs and kerbs in the
    // centres, boardwalks beyond), a 400 m tile at a time (citytiles.js: <city>-tiles/g_<i>_<j>.glb), their materials
    // from the city's library (<city>-ground-materials.glb). The two cities have them; the estate and the spa towns
    // only furniture.
    if (city === 'spb' || city === 'moscow') {
      const dress = (m) => {
        if (m.userData.dressed) return;
        m.userData.dressed = true;
        const nm = (m.name || '').toLowerCase();
        m.side = THREE.FrontSide; m.metalness = 0;
        m.roughness = Math.max(/footway|kerb|walk/.test(nm) ? 0.75 : 0.8, m.roughness ?? 0.9);
        if (m.map) m.map.anisotropy = /footway|kerb|walk/.test(nm) ? 8 : 4;
        if (m.map && /hedge/.test(nm)) parallax(m, { depth: 0.012, scale: 1.1 }); else if (m.map && /gravel/.test(nm)) parallax(m, { depth: 0.006, scale: 0.8 }); else if (/^bed/.test(nm)) softBed(m); else m.vertexColors = false;
        if (m.map && /gwall/.test(nm)) detile(m);
        receiveSun(m, U, { street: true });
      };
      const url = base + DIR + city + '-ground-materials.glb';
      LM.itemStart(url);
      const library = gltfLoader().loadAsync(url).then((g) => {
        const lib = new Map();
        g.scene.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.name && !lib.has(m.name)) { dress(m); lib.set(m.name, m); } });
        g.scene.name = 'library-ground-' + city; g.scene.visible = false; g.scene.traverse((o) => { o.frustumCulled = false; o.userData.noCast = true; });
        group.add(g.scene);
        return lib;
      }).catch(() => new Map()).finally(() => LM.itemEnd(url));
      // (and handed to the houses' relief, whose door steps are of the pavement's stone and planks: facaderelief.js)
      if (ground) library.then((lib) => { ground[city] = lib; });
      // (the flat ground - gravel, lawn, beds, pavements - throws no shadow; the hedges and the gardens' walls do; and
      // where it lies is kept for the walker's feet: coveredAt)
      // (and the yards' gravel and the gardens' lawns, sand walks and parterres laid on the land between their corners
      // as well as at them, as each tile comes in: where the land rose between a triangle's corners it had come up
      // through it - his of 29 Nov 2026, a garden by the Neva. drape.js, on the land as it is drawn (countryside.js
      // gives its height and its picture's texels: `land`))
      streams.push(tileStream({ base, city, kind: 'g', show: yardNear, group, library, changed,
        each: (o) => {
          const nm = (o.material.name || '').toLowerCase();
          if (/hedge|gwall|coping/.test(nm)) return;
          o.userData.noCast = true;
          // (where it lies kept for the feet first, from the layer as it came - the same ground, before and after it is
          // laid: the cuts are within its triangles - then laid, the tile waiting for it: citytiles.js)
          keepCover(o);
          return land && DRAPED.has(nm) ? drape(o) : null;
        } }));
    }
    // (the lists read and sorted into tiles in a worker - props-worker.js: Moscow's alone is 12 MB - and the porticos
    // from the city's houses (city_blender.py: Moscow's mansions only) with them)
    const lists = readProps(base + DIR + city + '-props.json', city === 'moscow' ? base + DIR + city + '-porticos.json' : null);
    // (and the public gardens' gates opened, where the city has them: parkLeaves)
    const gates = city === 'spb' || city === 'moscow'
      ? fetch(base + DIR + city + '-park-gates.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    Promise.all([lists, ready, lateModels, gates]).then(([R, , , G]) => {
      const L = G ? parkLeaves(R, G) : R;
      if (L?.gates) (group.userData.parkGates ??= {})[city] = L.gates;
      return listCity(L, city);
    }).catch(() => {}).finally(() => { listed++; });
  }
  let listed = 0;
  async function listCity(R, city) {
    {
      if (!R) return;
      // (the trees: drawn with the woods' own, their full copy near, their light copy and their card further off -
      // world/woods.js addTrees, a few thousand at a time between frames; without the woods, as before: in full, tile
      // by tile)
      const T = R.trees, names = T.names;
      if (addTrees) {
        for (let s = 0, n = T.kind.length; s < n; s += 3000) {
          const items = [];
          for (let k = s; k < Math.min(n, s + 3000); k++) {
            const o = k * 5, y = T.data[o + 1];
            items.push({ x: T.data[o], y: Number.isNaN(y) ? heightAt?.(T.data[o], T.data[o + 2]) ?? 0 : y, z: T.data[o + 2], yaw: T.data[o + 3], scale: T.data[o + 4], kind: names[T.kind[k]] });
          }
          addTrees(items);
          await breathe();
        }
      } else {
        for (let k = 0; k < T.kind.length; k++) {
          const o = k * 5, y = T.data[o + 1];
          tileOf(T.data[o], T.data[o + 2]).treeItems.push([T.data[o], Number.isNaN(y) ? null : y, T.data[o + 2], T.data[o + 3], T.data[o + 4], names[T.kind[k]]]);
        }
      }
      for (const { kind, data, tiles: runs } of R.kinds) {
        const parts = models_[kind];
        if (!parts) continue;
        const lite = light_[kind], reach = REACH[kind] ?? 1;
        // (a tile's furniture is only listed here - its part of the block; its meshes are made when the walker first
        // comes near it and let go when he has left: build and unbuild, below. Made all at once at the start, both
        // cities' 4,700 tiles were 160,000 instanced meshes that nothing drew: 225 MB of the page's memory)
        for (let r = 0; r < runs.length; r += 4) {
          const t = tileOf((runs[r] + 0.5) * TILE, (runs[r + 1] + 0.5) * TILE);
          t.lists.push({ kind, city, data: data.subarray(runs[r + 2] * 6, (runs[r + 2] + runs[r + 3]) * 6) });
          if (reach < 1 || lite) t.lesser = true;
        }
        if (!sampled.has(kind)) {
          sampled.add(kind);
          for (const part of [...parts, ...(lite ?? [])]) { const m = new THREE.InstancedMesh(part.geo, part.mat, 1); m.frustumCulled = false; m.userData.noCast = true; samples.add(m); }
        }
        await breathe();
      }
    }
  }
  /** A tile's furniture made: one instanced mesh for each part of each model that stands in it (and of its light copy). */
  function build(t) {
    for (const { kind, city, data } of t.lists) {
      const parts = models_[kind], lite = light_[kind], count = data.length / 6;
      for (const [part, lod] of [...parts.map((p) => [p, lite ? 0 : undefined]), ...(lite ?? []).map((p) => [p, 1])]) {
        const mesh = new THREE.InstancedMesh(part.geo, part.mat, count);
        // (a y of none: on the ground where it stands - the estate's, laid out on its plan without heights)
        // (a fence piece stretched along its length to its stretch, a portico to its bays and storeys: along, up)
        for (let n = 0; n < count; n++) {
          const o = n * 6, y = data[o + 1];
          q.setFromAxisAngle(up, data[o + 3]); sc.set(data[o + 4], data[o + 5], 1);
          mesh.setMatrixAt(n, mtx.compose(p.set(data[o], Number.isNaN(y) ? heightAt?.(data[o], data[o + 2]) ?? 0 : y, data[o + 2]), q, sc));
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.name = city + '.' + kind;
        mesh.matrixAutoUpdate = false;                         // (it stays where it is made)
        mesh.userData.noCastFar = true;                        // (furniture shades the ground by it, in the sun's near picture only)
        mesh.userData.reach = REACH[kind] ?? 1;
        mesh.userData.lod = lod;                               // (0: the full model, 1: its light copy; undefined: the one there is)
        mesh.userData.prop = true;
        t.g.add(mesh);
      }
    }
    t.built = true;
  }
  function unbuild(t) {
    for (const m of [...t.g.children]) if (m.userData.prop) { t.g.remove(m); m.dispose(); }
    t.built = false;
  }
  // (the furniture's shaders are made from the samples before any tile is built - walk.js later)
  group.userData.allTiles = () => [samples];
  // (every tile made under the loading picture, once every city's lists are in - a tile made before then had missed
  // the kinds listed after it - the nearest first, some milliseconds' worth a frame; kept, and only the tiles near the
  // camera drawn)
  const todo = [];
  group.userData.pending = () => (listed < cities.length ? 1 : 0) + [...tiles.values()].filter((t) => !t.built || t.arriving).length + streams.reduce((n, st) => n + st.pending(), 0);
  // (what a place travelled to waits for - walk.js: its yards and pavements within r m, and the furniture of the tiles
  // near it, made and come in - every list read first; the yards' and pavements' tiles for tests)
  group.userData.nearPending = (pos, r) => {
    let n = streams.reduce((k, st) => k + st.pendingNear(pos.x, pos.z, r), 0);
    if (listed < cities.length) return n + 1;
    const lim = Math.min(r, near);
    for (const t of tiles.values()) if ((!t.built || t.arriving) && Math.hypot(t.c[0] - pos.x, t.c[1] - pos.z) < lim) n++;
    return n;
  };
  group.userData.streams = streams;
  group.userData.update = (pos) => {
    for (const st of streams) st.update(pos);
    todo.length = 0;
    const all = listed >= cities.length;
    for (const t of tiles.values()) {
      const d = Math.hypot(t.c[0] - pos.x, t.c[1] - pos.z);
      const want = d < near;
      if (!t.built) { if (all) todo.push([d, t]); continue; }
      if (t.arriving) { /* (its arrival adds it) */ }
      else if (want && !t.g.parent) group.add(t.g);
      else if (!want && t.g.parent) group.remove(t.g);
      // (the small things of a tile in view, each to its own reach: REACH)
      // (and of a model with a light copy, the full one in the tiles close by, the light one beyond)
      if (want && t.lesser) for (const m of t.g.children) {
        const r = m.userData.reach, l = m.userData.lod;
        if (r === undefined) continue;
        m.visible = firstSight(m, (r >= 1 || d < near * r + TILE * 0.5) && (l === undefined || (l === 0) === (d < full)));
      }
      if (d < Math.max(near, TREE_NEAR * near / NEAR) && !t.trees && t.treeItems.length) {
        t.trees = new THREE.Group();
        const byKind = {};
        for (const it of t.treeItems) (byKind[it[5]] ??= []).push({ x: it[0], y: it[1] ?? heightAt?.(it[0], it[2]) ?? 0, z: it[2], yaw: it[3], scale: it[4] });
        for (const [k, items] of Object.entries(byKind)) {
          const m = models[k];
          if (m) t.trees.add(placeCopies(m, m.near ? 'near' : 'far', items, U, { shadow: true }));
        }
        t.g.add(t.trees);
      }
    }
    if (todo.length) {
      todo.sort((a, b) => a[0] - b[0]);
      const t0 = performance.now();
      for (const [d, t] of todo) {
        if (performance.now() - t0 > (inBulk() ? 30 : 6)) break;   // (under the loading picture, more a frame)
        timed('furniture: built', () => build(t));
        if (t.lesser) for (const m of t.g.children) {
          const r = m.userData.reach, l = m.userData.lod;
          if (r !== undefined) m.visible = firstSight(m, (r >= 1 || d < near * r + TILE * 0.5) && (l === undefined || (l === 0) === (d < full)));
        }
        // (the tile's furniture comes in together and rises out of the ground in its place: arrive.js. While it comes in
        // the tile is the arrival's, not the frame's to add or take away)
        if (!t.g.parent && !t.arriving) {
          t.arriving = true;
          arrive(t.g, { parent: group, x: t.c[0], z: t.c[1], batch: 'props', wave: 1500, cancel: () => !t.built }).then(() => { t.arriving = false; });
        }
      }
    }
  };
  return group;
}
