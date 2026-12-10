// The woods of the whole world, near the camera (stage B): wherever the world's cover says forest (cover-a.png, R),
// birches stand, each where the same hash puts it every time, in tiles of 64 m loaded round the camera. Within NEAR m
// each is drawn in full, out to FAR m as its lighter copy; past that the land's own raised crowns stand for them
// (terrain.js canopyH, faded in from 820 m). Uses the hilltop's birch models (countryside.js MODELS), lit and blown
// as theirs are (models.js placeCopies).
import * as THREE from 'three';
import { placeCopies } from '../backdrops/models.js';
import { span, timed } from '../loadreport.js';
import { compileView, compileShadow } from './arrive.js';
import { ready as picturesReady } from '../pictures.js';

// (the full copies out to 220 m, the light ones out to 900 m)
// (the impostors out to 1800 m, and the land's raised crowns only past that: the crowns had sunk between 1000 and 820 m
// in front of the walker, mounds dissolving into the ground; a card a tree costs little)
const TILE = 64, CELL = 6.5;
// (the full copies to NEAR m and the light ones to MID: 220 and 450 on a desktop's graphics card)
let NEAR = 220, MID = 450;
// (a tree's full copy throws its own shadow within SHADE m; from there to NEAR its light copy throws it for it, drawn
// into the sun's pictures alone: a twelfth of the triangles, and at 60 m no eye tells a leaf's shadow from a card's)
let SHADE = 60;
let FAR = 1800;                // (the machine's settings may draw them less far: hardware.js, buildWoods' far)
// (city: the cities' own trees of one kind past FAR, where a film draws them - cityFar, below: the most of any kind in
// both cities is 24,372 oaks)
const CAP = { near: 3000, far: 7000, dist: 26000, city: 32768 };
// THE LADDER. A tree is drawn from one of five copies by how far off it stands, in bands outward from the walker, each
// [to (m), the copy drawn, the copy that throws its shadow (none: no shadow)]:
//   'full'     the close model: every leaf, every twig (48,000 to 125,000 triangles a tree)
//   'mid'      the close model's leaves one in three, each grown to cover what the three did, on the far model's trunk
//              and boughs (15,000 to 29,000): past a dozen metres no eye tells it from the full one
//   'light'    the far model (5,600 to 16,000; a conifer's crown one card in two)
//   'lighter'  the far model, one leaf card in three (2,700 to 9,500)
//   'card'     one picture of the tree, facing the eye (2)
// A desktop's card draws [60 full/full] [220 full/light] [450 light] and cards beyond, as it always has. A laptop cannot:
// measured live on 11 Nov 2026 in a wood, the trees alone were 86 million triangles a frame at 'medium' and 56 million at
// 'low', nearly all of it full copies out to 70 and 120 m and their shadows. Its ladders (hardware.js woods) keep the
// full copy for the trees it walks among and step down sooner: a tenth to a twentieth of the triangles.
// (a band that begins this far off throws its shadow into the sun's far picture alone: the near one reaches 30 m)
const SUN_NEAR = 90;
// (past MID m each tree is drawn from a lighter copy still: one leaf card in three, each half as large again, so the crown
// covers what it did with a third of the leaves; and the light and lighter copies cast no shadow, which only the nearer
// trees' fall inside the sun's pictures anyway: a hundred million triangles a frame had gone to the woods, twice)
// (an attribute's values one vertex after another. A packed model's normals come interleaved, four bytes a vertex for
// three numbers: read three a vertex, every thinned crown's leaves were lit by their neighbours' normals and the
// padding between them, and one pine leaf's came out (0, 0, 0) - no number in its light, nor in the cards drawn from
// it, which level 6's bloom of the time spread into black squares over the woods, 12 Nov 2026)
function packed(a) {
  if (!a.isInterleavedBufferAttribute) return a.array;
  const D = a.data.array, s = a.data.stride, o = a.offset, k = a.itemSize, out = new D.constructor(a.count * k);
  for (let i = 0; i < a.count; i++) for (let q = 0; q < k; q++) out[i * k + q] = D[i * s + o + q];
  return out;
}

function thinCards(geo, keep = 3, grow = 1.6) {
  const per = geo.userData.leafVerts ?? 4, n = geo.attributes.position.count, cards = Math.floor(n / per);
  const map = new Int32Array(n).fill(-1);
  let m = 0;
  for (let c = 0; c < cards; c += keep) for (let j = 0; j < per; j++) map[c * per + j] = m++;
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const k = attr.itemSize, src = packed(attr), dst = new src.constructor(m * k);
    for (let i = 0; i < n; i++) if (map[i] >= 0) for (let q = 0; q < k; q++) dst[map[i] * k + q] = src[i * k + q];
    out.setAttribute(name, new THREE.BufferAttribute(dst, k, attr.normalized));
  }
  // (each kept card grown about its middle)
  const P = out.attributes.position.array;
  for (let c = 0; c < m / per; c++) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < per; j++) { const o = (c * per + j) * 3; cx += P[o]; cy += P[o + 1]; cz += P[o + 2]; }
    cx /= per; cy /= per; cz /= per;
    for (let j = 0; j < per; j++) { const o = (c * per + j) * 3; P[o] = cx + (P[o] - cx) * grow; P[o + 1] = cy + (P[o + 1] - cy) * grow; P[o + 2] = cz + (P[o + 2] - cz) * grow; }
  }
  if (out.attributes.aLeafBase) {
    const B = out.attributes.aLeafBase.array;
    for (let i = 0; i < m; i++) { const b = (i - (i % per)) * 3; B[i * 3] = P[b]; B[i * 3 + 1] = P[b + 1]; B[i * 3 + 2] = P[b + 2]; }
  }
  if (geo.index) {
    const I = geo.index.array, idx = [];
    for (let t = 0; t < I.length; t += 3) if (map[I[t]] >= 0 && map[I[t + 1]] >= 0 && map[I[t + 2]] >= 0) idx.push(map[I[t]], map[I[t + 1]], map[I[t + 2]]);
    out.setIndex(idx);
  }
  out.userData = { ...geo.userData, leafDensity: undefined };
  out.computeBoundingSphere();
  return out;
}

