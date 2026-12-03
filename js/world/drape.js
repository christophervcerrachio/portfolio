// The cities' flat ground laid on the land between its corners as well as at them (2 Dec 2026). The yards' gravel, the
// gardens' lawns, sand walks and parterres were made in Blender (dev\world\cityground.py flat) as triangles some 15 to
// 23 cm over the land at their corners, cut smaller only where the land bent more than 0.2 m from them along their
// edges, and a garden's rounds and walks' strips never. The land is drawn under them from its height picture, exactly
// (its finest rings are 1 m apart), and where it rose between a triangle's corners it came up through it: the town's
// setts through the gravel of the yards and the sand of the walks, up to 43 cm in places (his of 29 Nov 2026, a garden
// by the Neva). Here, as a tile comes in, each upward-facing triangle of those layers is cut where the land comes
// within NEAR of it - an edge where the land comes nearest along it, the inside at the highest point it reaches - and
// each new corner laid over the land by the layer's own height there (its corners' heights over the land, blended); a
// corner lying under the land, or within CLEAR of it, is lifted CLEAR over it. Nothing is lowered, and nothing changes
// where the land keeps clear.
//
// First each layer is made whole where its own triangles meet: a corner lying on another of its triangles' edges
// (conform). An edge is cut or not by what lies along it alone, worked out from its lesser end (x, then z), so the two
// triangles that share it agree to the bit, and they share its new corner: no crack opens between them; an edge
// shared with a standing face (a step in the layer) cuts that face too, so the step meets the layer above it. The
// height picture is bilinear between its texels' middles, and a bilinear surface less a plane has no peak inside a
// cell: over a triangle the land comes nearest along an edge (between where the edge crosses the texels' lines, a
// parabola) or at a texel's middle inside it, and those are all that are measured.
//
// drapeArrays({ pos, index, attrs }, land, grid) -> the same shape, or null when the layer keeps clear of the land
//   pos: world x, y, z of each vertex; index: three a triangle; attrs: [{ name, size, values (plain numbers),
//   unit (a normal: made whole again when blended) }]; land(x, z): the land's height as drawn there; grid { x0, z0,
//   cell }: the height picture's texels (their middles at x0 + (i + 0.5) cell).
// describe(mesh) -> a tile's mesh as plain arrays (its attributes as they are, its place, its bounds), or null; what
//   is sent to the worker that lays it (drape-worker.js): readLayer(d) -> drapeArrays' input; writeLayer(result, d) ->
//   { pos, attrs, index } in the mesh's own kinds of array, for its new geometry (cityprops.js).
// (Nothing here needs three.js: the same code runs in the worker, which has no import map to find it by.)

export const CLEAR = 0.04;              // (m: how far over the land a corner of a layer is lifted, when it lies lower)
export const NEAR = 0.03;               // (m: an edge or the inside of a triangle the land comes nearer than this to is cut)
const SHORT = 0.5;                      // (m: no edge this short is cut)
const DEEP = 8;                         // (cuts inside a triangle, one within another, at most)
const MORE = 6;                         // (a layer may grow to this many times its triangles; more, and it is left as it came)

