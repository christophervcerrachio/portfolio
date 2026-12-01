// The pictures' decoded copies let go once the graphics card has them.
//
// A picture read from a file is decoded into a bitmap - every pixel, four bytes each, held in the page's own process
// and never counted in its JavaScript memory - and sent up to the graphics card, which keeps its own copy. Measured on
// 1 Dec 2026 at the walk's start, a fresh load in Chrome (dev\tests\pics186.js): 402 bitmaps alive, 3.15 GB of them -
// 1.2 GB the pictures of what the scene draws, every one of them on the card already, and 1.9 GB decoded for models
// read but not drawn (a city tile's own materials, taken from the city's library instead; the other city's furniture;
// ...), each kept by the model loader's shared pictures (gltf.js) for whatever asks for it next. On a laptop whose
// graphics take their memory from the machine's own, the card's copies come out of the same memory as these.
//
// Each such picture is remembered with how to decode it again (keep: its file, or its bytes; the same options; the
// same cap, texcap.js), and its bitmap closed once the walk has opened (start):
//   - sent up to the card, and nothing sent from it for HOLD ms since (a send - whole, or a strip - starts that again);
//   - never sent up at all, IDLE ms after it was decoded.
// In its place stands its size alone: should three come to send it up meanwhile, it makes the card's room for the
// picture as for the picture itself (a closed bitmap's size reads 0, and three makes that room once only).
// It is decoded again - from the browser's own store of the file - before anything needs its pixels:
//   - a piece brought in by the gate (arrive.js) with a texture of it that would send it up when first drawn (wants,
//     below: three's own rule) - the piece waits for it, and the gate sends that texture up;
//   - a tree kind's far picture to be drawn from it, the book come in late (ready);
//   - and should three ask to send up a closed one all the same, the send is held back - the card's copy left empty a
//     few frames - the picture decoded again, and that texture sent up again then: counted (missed), said in the
//     console.
// Decoded again it is the same bitmap to the pixel: the same bytes, the same options, the same cap.
//
// And a copy of a texture no longer marks its picture as changed (Texture.copy keeps the picture's version): three had
// sent the same pixels up again for every copy made - each model come in had sent its shared pictures up once more.
//
// keep(texture, how)  how: { url } or { bytes: Blob }, opts (createImageBitmap's), cap (true: drawn down to the
//                     machine's cap as when first read)
// watch(renderer)     the copies' rule, and the card's sends watched; start() once the walk has opened
// wants(texture)      whether drawing `texture` now would send its picture up (three's own rule)
// open(texture)       true when the texture needs nothing of its picture, or the picture is decoded; else false, and
//                     the picture is being decoded again
// hold(texture, on)   the picture kept decoded meanwhile (the gate, sending it up a strip at a time)
// sent(texture)       the texture on the card (the gate, its last strip up)
// state(detail)       { kept, closed, closedMB, reopened, for: { gate, ready, missed }, missed, open, closedNow };
//                     detail: each picture decoded now - its file, size, age (s), since its last send (s), holds
import * as THREE from 'three';
import { capped } from './texcap.js';

const HOLD = 3000, IDLE = 20000;
// Source -> { how, state: 'open' | 'closed' | 'opening', at, up, keys, held, pins, busy }
const REC = new WeakMap();
const OF = new WeakMap();              // a bitmap, or a closed picture's stand -> Source
const ALL = new Set();                 // WeakRef(Source): what the closer goes through
const S = { kept: 0, closed: 0, closedMB: 0, reopened: 0, for: { gate: 0, ready: 0, missed: 0 }, missed: 0,
  started: false };
let PROPS = null;                      // (the renderer's own record of what it has sent: three's WebGLProperties)
let HELD = null;                       // (the picture whose send was just held back: the texture three reports next)

// (three's own key for the card's copy of a picture - WebGLTextures: one copy for every texture of a picture with the
// same settings)
export const keyOf = (t) => [t.wrapS, t.wrapT, t.wrapR || 0, t.magFilter, t.minFilter, t.anisotropy, t.internalFormat,
  t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.flipY, t.unpackAlignment, t.colorSpace].join();

/** Whether drawing `t` now would send its picture up to the card - three's own rule (WebGLTextures): a texture marked
 *  since it was last sent, whose picture the card has no copy of with its settings, or has one of an older version. */
export function wants(t) {
  if (!PROPS) return true;
  if (!(t.version > 0) || PROPS.get(t).__version === t.version) return false;
  const r = REC.get(t.source);
  return !r || !r.keys.has(keyOf(t)) || PROPS.get(t.source).__version !== t.source.version;
}

// (each report from three that a texture of a kept picture was sent up - its onUpdate: the key it is on the card
// under; or, its send just held back, the texture to send up again once the picture is decoded. Its room alone - the
// gate's first step in sending it a strip at a time, its pixels to follow: on the card once the last strip is, sent)
function sent(t) {
  const r = REC.get(t.source);
  if (!r) return;
  if (HELD === r) { HELD = null; r.held.add(t); return; }
  if (t.source.dataReady === false) return;
  r.keys.add(keyOf(t));
  if (r.state === 'open') r.up = performance.now();
}
export { sent };

/** Remember how to decode `texture`'s picture again; its bitmap may then be closed once the card has it. */
export function keep(texture, how) {
  const src = texture?.source, bmp = src?.data;
  if (!src || typeof ImageBitmap === 'undefined' || !(bmp instanceof ImageBitmap) || REC.has(src)) return texture;
  REC.set(src, { how, state: 'open', at: performance.now(), up: 0, keys: new Set(), held: new Set(), pins: 0,
    busy: null });
  OF.set(bmp, src);
  ALL.add(new WeakRef(src));
  if (!texture.onUpdate) texture.onUpdate = sent;
  S.kept++;
  return texture;
}