// (a conifer's far parts: its bark clamped to a little above where the crown begins, its leaf cards grown by `grow`)
function crownedFar(parts, grow) {
  const leaves = parts.find((p) => p.kind === 'leaves');
  if (!leaves) return parts;
  leaves.geometry.computeBoundingBox();
  const b = leaves.geometry.boundingBox, cut = b.min.y + (b.max.y - b.min.y) * 0.3;
  return parts.map((p) => {
    if (p.kind === 'leaves') return { ...p, geometry: (p.geometry.userData.grown ??= thinCards(p.geometry, 2, grow)) };
    if (p.kind !== 'bark') return p;
    const g = p.geometry.clone(), P = g.attributes.position.array;
    for (let i = 1; i < P.length; i += 3) if (P[i] > cut) P[i] = cut;
    g.computeBoundingSphere(); g.userData = { ...p.geometry.userData };
    return { ...p, geometry: g };
  });
}

// (an impostor: a card standing up at the tree's root, turned to the camera about the vertical, its picture one of four
// views chosen by the tree's place; darker when the camera looks toward the sun, its lit side away)
const IMPOSTOR_VERT = /* glsl */`
uniform vec2 uSize; uniform float uBase; uniform vec3 uSunDir; uniform float uCols; uniform float uGut; uniform float uTime; uniform vec4 uRise;
varying vec2 vUv; varying float vShade;
void main() {
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float sc = length(instanceMatrix[0].xyz);
  vec3 toCam = cameraPosition - root; toCam.y = 0.0; toCam = normalize(toCam);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  float seed = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float view = floor(seed * uCols);
  vec3 p = root + right * (position.x * uSize.x * sc) + vec3(0.0, (position.y * uSize.y + uBase) * sc, 0.0);
  // (the opening: risen out of the ground with the trees drawn in full - wind-glsl.js riseAt, the same sum)
  // (uRise.w below 0: back into the ground in the same wave - the leaving, wind-glsl.js riseAt)
  if (uRise.w != 0.0) {
    float rw = abs(uRise.w);
    float r = clamp(((uTime - uRise.z) * rw - length(root.xz - uRise.xy) + seed * 30.0) / (rw * (uRise.w > 0.0 ? 1.25 : 0.6)), 0.0, 1.0);
    p.y -= (uRise.w > 0.0 ? pow(1.0 - r, 3.2) : r * r * r) * (uSize.y * sc * 1.05 + 0.6);
  }
  // (each view drawn inside its column with an empty margin either side: uGut, a share of the column)
  vUv = vec2((view + uGut + (position.x + 0.5) * (1.0 - 2.0 * uGut)) / uCols, position.y);
  vec3 sunH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  vShade = mix(0.5, 1.0, dot(toCam, sunH) * 0.5 + 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const IMPOSTOR_FRAG = /* glsl */`
