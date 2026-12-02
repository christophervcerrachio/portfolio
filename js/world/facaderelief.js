// The house fronts in relief: round every window its surround (architrave) standing 5 cm proud of the wall with its
// sides, a stone sill under it, a cornice along the top of every front and a string course over the ground floor - each
// cut from the front's own picture at its own place, so the moulding painted in the picture is the moulding modelled.
// Built only near the camera, tile by 400 m tile, from the walls city_blender.py lists (<city>-relief/<tile>.json): the
// cities have some 780,000 walls and millions of windows, gigabytes if every one were in the models. The window maps'
// bays and storey bands (windows/bays.json, from dev\world\cities\facade-bays.json) place each window as the houses'
// own walls placed it.
// A front measured to its openings (bays.json 'frames': each window's painted frame inside its hole) has its windows'
// frames as models of their own (fronts/<front>.glb: dev\world\cities\fixtures\frames_blender.py), each set at the back
// of its hole on the glass, stretched to the hole as the picture is; the glass behind is the picture's own window, from
// its painted frame's place, and the hole's sides the picture's own reveal.
import * as THREE from 'three';
import { interiors } from './interiors.js';
import { openingsOf } from './openings.js';
import { arrive, inBulk, makingArrival } from './arrive.js';
import { gltfLoader } from '../gltf.js';
import { timed } from '../loadreport.js';
import { receiveSun } from '../backdrops/sunshadow.js';
import { styleNow } from '../retro.js';
import { segments, layoutOf } from './facademods.js';

const DIR = 'assets/world/cities/';
// ---- the relief's blocks of numbers (1 Dec 2026)
// A tile's positions, normals, uvs and colours are millions of numbers, written a corner at a time into lists - for
// every material of every cell one of each. A list had grown by doubling, a new block twice the size with the old one
// copied in and dropped: 5,095 MB of blocks made between the walk's start and the blue Moscow front for the 1,900 MB of
// relief built (live v0.0.185, dev\world\heap186), the page's memory holding the dropped ones until the browser
// collected them. Now a list grows in pieces, each twice the one before, none copied as the list grows; done, its
// numbers are copied once into a block of their exact length and its pieces go back to a store, which the next list
// takes its own from. The block goes back to the store too, once the card has its copy.
// (the store: blocks kept by their size - a quarter of an octave apart - up to STORE_MAX bytes, and all of them let go
// once nothing has been taken from it or given back for STORE_IDLE ms: the relief built, the store holds nothing. A
// block let go - one the store has no room for, or the store's own as it empties - gives its memory back at once:
// dropped and left for the browser to collect when it next looks, the page's memory in the 25 s at the blue Moscow
// front had read higher than v0.0.185's, 1 Dec 2026)
const STORE_MAX = 256 * 1048576, STORE_IDLE = 10000;
const STORE = { bins: new Map(), bytes: 0, at: 0, made: 0 };
/** the store's size for a block of `bytes`: the least of 4 KB x 2^(c/4), rounded up to 64 bytes, that holds them */
function sizeFor(bytes) {
  let c = Math.max(0, Math.floor(4 * Math.log2(Math.max(bytes, 4096) / 4096)) - 1), s;
  while ((s = Math.ceil(4096 * 2 ** (c / 4) / 64) * 64) < bytes) c++;
  return s;
}
/** a block of at least `bytes`, from the store - of its own size or up to two sizes larger - or made */
function takeBlock(bytes) {
  STORE.at = performance.now();
  const s0 = sizeFor(bytes);
  for (let s = s0, up = 0; up < 3; up++, s = sizeFor(s + 1)) {
    const l = STORE.bins.get(s);
    if (l?.length) { STORE.bytes -= s; return l.pop(); }
  }
  STORE.made += s0;
  return new ArrayBuffer(s0);
}
/** a block's memory given back at once: the block handed on to an empty one (ArrayBuffer transfer), itself left empty */
function freeBlock(b) {
  try { b.transfer?.(0); } catch { /* (a browser without it: the block left for the collector, as before) */ }
}
function giveBlock(b) {
  STORE.at = performance.now();
  if (STORE.bytes + b.byteLength > STORE_MAX) { freeBlock(b); return; }
  let l = STORE.bins.get(b.byteLength); if (!l) STORE.bins.set(b.byteLength, (l = []));
  l.push(b); STORE.bytes += b.byteLength;
}
// (a block handed to the card back to the store once the card has its copy: nothing reads it again - as letGo,
// citytiles.js)
const BACK = function () { const v = this.array; this.array = null; if (v) giveBlock(v.buffer); };
// (a list of floats in pieces of the store's, the first 1,024 floats and each after it twice the one before, up to
// 4 MB: written as they come, never copied as the list grows. Read as it was - push, pushAll, take and `.a` after a
// take, `.length` - each corner's numbers in one piece)
// (22 Nov 2026: its values taken as they are passed, not gathered into a list first - a list a call, five or six calls
// a corner, had been a good part of a tile's building - and a model's corners, thousands at a time, written straight
// into it: take, below. The same numbers in the same places)
const PIECE0 = 1024, PIECE_MAX = 1048576, NONE = new Float32Array(0);
class Floats {
  constructor() { this.ps = []; this.ns = []; this.a = NONE; this.at = 0; this.n0 = 0; }
  /** its numbers so far (the pieces filled, and the one being filled) */
  get length() { return this.n0 + this.at; }
  /** the piece being filled, with room for m more at its end: the next begun if it has not */
  room(m) {
    if (this.ps.length) { this.ns.push(this.at); this.n0 += this.at; }
    const a = new Float32Array(takeBlock(4 * Math.max(m, this.ps.length ? Math.min(PIECE_MAX, 2 * this.a.length) : PIECE0)));
    this.ps.push(a); this.a = a; this.at = 0;
    return a;
  }
  push(a, b, c) {
    const m = arguments.length; if (m === 0) return;
    const A = this.a.length - this.at >= m ? this.a : this.room(m), i = this.at;
    A[i] = a; if (m > 1) { A[i + 1] = b; if (m > 2) { A[i + 2] = c; for (let j = 3; j < m; j++) A[i + j] = arguments[j]; } }
    this.at = i + m;
  }
  /** an array's values added at the end, a piece's room at a time */
  pushAll(v) {
    for (let o = 0; o < v.length;) {
      const A = this.a.length > this.at ? this.a : this.room(1), k = Math.min(v.length - o, A.length - this.at);
      A.set(k === v.length ? v : v.subarray(o, o + k), this.at);
      this.at += k; o += k;
    }
  }
  /** room for m more at the end, in one piece and 0 until written: the index they start at, the caller writing them
   *  into `.a` (read after this call) */
  take(m) {
    const A = this.a.length - this.at >= m ? this.a : this.room(m), at = this.at;
    A.fill(0, at, at + m);
    this.at = at + m;
    return at;
  }
  /** its pieces in order, each with how far it is filled: the list left empty, the pieces the caller's */
  out() {
    const ps = this.ps, ns = this.ns;
    if (ps.length) ns.push(this.at);
    this.ps = []; this.ns = []; this.a = NONE; this.at = 0; this.n0 = 0;
    return [ps, ns];
  }
  /** its pieces back to the store, unread */
  drop() { for (const p of this.out()[0]) giveBlock(p.buffer); }
}
// (a piece's bounds - its box, and the sphere round the box's middle out to its farthest point - worked out as three.js
// works them out, number for number, a slice of points at a time: worked out whole, a cell's ironwork - its balconies'
// railings, some 700,000 points - had been the longest step of a tile's building)
// (1 Dec 2026: each slice's loop a plain function of its own, the generator only stepping them - the browser makes a
// generator's own loops fast late if at all: the bounds of six of the Kremlin's tiles had taken half a second, the most
// of handing a tile's lists over)
const SLICE = 3 * 100000;
function boxPart(p, i, j, b) {
  let lx = b[0], ly = b[1], lz = b[2], hx = b[3], hy = b[4], hz = b[5];
  for (; i < j; i += 3) {
    lx = Math.min(lx, p[i]); ly = Math.min(ly, p[i + 1]); lz = Math.min(lz, p[i + 2]);
    hx = Math.max(hx, p[i]); hy = Math.max(hy, p[i + 1]); hz = Math.max(hz, p[i + 2]);
  }
  b[0] = lx; b[1] = ly; b[2] = lz; b[3] = hx; b[4] = hy; b[5] = hz;
}
function reachPart(p, i, j, cx, cy, cz, r2) {
  for (; i < j; i += 3) { const dx = cx - p[i], dy = cy - p[i + 1], dz = cz - p[i + 2]; r2 = Math.max(r2, dx * dx + dy * dy + dz * dz); }
  return r2;
}
function* boundsOf(geo, p) {
  const n = p.length, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += SLICE) { boxPart(p, i, Math.min(n, i + SLICE), b); if (i + SLICE < n) yield; }
  const box = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])), c = box.getCenter(new THREE.Vector3());
  let r2 = 0;
  for (let i = 0; i < n; i += SLICE) { r2 = reachPart(p, i, Math.min(n, i + SLICE), c.x, c.y, c.z, r2); if (i + SLICE < n) yield; }
  geo.boundingBox = box; geo.boundingSphere = new THREE.Sphere(c, Math.sqrt(r2));
}
// (a list's numbers in one block of their exact length, the pieces back to the store as each is copied: a generator, a
// slice at a time - the copies of a tile of the centre's relief are some 130 MB)
function* floatsOf(L) {
  const n = L.length, out = new Float32Array(takeBlock(4 * n), 0, n), [ps, ns] = L.out();
  for (let i = 0, o = 0, d = 0; i < ps.length; i++) {
    const p = ps[i], k = ns[i];
    out.set(k === p.length ? p : p.subarray(0, k), o); o += k;
    giveBlock(p.buffer);
    if ((d += k) >= 4 * SLICE) { d = 0; yield; }
  }
  return out;
}
const NEAR = 380;               // (m: the relief is built for the tiles within this of the camera)
const CELL = 200;               // (each tile's relief in cells of 200 m, each drawn while the camera is within SHOW m of its middle: every wall
// within CUT of the camera in a drawn cell)
let SHOW = 320;
const PROUD = 0.08, SILL = 0.15, CORN = 0.35, COURSE = 0.08;
const SNUG = 0.75;              // (px: an arch's inner curve inside the arch its window map cuts - arched())
// (each window a hole through the wall near the camera, REC deep, its sides plaster and its glass at the back, the
// rooms seen through it - the wall's own material leaves the hole open within CUT m: interiors.js `cut`)
export const REC = 0.25;
export let CUT = 150;
// (the windows' frames: in cells of FCELL m of their own, each drawn while the camera is within FRAMES_NEAR m of it and
// the holes are open there - farther, a frame is a pixel and the picture's own frame on the glass does as well)
const FCELL = 50, FRAMES_NEAR = 60;
/** The relief's reach for this machine (hardware.js reliefNear): built within `near` m, drawn within a little less, the
 *  windows open as holes within less again. Call before the fronts' materials are made (cityblocks.js). */
export function reliefReach(near) {
  SHOW = Math.min(320, Math.max(60, near - 60)); CUT = Math.min(150, Math.max(40, SHOW - 20));
}

/** An arched opening's head, x0..x1 wide in the picture with its crown at y0, the arch rising `f` of half the width
 *  (1: a half circle): { ys: the row it springs from, pts: [x, y, out x, out y] along it from its left springing to
 *  its right - px of the picture, the last two the way out from the arch's middle }. dev\world\cities\facade-bays.json. */
function archOf(x0, x1, y0, f, n) {
  const a = (x1 - x0) / 2, r = f * a, R = (a * a + r * r) / (2 * r), xc = (x0 + x1) / 2, cy = y0 + R, ph = Math.asin(Math.min(1, a / R));
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = -ph + 2 * ph * i / n, sn = Math.sin(t), cs = Math.cos(t); pts.push([xc + R * sn, cy - R * cs, sn, -cs]); }
  return { ys: y0 + r, pts };
}

/** A reveal for a window of a front measured to its holes (bays.json 'frames') whose picture shows none of its own on
 *  that face: the nearest window's of the same storey that shows one, upright as the picture has it. kind 'side': its
 *  strip from the hole's edge at the wall to the frame's at the glass, as [wall's foot, frame's foot, frame's head,
 *  wall's head]; 'head': its soffit, as [wall's left, wall's right, frame's right, frame's left] - px of the picture;
 *  null if none does. */
function borrowed(fb, ci, ry0, ry1, kind = 'side') {
  const cache = (fb._borrowed ??= {}), key = kind + ci;
  if (key in cache) return cache[key];
  const mid = (fb.cols[ci][0] + fb.cols[ci][1]) / 2;
  let best = null, bd = Infinity;
  for (const [y0, y1, cs] of fb.rows) {
    if (y1 < ry0 || y0 > ry1) continue;                       // (another storey)
    for (const c of cs) {
      const g = fb.frames?.[c]; if (!g || c === ci) continue;
      const [x0, x1] = fb.cols[c], d = Math.abs((x0 + x1) / 2 - mid);
      if (d >= bd) continue;
      if (kind === 'head') { if (g[1] - y0 >= 2) { bd = d; best = [[x0, y0], [x1, y0], [g[2], g[1]], [g[0], g[1]]]; } continue; }
      const s = g[0] - x0 >= 2 ? [x0, g[0]] : x1 - g[2] >= 2 ? [x1, g[2]] : null;
      if (s) { bd = d; best = [[s[0], y1], [s[1], g[3]], [s[1], g[1]], [s[0], y0]]; }
    }
  }
  return (cache[key] = best);
}

/** Each front's storey bands from the street up, st storeys high: [[y0 px, y1 px, metres], ...] (dev\world\facade_bays.py
 *  bands_for). A front laid to its city's storey grid (bays.json 'grid', 24 Nov 2026: grid180.py) has its bands at the
 *  grid's lengths - the ground band G m, each middle one U, the top one T, a one-storey wall's cornice band C - never
 *  stretched to the house, so the windows of houses joined in a row stand in line. */
function bandsFor(fb, st, storey) {
  const B = fb.bands, gr = fb.grid;
  if (gr) {
    if (st <= 1) return [[B.ground[0], B.ground[1], gr.G], [B.top[0], fb.eaves, gr.C]];
    const out = [[B.ground[0], B.ground[1], gr.G]];
    for (let i = 0; i < st - 2; i++) out.push([B.mid[0], B.mid[1], gr.U]);
    out.push([B.top[0], B.top[1], gr.T]);
    return out;
  }
  let seq;
  if (st <= 1) {
    // (a one-storey wall's top band ends at the front's 'eaves' where it was measured: facade_bays.py)
    const topWin = Math.min(...fb.rows.map((r) => r[0]));
    seq = [B.ground, [B.top[0], fb.eaves ?? Math.max(B.top[0] + 20, topWin - 12)]];
  } else if (st === 2) seq = [B.ground, B.top];
  else { seq = [B.ground]; for (let i = 0; i < st - 2; i++) seq.push(B.mid); seq.push(B.top); }
  const hs = seq.map(([a, b]) => (b - a) * fb.my), k = st * storey / hs.reduce((s, v) => s + v, 0);
  return seq.map(([a, b], i) => [a, b, hs[i] * k]);
}