function close(src, r) {
  const b = src.data;
  if (b instanceof ImageBitmap && b.width) {
    S.closedMB += b.width * b.height * 4 / 1048576;
    const stand = { width: b.width, height: b.height };
    OF.set(stand, src);
    src.data = stand;
    b.close();
  }
  r.state = 'closed'; S.closed++;
}

// (decoded again: from the file - the browser's own store has it - or its bytes, as it was first)
function reopen(src, r, why) {
  if (r.state !== 'closed') return r.busy;
  r.state = 'opening'; S.for[why]++;
  r.busy = (async () => {
    const blob = r.how.bytes ?? await (await fetch(r.how.url, { credentials: 'same-origin' })).blob();
    const bmp = await createImageBitmap(blob, r.how.opts);
    return r.how.cap ? capped(bmp) : bmp;
  })().then((bmp) => {
    src.data = bmp; OF.set(bmp, src);
    r.state = 'open'; r.at = performance.now(); r.up = 0; S.reopened++;
    // (a send held back meanwhile: that texture sent up again, now, into the room made for it)
    for (const t of r.held) t.needsUpdate = true;
    r.held.clear();
  }, (e) => {
    r.state = 'closed';
    console.warn('[pictures] could not be decoded again:', r.how.url ?? 'bytes', e);
  });
  return r.busy;
}

/** Whether `t`'s picture is one kept here (decoded again when wanted, its decoded copy let go meanwhile). */
export const kept = (t) => !!(t?.source && REC.has(t.source));

/** True when drawing `t` needs nothing of its picture (wants), or the picture is decoded; else the picture is being
 *  decoded again, and false. */
export function open(t) {
  const src = t?.source, r = src && REC.get(src);
  if (!r || r.state === 'open' || !wants(t)) return true;
  reopen(src, r, 'gate');
  return false;
}

/** `t`'s picture kept decoded (on: true) until let be (on: false) - the gate, sending it up a strip at a time. */
export function hold(t, on) {
  const r = t?.source && REC.get(t.source);
  if (r) r.pins = Math.max(0, r.pins + (on ? 1 : -1));
}

/** Every kept picture `objects` are drawn with decoded - those whose textures would send them up when drawn (wants),
 *  or with pixels, all of them (something about to draw them anew: a tree's far picture) - a promise, once they are. */
export function ready(objects, { pixels = false } = {}) {
  const ps = [];
  const look = (t) => {
    const src = t?.isTexture ? t.source : null, r = src && REC.get(src);
    if (!r || r.state === 'open' || (!pixels && !wants(t))) return;
    ps.push(reopen(src, r, 'ready'));
  };
  for (const o of [].concat(objects)) {
    o?.traverse?.((c) => {
      for (const m of [].concat(c.material ?? [])) {
        for (const k in m) look(m[k]);
        if (m.uniforms) for (const u of Object.values(m.uniforms)) look(u?.value);
      }
    });
  }
  return Promise.all(ps);
}

/** The copies' rule, and the card's sends watched; the closing begins at start(). */
export function watch(renderer) {
  PROPS = renderer.properties;
  // (a copy of a texture: the same picture, not a changed one - and its sends reported, as the original's are)
  const copy = THREE.Texture.prototype.copy;
  THREE.Texture.prototype.copy = function (t) {
    const src = t?.source, v = src?.version;
    const out = copy.call(this, t);
    if (src && this.source === src && v !== undefined) src.version = v;
    if (src && REC.has(src) && !this.onUpdate) this.onUpdate = sent;
    return out;
  };
  // (a picture let go and sent all the same: held back, decoded again, sent then)
  const gl = renderer.getContext();
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const f = gl[name];
    gl[name] = function (...a) {
      HELD = null;
      const im = a[a.length - 1];
      if (im !== null && typeof im === 'object') {
        const src = OF.get(im), r = src && REC.get(src);
        if (r) {
          if (r.state !== 'open' || !(im instanceof ImageBitmap) || im.width === 0) {
            HELD = r; S.missed++;
            console.info('[pictures] a picture let go was asked for: decoded again,', r.how.url ?? 'bytes');
            reopen(src, r, 'missed');
            return undefined;
          }
          r.up = performance.now();
        }
      }
      return f.apply(this, a);
    };
  }
  // (a picture's texture let go of: the card may have let its copy go with it - decoded again when next asked for)
  const dispose = THREE.Texture.prototype.dispose;
  THREE.Texture.prototype.dispose = function () {
    const r = REC.get(this.source);
    if (r) r.keys.clear();
    return dispose.call(this);
  };
  return { start };
}

function start() {
  if (S.started) return;
  S.started = true;
  setInterval(() => {
    const now = performance.now();
    for (const w of ALL) {
      const src = w.deref();
      if (!src) { ALL.delete(w); continue; }
      const r = REC.get(src);
      if (!r || r.state !== 'open' || r.pins > 0) continue;
      if (r.up ? now - r.up > HOLD : now - r.at > IDLE) close(src, r);
    }
  }, 1000);
}

export const state = (detail = false) => {
  let open = 0, closed = 0;
  const now = performance.now(), list = [];
  for (const w of ALL) {
    const src = w.deref(), r = src && REC.get(src);
    if (r?.state === 'open') {
      open++;
      if (detail) {
        list.push({ of: String(r.how.url ?? 'bytes').slice(-28), px: src.data?.width,
          age: Math.round((now - r.at) / 1000), sent: r.up ? Math.round((now - r.up) / 1000) : null, pins: r.pins,
          keys: r.keys.size });
      }
    } else if (r) closed++;
  }
  const out = { ...S, for: { ...S.for }, open, closedNow: closed, closedMB: Math.round(S.closedMB) };
  return detail ? { ...out, list } : out;
};