uniform sampler2D uTex; uniform float uMaxLod;
varying vec2 vUv; varying float vShade;
void main() {
  // (alpha lifted on the small mip levels, as the leaf cards': a far crown keeps its fill; and no level so small that a
  // pixel of it reaches past the margin into the next view's picture: that had drawn a far tree with a straight edge
  // down one side, half a crown)
  vec2 ts = vec2(textureSize(uTex, 0)); vec2 dx = dFdx(vUv * ts), dy = dFdy(vUv * ts);
  float mipL = min(max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))), uMaxLod);
  vec4 c = textureLod(uTex, vUv, mipL);
  float a = c.a * (1.0 + mipL * 0.35);
  if (a < 0.5) discard;
  gl_FragColor = vec4(c.rgb / max(c.a, 1e-3) * vShade, 1.0);
}`;

// (the parts of one copy - its bark, its leaves - placed alike: one list of places among them, written and sent to the
// card once a refill, not once a part)
function share(g) {
  const im = g.children[0]?.instanceMatrix;
  for (const mesh of g.children) mesh.instanceMatrix = im;
  return g;
}
// (how far a tree's copies reach from its root, at scale 1, as a sphere about a point of its trunk: the parts' own
// bounds, widened a tenth for the wind's sway and the close leaves grown about their middles; cull)
function reachOf(copies) {
  let y0 = Infinity, y1 = -Infinity;
  const spheres = [];
  for (const parts of copies) for (const p of parts ?? []) {
    const g = p.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere;
    spheres.push(s);
    y0 = Math.min(y0, s.center.y - s.radius); y1 = Math.max(y1, s.center.y + s.radius);
  }
  if (!spheres.length) return { cy: 0, r: 30 };
  const cy = (Math.max(0, y0) + y1) / 2;
  let r = 0;
  for (const s of spheres) r = Math.max(r, Math.hypot(s.center.x, s.center.y - cy, s.center.z) + s.radius);
  return { cy, r: r * 1.1 };
}

const fract = (v) => v - Math.floor(v);
const hash = (x, y, s) => fract(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const sstep = (a, b, t) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };

/** world: loadWorld()'s; models: { 'birch-0': model, ... } (countryside.js). Returns a group with
 *  userData.update(cameraPos, camera) and userData.solidNear(x, z) (the trunks the walker goes round). */
export function buildWoods(world, models, U, { far, near, mid, ladder, cityFar } = {}) {
  if (far) FAR = far;
  if (near) NEAR = near;
  if (mid) MID = Math.max(mid, NEAR + 20);
  SHADE = Math.min(SHADE, NEAR);
  // (the machine's own ladder, its cards beyond out to FAR; or the desktop's, from NEAR and MID)
  const BANDS = [...(ladder ?? [[SHADE, 'full', 'full'], [NEAR, 'full', 'light'], [MID, 'light']]), [FAR, 'card']]
    .map(([to, draw, cast]) => ({ to: Math.min(to, FAR), draw, cast: cast ?? null })).filter((b, i, a) => b.to > (i ? a[i - 1].to : 0));
  // THE CITIES' TREES PAST FAR (8 Dec 2026). Past FAR a wood is the land's own raised crowns (terrain.js canopyH); a
  // city's yards, gardens and parks had nothing in their trees' place: bare ground under a film's camera kilometres
  // off, where a film draws with no draw distance. cityFar, a film's alone (hardware.js cityTreesFar): the cities' own
  // trees drawn on as cards out to it, in a band of their own (CB), the last. No look of the walk sets it, and without
  // it there is no such band.
  const CITY_FAR = cityFar > FAR ? cityFar : 0;
  if (CITY_FAR) BANDS.push({ to: CITY_FAR, draw: 'card', cast: null, city: true });
  const NB = BANDS.length, CB = CITY_FAR ? NB - 1 : -1;
  BANDS.forEach((b, i) => {
    b.from = i ? BANDS[i - 1].to : 0; b.self = b.cast === b.draw;
    // (as many as could ever stand in it: the thickest wood is a tree to 85 in 100 of its 6.5 m squares, all the way
    // round; and the few hundred a city's park can add)
    const type = b.draw === 'card' ? CAP.dist : b.draw === 'full' || b.draw === 'mid' ? CAP.near : CAP.far;
    b.cap = b.city ? CAP.city : Math.min(type, Math.ceil(1.15 * Math.PI * (b.to * b.to - b.from * b.from) / (CELL * CELL)) + 300);
  });
  const group = new THREE.Group();
  group.name = 'woods';
  const kinds = ['birch-0', 'birch-1', 'birch-2', 'birch-young-0', 'spruce-0', 'pine-0', 'oak-0'].filter((k) => models[k]);
  const birches = kinds.filter((k) => /^birch-\d/.test(k));
  if (!kinds.length) { group.userData.update = () => {}; group.userData.solidNear = () => []; return group; }
  // (the far trees' cards' program made with the rest of the first view's under the loading picture: a kind's cards are
  // made only once its pictures are drawn (bake, below), and the first frame to draw them had the card's compiler make
  // their program there and then, the page waiting on it - 0.5 to 4.7 s of a first visit (hwemu, 29 Nov 2026). A card
  // of no trees and never drawn, with the cards' own shaders: walk.js's prime makes the program every kind's share)
  {
    const stand = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      uniforms: { uTex: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uBase: { value: 0 }, uSunDir: U.uSunDir, uCols: { value: 4 },
        uTime: U.uTime, uRise: U.uRise, uGut: { value: 0 }, uMaxLod: { value: 0 } },
      vertexShader: IMPOSTOR_VERT, fragmentShader: IMPOSTOR_FRAG, side: THREE.DoubleSide,
    }), 1);
    stand.count = 0; stand.visible = false; stand.frustumCulled = false; stand.name = 'impostor-stand-in'; stand.userData.noCast = true;
    group.add(stand);
  }
  const tiles = new Map();
  const tileTrees = (ti, tj) => {
    const key = ti + ',' + tj;
    let t = tiles.get(key);
    if (t) return t;
    t = [];
    const n = TILE / CELL;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gx = ti * n + i, gz = tj * n + j;
      const x = (gx + 0.15 + 0.7 * hash(gx, gz, 1)) * CELL, z = (gz + 0.15 + 0.7 * hash(gx, gz, 2)) * CELL;
      const f = sstep(0.3, 0.75, world.forestAt(x, z));
      if (f <= 0 || hash(gx, gz, 3) > f * 0.85) continue;
      if (Math.hypot(x, z) < 160 || world.roadAt(x, z) > 0.2 || world.waterAt(x, z) !== null) continue;
      // (none in a town, nor within 12 m of one: the houses stand there - terrain.js townAt)
      if (world.townAt && Math.max(world.townAt(x, z), world.townAt(x + 12, z), world.townAt(x - 12, z), world.townAt(x, z + 12), world.townAt(x, z - 12)) > 0.25) continue;
      if (world.ways && world.ways.near(x, z) < 1.2) continue;
      if (world.clearAt?.(x, z)) continue;                                  // (none in a building or the village street: pois.js)              // (none on a path: it winds between them)
      const edge = f < 0.6;                                 // (the young ones at the wood's edge)
      // the wood's kind by its stand (90 m): dark spruce stands, pine on the drier rises, an oak wood here and there,
      // birch through all of them and on its own (the mixed woods of central Russia, as DayZ's are mixed)
      const stand = hash(Math.floor(x / 90), Math.floor(z / 90), 9), r = hash(gx, gz, 5);
      const sp = stand < 0.32 ? (r < 0.75 ? 'spruce' : 'birch') : stand < 0.46 ? (r < 0.7 ? 'pine' : 'birch')
        : stand < 0.56 ? (r < 0.55 ? 'oak' : 'birch') : (r < 0.1 ? 'spruce' : 'birch');
      let kind = sp !== 'birch' && models[sp + '-0'] ? sp + '-0' : birches[Math.floor(hash(gx, gz, 10) * birches.length)];
      if (kind.startsWith('birch') && edge && hash(gx, gz, 4) < 0.5 && models['birch-young-0']) kind = 'birch-young-0';
      const H0 = { 'spruce-0': [16, 12], 'pine-0': [15, 9], 'oak-0': [11, 7] }[kind] ?? (edge ? [9, 8] : [15, 8]);
      const m = models[kind], h = H0[0] + H0[1] * hash(gx, gz, 6);
      // (early autumn, Pushkin's "golden" one: about two in five birches already turning, in drifts)
      const gold = kind.startsWith('birch') && hash(gx, gz, 8) < 0.25 + 0.45 * sstep(0.35, 0.75, fract(Math.sin(Math.floor(x / 90) * 12.9 + Math.floor(z / 90) * 78.2) * 437.5));
      const tree = { x, z, y: world.heightAt(x, z) - 0.1, yaw: hash(gx, gz, 7) * Math.PI * 2, scale: h / m.height, h, kind: gold ? kind + '|gold' : kind };
      // (its placing worked out once, here, and copied as it is into every part's list after)
      tree.m = new Float32Array(16);
      new THREE.Matrix4().compose(new THREE.Vector3(x, tree.y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.yaw),
        new THREE.Vector3(tree.scale, tree.scale, tree.scale)).toArray(tree.m);
      t.push(tree);
    }
    tiles.set(key, t);
    if (tiles.size > 4200) for (const k of tiles.keys()) { tiles.delete(k); if (tiles.size < 3600) break; }
    return t;
  };
  // (the trees that stand in a box of the land, as they are planted - for the audits, which measure every building
  // against the trees round it: dev\world\tools\world_dump.mjs)
  group.userData.treesIn = (x0, z0, x1, z1) => {
    const out = [];
    for (let tj = Math.floor(z0 / TILE); tj <= Math.floor(z1 / TILE); tj++) for (let ti = Math.floor(x0 / TILE); ti <= Math.floor(x1 / TILE); ti++)
      for (const t of tileTrees(ti, tj)) if (t.x >= x0 && t.x <= x1 && t.z >= z0 && t.z <= z1) out.push({ x: t.x, y: t.y, z: t.z, h: t.h, scale: t.scale, kind: t.kind });
    return out;
  };
  // The cities' own trees (their yards', gardens' and parks': cityprops.js), drawn with the woods': the same full copy
  // near, light copy further, card far off, only those toward the view. They had each been drawn in full out to 700 m,
  // all round and into both of the sun's pictures: 40 to 120 million triangles a frame in a city (10 Nov 2026).
  const extra = new Map();                             // 'ti,tj' -> [tree]
  const extraTiles = [];                               // { x, z: the tile's middle, l: its trees }: the band past FAR's
  group.userData.addTrees = (items) => {
    const M4 = new THREE.Matrix4(), P3 = new THREE.Vector3(), Q4 = new THREE.Quaternion(), S3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    let n = 0, near = false;
    for (const it of items) {
      const kind = models[it.kind] ? it.kind : null;
      // (a kind not yet in: its trees wait for it - addKind)
      if (kind && !kinds.includes(kind)) { addKind(kind, it); continue; }
      if (!kind) continue;
      const scale = it.scale ?? 1, tree = { x: it.x, z: it.z, y: it.y, yaw: it.yaw ?? 0, scale, h: models[kind].height * scale, kind };
      tree.m = new Float32Array(16);
      M4.compose(P3.set(tree.x, tree.y, tree.z), Q4.setFromAxisAngle(UP, tree.yaw), S3.set(scale, scale, scale)).toArray(tree.m);
      const key = Math.floor(tree.x / TILE) + ',' + Math.floor(tree.z / TILE);
      let l = extra.get(key);
      if (!l) {
        extra.set(key, (l = []));
        extraTiles.push({ x: (Math.floor(tree.x / TILE) + 0.5) * TILE, z: (Math.floor(tree.z / TILE) + 0.5) * TILE, l });
      }
      l.push(tree); n++;
      if (last && Math.hypot(tree.x - last.x, tree.z - last.z) < Math.max(FAR, CITY_FAR) + TILE) near = true;
    }
    // (the lists made again at the next update - only if any of them stands within the trees' reach of the walker:
    // a city's trees come in a few thousand at a time, kilometres off, and each refill is the whole wood round him)
    if (near || !last) last = null;
    return n;
  };
  const sets = {}, reach = {}, TONES = { '': [1, 1, 1], gold: [1.75, 1.1, 0.18] };
  const allKinds = kinds.flatMap((k) => (k.startsWith('birch') ? [k, k + '|gold'] : [k]));
  const blanks = (n) => Array.from({ length: n }, () => ({ x: 0, y: -1e5, z: 0 }));
  // (a kind's copies for every band: made for the woods' own kinds now, and for a city's park trees when their models
  // come in - addKind)
  const makeSet = (kk, into = group) => {
    const [k, tone = ''] = kk.split('|'), m = models[k], look = { leafGain: TONES[tone] };
    // (a pine's or spruce's light copies: the trunk stopped inside the crown and the crown's cards grown, so far off it
    // reads as a crown on a trunk, not a bare orange pole through the canopy; seen 8 Nov 2026 past the spawn)
    const conifer = /^(pine|spruce)/.test(k), farParts = m.far ?? m.near;
    // (one card in two, each grown 1.6x, for the conifers' 220-450 m copies; one in six past 450 m: their crowns of
    // 13,000 to 40,000 leaf corners each had made up most of the 86 million triangles a frame at the spawn)
    const farM = conifer ? { ...m, far: crownedFar(farParts, 1.6) } : m;
    const lighter = { ...m, far: (conifer ? farM.far : farParts).map((p) => (p.kind === 'leaves' ? { ...p, geometry: (p.geometry.userData.thin ??= thinCards(p.geometry)) } : p)) };
    // (the mid copy: the close leaves one in three, each grown by the root of three so the crown is as full as it was,
    // on the far copy's trunk and boughs - a birch's close bark alone is 24,000 triangles, its far bark 1,200)
    const midM = m.near && m.far ? { ...m, near: [...m.far.filter((p) => p.kind !== 'leaves'),
      ...m.near.filter((p) => p.kind === 'leaves').map((p) => ({ ...p, geometry: (p.geometry.userData.mid ??= thinCards(p.geometry, 3, Math.sqrt(3))) }))] } : m;
    const COPY = { full: [m, m.near ? 'near' : 'far'], mid: [midM, m.near ? 'near' : 'far'], light: [farM, farM.far ? 'far' : 'near'], lighter: [lighter, 'far'], card: [lighter, 'far'] };
    // (how far any of its copies reaches from its root, at scale 1: a sphere about a point of its trunk - cull below)
    reach[kk] = reachOf([m.near, m.far, farM.far, lighter.far, midM.near]);
    sets[kk] = BANDS.map((b) => {
      const [dm, dw] = COPY[b.draw], items = blanks(b.cap);
      // (the copies drawn: throwing their own shadow, or leaving it to the lighter copies drawn into the sun's pictures
      // alone, or throwing none)
      const draw = share(placeCopies(dm, dw, items, U, { bough: 1.0, look, shadow: b.self }));
      draw.name = kk + '.' + b.draw + '-' + b.to;
      // (a band whose copies throw their own shadow: drawn into the view only as far as the view reaches - the trees
      // out of it, all round within 30 m, drawn into the sun's pictures alone; cull below)
      if (b.self && b.draw !== 'card') for (const mesh of draw.children) mesh.onBeforeRender = selfCount;
      if (!b.self) for (const mesh of draw.children) mesh.userData.noCast = true;
      if (b.draw === 'mid') for (const mesh of draw.children) mesh.name = mesh.name.replace('.near.', '.mid.');
      // (far off, a leaf card's picture is shrunk until its alpha averages under the cut and the crown goes bare:
      // a lower cut for the light copies keeps their leaves)
      if (b.draw !== 'full' && b.draw !== 'mid') for (const mesh of draw.children) if (/leaves/.test(mesh.name)) { mesh.material.alphaTest = 0.12; mesh.material.needsUpdate = true; }
      // (a tone of its own program: three builds one program per cache key and its uniforms only once, so the gold copies
      // would otherwise be drawn with the green copies' leaf gain)
      if (tone) for (const mesh of draw.children) {
        const base = mesh.material.customProgramCacheKey?.() ?? '';
        mesh.material.customProgramCacheKey = () => base + '-' + tone;
      }
      let cast = null;
      if (b.cast && !b.self) {
        const [cm, cw] = COPY[b.cast];
        cast = share(placeCopies(cm, cw, items, U, { bough: 1.0, castOnly: true }));
        cast.name = kk + '.' + b.cast + '-' + b.to + '.sun';
        // (into the sun's near picture only those inside its reach, into the far one every one - cullSun)
        for (const mesh of cast.children) mesh.onBeforeRender = castCount;
        // (too far off to shade the ground round the walker: the far picture alone - sunshadow.js noCastNear)
        if (b.from >= SUN_NEAR) for (const mesh of cast.children) { mesh.layers.set(2); mesh.userData.noCastNear = true; }
      }
      into.add(draw); if (cast) into.add(cast);
      return { draw, cast };
    });
  };
  for (const kk of allKinds) makeSet(kk);
  // (Refilled when the walker has gone 4 m or the view has turned well away from where it last looked. It had refilled
  // on every frame the view turned at all - every frame the mouse moved - placing each tree once for each part of its
  // model, up to 900 m round: 200 ms at a time.)
  // (the parts of a copy share one list of places - share: written and sent to the card once)
  const fill = (g, list, cap, more) => {
    const n0 = Math.min(cap, list.length), n = more ? Math.min(cap, n0 + more.length) : n0;
    let im = null;
    g.children.forEach((mesh) => {
      if (mesh.instanceMatrix !== im) {
        im = mesh.instanceMatrix;
        const A = im.array;
        for (let i = 0; i < n0; i++) A.set(list[i].m, i * 16);
        for (let i = n0; i < n; i++) A.set(more[i - n0].m, i * 16);
        im.clearUpdateRanges?.(); im.addUpdateRange?.(0, Math.max(1, n) * 16); im.needsUpdate = true;
      }
      mesh.count = n; mesh.visible = n > 0;
      mesh.userData.nAll = n;
    });
  };
  // (two lists a band: the trees toward the view, drawn; and those close behind it, which are not seen but whose shadows
  // fall forward into it - only their shadow copies drawn, where the band has them)
  const lists = {}, behind = {};
  for (const k of allKinds) { lists[k] = BANDS.map(() => []); behind[k] = BANDS.map(() => []); }
  // (a kind the woods have not got - the cities' limes, maples, poplars and lilacs, loaded once the cities come in: the
  // park trees' own models, countryside.js PARK_MODELS - taken in when its first trees are added)
  // (its copies made out of sight and their programs - the scene's, the sun's, the far pictures' - made in the background
  // first: made as they were first drawn, the frame waited while the card made each, five to ten seconds of the walk
  // held still just after it opened - 15 Nov 2026. Its trees wait for it, then come in.)
  const coming = new Map();                            // kind -> the trees waiting for it
  const addKind = (k, item) => {
    if (kinds.includes(k) || !models[k]) return;
    const wait = coming.get(k);
    if (wait) { wait.push(item); return; }
    coming.set(k, [item]);
    const hold = new THREE.Group(); hold.name = 'woods-coming-' + k;
    timed('woods: a kind made', () => makeSet(k, hold));
    hold.updateMatrixWorld(true);
    // (and its pictures decoded, should their decoded copies have been let go: its far picture is drawn from them at
    // once, and its trees sent up with them - pictures.js)
    const made = [compileView(hold), compileShadow(hold), compileBake(k), picturesReady(hold, { pixels: true })];
    Promise.all(made).catch(() => {}).then(() => {
      for (const o of [...hold.children]) group.add(o);
      kinds.push(k); allKinds.push(k);
      lists[k] = BANDS.map(() => []); behind[k] = BANDS.map(() => []);
      if (baked) bakeKinds(...baked, [k]);
      const items = coming.get(k); coming.delete(k);
      group.userData.addTrees(items);
      last = null;
    });
  };
  // (the far pictures' programs for a kind, as bakeKinds draws it: made in the background)
  const compileBake = (k) => {
    if (!baked) return Promise.resolve();
    const [renderer, lights, fog] = baked;
    if (!renderer.compileAsync) return Promise.resolve();
    const scene = new THREE.Scene(); scene.fog = fog;
    for (const l of lights) { const c = l.clone(); scene.add(c); if (c.isDirectionalLight) scene.add(c.target); }
    const m = models[k], conifer = /^(pine|spruce)/.test(k), farParts = m.far ?? m.near;
    const src = { ...m, far: conifer ? crownedFar(farParts, 1.6) : farParts };
    const g = placeCopies(src, 'far', [{ x: 0, y: -2600, z: 0, yaw: 0, scale: 1 }], U, { bough: 0, sway: 0, look: { leafGain: TONES[''] }, texOf: (t) => t });
    scene.add(g); scene.updateMatrixWorld(true);
    const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    const prev = renderer.getRenderTarget();
    let p;
    renderer.setRenderTarget(rt);
    try { p = renderer.compileAsync(scene, cam, scene); } catch { p = Promise.resolve(); } finally { renderer.setRenderTarget(prev); }
    return p.catch(() => {}).then(() => { g.traverse((o) => { if (o.isInstancedMesh) o.dispose?.(); }); rt.dispose(); });
  };
  const fwd = new THREE.Vector3();
  let last = null, nearList = [];
  const SLACK = 0.6, CLOSE = 30;                       // (radians beyond the view's sides; trees this near always drawn)
  // (cam: the view; sun: the camera of the sun's near picture, when it is drawn this frame)
  group.userData.update = (pos, cam, sun = null) => { const end = span('woods: lists made'); try { upd(pos, cam, sun); cull(cam); cullSun(sun); } finally { end(); } };
  const upd = (pos, cam, sun) => {
    let yaw = 0, half = Math.PI;
    if (cam) {
      cam.getWorldDirection(fwd); yaw = Math.atan2(fwd.x, -fwd.z);
      // (the view's half width from its own projection: the scene sets it directly, not by fov and aspect)
      const e = cam.projectionMatrix.elements, off = Math.abs(e[8]);
      half = Math.atan((1 + off) / Math.abs(e[0])) + Math.abs(fwd.y) * 0.8;   // (looking down: more of the ground round)
    }
    const wrapA = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
    const moved = !last || Math.hypot(pos.x - last.x, pos.z - last.z) > 4 || Math.abs(wrapA(yaw - last.yaw)) > SLACK * 0.5 || half > last.half + 0.05;
    if (!moved) return;
    last = { x: pos.x, z: pos.z, yaw, half };
    const wide = half + SLACK;
    for (const k of allKinds) for (let i = 0; i < NB; i++) { lists[k][i].length = 0; behind[k][i].length = 0; }
    nearList = [];
    const r = Math.ceil(FAR / TILE), ci = Math.floor(pos.x / TILE), cj = Math.floor(pos.z / TILE);
    for (let tj = cj - r; tj <= cj + r; tj++) for (let ti = ci - r; ti <= ci + r; ti++) {
      const dx = Math.max(0, Math.abs((ti + 0.5) * TILE - pos.x) - TILE / 2), dz = Math.max(0, Math.abs((tj + 0.5) * TILE - pos.z) - TILE / 2);
      if (Math.hypot(dx, dz) > FAR) continue;
      // (a whole tile out of the view's wedge, by the angle its corners span)
      const tcx = (ti + 0.5) * TILE - pos.x, tcz = (tj + 0.5) * TILE - pos.z, td = Math.hypot(tcx, tcz);
      if (cam && td > TILE && Math.abs(wrapA(Math.atan2(tcx, -tcz) - yaw)) > wide + Math.asin(Math.min(1, TILE * 0.75 / td))) continue;
      const own = tileTrees(ti, tj), more = extra.get(ti + ',' + tj);
      for (let q = 0, nq = own.length + (more ? more.length : 0); q < nq; q++) {
        const t = q < own.length ? own[q] : more[q - own.length];
        const ex = t.x - pos.x, ez = t.z - pos.z, d = Math.hypot(ex, ez);
        if (d > FAR) continue;
        if (d < 25) nearList.push(t);
        const off = cam && Math.abs(wrapA(Math.atan2(ex, -ez) - yaw)) > wide + Math.atan(t.h / d);
        if (off && d > CLOSE) continue;
        let b = 0;
        while (b < NB - 1 && d >= BANDS[b].to) b++;
        // (out of the view but close: drawn all the same where its own copy throws its shadow; else its shadow copy only)
        if (off && !BANDS[b].self) { if (BANDS[b].cast) behind[t.kind][b].push(t); } else lists[t.kind][b].push(t);
      }
    }
    // (the cities' own trees past FAR, out to CITY_FAR, toward the view; those within FAR were the tiles' above)
    if (CITY_FAR) {
      for (const T of extraTiles) {
        const tcx = T.x - pos.x, tcz = T.z - pos.z, td = Math.hypot(tcx, tcz);
        if (td + TILE < FAR || td - TILE > CITY_FAR) continue;
        if (cam && td > TILE && Math.abs(wrapA(Math.atan2(tcx, -tcz) - yaw)) > wide + Math.asin(Math.min(1, TILE * 0.75 / td))) continue;
        for (const t of T.l) {
          const ex = t.x - pos.x, ez = t.z - pos.z, d = Math.hypot(ex, ez);
          if (d <= FAR || d > CITY_FAR) continue;
          if (cam && Math.abs(wrapA(Math.atan2(ex, -ez) - yaw)) > wide + Math.atan(t.h / d)) continue;
          lists[t.kind][CB].push(t);
        }
      }
      // (for a check: how many it draws, and any its band could not hold)
      let n = 0, over = 0;
      for (const k of allKinds) { const m = lists[k][CB].length; n += Math.min(m, BANDS[CB].cap); over += Math.max(0, m - BANDS[CB].cap); }
      group.userData.cityFar = { far: CITY_FAR, drawn: n, over };
    }
    for (const k of allKinds) for (let b = 0; b < NB; b++) {
      const s = sets[k][b];
      // (a band's own copies placed by cull, as far as the view reaches, where there is a view)
      if (!cam || BANDS[b].draw === 'card') fill(s.draw, lists[k][b], BANDS[b].cap);
      // (and the shadow copies by cullSun, those inside the sun's near picture first, where it is drawn)
      if (s.cast && !sun) fill(s.cast, lists[k][b], BANDS[b].cap, behind[k][b]);
    }
    listsMade++;
  };
  // THE VIEW'S OWN REACH (19 Nov 2026). The lists are made again only when the walker has gone 4 m or turned a third of a
  // radian, so they hold every tree in a wedge 0.6 radians wider than the view on either side - near half the circle -
  // and each copy in them was drawn whole, every leaf of the full copies out to 220 m, though only those inside the view
  // can show: in the thick woods by the pond 140 million triangles a frame, the card's whole frame (17.8 ms at 1080p),
  // and more than half of them trees out of the view. Every frame the view moves, each band's trees are taken against
  // the view's six sides (a sphere round each, as far as any of its copies reaches, wind and all) and only those inside
  // it are drawn: the same trees in the picture, to the pixel. A band whose own copies throw its shadow keeps every
  // tree of its list for the sun's two pictures (their order: those in the view first; selfCount).
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), seenCam = new Float64Array(32);
  let listsMade = 0, culledFor = -1, viewCam = null;
  // (kind -> each band's trees drawn in the view as last placed, and a second list to make the next in; the trees out of
  // it, for a band that throws its own shadow)
  const shownIn = {}, nextIn = {}, outOf = [];
  const cull = (cam) => {
    if (!cam) { viewCam = null; return; }
    viewCam = cam;
    // (nothing to do while neither the lists nor the view have changed)
    const W = cam.matrixWorld.elements, P = cam.projectionMatrix.elements;
    let same = culledFor === listsMade;
    for (let i = 0; i < 16; i++) {
      if (seenCam[i] !== W[i]) { seenCam[i] = W[i]; same = false; }
      if (seenCam[16 + i] !== P[i]) { seenCam[16 + i] = P[i]; same = false; }
    }
    if (same) return;
    const fresh = culledFor !== listsMade;
    culledFor = listsMade;
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const pl = frustum.planes;
    for (const k of allKinds) {
      const R = reach[k], was = (shownIn[k] ??= BANDS.map(() => [])), next = (nextIn[k] ??= BANDS.map(() => []));
      for (let b = 0; b < NB; b++) {
        const B = BANDS[b];
        if (B.draw === 'card') continue;
        const L = lists[k][b], inV = next[b], outV = B.self ? outOf : null;
        inV.length = 0; outOf.length = 0;
        for (let q = 0; q < L.length; q++) {
          const t = L[q], cy = t.y + R.cy * t.scale, r = -(R.r * t.scale + 2);
          let ok = true;
          for (let j = 0; j < 6; j++) { const n = pl[j].normal; if (n.x * t.x + n.y * cy + n.z * t.z + pl[j].constant < r) { ok = false; break; } }
          if (ok) inV.push(t); else if (outV) outV.push(t);
        }
        // (the same trees as last placed: nothing sent again)
        const prev = was[b];
        if (!fresh && prev.length === inV.length) { let eq = true; for (let q = 0; q < inV.length; q++) if (prev[q] !== inV[q]) { eq = false; break; } if (eq) continue; }
        was[b] = inV; next[b] = prev;
        const s = sets[k][b];
        fill(s.draw, inV, B.cap, outV);
        for (const mesh of s.draw.children) mesh.userData.nIn = Math.min(inV.length, B.cap);
      }
    }
    outOf.length = 0;
  };
  // (a band's own copies drawn into the view only as far as it reaches; into the sun's pictures, every one - cull)
  function selfCount(renderer, scene, camera) { this.count = camera === viewCam && this.userData.nIn !== undefined ? this.userData.nIn : (this.userData.nAll ?? this.count); }
  // THE SUN'S NEAR PICTURE (19 Nov 2026). A band whose shadow its lighter copies throw (60 to 220 m off on a desktop) has
  // them drawn into both of the sun's pictures; the near one reaches some 30 m round the walker, and 30 m more toward
  // the sun, and of the 1,700 trees whose copies went into it by the pond - 9 million triangles - hardly any stand in
  // it. Their order now: those inside the near picture's reach first, and only those drawn into it; the far picture
  // draws every one, as before. A tree out of a picture's reach draws nothing in it: the same shadows.
  const sunFr = new THREE.Frustum(), sunVp = new THREE.Matrix4(), seenSun = new Float64Array(32);
  let sunFor = -1, sunCam = null;
  const nearOf = [], restOf = [];
  const cullSun = (sun) => {
    sunCam = sun;
    if (!sun) { sunFor = -1; return; }
    const W = sun.matrixWorld.elements, P = sun.projectionMatrix.elements;
    let same = sunFor === listsMade;
    for (let i = 0; i < 16; i++) {
      if (seenSun[i] !== W[i]) { seenSun[i] = W[i]; same = false; }
      if (seenSun[16 + i] !== P[i]) { seenSun[16 + i] = P[i]; same = false; }
    }
    if (same) return;
    sunFor = listsMade;
    sunFr.setFromProjectionMatrix(sunVp.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse));
    const pl = sunFr.planes;
    for (const k of allKinds) {
      const R = reach[k];
      for (let b = 0; b < NB; b++) {
        const s = sets[k][b];
        if (!s.cast) continue;
        nearOf.length = 0; restOf.length = 0;
        for (const L of [lists[k][b], behind[k][b]]) for (let q = 0; q < L.length; q++) {
          const t = L[q], cy = t.y + R.cy * t.scale, r = -(R.r * t.scale + 2);
          let ok = true;
          for (let j = 0; j < 6; j++) { const n = pl[j].normal; if (n.x * t.x + n.y * cy + n.z * t.z + pl[j].constant < r) { ok = false; break; } }
          (ok ? nearOf : restOf).push(t);
        }
        fill(s.cast, nearOf, BANDS[b].cap, restOf);
        for (const mesh of s.cast.children) mesh.userData.nNear = Math.min(nearOf.length, BANDS[b].cap);
      }
    }
    nearOf.length = 0; restOf.length = 0;
  };
  function castCount(renderer, scene, camera) { this.count = camera === sunCam && this.userData.nNear !== undefined ? this.userData.nNear : (this.userData.nAll ?? this.count); }
  // ---- the far trees as pictures (impostors): past MID m each tree is one card facing the camera, its picture drawn once
  // from the tree's own light copy, four ways round. The light copies there had been some 35 million triangles a frame,
  // most of the woods' cost (measured 8 Nov 2026 at the spawn: the woods 8-12 ms of a frame, vertex bound).
  let baked = null;                                 // (what bake was given: a kind taken in later is drawn into a picture too)
  group.userData.bake = (renderer, lights, fog = null) => { baked = [renderer, lights, fog]; bakeKinds(renderer, lights, fog, allKinds); };
  const bakeKinds = (renderer, lights, fog, which) => { const end = span('woods: kinds drawn ' + which.length); try { bakeK(renderer, lights, fog, which); } finally { end(); } };
  const bakeK = (renderer, lights, fog, which) => {
    const COLS = 4, CW = 256, CH = 384, GUT = 32;   // (GUT px empty either side of each view: up to mip 4 none bleeds)
    const scene = new THREE.Scene();
    // (the land's own haze set here too - at these few metres it changes no pixel: with it the trees are drawn by the
    // very programs the land draws them with, made already; without, each kind's were made again here, for this
    // picture alone, while the first frame waited)
    scene.fog = fog;
    for (const l of lights) { const c = l.clone(); scene.add(c); if (c.isDirectionalLight) { c.position.set(-0.45, 0.6, 1).multiplyScalar(100); c.target.position.set(0, 0, 0); scene.add(c.target); } }
    const prevRT = renderer.getRenderTarget(), prevVP = new THREE.Vector4(), prevSc = new THREE.Vector4(), scOn = renderer.getScissorTest();
    renderer.getViewport(prevVP); renderer.getScissor(prevSc);
    const prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), auto = renderer.autoClear;
    // (each tree's textures as its model has them: a texOf given, so the bark's uniforms are this picture's own -
    // models.js windMaterial)
    const texOf = (t) => t;
    for (const kk of which) {
      const [k, tone = ''] = kk.split('|'), m = models[k], look = { leafGain: TONES[tone] };
      const conifer = /^(pine|spruce)/.test(k), farParts = m.far ?? m.near;
      const src = { ...m, far: conifer ? crownedFar(farParts, 1.6) : farParts };
      // (the model's extent, from its far parts)
      const box = new THREE.Box3();
      for (const p of src.far) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
      const hw = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z) * 1.02, h0 = box.min.y, h1 = box.max.y;
      const Y = -2600;                             // (out of every shadow picture's reach: lit in the open)
      const cam = new THREE.OrthographicCamera(-hw, hw, h1 - h0, 0, 0.1, hw * 4);
      cam.updateProjectionMatrix();
      cam.position.set(0, Y + h0, hw * 2); cam.lookAt(0, Y + h0, 0); cam.updateMatrixWorld(true);
      // (its own picture, mipmapped as it is drawn: three makes the levels after each draw into it)
      const rt = new THREE.WebGLRenderTarget(CW * COLS, CH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true });
      rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
      renderer.setScissorTest(true);
      for (let v = 0; v < COLS; v++) {
        const g = placeCopies(src, 'far', [{ x: 0, y: Y, z: 0, yaw: v * Math.PI / 2, scale: 1 }], U, { bough: 0, sway: 0, look, texOf });
        scene.add(g);
        renderer.setScissor(v * CW, 0, CW, CH); renderer.setViewport(v * CW, 0, CW, CH); renderer.clear();
        renderer.setViewport(v * CW + GUT, 0, CW - 2 * GUT, CH); renderer.render(scene, cam);
        scene.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose?.(); });
      }
      renderer.setScissorTest(false);
      const tex = rt.texture;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTex: { value: tex }, uSize: { value: new THREE.Vector2(hw * 2, h1 - h0) }, uBase: { value: h0 }, uSunDir: U.uSunDir, uCols: { value: COLS }, uTime: U.uTime, uRise: U.uRise,
          uGut: { value: GUT / CW }, uMaxLod: { value: Math.log2(GUT) - 1 } },
        vertexShader: IMPOSTOR_VERT, fragmentShader: IMPOSTOR_FRAG, side: THREE.DoubleSide,
      });
      const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
      BANDS.forEach((b, i) => {
        if (b.draw !== 'card') return;
        const mesh = new THREE.InstancedMesh(quad, mat, b.cap);
        mesh.count = 0; mesh.frustumCulled = false; mesh.name = kk + '.impostor'; mesh.userData.noCast = true;
        const dist = sets[kk][i].draw;
        for (const c of [...dist.children]) { dist.remove(c); c.dispose?.(); }
        dist.add(mesh);
      });
    }
    renderer.setRenderTarget(prevRT); renderer.setViewport(prevVP); renderer.setScissor(prevSc); renderer.setScissorTest(scOn);
    renderer.setClearColor(prevClear, prevA); renderer.autoClear = auto;
    last = null;                                   // (refill at once, into the pictures)
  };
  group.userData.solidNear = () => nearList.map((t) => ({ x: t.x, z: t.z, r: (t.kind.startsWith('oak') ? 0.5 : 0.18) + t.h * 0.01 }));
  return group;
}