// (a corner of the layer lying on one of its own triangles' edges, between that edge's ends: the layers' triangles as
// made leave some - a triangle cut smaller beside one that was not. That edge is split there first, the triangle
// fanned from its far corner, so the triangles on both sides share the corner and are laid alike: laid apart, once one
// side was lifted or cut and the other not, the land showed through a crack along the edge - up to 4.5 cm wide in a
// yard by the Neva, 3 Dec 2026; up to 33 cm over nine tiles round the Winter Palace)
const ON = 0.001;                       // (m: a corner this near an edge, across it, lies on it: 5 mm up or down)
export function conform(src) {
  const P = src.pos, n0 = P.length / 3, I = src.index, cell = 2;
  const ck = (x, z) => (Math.floor(x / cell) + 32768) * 65536 + (Math.floor(z / cell) + 32768);
  const H = new Map();
  for (let i = 0; i < n0; i++) {
    const h = ck(P[i * 3], P[i * 3 + 2]);
    let l = H.get(h);
    if (!l) H.set(h, (l = []));
    l.push(i);
  }
  const X = [], Y = [], Z = [], more = src.attrs.map(() => []);
  let n = n0;
  const twins = new Map();
  // (the corners lying on the edge p -> q, between its ends, nearest p first: [t, corner])
  const onEdge = (p, q) => {
    const px = P[p * 3], pz = P[p * 3 + 2], dx = P[q * 3] - px, dz = P[q * 3 + 2] - pz, L2 = dx * dx + dz * dz;
    if (!(L2 >= 1e-8 && L2 < 1e8)) return [];     // (none on an edge of nothing, or of no number, or 10 km long)
    const at = [], i0 = Math.floor(Math.min(px, px + dx) / cell), i1 = Math.floor(Math.max(px, px + dx) / cell);
    const j0 = Math.floor(Math.min(pz, pz + dz) / cell), j1 = Math.floor(Math.max(pz, pz + dz) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (const v of H.get((i + 32768) * 65536 + (j + 32768)) ?? []) {
        const vx = P[v * 3], vz = P[v * 3 + 2], t = ((vx - px) * dx + (vz - pz) * dz) / L2;
        if (t <= 0 || t >= 1) continue;
        if (Math.hypot(px + dx * t - vx, pz + dz * t - vz) > ON) continue;
        if (Math.hypot(vx - px, vz - pz) < ON || Math.hypot(vx - px - dx, vz - pz - dz) < ON) continue;
        const y = P[p * 3 + 1] + (P[q * 3 + 1] - P[p * 3 + 1]) * t;
        if (Math.abs(P[v * 3 + 1] - y) > 0.005) continue;
        at.push([t, v]);
      }
    }
    return at.sort((a, b) => a[0] - b[0]);
  };
  // (the corner v made this triangle's own: v's place, the attributes of the edge p -> q at t)
  const twin = (v, p, q, t) => {
    const k = v + ':' + p + ':' + q;
    let m = twins.get(k);
    if (m !== undefined) return m;
    m = n++;
    X.push(P[v * 3]); Y.push(P[v * 3 + 1]); Z.push(P[v * 3 + 2]);
    src.attrs.forEach((a, j) => {
      const s = a.size, val = (i, c) => (i < n0 ? a.values[i * s + c] : more[j][(i - n0) * s + c]);
      const w = [];
      for (let c = 0; c < s; c++) w.push(val(p, c) * (1 - t) + val(q, c) * t);
      if (a.unit) { const l = Math.hypot(...w) || 1; for (let c = 0; c < s; c++) w[c] /= l; }
      more[j].push(...w);
    });
    twins.set(k, m);
    return m;
  };
  const todo = [], out = [];
  for (let t = I.length - 3; t >= 0; t -= 3) todo.push([I[t], I[t + 1], I[t + 2]]);
  let split = 0;
  while (todo.length) {
    const [a, b, c] = todo.pop();
    let hit = null;
    for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
      if (p >= n0 || q >= n0) continue;           // (a twin's edges: the pieces of one already split)
      const on = onEdge(p, q);
      if (on.length) { hit = [p, q, r, on]; break; }
    }
    if (!hit) { out.push(a, b, c); continue; }
    const [p, q, r, on] = hit;
    const ms = on.map(([t, v]) => twin(v, p, q, t));
    const chain = [p, ...ms, q];
    split++;
    for (let k = chain.length - 2; k >= 0; k--) todo.push([chain[k], chain[k + 1], r]);
  }
  if (!split) return src;
  const pos = new Float64Array(n * 3);
  pos.set(P.subarray(0, n0 * 3));
  for (let i = n0; i < n; i++) { pos[i * 3] = X[i - n0]; pos[i * 3 + 1] = Y[i - n0]; pos[i * 3 + 2] = Z[i - n0]; }
  const attrs = src.attrs.map((a, j) => {
    const v = new Float64Array(n * a.size);
    v.set(a.values.subarray(0, n0 * a.size));
    v.set(more[j], n0 * a.size);
    return { name: a.name, size: a.size, unit: a.unit, values: v };
  });
  return { pos, index: Uint32Array.from(out), attrs };
}