export function buildFacadeRelief(U, { base = '', cities = ['spb', 'moscow'], materials, near = NEAR, heightAt = null, ground = null, housesIn = null } = {}) {
  // (the steps before the doors are made of the pavements' own stone and planks: the city's ground materials, once
  // cityprops.js has read them into `ground` - { <city>: Map of materials by name })
  const stepMat = (city, timber) => { const L = ground?.[city]; return L ? (timber ? L.get('walk') : null) ?? L.get('kerb') ?? L.get('footway') ?? null : null; };
  // (the glass at the back of each hole: the front's picture of its window, the rooms behind it - interiors.js, flat)
  // (every face of an opening - its glass, its door, a carved casing - reads the front's picture of its openings, never
  // the wall's: the wall's picture is its wall alone - openings.js)
  const openMap = (name, w) => w.userData?.openMap ?? openingsOf('facade-' + name.slice(6), base).map;
  // (the shops' openings: shops.json - each shop's windows and door as fractions of its picture, and its frame's paint)
  let SHOPS = null;
  const shopsIn = fetch(base + DIR + 'fronts/shops.json').then((r) => (r.ok ? r.json() : null)).then((j) => { SHOPS = j; }).catch(() => {});
  const SGL = {}, SRV = {};
  const shopRev = (hex) => { if (!SRV[hex]) { SRV[hex] = new THREE.MeshStandardMaterial({ color: new THREE.Color('#' + hex), roughness: 0.6, metalness: 0, name: 'shop-reveal-' + hex, side: THREE.DoubleSide }); receiveSun(SRV[hex], U, { street: true }); } return SRV[hex]; };
  const shopGlass = (name) => {
    if (SGL[name]) return SGL[name];
    const m = new THREE.MeshStandardMaterial({ map: openingsOf(name, base).map, roughness: 0.3, metalness: 0, name: name + '-glass', side: THREE.DoubleSide });
    receiveSun(m, U, { street: true });
    return (SGL[name] = m);
  };
  const GLASS = {};
  const glassMat = (name) => {
    if (GLASS[name]) return GLASS[name];
    const w = materials(name); if (!w) return null;
    const m = new THREE.MeshStandardMaterial({ map: openMap(name, w), roughness: 0.35, metalness: 0, name: name + '-glass' });
    interiors(m, 'facade-' + name.slice(6), { base, flat: true, far: CUT + 20, sky: U });
    receiveSun(m, U, { street: true });
    return (GLASS[name] = m);
  };
  // (the door at the back of its opening, and its threshold: the front's own picture, but not the wall's material - within
  // CUT m that material leaves every window-map opening a hole, the door's included, and the door had been cut out with
  // it: a doorway open to the yard behind)
  const DOORS = {};
  const doorMat = (name) => {
    if (DOORS[name]) return DOORS[name];
    const w = materials(name); if (!w) return null;
    const m = new THREE.MeshStandardMaterial({ map: openMap(name, w), roughness: 0.8, metalness: 0, name: name + '-door' });
    receiveSun(m, U, { street: true });
    return (DOORS[name] = m);
  };
  // (a front's own picture before something was painted out of the wall's - its open shutters, fronts/<front>-shutters.jpg;
  // its balcony, railings, lamps and plaques, fronts/<front>-fixtures.jpg - for the models of them; its px as the wall's)
  const PICS = {};
  const picMat = (name, suffix) => {
    const key = name + suffix;
    if (PICS[key]) return PICS[key];
    const w = materials(name); if (!w) return null;
    const m = new THREE.MeshStandardMaterial({ map: openMap(name, w), roughness: 0.8, metalness: 0, name: key, side: THREE.DoubleSide });
    new THREE.TextureLoader().loadAsync(base + DIR + 'fronts/' + name.slice(6) + suffix + '.jpg').then((t) => {
      t.colorSpace = w.map?.colorSpace ?? THREE.SRGBColorSpace; t.flipY = w.map?.flipY ?? false;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = w.map?.anisotropy ?? 4;
      m.map = t; m.needsUpdate = true;
    }).catch(() => {});
    receiveSun(m, U, { street: true });
    return (PICS[key] = m);
  };
  const shutMat = (name) => picMat(name, '-shutters');
  // (the fronts' mouldings - surrounds, sills, aprons, cornices, courses, pilasters, hoods - each in a material of its
  // own, not the wall's picture laid over it: painted lime stucco (fronts/moulding.jpg, ComfyUI's, made seamless; its
  // normal map), laid by its own metres along each face, in the paint the picture shows at that moulding's place - the
  // colour of each box read off the front's picture (its middle half by brightness), carried as the box's vertex colour)
  let MOULD = null;
  const mouldMat = () => {
    if (MOULD) return MOULD;
    MOULD = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, name: 'fronts-moulding' });
    const L = new THREE.TextureLoader();
    L.loadAsync(base + DIR + 'fronts/moulding.jpg').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; MOULD.map = t; MOULD.needsUpdate = true; }).catch(() => {});
    L.loadAsync(base + DIR + 'fronts/moulding_n.png').then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; MOULD.normalMap = t; MOULD.normalScale.set(0.6, 0.6); MOULD.needsUpdate = true; }).catch(() => {});
    receiveSun(MOULD, U, { street: true });
    return MOULD;
  };
  const MOULD_TILE = 0.5, MOULD_MEAN = 0.75;              // (m the tile covers; its mean, linear: the paint divided by it)
  // (a model drawn as copies (a window's casing): its triangles once, in its own metres - the stucco's coordinates by
  // them as fit() lays a fitting's, in the shade of its hollows (white where it has none) for each copy's paint to
  // colour; kept with the model, every tile's copies drawing it)
  const instGeo = (parts) => {
    if (parts.geo) return parts.geo;
    const P = [], N = [], Uv = [], C = [];
    for (const pt of parts) {
      const { p: fp, n: fn, c: fc } = pt;
      for (let i = 0; i < fp.length; i += 3) {
        P.push(fp[i], fp[i + 1], fp[i + 2]); N.push(fn[i], fn[i + 1], fn[i + 2]);
        if (fc) C.push(fc[i], fc[i + 1], fc[i + 2]); else C.push(1, 1, 1);
        const ax_ = Math.abs(fn[i]), ay_ = Math.abs(fn[i + 1]), az_ = Math.abs(fn[i + 2]);
        const U_ = az_ >= ax_ && az_ >= ay_ ? [fp[i], fp[i + 1]] : ay_ >= ax_ ? [fp[i], fp[i + 2]] : [fp[i + 2], fp[i + 1]];
        Uv.push(U_[0] / MOULD_TILE, U_[1] / MOULD_TILE);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.computeBoundingSphere();
    return (parts.geo = geo);
  };
  const PIX = {}, FIXIMG = {};
  const pixOf = (name) => {
    if (PIX[name] !== undefined) return PIX[name];
    const w0 = name.endsWith('#fix') ? null : materials(name);
    const img = name.endsWith('#fix') ? FIXIMG[name] : w0 && openMap(name, w0)?.image;
    if (!img || !img.width) return null;                                  // (not in yet: asked again next time)
    try {
      const w = 256, h = Math.max(1, Math.round(img.height * 256 / img.width));
      const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h);
      return (PIX[name] = { w, h, d: cx.getImageData(0, 0, w, h).data });
    } catch { return (PIX[name] = false); }
  };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  // (a painted window's own edges inside the rectangle measured for it: the dark of the reveal's shadow painted beside
  // the frame trimmed off each side - columns of the middle rows much darker than the frame's paint, at most a quarter of
  // the width a side - so the glass's picture starts at the frame, not at a dark board beside it)
  const trimRead = (name, H, [x0, y0, x1, y1]) => {
    const P = pixOf(name); if (!P) return [x0, x1];
    const fx = P.w / 1024, fy = P.h / H, i0 = Math.round(x0 * fx), i1 = Math.round(x1 * fx) - 1;
    const j0 = Math.round((y0 + (y1 - y0) * 0.3) * fy), j1 = Math.round((y0 + (y1 - y0) * 0.7) * fy);
    if (i1 - i0 < 6 || j1 <= j0) return [x0, x1];
    const col = [];
    for (let i = i0; i <= i1; i++) { let l = 0; for (let j = j0; j <= j1; j++) { const k = (j * P.w + i) * 4; l += P.d[k] + P.d[k + 1] + P.d[k + 2]; } col.push(l / (j1 - j0 + 1)); }
    const top = [...col].sort((a, b) => b - a)[Math.floor(col.length * 0.2)];
    const dark = (v) => v < top * 0.55, lim = Math.floor(col.length * 0.25);
    let a = 0; while (a < lim && dark(col[a])) a++;
    let b = 0; while (b < lim && dark(col[col.length - 1 - b])) b++;
    return [x0 + a / fx, x1 - b / fx];
  };
  const paintRead = (name, H, [x0, y0, x1, y1]) => {
    const P = pixOf(name); if (!P) return null;
    const fx = P.w / 1024, fy = P.h / H;
    const i0 = Math.max(0, Math.floor(Math.min(x0, x1) * fx)), i1 = Math.min(P.w - 1, Math.max(i0, Math.ceil(Math.max(x0, x1) * fx) - 1));
    const j0 = Math.max(0, Math.floor(Math.min(y0, y1) * fy)), j1 = Math.min(P.h - 1, Math.max(j0, Math.ceil(Math.max(y0, y1) * fy) - 1));
    const px = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = (j * P.w + i) * 4; px.push([P.d[k], P.d[k + 1], P.d[k + 2]]); }
    px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
    const a = Math.floor(px.length * 0.55), b = Math.max(a + 1, Math.ceil(px.length * 0.92)); let r = 0, g = 0, bl = 0;
    for (let q = a; q < b; q++) { r += px[q][0]; g += px[q][1]; bl += px[q][2]; }
    const n = b - a; return [lin(r / n) / MOULD_MEAN, lin(g / n) / MOULD_MEAN, lin(bl / n) / MOULD_MEAN];
  };
  // (each read once: a front's windows, doors and hoods stand at the same places of its picture on every house it is on,
  // and the paint of every moulding round them had been read again for each - every pixel of its rectangle sorted, some
  // 43,000 rectangles a tile of Petersburg's centre, three quarters of the tile's building and the most of a travel's
  // wait there, 22 Nov 2026. Kept by the picture, its height and the rectangle once the picture is in - not before, so
  // a picture still coming is read again next time; no caller changes what it is given back)
  const READ = new Map();
  const readKey = (name, H, r) => name + '|' + H + '|' + r[0] + ',' + r[1] + ',' + r[2] + ',' + r[3];
  const paintAt = (name, H, r) => {
    const k = readKey(name, H, r);
    let v = READ.get(k);
    if (v === undefined) { v = paintRead(name, H, r); if (v) READ.set(k, v); }
    return v;
  };
  const trimDark = (name, H, r) => {
    const k = 't|' + readKey(name, H, r);
    let v = READ.get(k);
    if (v === undefined) { v = trimRead(name, H, r); if (pixOf(name)) READ.set(k, v); }
    return v;
  };
  // (a carved casing's boards cut to their own outline: the wall's picture on them, fronts/<front>-cut.png the carving's
  // shape in it - white where the board is, black where the logs show through - so a crest's curve, an apron's scallops
  // and the openwork stand free of the wall instead of a board's rectangle with logs painted on its corners)
  const CUTS = {};
  const cutMat = (name) => {
    if (CUTS[name]) return CUTS[name];
    const w = materials(name); if (!w) return null;
    const m = new THREE.MeshStandardMaterial({ map: openMap(name, w), roughness: 0.8, metalness: 0, name: name + '-cut', alphaTest: 0.5, side: THREE.DoubleSide, transparent: false });
    m.visible = false;
    new THREE.TextureLoader().loadAsync(base + DIR + 'fronts/' + name.slice(6) + '-cut.png').then((t) => {
      t.flipY = w.map?.flipY ?? false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = w.map?.anisotropy ?? 4;
      m.alphaMap = t; m.visible = true; m.needsUpdate = true;
    }).catch(() => {});
    receiveSun(m, U, { street: true });
    return (CUTS[name] = m);
  };
  // (the fittings' iron and a lantern's frosted panes: one material each, whatever the front)
  const IRON = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide, name: 'fittings-iron' });
  const PANES = new THREE.MeshStandardMaterial({ color: 0xd7dbd6, roughness: 0.3, metalness: 0, side: THREE.DoubleSide, name: 'fittings-glass' });
  const BRASS = new THREE.MeshStandardMaterial({ color: 0x8c6a2e, roughness: 0.35, metalness: 0.85, name: 'fittings-brass' });
  // (a modelled door's own paint or varnish, by its colour; the dark glass of its transom light)
  const DGLASS = new THREE.MeshStandardMaterial({ color: 0x0d0f11, roughness: 0.08, metalness: 0.0, name: 'fittings-darkglass' });
  const PAINTS = {};
  const paintMat = (hex) => { if (!PAINTS[hex]) { PAINTS[hex] = new THREE.MeshStandardMaterial({ color: new THREE.Color('#' + hex), roughness: 0.55, metalness: 0, name: 'fittings-paint-' + hex }); receiveSun(PAINTS[hex], U, { street: true }); } return PAINTS[hex]; };
  receiveSun(IRON, U, { street: true }); receiveSun(PANES, U, { street: true }); receiveSun(BRASS, U, { street: true }); receiveSun(DGLASS, U, { street: true });
  // (the window boxes' models: each mesh's geometry in the model's own frame, its material; null if not there)
  const BOXES = Promise.all([0, 1].map((v) => gltfLoader().loadAsync(base + 'assets/world/props/prop-window-box-' + v + '.glb').then((g) => {
    g.scene.updateMatrixWorld(true); const parts = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material; receiveSun(m, U);
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.computeBoundingBox();
      // (its width as made, and how much of the window's it spans: the box nine tenths, its flowers all but a hair)
      parts.push({ geo, mat: m, w: Math.max(0.05, geo.boundingBox.max.x - geo.boundingBox.min.x), span: /planks/.test(m.name) ? 0.9 : 0.98 });
    });
    return parts;
  }).catch(() => null)));
  // (the windows' frames: each front's models, { c<column>: { p, n, u: its triangles' points, normals and texture
  // coordinates in its own metres - x along the hole from its left, y up from its foot, z out from the glass - mat }};
  // their paint one material a colour, whatever the front)
  const FRAMES = {}, FMATS = {};
  const frameMat = (name, src) => {
    if (FMATS[name]) return FMATS[name];
    const m = new THREE.MeshStandardMaterial({ color: src.color.clone(), roughness: src.roughness ?? 0.45, metalness: 0, name });
    receiveSun(m, U, { street: true });
    return (FMATS[name] = m);
  };
  const loadFrames = (key) => gltfLoader().loadAsync(base + DIR + 'fronts/' + key.slice(7) + '.glb').then((g) => {
    g.scene.updateMatrixWorld(true); const F = {};
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      const uv = geo.attributes.uv;
      F[o.name] = { p: geo.attributes.position.array, n: geo.attributes.normal.array, u: uv ? uv.array : new Float32Array(geo.attributes.position.count * 2), mat: frameMat(o.material.name || 'frame', o.material) };
    });
    FRAMES[key] = F;
  }).catch(() => {});
  // (a front's fittings: its balcony on its brackets with its railing, French railings, lamps, plaques - each a model of
  // its own, built to its box in the front's measure (bays.json 'models'; dev\\world\\cities\\fixtures\\
  // fittings_blender.py): { <name>: { p, n, u, kind } } in its own metres - x along the box from its left, y up from its
  // foot, z out from the wall; kind its material, 'iron', 'glass' or 'fix' (the front's picture before they were painted
  // out))
  const FITS = {};
  const loadFittings = (key) => gltfLoader().loadAsync(base + DIR + 'fronts/' + key.slice(7) + '-fittings.glb').then((g) => {
    g.scene.updateMatrixWorld(true); const F = {};
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      const uv = geo.attributes.uv, nm = o.parent?.isMesh ? o.parent.name : o.name.replace(/_\d+$/, '');
      const mn = o.material.name, pm = /paint-([0-9a-f]{6})/.exec(mn);
      const kind = pm ? 'paint:' + pm[1] : /darkglass/.test(mn) ? 'dglass' : /iron/.test(mn) ? 'iron' : /glass/.test(mn) ? 'glass' : /brass/.test(mn) ? 'brass' : /wall/.test(mn) ? 'wall' : 'fix';
      // (c: the shade of a model's hollows, where it has it (COLOR_0 - a window's casing), its corners' grey)
      const col = geo.attributes.color; let c = null;
      if (col) { c = new Float32Array(col.count * 3); for (let i = 0; i < col.count; i++) { c[3 * i] = col.getX(i); c[3 * i + 1] = col.getY(i); c[3 * i + 2] = col.getZ(i); } }
      (F[nm] ??= []).push({ p: geo.attributes.position.array, n: geo.attributes.normal.array, u: uv ? uv.array : new Float32Array(geo.attributes.position.count * 2), kind, c });
    });
    // (a window's casing, its mouldings round the frame the walk lays (fittings_blender.py casing()): one model round
    // every window of its kind on every house of the front - drawn as copies of it, fit() below)
    for (const nm in F) if (/^casing-/.test(nm) && F[nm].every((pt) => pt.kind === 'fix')) F[nm].inst = key + '/' + nm;
    FITS[key] = F;
    // (the front's picture before its fittings were painted out: the paint of each fitting's faces read from it)
    if (Object.values(F).some((l) => l.some((pt) => pt.kind === 'fix'))) {
      return fetch(base + DIR + 'fronts/' + key.slice(7) + '-fixtures.jpg').then((r) => (r.ok ? r.blob() : null)).then((b) => (b ? createImageBitmap(b) : null))
        .then((im) => { if (im) FIXIMG['front-' + key.slice(7) + '#fix'] = im; }).catch(() => {});
    }
  }).catch(() => {});
  const group = new THREE.Group(); group.name = 'facade-relief';
  const tiles = new Map();         // key -> { c: [x, z], state: 0 none 1 loading 2 built, mesh group }
  let BAYS = null, FRONTS = null;
  const ready = Promise.all([
    fetch(base + DIR + 'windows/bays.json').then((r) => r.json()),
    fetch(base + DIR + 'windows/fronts.json').then((r) => r.json()),
    shopsIn,
    ...cities.map((c) => fetch(base + DIR + c + '-relief/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)),
  ]).then(([b, f, , ...idx]) => Promise.all([...Object.keys(b).filter((k) => b[k]?.frameModels).map(loadFrames), ...Object.keys(b).filter((k) => b[k]?.models).map(loadFittings)]).then(() => {
    // (the frames first: the tiles are built once, from what is in hand when they are)
    BAYS = b; FRONTS = f;
    idx.forEach((I, ci) => {
      if (!I) return;
      for (const t of I.tiles) {
        const [i, j] = t.split('_').map(Number);
        tiles.set(cities[ci] + ':' + t, { city: cities[ci], key: t, I, c: [(i + 0.5) * I.tile, (j + 0.5) * I.tile], state: 0, g: null });
      }
    });
  })).catch(() => {});

  // ---- the walls themselves, for the walker: he is kept a step off every wall that shows (the houses' picture the
  // walker is stopped by is 2 m a pixel, and by it he could stand with his eye through a wall and see the house from
  // within). The same lists the relief is built from, kept by 8 m square while their tile is in memory.
  const HASH = new Map(), HC = 8;
  function hashWalls(T, walls) {
    T.hk = new Set();
    for (const w of walls) {
      if ((w[10] ?? 0) > 0) continue;                        // (a wall shared with a lower house: nobody stands at it)
      const ax = w[0], az = -w[1], bx = w[2], bz = -w[3], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const seg = { ax, az, bx, bz, L, nx: (w[3] - w[1]) / L, nz: (w[2] - w[0]) / L };
      const i0 = Math.floor((Math.min(ax, bx) - 1) / HC), i1 = Math.floor((Math.max(ax, bx) + 1) / HC), j0 = Math.floor((Math.min(az, bz) - 1) / HC), j1 = Math.floor((Math.max(az, bz) + 1) / HC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = i + ',' + j; let l = HASH.get(k); if (!l) HASH.set(k, (l = []));
        l.push(seg); seg.T = T; T.hk.add(k);
      }
    }
  }
  function unhashWalls(T) {
    for (const k of T.hk ?? []) { const l = HASH.get(k); if (!l) continue; const m = l.filter((sg) => sg.T !== T); if (m.length) HASH.set(k, m); else HASH.delete(k); }
    T.hk = null;
  }
  /** (x, z) moved, if need be, to stand r m clear of every wall near it: out on the wall's own outer side. */
  group.userData.push = (x, z, r = 0.45) => {
    for (let it = 0; it < 3; it++) {
      const l = HASH.get(Math.floor(x / HC) + ',' + Math.floor(z / HC));
      if (!l) break;
      let moved = false;
      for (const sg of l) {
        const dx0 = sg.bx - sg.ax, dz0 = sg.bz - sg.az;
        const t = Math.min(1, Math.max(0, ((x - sg.ax) * dx0 + (z - sg.az) * dz0) / (sg.L * sg.L)));
        const cx = sg.ax + dx0 * t, cz = sg.az + dz0 * t, dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        const out = dx * sg.nx + dz * sg.nz;                 // (how far out from the wall's face; under 0: behind it)
        if (out < -0.7) continue;                            // (far behind it: not this wall's business)
        if (t > 0 && t < 1) { x = cx + sg.nx * r; z = cz + sg.nz * r; }
        else if (out >= 0 && d > 1e-6) { x = cx + dx / d * r; z = cz + dz / d * r; }       // (round the wall's end)
        else { x = cx + sg.nx * r; z = cz + sg.nz * r; }
        moved = true;
      }
      if (!moved) break;
    }
    return [x, z];
  };

  // (built a bay of a wall at a time - a generator, stepped a little at a time by the walk's frames and the page's idle
  // time: below)
  function* buildSteps(T, walls) {
    // per front material: positions, normals, uvs
    const acc = new Map(); const boxes = []; const insts = [];
    const get = (name, ck, cell = CELL) => { const k = name + '|' + ck; let a = acc.get(k); if (!a) acc.set(k, (a = { name, ck, cell, p: new Floats(), n: new Floats(), u: new Floats(), c: new Floats(), k: new Floats() })); return a; };
    // (the windows' frames are not built for an older machine's picture of 240 lines: its windows are the picture's own,
    // no holes - interiors.js)
    const frOK = !(styleNow() && styleNow().lines <= 240);
    for (const w of walls) {
      yield;
      // (k0, cut: a wall shared with a lower house - it shows from `cut` up, its windows from storey band k0 up:
      // dev/world/facade_bays.py)
      // (lev: for each of the wall's doors, in their order along it, [the pavement's top before it, how far out the
      // pavement reaches (m)] - dev/world/door_levels.py; room: [from, to] along the wall (m), the room between a
      // portico's two middle columns' pedestals, which its door's steps keep to - dev/world/city_blender.py)
      const [px, py, qx, qy, y0, st, fi, sh0, sh1, lay, k0 = 0, , lev = null, room = null, shopName = null] = w;
      let dix = 0;
      const fname = T.I.fronts[fi], key = 'facade-' + fname.slice(6), fb = BAYS[key], fr = FRONTS[key], FM = frOK ? FRAMES[key] : null;
      if (!fb || !fr) continue;
      fb.my ??= fr.my; fb.mx ??= fr.mx;
      const H = fr.H;
      // the wall in the world: p -> q along it (x, z = -y), its outside to the right in Blender's plan
      const ax = px, az = -py, bx = qx, bz = -qy;
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.5) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      const nxB = (qy - py) / L, nyB = -(qx - px) / L;            // (outward in Blender's plan)
      const nx = nxB, nz = -nyB;
      const ck_ = Math.floor((ax + bx) / 2 / CELL) + ',' + Math.floor((az + bz) / 2 / CELL);
      let A = get(fname, ck_); const AG = get(fname + '#glass', ck_), AD = get(fname + '#door', ck_);
      // a vertex: s along the wall, h up, o out; its picture coordinates (px)
      const V = (s, h, o) => [ax + tx * s + nx * o, h, az + tz * s + nz * o];
      const quad = (a, b, c, d, ua, ub, uc, ud, n) => {
        // (wound to face n: the fronts' material draws front faces only)
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const L_ = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]] : [[a, ua], [c, uc], [b, ub], [a, ua], [d, ud], [c, uc]];
        for (const [v, uv] of L_) { A.p.push(v[0], v[1], v[2]); A.n.push(n[0], n[1], n[2]); if (raw) A.u.push(uv[0], uv[1]); else A.u.push(uv[0] / 1024, uv[1] / H); if (winC) A.c.push(winC[0], winC[1], winC[2]); if (colK) A.k.push(colK[0], colK[1], colK[2]); }
      };
      // (a quad whose corners each have their own normal: a curved face's light smooth across its pieces - an arch's)
      const quadN = (a, b, c, d, ua, ub, uc, ud, na, nb, nc, nd) => {
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const n = [na[0] + nb[0] + nc[0] + nd[0], na[1] + nb[1] + nc[1] + nd[1], na[2] + nb[2] + nc[2] + nd[2]];
        const L_ = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0 ? [[a, ua, na], [b, ub, nb], [c, uc, nc], [a, ua, na], [c, uc, nc], [d, ud, nd]] : [[a, ua, na], [c, uc, nc], [b, ub, nb], [a, ua, na], [d, ud, nd], [c, uc, nc]];
        for (const [v, uv, m] of L_) { A.p.push(v[0], v[1], v[2]); A.n.push(m[0], m[1], m[2]); if (raw) A.u.push(uv[0], uv[1]); else A.u.push(uv[0] / 1024, uv[1] / H); if (winC) A.c.push(winC[0], winC[1], winC[2]); if (colK) A.k.push(colK[0], colK[1], colK[2]); }
      };
      let winC = null;              // (the glass's window centre, for its room: interiors.js)
      let colK = null;              // (a moulding's paint, its vertex colour)
      const AW0 = A, AMo = get(fname + '#mould', ck_);
      let raw = false;              // (texture coordinates as given - the steps' stone, in its own tiles - not the picture's px)
      const out = [nx, 0, nz], up = [0, 1, 0], down = [0, -1, 0], along = [tx, 0, tz], back = [-tx, 0, -tz];
      // a box proud of the wall: s0..s1 along, h0..h1 up, o out; its face cut from the picture's px rectangle
      // (o0: where its back stands, 0 the wall's face - a board out from the wall stands from o0 to o)
      // (side: a casing's side and its head's paint - where the picture's strip for the side is much darker than the
      // head's, it is the reveal's shadow painted beside the frame, not the casing, and the side takes the head's paint;
      // read from the strip it had stood in the opening as a dark board - seen live, 13 Nov 2026)
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      const box = (s0, s1, h0, h1, o, pr, faces = 'ftblr', o0 = 0, head = null, picFront = false) => {
        const [x0, y0p, x1, y1p] = pr;                               // (px: left, top, right, bottom)
        if (A === AW0 && picFront && faces.includes('f')) {
          quad(V(s0, h0, o), V(s1, h0, o), V(s1, h1, o), V(s0, h1, o), [x0, y1p], [x1, y1p], [x1, y0p], [x0, y0p], out);
          faces = faces.replace('f', '');
        }
        if (A === AW0) {                                      // (a moulding: its own stucco, in its paint)
          let col = paintAt(fname, H, pr);
          if (col && head && lum(col) < 0.7 * lum(head)) col = head;
          if (col) {
            const T = MOULD_TILE, A1 = A, raw1 = raw; A = AMo; raw = true; colK = col;
            const a = V(s0, h0, o), b = V(s1, h0, o), c = V(s1, h1, o), d = V(s0, h1, o);
            const a0 = V(s0, h0, o0), b0 = V(s1, h0, o0), c0 = V(s1, h1, o0), d0 = V(s0, h1, o0);
            const S0 = s0 / T, S1 = s1 / T, H0 = h0 / T, H1 = h1 / T, O0 = o0 / T, O1 = o / T;
            if (faces.includes('f')) quad(a, b, c, d, [S0, H0], [S1, H0], [S1, H1], [S0, H1], out);
            if (faces.includes('t')) quad(d, c, c0, d0, [S0, O1], [S1, O1], [S1, O0], [S0, O0], up);
            if (faces.includes('b')) quad(a0, b0, b, a, [S0, O0], [S1, O0], [S1, O1], [S0, O1], down);
            if (faces.includes('l')) quad(a0, a, d, d0, [O0, H0], [O1, H0], [O1, H1], [O0, H1], back);
            if (faces.includes('r')) quad(b, b0, c0, c, [O1, H0], [O0, H0], [O0, H1], [O1, H1], along);
            A = A1; raw = raw1; colK = null;
            return;
          }
        }
        const a = V(s0, h0, o), b = V(s1, h0, o), c = V(s1, h1, o), d = V(s0, h1, o);
        const a0 = V(s0, h0, o0), b0 = V(s1, h0, o0), c0 = V(s1, h1, o0), d0 = V(s0, h1, o0);
        if (faces.includes('f')) quad(a, b, c, d, [x0, y1p], [x1, y1p], [x1, y0p], [x0, y0p], out);
        // (a side's strip read a little inside the moulding's edge: the edge's own row or column of the picture is the
        // dark line of its shadow, which had lain along every surround's and pilaster's side as a grey stripe)
        const ix = Math.min(2, Math.abs(x1 - x0) / 4) * Math.sign(x1 - x0), iy = Math.min(2, Math.abs(y1p - y0p) / 4) * Math.sign(y1p - y0p);
        const xl = x0 + ix, xr = x1 - ix, yt = y0p + iy, yb = y1p - iy;
        if (faces.includes('t')) quad(d, c, c0, d0, [x0, yt], [x1, yt], [x1, yt], [x0, yt], up);
        if (faces.includes('b')) quad(a0, b0, b, a, [x0, yb], [x1, yb], [x1, yb], [x0, yb], down);
        if (faces.includes('l')) quad(a0, a, d, d0, [xl, y1p], [xl, y1p], [xl, y0p], [xl, y0p], back);
        if (faces.includes('r')) quad(b, b0, c0, c, [xr, y1p], [xr, y1p], [xr, y0p], [xr, y0p], along);
      };
      // (a fitting's model set on this wall: its box [x0, y0, x1, y1] px of the picture, its back o0 m out from the wall's
      // face, S and Z the bay's and band's own mapping; each part in its material - iron, a lantern's panes, brass, the
      // picture before the fittings were painted out ('fix'), the wall's picture as it is ('wall'))
      // (a quad in the mouldings' stucco and paint `col`, by its own metres: a window's reveal, its soffit and its sill's top
      // - the opening's own plaster, lit as it lies, not the picture's strip of shadow beside the frame, which had stood in
      // the opening as a dark board - seen live, 13 Nov 2026)
      const MQ = (a, b, c, d, n, col) => {
        const T = MOULD_TILE, al = Math.abs(n[0] * tx + n[2] * tz), up_ = Math.abs(n[1]);
        const m = (v) => { const s_ = (v[0] - ax) * tx + (v[2] - az) * tz, o_ = (v[0] - ax) * nx + (v[2] - az) * nz; return up_ > 0.6 ? [s_ / T, o_ / T] : al > 0.6 ? [o_ / T, v[1] / T] : [s_ / T, v[1] / T]; };
        const A1 = A, r1 = raw; A = AMo; raw = true; colK = col;
        quad(a, b, c, d, m(a), m(b), m(c), m(d), n);
        A = A1; raw = r1; colK = null;
      };
      // (ref: the box the model was built to - a model standing at several places is built to the first of its boxes, or
      // to bays.json 'built' where its boxes were set to their openings since: stretched from that to this box, so it fills
      // the box exactly; stretched by each box's own size, the basement bars had stood wider or narrower than their holes,
      // and once the storey grid had laid the pictures again a door stood a quarter short of its opening or over it)
      const fit = (parts, [fx0, fy0, fx1, fy1], S, Z, o0 = 0, ref = null) => {
        const rw = ref ? ref[2] - ref[0] : fx1 - fx0, rh = ref ? ref[3] - ref[1] : fy1 - fy0;
        const f0 = S(fx0), sx = (S(fx1) - f0) / (rw * fb.mx), f1 = Z(fy1), sy = (Z(fy0) - f1) / (rh * fb.my);
        const mid = V((f0 + S(fx1)) / 2, f1, 0), ckF = Math.floor(mid[0] / CELL) + ',' + Math.floor(mid[2] / CELL);
        // (each triangle's paint, read once a front: the picture's where its face is)
        const colsOf = (pt) => ((pt.cols ??= {})[fname] ??= (() => {
          const { p: fp, u: fu } = pt, out = [];
          for (let t = 0; t < fp.length / 9; t++) {
            const us = [fu[t * 6], fu[t * 6 + 2], fu[t * 6 + 4]], vs = [fu[t * 6 + 1], fu[t * 6 + 3], fu[t * 6 + 5]];
            const c = paintAt(fname + '#fix', H, [Math.min(...us) * 1024 - 1, Math.min(...vs) * H - 1, Math.max(...us) * 1024 + 1, Math.max(...vs) * H + 1]) ?? [1, 1, 1];
            out.push(c);
          }
          return out;
        })());
        if (parts.inst && pixOf(fname + '#fix')) {
          // (a window's casing: a copy of its model, set by a matrix - along the wall stretched as the picture is, up
          // with the band, out as built - in the paint its triangles read, their middle one: the frame is one paint. By
          // FCELL m near the camera, where its mouldings - a few cm deep, a pixel at 60 m - show; made as a copy, the
          // casings round a tile's windows had been some 75,000 triangles of their own, 10 MB and more on the card)
          const cs = parts.flatMap(colsOf).slice().sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
          insts.push({ parts, ck: Math.floor(mid[0] / FCELL) + ',' + Math.floor(mid[2] / FCELL), c: cs[cs.length >> 1] ?? [1, 1, 1],
            e: [tx * sx, 0, nx, ax + tx * f0 + nx * o0, 0, sy, 0, f1, tz * sx, 0, nz, az + tz * f0 + nz * o0, 0, 0, 0, 1] });
          return;
        }
        for (const pt of parts) {
          if (pt.kind === 'fix' && pixOf(fname + '#fix')) {
            // (a stone or stucco fitting - a pediment, a slab, a plaque: the moulding's stucco by its own metres, each
            // triangle in the paint the picture shows where its face is)
            const { p: fp, n: fn, u: fu } = pt, AFm = get('fit-mould', ckF); AFm.mat ??= mouldMat();
            const cols = colsOf(pt);
            for (let i = 0; i < fp.length; i += 3) {
              const s_ = f0 + fp[i] * sx, h_ = f1 + fp[i + 1] * sy, o_ = o0 + fp[i + 2];
              AFm.p.push(ax + tx * s_ + nx * o_, h_, az + tz * s_ + nz * o_);
              let q0 = fn[i] / sx, q1 = fn[i + 1] / sy, q2 = fn[i + 2]; const ql = Math.hypot(q0, q1, q2) || 1; q0 /= ql; q1 /= ql; q2 /= ql;
              AFm.n.push(tx * q0 + nx * q2, q1, tz * q0 + nz * q2);
              const ax_ = Math.abs(fn[i]), ay_ = Math.abs(fn[i + 1]), az_ = Math.abs(fn[i + 2]);
              const U_ = az_ >= ax_ && az_ >= ay_ ? [fp[i] * sx, fp[i + 1] * sy] : ay_ >= ax_ ? [fp[i] * sx, fp[i + 2]] : [fp[i + 2], fp[i + 1] * sy];
              AFm.u.push(U_[0] / MOULD_TILE, U_[1] / MOULD_TILE);
              const c = cols[Math.floor(i / 9)]; AFm.k.push(c[0], c[1], c[2]);
            }
            continue;
          }
          const AF = get('fit-' + pt.kind + (pt.kind === 'fix' || pt.kind === 'wall' ? ':' + fname : ''), ckF);
          AF.mat ??= pt.kind.startsWith('paint:') ? paintMat(pt.kind.slice(6)) : pt.kind === 'dglass' ? DGLASS : pt.kind === 'iron' ? IRON : pt.kind === 'glass' ? PANES : pt.kind === 'brass' ? BRASS : pt.kind === 'wall' ? doorMat(fname) : picMat(fname, '-fixtures');
          const { p: fp, n: fn, u: fu } = pt;
          const np_ = Math.ceil(fp.length / 3) * 3, jp = AF.p.take(np_), Pa = AF.p.a, jn = AF.n.take(np_), Na = AF.n.a;
          for (let i = 0; i < fp.length; i += 3) {
            const s_ = f0 + fp[i] * sx, h_ = f1 + fp[i + 1] * sy, o_ = o0 + fp[i + 2];
            Pa[jp + i] = ax + tx * s_ + nx * o_; Pa[jp + i + 1] = h_; Pa[jp + i + 2] = az + tz * s_ + nz * o_;
            let q0 = fn[i] / sx, q1 = fn[i + 1] / sy, q2 = fn[i + 2]; const ql = Math.hypot(q0, q1, q2) || 1; q0 /= ql; q1 /= ql; q2 /= ql;
            Na[jn + i] = tx * q0 + nx * q2; Na[jn + i + 1] = q1; Na[jn + i + 2] = tz * q0 + nz * q2;
          }
          AF.u.pushAll(fu);
        }
      };
      const FT = FITS[key];
      const bands = bandsFor(fb, st, T.I.storey);
      // (the wall's eaves: its bands' metres together - on the city's grid, not the storeys' count times a storey)
      const top = y0 + bands.reduce((a, b_) => a + b_[2], 0);
      if (!lay?.length || !fb.mod) continue;
      const tb = bands[bands.length - 1];
      const cpx = Math.max(10, Math.round(CORN / fb.my)), cp = Math.max(6, Math.round(0.16 / fb.my));
      const zc = y0 + bands[0][2];
      // the wall's strips of its front's picture, band by band, as the city was built (24 Nov 2026: every window of a
      // storey one size, evenly spaced, none near a corner, none with anything before it - js/world/facademods.js,
      // dev\world\facade_mods.py): its window bays, its door bays, its two plain ends, the bays kept blind
      const LY = layoutOf(fb, lay), NONE = new Set();
      const SG = bands.map((band, kk) => segments(fb, LY, band, kk, LY.blind.get(kk) ?? NONE, sh0 >= 0 ? [sh0, sh1] : null));
      // (a shop's display windows and its door as openings (15 Nov 2026): the shopfront stands 0.08 m proud of the wall
      // over its bays, its picture its joinery alone, and each opening in it - shops.json, fractions of its picture - is
      // a hole near the walker (openings.js cut) with its reveals, head and sill 0.16 m deep in the frame's paint and,
      // at the back, its glass: the goods behind it, from the shop's picture of its openings)
      if (frOK && shopName && sh0 >= 0 && SHOPS?.[shopName]) {
        let s_ = 0, sA = null, sB = null;
        for (const [, , wm, kind] of SG[0]) { if (kind === 'S') { if (sA === null) sA = s_; sB = s_ + wm; } s_ += wm; }
        const hg = bandsFor(fb, st, T.I.storey)[0][2], SP = SHOPS[shopName];
        if (sA !== null && sB !== null && hg > 1) {
          const OF = 0.08, BK = -0.08, ckS = Math.floor((ax + tx * (sA + sB) / 2) / CELL) + ',' + Math.floor((az + tz * (sA + sB) / 2) / CELL);
          const AGs = get('shopglass:' + shopName, ckS); AGs.mat ??= shopGlass(shopName);
          const ARs = get('shoprev:' + SP.frame, ckS); ARs.mat ??= shopRev(SP.frame);
          const P = (s, h, o) => [ax + tx * s + nx * o, h, az + tz * s + nz * o];
          const tri = (Acc, a, b, c, n, ua, ub, uc) => { for (const [v, uv] of [[a, ua], [b, ub], [c, uc]]) { Acc.p.push(...v); Acc.n.push(...n); Acc.u.push(...uv); } };
          const q4 = (Acc, a, b, c, d, n, ua = [0, 0], ub = [0, 0], uc = [0, 0], ud = [0, 0]) => { tri(Acc, a, b, c, n, ua, ub, uc); tri(Acc, a, c, d, n, ua, uc, ud); };
          const out = [nx, 0, nz];
          for (const [u0, u1, v0, v1] of SP.open) {
            const s0 = sA + u0 * (sB - sA), s1 = sA + u1 * (sB - sA), h1 = y0 + hg * (1 - v0), h0 = y0 + hg * (1 - v1);
            // (the glass at the back, facing out; its picture the openings' own at that place)
            q4(AGs, P(s0, h0, BK), P(s1, h0, BK), P(s1, h1, BK), P(s0, h1, BK), out, [u0, v1], [u1, v1], [u1, v0], [u0, v0]);
            // (the reveals: left facing along +t, right facing -t, the head facing down, the sill facing up)
            q4(ARs, P(s0, h0, OF), P(s0, h0, BK), P(s0, h1, BK), P(s0, h1, OF), [tx, 0, tz]);
            q4(ARs, P(s1, h0, BK), P(s1, h0, OF), P(s1, h1, OF), P(s1, h1, BK), [-tx, 0, -tz]);
            q4(ARs, P(s0, h1, OF), P(s0, h1, BK), P(s1, h1, BK), P(s1, h1, OF), [0, -1, 0]);
            q4(ARs, P(s0, h0, BK), P(s0, h0, OF), P(s1, h0, OF), P(s1, h0, BK), [0, 1, 0]);
          }
        }
      }
      // (a strip at a time, band by band: a wall of a dozen bays and their balconies' ironwork had been one step of tens of
      // ms)
      let zb = y0;
      for (let k = 0; k < bands.length; k++) {
        const [by0, by1, hm] = bands[k];
        if (k < k0) { zb += hm; continue; }                          // (behind the next house: nothing to model)
        const Z = (y) => zb + (by1 - y) / (by1 - by0) * hm;
        const strips = SG[k];
        let s = 0;
        for (let si = 0; si < strips.length; si++) {
          yield;
          const [sx0, sx1, wm, kind] = strips[si], sa = s; s += wm;
          if (wm <= 1e-4) continue;
          // (the strip's own px stretched to its metres: a window bay at the house's width, a door bay to its window
          // bays, a plain strip to the room it fills)
          const b = [sx0, sx1, kind === 'D' ? 'door' : kind], wpx = sx1 - sx0, sc = wm / (wpx * fb.mx);
          const S = (x) => sa + (x - b[0]) / wpx * wm;
          const ends = (si === 0 ? 'l' : '') + (si === strips.length - 1 ? 'r' : '');
          // (the cornice along the top of the strip, from the picture's top rows over it; its ends closed at the wall's -
          // over any strip but a window bay, the window bay's own cornice, bay after bay in step with the wall's windows
          // from its first window bay, as the city was built (city_blender.py seg_wall): a strip's own stretched to it
          // had put a cornice's brackets in pairs or a gap where a door bay met a window bay, and pressed them together
          // at the wall's ends)
          if (k === bands.length - 1) {
            if (kind === 'W') box(sa, s, top - CORN, top, CORN, [b[0], tb[0], b[1], tb[0] + cpx], 'fb' + ends);
            else {
              const [w0, w1] = LY.crop?.W ?? fb.mod.W, M = LY.M;
              for (let t = sa; t < s - 1e-6;) {
                let ph = (((t - LY.e) % M) + M) % M, take = Math.min(s - t, M - ph);
                if (take < 1e-6) { ph = 0; take = Math.min(s - t, M); }
                const f = (t === sa && si === 0 ? 'l' : '') + (t + take >= s - 1e-6 && si === strips.length - 1 ? 'r' : '');
                box(t, t + take, top - CORN, top, CORN, [w0 + ph / M * (w1 - w0), tb[0], w0 + (ph + take) / M * (w1 - w0), tb[0] + cpx], 'fb' + f);
                t += take;
              }
            }
          }
          // (the string course over the ground floor: the picture's rows where the ground band meets the next)
          // (a front measured for it ('course': its rows in the ground band's top) has its own course where the picture
          // paints it; a front whose picture paints none has none modelled - the plain band across its wall had stood
          // over nothing; none across a shop's bays: its front and its sign stand up past the course)
          if (k === 0 && kind !== 'S') {
            if (fb.course) {
              if (bands.length > 1 && k0 === 0) {
                const [g0, g1, gh] = bands[0], Zg = (y) => y0 + (g1 - y) / (g1 - g0) * gh;
                box(sa, s, Zg(fb.course[1]), Zg(fb.course[0]), COURSE, [b[0], fb.course[0], b[1], fb.course[1]], 'ftb' + ends);
              }
            } else if (fb.eaves === undefined && bands.length > 1 && k0 === 0) box(sa, s, zc - 0.08, zc + 0.08, COURSE, [b[0], bands[0][0] - cp / 2, b[1], bands[0][0] + cp / 2], 'ftb' + ends);
          }
          // (the pilasters (bays.json 'pilasters'): one at every cut of the picture's bays, each strip's halves of it
          // standing out of the wall from capital to base in the band - all cut from the one pilaster of the picture, so
          // they stand alike and in line; their sides closed only at the wall's ends)
          const PL = fb.pilasters;
          if (PL && kind !== 'S') {
            const hw = PL.half, src = PL.src, [r0, r1] = PL.rows, dp = PL.depth;
            const lo = Math.max(by0, r0), hi = Math.min(by1, r1);
            if (hi - lo > 1) {
              const hl = hw * fb.mx * sc;
              const fc = 'f' + (lo === r0 ? 't' : '') + (hi === r1 ? 'b' : '');            // (its top at the capital, its foot at the base)
              if (PL.at.some((x) => Math.abs(x - b[0]) < 2)) box(sa, sa + hl, Z(hi), Z(lo), dp, [src, lo, src + hw, hi], fc + 'r' + (si === 0 ? 'l' : ''));
              if (PL.at.some((x) => Math.abs(x - b[1]) < 2)) box(s - hl, s, Z(hi), Z(lo), dp, [src - hw, lo, src, hi], fc + 'l' + (si === strips.length - 1 ? 'r' : ''));
            }
          }
          const shop = kind === 'S';
          // An arched opening (windows/bays.json: a row's fourth number, the door's doorArch - the arch's rise as a
          // share of half the opening's width): its jambs' surrounds up to where the arch springs, its archivolt
          // standing proud of the wall round the arch, and the hole's sides and head back D m to the glass or the door.
          // (Every opening had been a rectangle: under an arch the wall between it and the rectangle's corners was cut
          // away with the hole, and the hole's flat head stood across the arch like a plank.) The archivolt and the
          // opening's own plaster - its sides and the soffit under the arch - in the surround's paint, as the jambs have
          // it and a square window's opening has it; laid round the curve in pieces of some seven and a half degrees, its
          // outer edge and its soffit lit smooth across them; the archivolt's outer edge carried on up from each jamb's
          // outer corner. (29 Nov 2026: every arched window near had read rough - its archivolt the picture's, smudged
          // round a curve the picture's own does not quite follow, beside jambs in the stucco; a segmental arch's outer
          // edge springing higher and further in than its jambs, a notch at every springing; a half circle in twelve
          // straight pieces; and inside, strips of the picture, a few pixels of brick or shadow drawn through the depth.)
          const arched = (x0, x1, y0p, y1p, vBot, af, mpx, e, ew, D, rev = null) => {
            // (an even count of pieces, by the arch's sweep: the crown is a corner, where the head's left half meets its
            // right)
            const ha = (x1 - x0) / 2, hr = Math.min(1, af) * ha, ph = Math.asin(Math.min(1, ha / ((ha * ha + hr * hr) / (2 * hr))));
            const NA = 2 * Math.min(16, Math.max(4, Math.round(ph / (Math.PI / 24)))), Ar = archOf(x0, x1, y0p, af, NA);
            const a0 = S(x0), a1 = S(x1), am = mpx * fb.mx * sc, vs = Z(Ar.ys);
            box(a0 - am, a0, vBot, vs, PROUD, [x0 - mpx, Ar.ys, x0, y1p], 'fl');
            box(a1, a1 + am, vBot, vs, PROUD, [x1, Ar.ys, x1 + mpx, y1p], 'fr');
            const W = (x, y, o) => V(S(x), Z(y), o);
            // (the arch's inner curve, and its outer one a surround's breadth out from it - from each jamb's outer corner)
            // (the inner curve SNUG px inside the arch the wall's window map cuts, more than a pixel's corner reaches past
            // it - make_window_maps.py: a pixel is in when its middle is; on the curve itself, the wall's square pixels
            // left standing inside it, and the glass's own edge behind, had shown as a row of dark teeth round every
            // arched head, 29 Nov 2026. None at the springings, where the hole's sides stand on the pixels' edges)
            const inn = Ar.pts.map((q, i) => { const k = i === 0 || i === NA ? 0 : SNUG; return [q[0] - q[2] * k, q[1] - q[3] * k]; });
            const outr = Ar.pts.map((q) => [q[0] + q[2] * mpx, q[1] + q[3] * mpx]);
            outr[0] = [x0 - mpx, Ar.ys]; outr[NA] = [x1 + mpx, Ar.ys];
            // (the way out from the arch at each point, in the world: the outer edge's - square to the jamb's side at
            // either end - and the arch's own)
            const wn = (q) => [tx * q[2], -q[3], tz * q[2]];
            const outN = (i) => i === 0 ? back : i === NA ? along : wn(Ar.pts[i]);
            const inN = (i) => { const m = wn(Ar.pts[i]); return [-m[0], -m[1], -m[2]]; };
            // (each curve's length from the left springing, m)
            const lenOf = (cv) => { const L = [0]; for (let i = 0; i < NA; i++) { const p = W(...cv[i], 0), q = W(...cv[i + 1], 0); L.push(L[i] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); } return L; };
            const Li = lenOf(inn), Lo = lenOf(outr);
            const col = A === AW0 ? paintAt(fname, H, [x0 - mpx, Ar.ys, x0, y1p]) : null;
            if (col) {
              // (in the surround's stucco and paint, by its own metres - as box and MQ lay it, so the jambs' faces run
              // on into the arch's; the soffit's read up from either springing, as the sides' are, meeting at the crown)
              const T = MOULD_TILE, A1 = A, r1 = raw; A = AMo; raw = true; colK = col;
              MQ(V(a0, vBot, PROUD), V(a0, vBot, -D), V(a0, vs, -D), V(a0, vs, PROUD), along, col);
              MQ(V(a1, vBot, -D), V(a1, vBot, PROUD), V(a1, vs, PROUD), V(a1, vs, -D), back, col);
              A = AMo; raw = true; colK = col;
              const fu = (q) => { const w = W(q[0], q[1], 0); return [((w[0] - ax) * tx + (w[2] - az) * tz) / T, w[1] / T]; };
              const up_ = (i) => (vs + Math.min(Li[i], Li[NA] - Li[i])) / T, upO = (i) => (vs + Math.min(Lo[i], Lo[NA] - Lo[i])) / T;
              for (let i = 0; i < NA; i++) {
                const ia = inn[i], ib = inn[i + 1], oa = outr[i], ob = outr[i + 1];
                quad(W(...ia, PROUD), W(...ib, PROUD), W(...ob, PROUD), W(...oa, PROUD), fu(ia), fu(ib), fu(ob), fu(oa), out);                    // (the archivolt's face)
                quadN(W(...oa, 0), W(...oa, PROUD), W(...ob, PROUD), W(...ob, 0), [0, upO(i)], [PROUD / T, upO(i)], [PROUD / T, upO(i + 1)], [0, upO(i + 1)],
                  outN(i), outN(i), outN(i + 1), outN(i + 1));                                                                                      // (its outer edge)
                quadN(W(...ia, PROUD), W(...ib, PROUD), W(...ib, -D), W(...ia, -D), [PROUD / T, up_(i)], [PROUD / T, up_(i + 1)], [-D / T, up_(i + 1)], [-D / T, up_(i)],
                  inN(i), inN(i + 1), inN(i + 1), inN(i));                                                                                          // (the hole's head)
              }
              A = A1; raw = r1; colK = null;
              return;
            }
            // (a surround the paint of which cannot be read: each face cut from the picture where it stands, the hole's
            // from the plaster beyond the surround)
            // (the hole's sides and head from the surround's front back to the glass, not from the wall's face: the wall's
            // cut is its window map's, a staircase of texels round an arch, and between that and the smooth arch the
            // light behind had shown in dots along every arched head - seen live, 12 Nov 2026)
            // (rev: the picture's own reveal for each side, [u at the front, u at the back] - a window measured to its
            // hole; else the plaster beyond the surround. That reveal lies inside the hole, which the wall's own material
            // leaves open near the camera: its faces take the door's, the front's picture with no hole in it)
            const [lf, lb] = rev ? rev[0] : [x0 - e, x0 - e - ew], [rf, rb] = rev ? rev[1] : [x1 + e, x1 + e + ew];
            const AW = A, AR = AD;
            A = AR;
            quad(V(a0, vBot, PROUD), V(a0, vBot, -D), V(a0, vs, -D), V(a0, vs, PROUD), [lf, y1p], [lb, y1p], [lb, Ar.ys], [lf, Ar.ys], along);
            quad(V(a1, vBot, -D), V(a1, vBot, PROUD), V(a1, vs, PROUD), V(a1, vs, -D), [rb, y1p], [rf, y1p], [rf, Ar.ys], [rb, Ar.ys], back);
            A = AW;
            // (the head's underside in the jambs' own strip of the picture, carried on from where each jamb stops: up the
            // arch from either springing, the strip read on down from the springing's row, so the reveal is one plain
            // surface from sill to crown. It had been the picture's strip just outside the arch, following it round - on
            // a rusticated front the dark wedges of stone over every arch, smeared through the head's depth like wood -
            // seen live, 13 Nov 2026)
            const arc = [0];
            for (let i = 0; i < NA; i++) arc.push(arc[i] + Math.hypot(Ar.pts[i + 1][0] - Ar.pts[i][0], Ar.pts[i + 1][1] - Ar.pts[i][1]));
            const half = arc[NA] / 2, vAt = (i) => Math.min(y1p, Ar.ys + Math.min(arc[i], 2 * half - arc[i]));
            for (let i = 0; i < NA; i++) {
              const ia = inn[i], ib = inn[i + 1], qa = outr[i], qb = outr[i + 1];
              quad(W(...ia, PROUD), W(...ib, PROUD), W(...qb, PROUD), W(...qa, PROUD), ia, ib, qb, qa, out);                                       // (the archivolt's face)
              quadN(W(...qa, 0), W(...qa, PROUD), W(...qb, PROUD), W(...qb, 0), qa, qa, qb, qb, outN(i), outN(i), outN(i + 1), outN(i + 1));  // (its outer edge)
              const left = i < NA / 2, uf = left ? lf : rf, ub = left ? lb : rb, va = vAt(i), vb = vAt(i + 1);
              A = AR; quadN(W(...ia, PROUD), W(...ib, PROUD), W(...ib, -D), W(...ia, -D), [uf, va], [uf, vb], [ub, vb], [ub, va], inN(i), inN(i + 1), inN(i + 1), inN(i)); A = AW;   // (the hole's head)
            }
          };
          if (!shop) for (const [ry0, ry1, cs, af = 0] of fb.rows) {
            if (ry0 < by0 - 1 || ry1 > by1 + 1) continue;
            for (const ci of cs) {
              const [cx0, cx1] = fb.cols[ci];
              if (cx0 < b[0] - 1 || cx1 > b[1] + 1) continue;
              // the surround: a frame round the window's rectangle, its width a tenth of the window's - or, where the
              // front's own surround was measured off its picture (bays.json 'trim': px at the sides, over the head,
              // under the sill - a timber house's carved casing with its crest and apron), that
              const tr = fb.trim && (!fb.trimRows || (ry0 >= fb.trimRows[0] && ry1 <= fb.trimRows[1])) ? fb.trim : null, mpx = tr ? tr[0] : Math.max(6, Math.min(16, (cx1 - cx0) * 0.12)), hpx = tr ? tr[1] : mpx;
              const u0 = S(cx0), u1 = S(cx1), v0 = Z(ry1), v1 = Z(ry0), um = mpx * fb.mx * sc, vm = (Z(ry0 - hpx) - v1);
              const e = Math.round(mpx) + 5, ew = 6;
              // (a window measured to its hole (bays.json 'frames'): its painted frame's place in the picture, and at each
              // side the picture's own reveal between the two - [u at the wall, u at the frame] - or, where the picture
              // shows that side's none (under 2 px, the picture taken square to the front's middle), the other side's)
              const gf = fb.frames?.[ci], [gx0, gy0, gx1, gy1] = gf ?? [cx0, ry0, cx1, ry1];
              const rvL = gf && gx0 - cx0 >= 2 ? [cx0, gx0] : null, rvR = gf && cx1 - gx1 >= 2 ? [cx1, gx1] : null;
              const rev = rvL || rvR ? [rvL ?? rvR, rvR ?? rvL] : null;
              // (how deep the glass stands: a window whose painted frame fills its hole - no reveal measured either side - is
              // set nearly flush, as its picture shows it; at a quarter of a metre its reveals had filled the narrow arched
              // windows seen along the wall, the glass a sliver at the back - seen live, 13 Nov 2026)
              const Dw = gf && !rvL && !rvR ? 0.09 : REC;
              // (each strip's corners in the picture - at the wall's foot, the frame's foot, the frame's head, the wall's
              // head - for a side: the left's, the right's, or, where the window shows neither (one near the picture's
              // middle), the nearest window's of its storey that shows one, upright as the picture has it - the soffit's
              // turned on its side had lain across the reveal; and the soffit's for the head where it shows)
              const hasH = gf && gy0 - ry0 >= 2;
              const SL = [[cx0, ry1], [gx0, gy1], [gx0, gy0], [cx0, ry0]], SR = [[cx1, ry1], [gx1, gy1], [gx1, gy0], [cx1, ry0]];
              const SB = gf && !rvL && !rvR ? borrowed(fb, ci, ry0, ry1) : null;
              const sideL = rvL ? SL : rvR ? SR : SB, sideR = rvR ? SR : rvL ? SL : SB;
              const colR = paintAt(fname, H, [cx0 - mpx, ry0 - hpx, cx1 + mpx, ry0]);   // (the reveal's plaster: the surround's paint)
              // (the shutters standing open beside it, where the picture has them: bays.json 'shutters', measured off it -
              // dev\world\cities\measure_shutters.py)
              // (one hangs on this window where its inner edge is at the frame or within the casing's breadth of it)
              // (by the painted frame's edges where the window was measured to its hole: the shutters were measured to them)
              const ex0 = gf ? gx0 : cx0, ex1 = gf ? gx1 : cx1;
              const sh = (!(af > 0) && fb.shutters) ? fb.shutters.filter((q, qi) => !fb.mod?.drop?.includes('shutter-' + qi) && (q[4] < 0 ? q[2] <= ex0 + 1.5 && ex0 - q[2] <= mpx + 2 + (ex0 - cx0) : q[0] >= ex1 - 1.5 && q[0] - ex1 <= mpx + 2 + (cx1 - ex1)) && q[1] < ry1 && q[3] > ry0) : [];
              const shL = sh.some((q) => q[4] < 0), shR = sh.some((q) => q[4] > 0);
              // (only the faces that show: the jambs' inner sides are a few cm deep, left to the window's recess)
              // (a front whose casings are carved boards (bays.json 'cut'): the head, sides and apron cut to the carving)
              const AC_ = A, cut = tr && fb.cut;
              if (af > 0) arched(cx0, cx1, ry0, ry1, v0, af, mpx, e, ew, Dw, rev);
              else {
                if (cut) A = get(fname + '#cut', ck_);
                // (the head's face keeps the picture: a segmental or arched surround runs on up the wall above the strip the
                // head was measured to, and its face in plain stucco had stood as a flat bar under the curve painted above
                // it - seen live, 13 Nov 2026; its top and ends in the stucco)
                box(u0 - um, u1 + um, v1, v1 + vm, PROUD, [cx0 - mpx, ry0 - hpx, cx1 + mpx, ry0], 'ftlr', 0, null, true);          // (head)
                // (a side of the casing under an open shutter is not built: its strip of the picture is the shutter's
                // own edge, and raised with the casing it had cut every shutter along the casing's line - seen live,
                // 12 Nov 2026)
                if (!shL) box(u0 - um, u0, v0, v1, PROUD, [cx0 - mpx, ry0, cx0, ry1], 'fl', 0, colR);            // (left)
                if (!shR) box(u1, u1 + um, v0, v1, PROUD, [cx1, ry0, cx1 + mpx, ry1], 'fr', 0, colR);            // (right)
                A = AC_;
              }
              // the sill: a stone ledge under the window, as wide as its surround - its ends in line with the surround's
              // sides, as the wall's picture paints it (surrounds180.py); 4 cm wider either side, it had stood out past
              // the window's edges
              // (none under a balcony's door ('doorCols'): its threshold is the balcony's slab - surrounds180.py)
              const sp = Math.max(5, Math.round(0.08 / fb.my)), bdoor = fb.doorCols?.includes(ci);
              if (!bdoor) box(u0 - um, u1 + um, v0 - 0.08, v0, SILL, [cx0 - mpx, ry1 + 1, cx1 + mpx, ry1 + 1 + sp], 'ftblr');
              // (and the casing's apron under the sill, where the front has one)
              if (cut) A = get(fname + '#cut', ck_);
              if (tr && tr[2] && !bdoor) box(u0 - um, u1 + um, Z(ry1 + sp + tr[2]), v0 - 0.08, PROUD, [cx0 - mpx, ry1 + sp + 1, cx1 + mpx, ry1 + sp + tr[2]], 'fblr');
              A = AC_;
              // (each open shutter: a board 4 cm thick standing just out from the casing, the picture's whole shutter on
              // it, its foot at the sill)
              // (in the front's picture as it was before its shutters were painted out - fronts/<front>-shutters.jpg, the
              // same px - the wall's own picture now has plain wall where they hung: a shutter is a model, not paint)
              if (sh.length) {
                const A0 = A; A = get(fname + '#shut', ck_);
                for (const q of sh) {
                  // (a shutter modelled whole - the front's fittings, 'shutter-<n>' - is not the picture's board)
                  if (FT?.['shutter-' + fb.shutters.indexOf(q)] && fb.models?.['shutter-' + fb.shutters.indexOf(q)]) continue;
                  const [qx0, qy0, qx1, qy1] = q;
                  const yb = Math.min(qy1, ry1 + 1);
                  box(S(qx0), S(qx1), Z(yb), Z(qy0), PROUD + 0.035, [qx0, qy0, qx1, yb], 'ftblr', PROUD - 0.005);
                }
                A = A0;
              }
              // the hole: its four sides back to the glass, plaster from just outside the window in the picture
              const R0 = V(u0, v0, 0), R1 = V(u1, v0, 0), R2 = V(u1, v1, 0), R3 = V(u0, v1, 0);
              const B0 = V(u0, v0, -Dw), B1 = V(u1, v0, -Dw), B2 = V(u1, v1, -Dw), B3 = V(u0, v1, -Dw);
              // (the sides and head from the surround's front, which stands PROUD out: from the wall's face they had left
              // a crack along the opening's edge, where the wall's own cut and these faces meet, and the light behind
              // showed through it in dots at 480 lines)
              const F0 = V(u0, v0, PROUD), F1 = V(u1, v0, PROUD), F2 = V(u1, v1, PROUD), F3 = V(u0, v1, PROUD);
              // (the plaster from beyond the surround, a strip of the wall itself: the frame's own edge, a pixel or two
              // stretched over the reveal, had read as a flat grey-blue)
              // (a window measured to its hole: each side the picture's own reveal there, from the hole's edge at the wall to
              // the frame's at the glass - the reveal the picture paints in its perspective, laid on the reveal modelled. It
              // lies inside the hole, which the wall's own material leaves open near the camera: those faces take the door's,
              // the front's picture with no hole in it)
              const AW = A;
              if (!(af > 0)) {
                if (sideL) { if (colR) MQ(F0, B0, B3, F3, along, colR); else { A = AD; quad(F0, B0, B3, F3, ...sideL, along); A = AW; } }                                          // (left side)
                else { if (colR) MQ(F0, B0, B3, F3, along, colR); else { A = AD; quad(F0, B0, B3, F3, [cx0 - e, ry1], [cx0 - e - ew, ry1], [cx0 - e - ew, ry0], [cx0 - e, ry0], along); A = AW; } }
                if (sideR) { if (colR) MQ(B1, F1, F2, B2, back, colR); else { A = AD; quad(B1, F1, F2, B2, sideR[1], sideR[0], sideR[3], sideR[2], back); A = AW; } }             // (right side)
                else { if (colR) MQ(B1, F1, F2, B2, back, colR); else { A = AD; quad(B1, F1, F2, B2, [cx1 + e + ew, ry1], [cx1 + e, ry1], [cx1 + e, ry0], [cx1 + e + ew, ry0], back); A = AW; } }
                const HB = gf && !hasH ? borrowed(fb, ci, ry0, ry1, 'head') : null;
                if (hasH) { if (colR) MQ(F3, F2, B2, B3, down, colR); else { A = AD; quad(F3, F2, B2, B3, [cx0, ry0], [cx1, ry0], [gx1, gy0], [gx0, gy0], down); A = AW; } }       // (head)
                else if (HB) { if (colR) MQ(F3, F2, B2, B3, down, colR); else { A = AD; quad(F3, F2, B2, B3, ...HB, down); A = AW; } }
                else { if (colR) MQ(F3, F2, B2, B3, down, colR); else { A = AD; quad(F3, F2, B2, B3, [cx0, ry0 - e], [cx1, ry0 - e], [cx1, ry0 - e - ew], [cx0, ry0 - e - ew], down); A = AW; } }
              }
              if (gf && ry1 - gy1 >= 2) { if (colR) MQ(B0, B1, R1, R0, up, colR); else { A = AD; quad(B0, B1, R1, R0, [gx0, gy1], [gx1, gy1], [cx1, ry1], [cx0, ry1], up); A = AW; } }             // (sill)
              else { if (colR) MQ(B0, B1, R1, R0, up, colR); else { A = AD; quad(B0, B1, R1, R0, [cx0, ry1 + e + ew], [cx1, ry1 + e + ew], [cx1, ry1 + e], [cx0, ry1 + e], up); A = AW; } }
              // the glass and its frame at the back: the picture's window - from its painted frame's place where the window
              // was measured to its hole
              const fm0 = FM?.['c' + ci];          // (a window with its frame modelled keeps its measure: the model is the frame)
              if (fb.doorCols?.includes(ci) && FT?.bdoor && fb.models?.bdoor) fit(FT.bdoor, fb.models.bdoor, S, Z, -Dw, fb.built?.bdoor);   // (a balcony's door, its own model)
              else {
                const A0 = A; A = AG; winC = V((u0 + u1) / 2, (v0 + v1) / 2, -Dw);
                const [tg0, tg1] = fm0 ? [gx0, gx1] : trimDark(fname, H, [gx0, gy0, gx1, gy1]);
                quad(B0, B1, B2, B3, [tg0, gy1], [tg1, gy1], [tg1, gy0], [tg0, gy0], out); A = A0; winC = null;
              }
              // the window's frame, its own model (fronts/<front>.glb), standing on the glass: stretched to the hole as the
              // picture is, the model being the hole's own size in the picture's metres
              const fm = FM?.['c' + ci];
              if (fm) {
                const sx = (u1 - u0) / ((cx1 - cx0) * fb.mx), sy = (v1 - v0) / ((ry1 - ry0) * fb.my);
                const mid = V((u0 + u1) / 2, (v0 + v1) / 2, 0), AF = get(fm.mat.name, Math.floor(mid[0] / FCELL) + ',' + Math.floor(mid[2] / FCELL), FCELL);
                AF.mat = fm.mat;
                const { p: fp, n: fn, u: fu } = fm;
                const np_ = Math.ceil(fp.length / 3) * 3, jp = AF.p.take(np_), Pa = AF.p.a, jn = AF.n.take(np_), Na = AF.n.a;
                for (let i = 0; i < fp.length; i += 3) {
                  const s_ = u0 + fp[i] * sx, h_ = v0 + fp[i + 1] * sy, o_ = -Dw + fp[i + 2];
                  Pa[jp + i] = ax + tx * s_ + nx * o_; Pa[jp + i + 1] = h_; Pa[jp + i + 2] = az + tz * s_ + nz * o_;
                  // (a normal stretched the other way to the shape)
                  let q0 = fn[i] / sx, q1 = fn[i + 1] / sy, q2 = fn[i + 2]; const ql = Math.hypot(q0, q1, q2) || 1; q0 /= ql; q1 /= ql; q2 /= ql;
                  Na[jn + i] = tx * q0 + nx * q2; Na[jn + i + 1] = q1; Na[jn + i + 2] = tz * q0 + nz * q2;
                }
                AF.u.pushAll(fu);
              }
              // a window box of flowers on the sill now and then: one window in six on the two storeys over the ground
              // floor, never a shop's (24 Nov 2026: on the ground floor's they had stood at the pavement's height, and
              // been as wide as the window and a hand more - its flowers half as wide again as its box)
              const hsh = Math.abs(Math.sin((ax + bx) * 12.9898 + u0 * 78.233 + v0 * 37.719) * 43758.5453) % 1;
              if (k >= 1 && k <= 2 && hsh < 0.17) {
                const c_ = V((u0 + u1) / 2, v0, SILL - 0.02);
                boxes.push([c_[0], c_[1], c_[2], Math.atan2(nx, nz), u1 - u0, hsh < 0.085 ? 0 : 1]);
              }
            }
          }
          // the door: in the door bay's ground band, its opening as the picture draws it (facade-bays.json 'door') cut
          // 0.22 m into the wall, a surround standing proud round its sides and head, the door itself (the picture's) at
          // the back, its steps before it
          if (k === 0 && b[2] === 'door') {
            const lv = lev?.[dix++] ?? null;
            if (fb.door && fb.door[0] >= b[0] - 2 && fb.door[2] <= b[1] + 2) {
              const [dx0, dy0, dx1, dy1] = fb.door, da = fb.doorArch ?? 0;
              const DR = 0.22, mp = Math.max(8, Math.min(18, (dx1 - dx0) * 0.08));
              const u0 = S(dx0), u1 = S(dx1), v0 = Math.max(y0 - 0.05, Z(dy1)), v1 = Z(dy0), um = mp * fb.mx * sc, vm = Z(dy0 - mp) - v1;
              const R0 = V(u0, v0, 0), R1 = V(u1, v0, 0), R2 = V(u1, v1, 0), R3 = V(u0, v1, 0);
              const B0 = V(u0, v0, -DR), B1 = V(u1, v0, -DR), B2 = V(u1, v1, -DR), B3 = V(u0, v1, -DR);
              const e = Math.round(mp) + 5, ew = 6;
              if (da > 0) arched(dx0, dx1, dy0, dy1, v0, da, mp, e, ew, DR);
              else {
                box(u0 - um, u1 + um, v1, v1 + vm, PROUD, [dx0 - mp, dy0 - mp, dx1 + mp, dy0], 'ftlr');
                const colDH = paintAt(fname, H, [dx0 - mp, dy0 - mp, dx1 + mp, dy0]);
                box(u0 - um, u0, v0, v1, PROUD, [dx0 - mp, dy0, dx0, dy1], 'flt', 0, colDH);
                box(u1, u1 + um, v0, v1, PROUD, [dx1, dy0, dx1 + mp, dy1], 'frt', 0, colDH);
                // (the sides and head from the surround's front, as a window's: no crack along the door's edge)
                const F0 = V(u0, v0, PROUD), F1 = V(u1, v0, PROUD), F2 = V(u1, v1, PROUD), F3 = V(u0, v1, PROUD);
                const AW_ = A; A = AD;
                quad(F0, B0, B3, F3, [dx0 - e, dy1], [dx0 - e - ew, dy1], [dx0 - e - ew, dy0], [dx0 - e, dy0], along);
                quad(B1, F1, F2, B2, [dx1 + e + ew, dy1], [dx1 + e, dy1], [dx1 + e, dy0], [dx1 + e + ew, dy0], back);
                quad(F3, F2, B2, B3, [dx0, dy0 - e], [dx1, dy0 - e], [dx1, dy0 - e - ew], [dx0, dy0 - e - ew], down);
                A = AW_;
              }
              const A1 = A; A = AD;
              quad(B0, B1, R1, R0, [dx0, dy1 - 3], [dx1, dy1 - 3], [dx1, dy1 - 1], [dx0, dy1 - 1], up);   // (the threshold)
              if (FT?.door && fb.models?.door) fit(FT.door, fb.models.door, S, Z, -DR, fb.built?.door);   // (the door, its own model)
              else quad(B0, B1, B2, B3, [dx0, dy1], [dx1, dy1], [dx1, dy0], [dx0, dy0], out);             // (the door)
              A = A1;
              // The steps: from the threshold down to the pavement before the door - the level the city's ground was
              // built at there and how far out it reaches (the wall's own list, read off the ground as built:
              // dev\world\door_levels.py) - in the pavement's stone, or planks before a timber house. They stand on the
              // pavement and end inside its edge; a riser 19 cm at most. (They had been cut from the door's own rows
              // of the picture, which the wall's material opens as a hole near the camera, so only their two ends
              // showed; and they had run down to the bare ground under the pavement, through it and out of its side.)
              const [yp, reach] = lv ?? [y0 - 0.03, 1.25];
              {
                // (between a porch's columns where the door has them, and a portico's)
                let s0 = u0 - um - 0.06, s1 = u1 + um + 0.06;
                for (const [cx0_, cx1_] of fb.hood?.cols ?? []) { if (cx1_ <= (dx0 + dx1) / 2) s0 = Math.max(s0, S(cx1_) + 0.04); else s1 = Math.min(s1, S(cx0_) - 0.04); }
                if (room) { s0 = Math.max(s0, room[0]); s1 = Math.min(s1, room[1]); }
                const rise = v0 - yp;
                if (rise >= 0.025 && rise < 2.6 && s1 - s0 > 0.4) {
                  const timber = /timber|wood/.test(fname), T = timber ? 1.4 : 2.774;
                  const n = Math.max(1, Math.ceil((rise - 0.005) / 0.19)), hs = rise / n;
                  const run = Math.max(0.3, reach - 0.25), d0 = Math.min(0.36, run), dt = n > 1 ? Math.min(0.27, Math.max(0.16, (run - d0) / (n - 1))) : 0;
                  const A2 = A; A = get(fname + (timber ? '#stept' : '#steps'), ck_); raw = true;
                  for (let q = 0; q < n; q++) {
                    const h1 = v0 - hs * q, h0 = h1 - hs, o = d0 + dt * q;
                    const a = V(s0, h0, o), bq = V(s1, h0, o), c = V(s1, h1, o), d = V(s0, h1, o), a0 = V(s0, h0, 0), b0 = V(s1, h0, 0), c0 = V(s1, h1, 0), d0_ = V(s0, h1, 0);
                    quad(a, bq, c, d, [s0 / T, h0 / T], [s1 / T, h0 / T], [s1 / T, h1 / T], [s0 / T, h1 / T], out);            // (its riser)
                    quad(d, c, c0, d0_, [s0 / T, o / T], [s1 / T, o / T], [s1 / T, 0], [s0 / T, 0], up);                       // (its tread)
                    quad(a0, a, d, d0_, [0, h0 / T], [o / T, h0 / T], [o / T, h1 / T], [0, h1 / T], back);                     // (its ends)
                    quad(bq, b0, c0, c, [o / T, h0 / T], [0, h0 / T], [0, h1 / T], [o / T, h1 / T], along);
                  }
                  A = A2; raw = false;
                }
              }
              // the door's hood: what the picture paints over the door - a gabled timber canopy on its brackets, a
              // pediment, a flat hood on consoles, the columns of a porch - built out from the wall in the picture's own
              // paint, each face cut from where the picture has it (windows/bays.json 'hood': px of the picture). A
              // picture that paints the hood has it covered with a piece of the plain wall beside it ('wall'); the
              // fronts' pictures are the wall alone there now and have none (the piece, moved with the hood by the storey
              // grid, had taken in a casing's crest and stood stretched across the courses).
              if (fb.hood) {
                const h = fb.hood, D = h.depth, xl = S(h.x0), xr = S(h.x1), zt = Z(h.y0), zb_ = Z(h.y1);
                // (the hood's gable, beam, slopes and brackets in the mouldings' material and the hood's own paint, by
                // their own metres: s along the wall, h up, o out - whichever two its face lies across)
                const colH = paintAt(fname, H, [h.x0, h.y0, h.x1, h.y1]);
                const HQ = (a, b, c, d, ua, ub, uc, ud, n) => {
                  if (!colH) { quad(a, b, c, d, ua, ub, uc, ud, n); return; }
                  const T = MOULD_TILE, al = Math.abs(n[0] * tx + n[2] * tz), up_ = Math.abs(n[1]);
                  const m = (v) => { const s_ = (v[0] - ax) * tx + (v[2] - az) * tz, o_ = (v[0] - ax) * nx + (v[2] - az) * nz; return up_ > 0.6 ? [s_ / T, o_ / T] : al > 0.6 ? [o_ / T, v[1] / T] : [s_ / T, v[1] / T]; };
                  // (a timber house's canopy: the steps' planks, not stucco)
                  const wood = /timber|wood/.test(fname);
                  const A1 = A, r1 = raw; A = wood ? get(fname + '#stept', ck_) : AMo; raw = true; colK = wood ? null : colH;
                  quad(a, b, c, d, m(a), m(b), m(c), m(d), n);
                  A = A1; raw = r1; colK = null;
                };
                // (a face wound and lit by its own plane, turned toward `hint`)
                const face = (a, b, c, d, ua, ub, uc, ud, hint) => {
                  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
                  const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
                  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) n = [-n[0], -n[1], -n[2]];
                  HQ(a, b, c, d, ua, ub, uc, ud, n);
                };
                if (h.wall) { const w = h.wall; quad(V(xl, zb_, 0.03), V(xr, zb_, 0.03), V(xr, zt, 0.03), V(xl, zt, 0.03), [w[0], w[3]], [w[2], w[3]], [w[2], w[1]], [w[0], w[1]], out); }
                // (where a portico or a porch stands over the door - its columns on the door's own piers - its top is the
                // door's shelter: the hood, as wide as the door's surround and more, would run into its columns)
                if (room) { /* the painted hood covered, none built */ } else {
                if (h.kind === 'gable' && colH && !/timber|wood/.test(fname)) {
                  // (a stucco front's pediment over the door as a pediment is built: the frieze a little proud over the
                  // door, the level cornice standing out over it with its drip, the tympanum set back inside the two raking
                  // cornices that run up to the apex over it - each face lit by its own plane; built as one prism with the
                  // gable and the beam in one plane it had read as a flat slab - seen live, 13 Nov 2026)
                  const xc = S(h.cx), ze = Z(h.ye), ov = 0.05, cT = Math.min(0.12, (ze - zb_) * 0.4), rT = Math.min(0.11, (zt - ze) * 0.3);
                  const sL = xl - ov, sR = xr + ov, sl = (zt - ze) / (xc - sL), rTv = rT * Math.hypot(1, sl), oT = D * 0.4, oF = D * 0.55;
                  const P_ = (s_, z_, o_) => V(s_, z_, o_), U0 = [h.cx, h.y0];
                  const prism = (s0, s1, z0, z1, o0, o1, fs) => {
                    const a = P_(s0, z0, o1), b = P_(s1, z0, o1), c = P_(s1, z1, o1), d = P_(s0, z1, o1), a0 = P_(s0, z0, o0), b0 = P_(s1, z0, o0), c0 = P_(s1, z1, o0), d0 = P_(s0, z1, o0);
                    if (fs.includes('f')) face(a, b, c, d, U0, U0, U0, U0, out);
                    if (fs.includes('t')) face(d, c, c0, d0, U0, U0, U0, U0, up);
                    if (fs.includes('b')) face(a0, b0, b, a, U0, U0, U0, U0, down);
                    if (fs.includes('l')) face(a0, a, d, d0, U0, U0, U0, U0, back);
                    if (fs.includes('r')) face(b, b0, c0, c, U0, U0, U0, U0, along);
                  };
                  prism(xl, xr, zb_, ze - cT, 0, oF, 'fblr');                                  // (the frieze)
                  prism(sL, sR, ze - cT, ze, 0, D, 'fblr');                                    // (the level cornice and its drip)
                  prism(sL, sR, ze - cT - 0.03, ze - cT, 0, oF + 0.04, 'fblr');                 // (the bed moulding under it)
                  // (the tympanum, set back between the rakes)
                  const iL = sL + rTv / sl, iR = sR - rTv / sl, iA = zt - rTv;
                  face(P_(iL, ze, oT), P_(iR, ze, oT), P_(xc, iA, oT), P_(xc, iA, oT), U0, U0, U0, U0, out);
                  face(P_(iL, ze, 0), P_(iR, ze, 0), P_(iR, ze, oT), P_(iL, ze, oT), U0, U0, U0, U0, up);   // (the cornice's top before it)
                  face(P_(iL, ze, oT), P_(iR, ze, oT), P_(iR, ze, D), P_(iL, ze, D), U0, U0, U0, U0, up);
                  // (the two raking cornices: front, top, soffit and the end over the eaves)
                  for (const [e0, eI, sg] of [[sL, iL, -1], [sR, iR, 1]]) {
                    face(P_(e0, ze, D), P_(xc, zt, D), P_(xc, iA, D), P_(eI, ze, D), U0, U0, U0, U0, out);
                    face(P_(e0, ze, 0), P_(xc, zt, 0), P_(xc, zt, D), P_(e0, ze, D), U0, U0, U0, U0, [up[0] + sg * tx, 1, up[2] + sg * tz]);
                    face(P_(eI, ze, oT), P_(xc, iA, oT), P_(xc, iA, D), P_(eI, ze, D), U0, U0, U0, U0, [-sg * tx, -1, -sg * tz]);
                    face(P_(e0, ze - cT, 0), P_(e0, ze, 0), P_(e0, ze, D), P_(e0, ze - cT, D), U0, U0, U0, U0, sg < 0 ? back : along);
                  }
                } else if (h.kind === 'gable') {
                  const xc = S(h.cx), ze = Z(h.ye);
                  const Al = V(xl, ze, D), Ar = V(xr, ze, D), Ap = V(xc, zt, D), Bl = V(xl, zb_, D), Br = V(xr, zb_, D);
                  const Al0 = V(xl, ze, 0), Ar0 = V(xr, ze, 0), Ap0 = V(xc, zt, 0), Bl0 = V(xl, zb_, 0), Br0 = V(xr, zb_, 0);
                  HQ(Al, Ar, Ap, Ap, [h.x0, h.ye], [h.x1, h.ye], [h.cx, h.y0], [h.cx, h.y0], out);                    // (the gable)
                  HQ(Bl, Br, Ar, Al, [h.x0, h.y1], [h.x1, h.y1], [h.x1, h.ye], [h.x0, h.ye], out);                    // (the beam under it)
                  face(Al0, Al, Ap, Ap0, [h.x0 + 2, h.ye - 1], [h.x0 + 2, h.ye - 1], [h.cx, h.y0 + 2], [h.cx, h.y0 + 2], up);   // (its two slopes)
                  face(Ap0, Ap, Ar, Ar0, [h.cx, h.y0 + 2], [h.cx, h.y0 + 2], [h.x1 - 2, h.ye - 1], [h.x1 - 2, h.ye - 1], up);
                  face(Bl0, Br0, Br, Bl, [h.x0 + 6, h.y1 - 2], [h.x1 - 6, h.y1 - 2], [h.x1 - 6, h.y1 - 2], [h.x0 + 6, h.y1 - 2], down);   // (its underside)
                  face(Bl0, Bl, Al, Al0, [h.x0 + 2, h.y1], [h.x0 + 2, h.y1], [h.x0 + 2, h.ye], [h.x0 + 2, h.ye], back);     // (its ends)
                  face(Br, Br0, Ar0, Ar, [h.x1 - 2, h.y1], [h.x1 - 2, h.y1], [h.x1 - 2, h.ye], [h.x1 - 2, h.ye], along);
                } else if (colH && !/timber|wood/.test(fname)) {
                  // (a flat hood as a cornice is built: the fascia, the cap standing out past it on three sides with its
                  // drip, and the cap's top weathered back to the wall - each face lit by its own plane, not one block)
                  const P_ = (s_, z_, o_) => V(s_, z_, o_), U0 = [h.x0, h.y0], ov = 0.04, cH = Math.min(0.1, (zt - zb_) * 0.45);
                  const prism = (s0, s1, z0, z1, o0, o1, fs) => {
                    const a = P_(s0, z0, o1), b = P_(s1, z0, o1), c = P_(s1, z1, o1), d = P_(s0, z1, o1), a0 = P_(s0, z0, o0), b0 = P_(s1, z0, o0), c0 = P_(s1, z1, o0), d0 = P_(s0, z1, o0);
                    if (fs.includes('f')) face(a, b, c, d, U0, U0, U0, U0, out);
                    if (fs.includes('t')) face(d, c, c0, d0, U0, U0, U0, U0, up);
                    if (fs.includes('b')) face(a0, b0, b, a, U0, U0, U0, U0, down);
                    if (fs.includes('l')) face(a0, a, d, d0, U0, U0, U0, U0, back);
                    if (fs.includes('r')) face(b, b0, c0, c, U0, U0, U0, U0, along);
                  };
                  const zc = zt - cH, D1 = Math.max(0.05, D - ov);
                  prism(xl, xr, zb_, zc, 0, D1, 'fblr');                                        // (the fascia)
                  prism(xl - ov, xr + ov, zc, zc + cH * 0.55, 0, D, 'fblr');                     // (the cap's edge)
                  const zr = zt + Math.min(0.08, D * 0.15), e = zc + cH * 0.55;                   // (its top, weathered up to the wall)
                  face(P_(xl - ov, e, D), P_(xr + ov, e, D), P_(xr + ov, zr, 0), P_(xl - ov, zr, 0), U0, U0, U0, U0, [nx, 2, nz]);
                  face(P_(xl - ov, e, 0), P_(xl - ov, e, D), P_(xl - ov, zr, 0), P_(xl - ov, zr, 0), U0, U0, U0, U0, back);
                  face(P_(xr + ov, e, D), P_(xr + ov, e, 0), P_(xr + ov, zr, 0), P_(xr + ov, zr, 0), U0, U0, U0, U0, along);
                } else box(xl, xr, zb_, zt, D, [h.x0, h.y0, h.x1, h.y1], 'ftblr');
                // (its brackets: each a strut from the wall under it out to its front edge, the picture's bracket on it)
                for (const [bx0, bx1, by] of h.brackets ?? []) {
                  const s0 = S(bx0), s1 = S(bx1), zl = Z(by), Df = D * 0.92;
                  const T0a = V(s0, zb_, 0), T1a = V(s0, zb_, Df), T2a = V(s0, zl, 0), T0b = V(s1, zb_, 0), T1b = V(s1, zb_, Df), T2b = V(s1, zl, 0);
                  face(T0a, T1a, T2a, T2a, [bx0, h.y1], [bx1, h.y1], [bx0, by], [bx0, by], back);
                  face(T0b, T2b, T1b, T1b, [bx1, h.y1], [bx1, by], [bx0, h.y1], [bx0, h.y1], along);
                  face(T1a, T1b, T2b, T2a, [bx0, h.y1], [bx1, h.y1], [bx1, by], [bx0, by], [nx, -1, nz]);
                }
                // (a porch's columns: each a shaft standing out of the wall, the picture's own column on it - and under it,
                // down to the pavement, a block of the steps' stone: the picture's column stops at the floor, and the
                // pavement before the door is up to three quarters of a metre under it, so the columns stood in the air)
                for (const [cx0_, cx1_, cy0, cy1, pr] of h.cols ?? []) {
                  const c0 = S(cx0_), c1 = S(cx1_), cb = Math.max(y0, Z(cy1));
                  box(c0, c1, cb, Z(cy0), pr, [cx0_, cy0, cx1_, cy1], 'flr');
                  if (cb - yp > 0.02) {
                    const timber = /timber|wood/.test(fname), T = timber ? 1.4 : 2.774, e0 = c0 - 0.03, e1 = c1 + 0.03, o1 = pr + 0.03;
                    const A2 = A; A = get(fname + (timber ? '#stept' : '#steps'), ck_); raw = true;
                    const a = V(e0, yp, o1), bq = V(e1, yp, o1), c = V(e1, cb, o1), d = V(e0, cb, o1), a0 = V(e0, yp, 0), b0 = V(e1, yp, 0), c0_ = V(e1, cb, 0), d0_ = V(e0, cb, 0);
                    quad(a, bq, c, d, [e0 / T, yp / T], [e1 / T, yp / T], [e1 / T, cb / T], [e0 / T, cb / T], out);
                    quad(d, c, c0_, d0_, [e0 / T, o1 / T], [e1 / T, o1 / T], [e1 / T, 0], [e0 / T, 0], up);
                    quad(a0, a, d, d0_, [0, yp / T], [o1 / T, yp / T], [o1 / T, cb / T], [0, cb / T], back);
                    quad(bq, b0, c0_, c, [o1 / T, yp / T], [0, yp / T], [0, cb / T], [o1 / T, cb / T], along);
                    A = A2; raw = false;
                  }
                }
                }
              }
            }
          }
          // the front's fittings standing in this bay at this band: each where its box is in the picture, stretched with
          // the bay and the band as the picture is (its depth as built). One whose box starts in this band belongs to it -
          // a balcony on the upper storeys hangs on down over the band below, as in the picture; a sign that names the
          // street (plaque-st) once a wall
          if (FT && fb.models && k >= k0) for (const mk in fb.models) {
            // (a model may stand at several places - a pediment over every window: a list of boxes)
            const parts = FT[mk], boxes = Array.isArray(fb.models[mk][0]) ? fb.models[mk] : [fb.models[mk]];
            if (!parts || fb.doorParts?.[mk] || fb.doorSpec?.[mk] || shop || fb.mod?.drop?.includes(mk)) continue;
            for (const box of boxes) {
              if (box[0] < b[0] - 1 || box[2] > b[1] + 1 || box[1] < by0 - 1 || box[1] >= by1) continue;
              if (mk === 'plaque-st') { if (w.stDone) continue; w.stDone = true; }
              fit(parts, box, S, Z, 0, fb.built?.[mk] ?? boxes[0]);
            }
          }
        }
        zb += hm;
      }
    }
    const g = new THREE.Group(); g.userData.cells = [];
    for (const a of acc.values()) {
      yield;
      const name = a.name, mat = a.mat ?? (name.endsWith('#glass') ? glassMat(name.slice(0, -6)) : name.endsWith('#door') ? doorMat(name.slice(0, -5))
        : name.endsWith('#shut') ? shutMat(name.slice(0, -5)) : name.endsWith('#cut') ? cutMat(name.slice(0, -4)) : name.endsWith('#mould') ? mouldMat() : name.endsWith('#steps') ? stepMat(T.city, false) : name.endsWith('#stept') ? stepMat(T.city, true) : materials(name));
      if (!mat || !a.p.length) { for (const L of [a.p, a.n, a.u, a.c, a.k]) L.drop(); continue; }
      const geo = new THREE.BufferGeometry(), P = yield* floatsOf(a.p);
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(yield* floatsOf(a.n), 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(yield* floatsOf(a.u), 2));
      if (a.c.length) geo.setAttribute('aWinC', new THREE.BufferAttribute(yield* floatsOf(a.c), 3));
      if (a.k.length) geo.setAttribute('color', new THREE.BufferAttribute(yield* floatsOf(a.k), 3));
      yield* boundsOf(geo, P);
      // (its blocks back to the store once the card has them: nothing reads them again, and a tile of the centre's relief
      // is some 130 MB of them)
      for (const at of Object.values(geo.attributes)) at.onUploadCallback = BACK;
      const m = new THREE.Mesh(geo, mat);
      m.name = 'relief.' + name; m.matrixAutoUpdate = false;
      m.userData.noCastFar = true;                     // (mouldings a hand deep: the sun's near picture alone can draw their shade)
      const [ci, cj] = a.ck.split(',').map(Number);
      g.userData.cells.push({ m, x: (ci + 0.5) * a.cell, z: (cj + 0.5) * a.cell, near: a.cell === FCELL });
      g.add(m);
    }
    // the windows' casings: one instanced mesh a model a cell, the model's triangles once - in its own metres, the
    // mouldings' stucco by them, white for each copy's paint to colour (instanceColor)
    if (insts.length) {
      const byKey = new Map();
      for (const it of insts) { const k = it.parts.inst + '|' + it.ck; let l = byKey.get(k); if (!l) byKey.set(k, (l = [])); l.push(it); }
      const m4 = new THREE.Matrix4(), cl = new THREE.Color();
      for (const list of byKey.values()) {
        yield;
        const im = new THREE.InstancedMesh(instGeo(list[0].parts), mouldMat(), list.length);
        list.forEach((it, i) => { im.setMatrixAt(i, m4.set(...it.e)); im.setColorAt(i, cl.setRGB(it.c[0], it.c[1], it.c[2])); });
        im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
        im.name = 'relief.casing'; im.userData.noCastFar = true;
        const [ci, cj] = list[0].ck.split(',').map(Number);
        g.userData.cells.push({ m: im, x: (ci + 0.5) * FCELL, z: (cj + 0.5) * FCELL, near: true });
        g.add(im);
      }
    }
    // the window boxes: copies of the two models (prop-window-box-0/1.glb, Blender with ComfyUI's flowers), each cell's
    // its own instanced meshes so they show and hide with the cell's relief
    if (boxes.length) BOXES.then((models) => {
      if (!models) return;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sv = new THREE.Vector3(), pv = new THREE.Vector3();
      const byCell = new Map();
      for (const b of boxes) { const k = Math.floor(b[0] / CELL) + ',' + Math.floor(b[2] / CELL); let l = byCell.get(k); if (!l) byCell.set(k, (l = [])); l.push(b); }
      for (const [ck, list] of byCell) {
        const [ci, cj] = ck.split(',').map(Number);
        for (const v of [0, 1]) {
          const mine = list.filter((b) => b[5] === v); if (!mine.length || !models[v]) continue;
          for (const part of models[v]) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, mine.length);
            mine.forEach((b, i) => im.setMatrixAt(i, m4.compose(pv.set(b[0], b[1], b[2]), q.setFromAxisAngle(up, b[3]), sv.set(b[4] * part.span / part.w, 1, 1))));
            im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.name = 'relief.window-box';
            im.userData.noCastFar = true;
            g.userData.cells.push({ m: im, x: (ci + 0.5) * CELL, z: (cj + 0.5) * CELL });
            g.add(im);
          }
        }
      }
    });
    g.matrixAutoUpdate = false;
    return g;
  }

  // (a tile's relief built a bay of a wall at a time, the nearest tile first: within a share of each frame - 4 ms in the
  // walk, 200 under the loading picture - and in the page's idle time between frames, as the browser gives it (built
  // whole the moment its list came, a tile of a city's centre had held the page up for half a second and more, one after
  // another as the city came in)
  const building = [];
  const BUILD_MS = { walk: 4, bulk: 200, idleLeft: 2 };
  const at = { x: 0, z: 0 };
  let idleAsked = false;
  function runBuilding(more) {
    const far = (T) => Math.max(Math.abs(T.c[0] - at.x), Math.abs(T.c[1] - at.z));
    building.sort((a, b) => far(a.T) - far(b.T));
    while (building.length && more()) {
      const job = building[0];
      if (!job.T.want) { building.shift(); job.T.state = 0; job.T.made?.(); continue; }     // (no longer near: asked for again when it is)
      let r;
      try { r = timed('fronts relief: a step', () => job.steps.next()); } catch (e) { building.shift(); job.T.state = 3; job.T.made?.(); console.warn('[relief]', e); continue; }
      if (r.done) { building.shift(); job.T.g = r.value; hashWalls(job.T, job.walls); job.T.state = 2; job.T.fresh = true; }
    }
  }
  function stepBuilding(pos) {
    at.x = pos.x; at.z = pos.z;
    if (!building.length) {
      if (STORE.bytes > 0 && performance.now() - STORE.at > STORE_IDLE) {
        for (const l of STORE.bins.values()) for (const b of l) freeBlock(b);
        STORE.bins.clear(); STORE.bytes = 0;
      }
      return;
    }
    const t0 = performance.now(), ms = inBulk() ? BUILD_MS.bulk : BUILD_MS.walk;
    runBuilding(() => performance.now() - t0 < ms);
    askIdle();
  }
  function askIdle() {
    if (idleAsked || !building.length || typeof requestIdleCallback !== 'function') return;
    idleAsked = true;
    requestIdleCallback((d) => { idleAsked = false; runBuilding(() => d.timeRemaining() > BUILD_MS.idleLeft); askIdle(); });
  }

  group.userData.update = (pos) => {
    if (!BAYS) return;
    stepBuilding(pos);
    for (const T of tiles.values()) {
      const d = Math.max(Math.abs(T.c[0] - pos.x), Math.abs(T.c[1] - pos.z)) - T.I.tile / 2;
      const want = d < near;
      T.want = want;
      // (not before the city's ground materials are read - the steps are made of them - or eight seconds have gone)
      if (want && T.state === 0 && ground && !ground[T.city] && performance.now() - (T.asked ??= performance.now()) < 8000) continue;
      if (want && T.state === 0) {
        T.state = 1;
        fetch(base + DIR + T.city + '-relief/' + T.key + '.json').then((r) => r.json()).then((walls) => {
          // (while it is built it counts as coming in: what waits for everything to be in - the book's leaves, a test -
          // waits for it as for anything else on its way; arrive.js)
          T.made = makingArrival({ own: true });
          building.push({ T, walls, steps: buildSteps(T, walls) });
        }).catch(() => { T.state = 3; });
      }
      if (T.state === 2) {
        // (built: from here it comes in as the arrivals let it, or waits for its houses, which are coming themselves)
        if (T.made) { T.made(); T.made = null; }
        // (a tile's mouldings come in together and settle onto their fronts - a short rise, a metre: arrive.js; while
        // it comes in the tile is the arrival's to add. Not before the tile's houses stand: housesIn, cityblocks.js)
        if (want && !T.g.parent && T.fresh) {
          if (!housesIn || housesIn(T.city, T.key)) {
            T.fresh = false; T.arriving = true;
            const g = T.g;
            arrive(g, { parent: group, x: T.c[0], z: T.c[1], depth: 1.2, dur: 0.7, cancel: () => T.g !== g, own: true }).then(() => { if (T.g === g) T.arriving = false; });
          }
        } else if (!T.arriving) {
          if (want && !T.g.parent) group.add(T.g);
          else if (!want && T.g.parent) group.remove(T.g);
        }
        // (a tile left well behind: its relief let go - built again from its list if the walker comes back; kept, the
        // relief of every street ever walked stayed in memory)
        if (d > near + 400) { T.g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); T.g.removeFromParent(); T.g = null; T.arriving = false; unhashWalls(T); T.state = 0; continue; }
        if (want) {
          const nearF = Math.min(SHOW, CUT, FRAMES_NEAR) + FCELL / 2;
          // (a cell drawn while the camera is within SHOW of its nearest edge, not its middle: with a small reach - an older
          // machine's 60 m - a wall 30 m off whose cell's middle lay 100 m off had its glass and door left undrawn while
          // its holes were open, the yard behind seen through every window - seen live at GameCube and Dreamcast,
          // 13 Nov 2026)
          for (const c of T.g.userData.cells) c.m.visible = Math.max(Math.abs(c.x - pos.x), Math.abs(c.z - pos.z)) - (c.near ? 0 : CELL / 2) < (c.near ? nearF : SHOW);
        }
      }
    }
  };
  // (the tiles round the camera not yet built and in: the loading picture waits for them - walk.js)
  group.userData.pending = (pos) => {
    if (!BAYS) return 1;
    let n = 0;
    for (const T of tiles.values()) {
      if (!(T.want)) continue;
      if (T.state === 0 || T.state === 1 || (T.state === 2 && (T.fresh || T.arriving))) n++;
    }
    return n;
  };
  // (of those, the tiles with cells drawn from where the walker stands - a tile's nearest edge within SHOW: what a place
  // travelled to waits for. The rest are built after its picture has lifted, out of his sight; each counts itself, and
  // the arrivals leave it to this - arrive.js own, 22 Nov 2026)
  let readDone = false;
  ready.then(() => { readDone = true; });
  group.userData.pendingNear = (pos) => {
    if (!BAYS) return readDone ? 0 : 1;           // (its lists not read at all: none of it comes)
    let n = 0;
    for (const T of tiles.values()) {
      if (!T.want || Math.max(Math.abs(T.c[0] - pos.x), Math.abs(T.c[1] - pos.z)) - T.I.tile / 2 >= SHOW) continue;
      if (T.state === 0 || T.state === 1 || (T.state === 2 && (T.fresh || T.arriving))) n++;
    }
    return n;
  };
  group.userData.ready = ready;
  group.userData.store = () => ({ bytes: STORE.bytes, made: STORE.made });
  return group;
}
