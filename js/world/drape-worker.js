// The cities' gravel, sand walks, lawns and parterres laid on the land off the walk's own thread (drape.js; 2 Dec 2026).
// Laid on the page's own thread as each ground tile came in, they took some 5 ms a tile there - two seconds over a
// visit's first tiles - so the walk sends each such layer here, with the land's height picture round it, and takes the
// layer back laid (cityprops.js). In: { id, layer: describe()'s arrays, win: the land round it, core } - out:
// { id, ms, laid: writeLayer()'s arrays, or null where the land keeps clear of it } - or { id, error }, and the walk
// then lays it itself.
//
// The land's height here is terrain.js loadWorld's landAt to the bit - the same sums in the same order, over a window
// of its three pictures (the height, the water's code, the town) round the layer in place of the whole: the core's
// height bilinear between its texels' middles, and the fine relief over it, none on water or in a town. A window only
// where the core's own detail holds all of it (edge 1: no far land blended in); anything else is sent back, for the
// walk to lay. (dev\tests\test190.js part 2 checks the walk's layers against the same layers laid on the page.)
import { drapeArrays, readLayer, writeLayer } from './drape.js';
import { hash12 } from './finehash.js';

// (terrain.js's own helpers, the same sums: vnoise, fineCPU, smoothCPU, BYTE01)
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), e = hash12(ix + 1, iy + 1);
  return a + (b - a) * fx + (c + (e - c) * fx - a - (b - a) * fx) * fy;
}
const fineCPU = (x, z) => (vnoise(x / 9, z / 9) - 0.5) * 0.45 + (vnoise(x / 23 + 7.1, z / 23 - 3.3) - 0.5) * 0.7;
function smoothCPU(a, b, t) { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); }
const BYTE01 = Float32Array.from({ length: 256 }, (_, v) => v / 255);

// (terrain.js's bilinear and bilinearBytes over the whole n by n picture, read from the window's copy of its texels -
// i0, j0 its first, ni a row: the same texels, so the same numbers)
function bilinearW(W, arr, table, n, u, v) {
  const x = Math.min(n - 1.001, Math.max(0, u * n - 0.5)), y = Math.min(n - 1.001, Math.max(0, v * n - 0.5));
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  if (i < W.i0 || j < W.j0 || i + 1 >= W.i0 + W.ni || j + 1 >= W.j0 + W.nj) throw new Error('outside the window');
  const k = (j - W.j0) * W.ni + (i - W.i0), m = W.ni;
  const a = table ? table[arr[k]] : arr[k], b = table ? table[arr[k + 1]] : arr[k + 1];
  const c = table ? table[arr[k + m]] : arr[k + m], d = table ? table[arr[k + m + 1]] : arr[k + m + 1];
  return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
}

/** landAt over a window: { i0, j0, ni, nj, h (heights), w (the water's code), t (the town) }, core: world.json's core
 *  (x0, z0, span, px), circle { x, z, r } and the rim's width. */
function landOf(W, C, CI, RIM) {
  const coreRaw = (x, z) => bilinearW(W, W.h, null, C.px, (x - C.x0) / C.span, (z - C.z0) / C.span);
  const codeBilinear = (x, z) => bilinearW(W, W.w, null, C.px, (x - C.x0) / C.span, (z - C.z0) / C.span);
  const townBilinear = (x, z) => bilinearW(W, W.t, BYTE01, C.px, (x - C.x0) / C.span, (z - C.z0) / C.span);
  const edge = (x, z) => {
    const u = (x - C.x0) / C.span, v = (z - C.z0) / C.span, e = Math.min(u, 1 - u, v, 1 - v);
    const c = (CI.r - Math.hypot(x - CI.x, z - CI.z)) / RIM;
    return Math.min(1, Math.max(0, e / 0.02), Math.max(0, c));
  };
  return (x, z) => {
    const e = edge(x, z);
    if (e < 1) throw new Error('the far land blended in here');
    const h = coreRaw(x, z) * e + 0;
    return h + fineCPU(x, z) * smoothCPU(140, 320, Math.hypot(x, z)) * (1 - smoothCPU(0.5, 6, codeBilinear(x, z)))
      * (1 - smoothCPU(0.05, 0.3, townBilinear(x, z)));
  };
}

self.onmessage = (e) => {
  const { id, layer, win, core } = e.data, t0 = performance.now();
  try {
    const land = landOf(win, core, core.circle, core.rim);
    const r = drapeArrays(readLayer(layer), land, { x0: core.x0, z0: core.z0, cell: core.span / core.px });
    const laid = r ? writeLayer(r, layer) : null;
    const moved = laid ? [laid.pos.buffer, laid.index.buffer, ...laid.attrs.map((a) => a.array.buffer)] : [];
    self.postMessage({ id, ms: performance.now() - t0, laid }, moved);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