export function drapeArrays(src, land, grid) {
  src = conform(src);
  const n0 = src.pos.length / 3, I0 = src.index, T = I0.length / 3;
  // (the vertices: the layer's own, then the new corners after them)
  let cap = Math.max(16, Math.ceil(n0 * 1.25)), n = n0;
  let X = new Float64Array(cap), Y = new Float64Array(cap), Z = new Float64Array(cap), L = new Float64Array(cap), O = new Float64Array(cap);
  for (let i = 0; i < n0; i++) { X[i] = src.pos[i * 3]; Y[i] = src.pos[i * 3 + 1]; Z[i] = src.pos[i * 3 + 2]; }
  const A = src.attrs.map((a) => ({ name: a.name, size: a.size, unit: a.unit, v: Float64Array.from(a.values), more: [] }));
  // (which triangles face up: the layer itself, a thin one leaning as the land does across it too; the rest stand - a
  // step's face - or face down)
  const flat = new Uint8Array(T);
  let any = false;
  for (let t = 0; t < T; t++) {
    const a = I0[t * 3], b = I0[t * 3 + 1], c = I0[t * 3 + 2];
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l > 1e-12 && ny / l > 0.5) { flat[t] = 1; any = true; }
  }
  if (!any) return null;
  // the land under every corner; a corner of the layer under the land, or within CLEAR of it, lifted CLEAR over it -
  // and every other corner standing where it stood (a step's face's top with the layer)
  for (let i = 0; i < n0; i++) L[i] = land(X[i], Z[i]);
  let changed = false;
  const lifted = [];
  for (let t = 0; t < T; t++) if (flat[t]) for (let k = 0; k < 3; k++) {
    const i = I0[t * 3 + k];
    if (Y[i] < L[i] + CLEAR - 1e-9) lifted.push(i);
  }
  if (lifted.length) {
    changed = true;
    const at = (i) => Math.round(X[i] * 1000) + ',' + Math.round(Y[i] * 1000) + ',' + Math.round(Z[i] * 1000);
    const to = new Map();
    for (const i of lifted) to.set(at(i), L[i] + CLEAR);
    for (let i = 0; i < n0; i++) { const y = to.get(at(i)); if (y !== undefined) Y[i] = y; }
  }
  for (let i = 0; i < n0; i++) O[i] = Y[i] - L[i];       // (each corner's height over the land)
  // (the texels' lines: the land is one bilinear patch between them)
  const gi = (x) => (x - grid.x0) / grid.cell - 0.5, gj = (z) => (z - grid.z0) / grid.cell - 0.5;
  // An edge's verdict, from its lesser end: whether the land comes within NEAR of the layer's straight edge (a lifted
  // corner, CLEAR over it, is no reason), and where along it the cut goes - not at either end: a piece under a seventh
  // of the edge is no help
  const before = (p, q) => X[p] < X[q] || (X[p] === X[q] && Z[p] < Z[q]);
  const verdicts = new Map(), cutAtWhere = new Map();
  const pair = (p, q) => (p < q ? p * 4194304 + q : q * 4194304 + p);
  const where = (a, b) => X[a] + ',' + Z[a] + ',' + Y[a] + '|' + X[b] + ',' + Z[b] + ',' + Y[b];
  function verdict(p, q) {
    const k = pair(p, q);
    let v = verdicts.get(k);
    if (v !== undefined) return v;
    const fwd = before(p, q), a = fwd ? p : q, b = fwd ? q : p;
    const dx = X[b] - X[a], dz = Z[b] - Z[a], len = Math.hypot(dx, dz);
    v = -1;                                             // (-1: not cut; else the cut, as t along a -> b)
    if (len >= SHORT) {
      const ya = Y[a], dy = Y[b] - ya, xa = X[a], za = Z[a];
      const g = (t) => land(xa + dx * t, za + dz * t) - (ya + dy * t);
      let worst = -O[a] > -O[b] ? -O[a] : -O[b], at = -O[a] > -O[b] ? 0 : 1;
      // (where the edge crosses the texels' lines; between two of them the land along it is a parabola)
      const ts = [0, 1];
      if (Math.abs(dx) > 1e-9) { const u0 = gi(xa), u1 = gi(xa + dx); for (let u = Math.ceil(Math.min(u0, u1)); u <= Math.floor(Math.max(u0, u1)); u++) { const t = (u - u0) / (u1 - u0); if (t > 1e-9 && t < 1 - 1e-9) ts.push(t); } }
      if (Math.abs(dz) > 1e-9) { const u0 = gj(za), u1 = gj(za + dz); for (let u = Math.ceil(Math.min(u0, u1)); u <= Math.floor(Math.max(u0, u1)); u++) { const t = (u - u0) / (u1 - u0); if (t > 1e-9 && t < 1 - 1e-9) ts.push(t); } }
      if (ts.length > 2) ts.sort((x, y) => x - y);
      let gPrev = -O[a];
      for (let s = 0; s + 1 < ts.length; s++) {
        const t0 = ts[s], t1 = ts[s + 1];
        if (t1 - t0 < 1e-9) continue;
        const g0 = gPrev, g1 = t1 === 1 ? -O[b] : g(t1), tm = (t0 + t1) / 2, gm = g(tm);
        gPrev = g1;
        if (g1 > worst) { worst = g1; at = t1; }
        if (gm > worst) { worst = gm; at = tm; }
        const c2 = (g0 + g1) / 2 - gm;                  // (the parabola through the three: its top, if it bends down)
        if (c2 < -1e-12) {
          const s_ = -((g1 - g0) / 2) / (2 * c2);
          if (Math.abs(s_) < 1) { const t = tm + s_ * (t1 - t0) / 2, gv = g(t); if (gv > worst) { worst = gv; at = t; } }
        }
      }
      if (worst > -NEAR) {
        v = Math.min(0.85, Math.max(0.15, at));
        cutAtWhere.set(where(a, b), v);
      }
    }
    verdicts.set(k, v);
    return v;
  }
  // the new corners, after the layer's own: on the land by the height blended from their corners; the attributes
  // blended
  function corner(ws) {                    // [[vertex, weight], ...] -> a new vertex on the land
    if (n === cap) {
      cap *= 2;
      const grow = (old) => { const g = new Float64Array(cap); g.set(old); return g; };
      X = grow(X); Y = grow(Y); Z = grow(Z); L = grow(L); O = grow(O);
    }
    let x = 0, z = 0, o = 0;
    for (const [i, w] of ws) { x += X[i] * w; z += Z[i] * w; o += O[i] * w; }
    const l = land(x, z), k = n++;
    X[k] = x; Z[k] = z; L[k] = l; O[k] = o; Y[k] = l + o;
    for (const a of A) {
      const s = a.size, v = new Array(s).fill(0);
      for (const [i, w] of ws) for (let c = 0; c < s; c++) v[c] += (i < n0 ? a.v[i * s + c] : a.more[(i - n0) * s + c]) * w;
      if (a.unit) { const m = Math.hypot(...v) || 1; for (let c = 0; c < s; c++) v[c] /= m; }
      a.more.push(...v);
    }
    return k;
  }
  // (an edge's cut corner: one an edge, whichever face of it asks first - from its lesser end, so the same point to the
  // bit for every face that has the edge, the layer's and a step's face standing on it alike, each with its own
  // corners' attributes)
  const made = new Map();
  function cutAt(p, q, t) {
    const k = pair(p, q);
    let m = made.get(k);
    if (m === undefined) {
      const fwd = before(p, q), a = fwd ? p : q, b = fwd ? q : p;
      m = corner([[a, 1 - t], [b, t]]); made.set(k, m);
    }
    return m;
  }
  // the land's highest point inside a triangle, if it comes within NEAR: a texel's middle (the edges are measured on
  // their own)
  function inside(a, b, c) {
    const x0 = Math.min(X[a], X[b], X[c]), x1 = Math.max(X[a], X[b], X[c]), z0 = Math.min(Z[a], Z[b], Z[c]), z1 = Math.max(Z[a], Z[b], Z[c]);
    const i0 = Math.ceil(gi(x0)), i1 = Math.floor(gi(x1)), j0 = Math.ceil(gj(z0)), j1 = Math.floor(gj(z1));
    if (i1 < i0 || j1 < j0) return null;
    const d = (Z[b] - Z[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Z[a] - Z[c]);
    if (Math.abs(d) < 1e-12) return null;
    let worst = -NEAR, best = null;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = grid.x0 + (i + 0.5) * grid.cell, z = grid.z0 + (j + 0.5) * grid.cell;
      const u = ((Z[b] - Z[c]) * (x - X[c]) + (X[c] - X[b]) * (z - Z[c])) / d, v = ((Z[c] - Z[a]) * (x - X[c]) + (X[a] - X[c]) * (z - Z[c])) / d, w = 1 - u - v;
      if (u <= 1e-6 || v <= 1e-6 || w <= 1e-6) continue;      // (on an edge or at a corner: the edges')
      const e = land(x, z) - (Y[a] * u + Y[b] * v + Y[c] * w);
      if (e > worst) { worst = e; best = [u, v, w]; }
    }
    return best;
  }
  const out = [];
  let budget = T * MORE;
  function layer(a, b, c, deep) {
    if (--budget < 0) return;
    const ta = verdict(a, b), tb = verdict(b, c), tc = verdict(c, a);
    if (ta >= 0 || tb >= 0 || tc >= 0) {
      changed = true;
      // (t along each edge from its lesser end)
      const m = [ta >= 0 ? cutAt(a, b, ta) : -1, tb >= 0 ? cutAt(b, c, tb) : -1, tc >= 0 ? cutAt(c, a, tc) : -1];
      for (const [p, q, r] of split(a, b, c, m)) layer(p, q, r, deep);
      return;
    }
    const w = deep < DEEP ? inside(a, b, c) : null;
    if (w) {
      changed = true;
      const f = corner([[a, w[0]], [b, w[1]], [c, w[2]]]);
      layer(a, b, f, deep + 1); layer(b, c, f, deep + 1); layer(c, a, f, deep + 1);
      return;
    }
    out.push(a, b, c);
  }
  // (a triangle split by the corners cut on its edges, its winding kept: m[0] on a-b, m[1] on b-c, m[2] on c-a)
  function split(a, b, c, m) {
    const [ab, bc, ca] = m;
    if (ab >= 0 && bc >= 0 && ca >= 0) return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    if (ab >= 0 && bc >= 0) return quad(a, ab, bc, c, [ab, b, bc]);
    if (bc >= 0 && ca >= 0) return quad(b, bc, ca, a, [bc, c, ca]);
    if (ca >= 0 && ab >= 0) return quad(c, ca, ab, b, [ca, a, ab]);
    if (ab >= 0) return [[a, ab, c], [ab, b, c]];
    if (bc >= 0) return [[a, b, bc], [a, bc, c]];
    return [[a, b, ca], [ca, b, c]];
  }
  // (the four-sided rest after two cuts, p q r s in turn, split by its shorter diagonal; and the cut-off corner)
  function quad(p, q, r, s, corner3) {
    const d1 = Math.hypot(X[p] - X[r], Z[p] - Z[r]), d2 = Math.hypot(X[q] - X[s], Z[q] - Z[s]);
    return d1 <= d2 ? [corner3, [p, q, r], [p, r, s]] : [corner3, [p, q, s], [q, r, s]];
  }
  for (let t = 0; t < T; t++) if (flat[t]) layer(I0[t * 3], I0[t * 3 + 1], I0[t * 3 + 2], 0);
  if (budget < 0) return null;
  // (the standing faces, the layer's cuts all made: each cut where an edge of it is a cut edge of the layer, at the
  // same point, and its pieces again where theirs are)
  const standCut = (p, q) => {
    if (!cutAtWhere.size) return -1;
    const fwd = before(p, q), a = fwd ? p : q, b = fwd ? q : p, t = cutAtWhere.get(where(a, b));
    return t === undefined ? -1 : cutAt(p, q, t);
  };
  function standing(a, b, c, deep) {
    const m = [standCut(a, b), standCut(b, c), standCut(c, a)];
    if ((m[0] < 0 && m[1] < 0 && m[2] < 0) || deep > 40) { out.push(a, b, c); return; }
    changed = true;
    for (const [p, q, r] of split(a, b, c, m)) standing(p, q, r, deep + 1);
  }
  for (let t = 0; t < T; t++) if (!flat[t]) standing(I0[t * 3], I0[t * 3 + 1], I0[t * 3 + 2], 0);
  if (!changed) return null;
  const pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = X[i]; pos[i * 3 + 1] = Y[i]; pos[i * 3 + 2] = Z[i]; }
  return { pos, index: Uint32Array.from(out), attrs: A.map((a) => { const v = new Float64Array(n * a.size); v.set(a.v); v.set(a.more, n0 * a.size); return { name: a.name, size: a.size, unit: a.unit, values: v }; }) };
}

/** A tile's mesh as plain arrays - what drapeArrays reads and the worker is sent: its attributes as they are (each its
 *  array, or the array it is woven into, with its place in it), its triangles, its place (a tile's meshes are only
 *  moved, never turned or scaled: null if one is) and its bounds over the ground (x0, z0, x1, z1). */
export function describe(o) {
  const g = o.geometry, pa = g.attributes.position, e = o.matrixWorld.elements;
  if (!pa || !g.index) return null;
  if (Math.abs(e[0] - 1) > 1e-6 || Math.abs(e[5] - 1) > 1e-6 || Math.abs(e[10] - 1) > 1e-6 || Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[4]) + Math.abs(e[6]) + Math.abs(e[8]) + Math.abs(e[9]) > 1e-6) return null;
  const attrs = [];
  for (const [name, a] of Object.entries(g.attributes)) {
    const il = !!a.isInterleavedBufferAttribute;
    attrs.push({ name, array: il ? a.data.array : a.array, size: a.itemSize, offset: il ? a.offset : 0, stride: il ? a.data.stride : a.itemSize, normalized: !!a.normalized, count: a.count });
  }
  const off = [e[12], e[13], e[14]], bb = g.boundingBox;
  let box;
  if (bb) box = [bb.min.x + off[0], bb.min.z + off[2], bb.max.x + off[0], bb.max.z + off[2]];
  else {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i) + off[0], z = pa.getZ(i) + off[2]; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
  }
  return { attrs, index: g.index.array, off, box };
}
// (a stored number as three.js reads it: a whole number of a normalized attribute over its kind's greatest)
function unpack(v, arr) {
  switch (arr.constructor) {
    case Uint32Array: return v / 4294967295.0;
    case Uint16Array: return v / 65535.0;
    case Uint8Array: return v / 255.0;
    case Int32Array: return Math.max(v / 2147483647.0, -1.0);
    case Int16Array: return Math.max(v / 32767.0, -1.0);
    case Int8Array: return Math.max(v / 127.0, -1.0);
    default: return v;
  }
}
/** describe()'s arrays as drapeArrays reads them: the corners in the world, each other attribute in plain numbers. */
export function readLayer(d) {
  const P = d.attrs.find((a) => a.name === 'position'), n = P.count, pos = new Float64Array(n * 3);
  const at = (a, i, c) => { const v = a.array[i * a.stride + a.offset + c]; return a.normalized ? unpack(v, a.array) : v; };
  for (let i = 0; i < n; i++) { pos[i * 3] = at(P, i, 0) + d.off[0]; pos[i * 3 + 1] = at(P, i, 1) + d.off[1]; pos[i * 3 + 2] = at(P, i, 2) + d.off[2]; }
  const attrs = [];
  for (const a of d.attrs) {
    if (a.name === 'position') continue;
    const s = a.size, v = new Float64Array(n * s);
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) v[i * s + c] = at(a, i, c);
    attrs.push({ name: a.name, size: s, unit: a.name === 'normal', values: v });
  }
  return { pos, index: d.index, attrs };
}
/** drapeArrays' result in the mesh's own kinds of array (a colour in sixteen bits stays so: a super-tile joins only like
 *  with like), its corners back in the mesh's own place: { pos, attrs: [{ name, array, size, normalized }], index }. */
export function writeLayer(r, d) {
  const m = r.pos.length / 3, P = new Float32Array(m * 3);
  for (let i = 0; i < m; i++) { P[i * 3] = r.pos[i * 3] - d.off[0]; P[i * 3 + 1] = r.pos[i * 3 + 1] - d.off[1]; P[i * 3 + 2] = r.pos[i * 3 + 2] - d.off[2]; }
  const kinds = d.attrs.filter((a) => a.name !== 'position');
  const attrs = r.attrs.map((a, k) => {
    const was = kinds[k], Arr = was.array.constructor, out = new Arr(m * a.size);
    if (was.normalized && Arr !== Float32Array) {
      const top = { Uint8Array: 255, Uint16Array: 65535, Int8Array: 127, Int16Array: 32767 }[Arr.name] ?? 1, lo = Arr.name.startsWith('Int') ? -1 : 0;
      for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(1, Math.max(lo, a.values[i])) * top);
    } else out.set(a.values);
    return { name: a.name, array: out, size: a.size, normalized: was.normalized };
  });
  return { pos: P, attrs, index: m > 65535 ? r.index : Uint16Array.from(r.index) };
}
