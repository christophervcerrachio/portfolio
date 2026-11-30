// A light shower now and then, and far off in it a storm: a little more cloud comes over, rain falls round the walker
// for a few minutes and goes; while it lasts, low thunder rolls now and then from a storm kilometres off, heard and never
// seen (15 Nov 2026: the bolt on the horizon and the sky's flash round it taken out, the thunder kept). Its drops fall as
// a shower's do, straight down whatever the wind, five to nine metres a second as they are small or large, each seen as
// the streak the eye smears it into, thick enough near to read and fading off a dozen metres away; and each comes down
// on the ground under it - the land's own height there - and splashes, a little crown of spray that opens and is gone.
// The drops had fallen at three metres a second, short and faint and slanting with the wind, through the ground as if
// it were not there: a drizzle laid over the view more than rain in it, 25 and 29 Nov 2026.
//
//   drizzleAt(t)   the weather's spell at the walk's clock t (s): { overcast, rain } each 0..1 - the cover comes first
//                  and goes last, the rain within it. The first spell a minute into the walk, then one in every twenty
//                  minutes, eight of them rain (24 Nov 2026: the rain had lasted three and a half minutes in ten).
//                  ?rain=1 holds a drizzle, ?rain=0 none.
//   wetAt(t)       how wet the world is at t (0 dry .. 1 soaked): the rain so far, soaked in over a few minutes and
//                  dried out slower once it stops - the ground darkens and its puddles fill, the walls darken in patches
//                  (terrain.js, sunshadow.js receiveSun). ?rain=1 soaked, ?rain=0 dry.
//   makeDrizzle    the drops round the camera (one draw: a few thousand thin strips, each drop's place on the ground
//                  wrapped into a square that moves with the camera, so the rain is anchored in the world and the
//                  walker moves through it; each falls from twelve metres over the ground to the ground and splashes
//                  there, then falls again): makeDrizzle(U).update(t, dt, { cam, rain, storm, light, ground }) each
//                  frame - ground the land's ground, its heightAt(x, z) read into a grid round the walker a few rows
//                  a frame. The far storm's peals are told to `onThunder({ km, yaw })` and its rumbles beyond the
//                  horizon to `onRumble()` (sound.js).
import * as THREE from 'three';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const HOLD = (() => { try { const v = new URLSearchParams(location.search).get('rain'); return v === null ? null : +v; } catch { return null; } })();
const LIGHT = 0.7;                                // (a drizzle at its heaviest: seven drops in ten of the box's)
// (the cover at its fullest: a quarter of the way to a closed grey deck - a day's shower, the sky only a little more
// overcast than it is without it, the sun and the sunset still through it; closed all the way, an evening sky went
// flat and dark rust - seen 15 Nov 2026)
const COVER = 0.25;
export const SPELL = { start: 60, cycle: 1200, cover: 600, rain: 480 };    // s: the first, how often, how long the cover and the rain last

/** The weather's spell at the walk's clock t (s): how overcast (0..1), how hard it drizzles (0..1), and how far into
 *  its spell the weather is (spell: 0..1, the storm far off only near its height). */
export function drizzleAt(t) {
  if (HOLD !== null) return HOLD > 0 ? { overcast: COVER, rain: LIGHT * Math.min(1, HOLD), spell: 1 } : { overcast: 0, rain: 0, spell: 0 };
  const S = SPELL, u = t - S.start;
  if (u < -60) return { overcast: 0, rain: 0, spell: 0 };
  // (where in its spell the weather is: the cover comes over in the minute before the rain, and clears a minute and a
  // half after it)
  const q = ((u + 60) % S.cycle) - 60;
  const spell = ss(-60, 0, q) * (1 - ss(S.cover - 90, S.cover, q)), overcast = COVER * spell;
  const rain = LIGHT * ss(5, 50, q) * (1 - ss(S.rain - 50, S.rain, q));
  return { overcast, rain, spell };
}

/** How wet the world is at the walk's clock t: 0 dry .. 1 soaked. The rain of the last 25 minutes, in steps of 10 s:
 *  while it rains the wet grows toward soaked over some two and a half minutes (as hard as it rains), after it dries
 *  over some seven - a whole spell's rain soaks it, and the next spell comes before it is quite dry again. */
export function wetAt(t) {
  if (HOLD !== null) return HOLD > 0 ? 1 : 0;
  let w = 0;
  for (let k = 150; k >= 0; k--) {
    const r = drizzleAt(t - k * 10).rain / LIGHT;
    w = r > 0.02 ? w + r * (1 - w) * (10 / 150) : w * (1 - 10 / 420);
  }
  return Math.min(1, Math.max(0, w));
}

const N = 12000, SPLASHES = 8000, BOX = 34, TOP = 12;   // drops seen falling, and more seen only as they splash; the square of ground round the camera they fall on (m); how high over it they start (m)
// (a shower's drop, a millimetre or two across, falls at some seven metres a second; the eye smears it over a
// twenty-fifth of a second into a streak a hand or two long; near, out of focus, it looks some millimetres wide; on the
// ground its splash lasts a seventh of a second. Far more drops land round the walker than the eye follows down: those
// it sees only as their splashes, each landing again within a second)
const FALL = 7, SMEAR = 0.04, WIDE = 0.004, SPLASH = 0.14;
// (the ground's heights under the rain: a grid of 64 by 64 points 0.75 m apart, 48 m across, round the camera; read
// again, 8 rows a frame, when the camera has gone 5 m from its middle. In the towns the streets', yards' and gardens'
// own ground lies some 15 cm over the land's - the city tiles' gravel, footways and lawns)
const GRID = 64, CELL = 0.75, ROWS = 8, MOVE = 5, TOWN = 0.15;

const DROP_VERT = /* glsl */`
attribute vec4 aSeed; attribute vec3 aCorner;
uniform vec3 uCam; uniform float uT; uniform float uRain; uniform vec2 uRes;
uniform sampler2D uGround; uniform vec2 uGroundO;
varying float vA; varying vec2 vC; varying float vW; varying float vS; varying float vAge; varying float vSeed;
float groundAt(vec2 xz) {
  vec2 g = clamp((xz - uGroundO) / ${CELL}, vec2(0.0), vec2(${GRID - 1}.0 - 0.001));
  ivec2 i = ivec2(floor(g)); vec2 f = g - vec2(i);
  float a = texelFetch(uGround, i, 0).r, b = texelFetch(uGround, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uGround, i + ivec2(0, 1), 0).r, d = texelFetch(uGround, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  // (each drop its own size: the large ones falling faster than the shower's pace and the small ones slower)
  float sz = fract(aSeed.w * 7.31 + aSeed.x * 3.7), v = ${FALL}.0 * (0.75 + 0.5 * sz);
  // (its place on the ground round the camera, and the ground's height there)
  vec2 hb = vec2(${BOX / 2}.0), xz = uCam.xz + mod(aSeed.xz * ${BOX}.0 - uCam.xz + hb, vec2(${BOX}.0)) - hb;
  float gy = groundAt(xz);
  // (where it is in its round: falling from twelve metres over the ground, then its splash - or, for a drop seen only
  // as it lands, its splash once in every half second to a second and a quarter)
  float fallT = aCorner.z > 0.5 ? 0.36 + 0.75 * fract(aSeed.w * 13.1) : ${TOP}.0 / v, round = fallT + ${SPLASH};
  float u = fract(aSeed.y + uT / round) * round;
  float on = step(aSeed.w, uRain);
  mat4 vp = projectionMatrix * viewMatrix;
  vec4 c;
  vec3 at;
  vS = step(fallT, u); vAge = 0.0;
  if (vS < 0.5) {
    // (falling: its head where it has come to, its tail as far above as it falls in the eye's smear, neither under
    // the ground)
    vec3 head = vec3(xz.x, max(gy + ${TOP}.0 - v * u, gy), xz.y), tail = vec3(xz.x, max(head.y + v * ${SMEAR}, gy), xz.y);
    at = head;
    vec4 c0 = vp * vec4(head, 1.0), c1 = vp * vec4(tail, 1.0);
    c = aCorner.y < 0.5 ? c0 : c1;
    // (the strip's width across the streak as the screen shows it: the drop's own, never under a pixel - a drop
    // narrower than that only as faint as it is narrow, down to half, so the rain off a way thins rather than glitters)
    vec2 sd = (c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3)) * uRes;
    float sl = length(sd);
    vec2 across = sl > 1e-3 ? vec2(-sd.y, sd.x) / sl : vec2(1.0, 0.0);
    float px = ${WIDE} * projectionMatrix[1][1] * 0.5 * uRes.y / max(c.w, 1e-3), wd = max(px, 1.0);
    c.xy += across * aCorner.x * wd / uRes * c.w;
    vW = wd;
    vA = clamp(0.5 + px, 0.0, 1.0);
    if (aCorner.z > 0.5 || c0.w < 0.05 || c1.w < 0.05) on = 0.0;
  } else {
    // (its splash on the ground, facing the eye: a square some eighteen centimetres across the spray is thrown into -
    // its foot a little under the ground, so a stone or a tuft a little higher still shows it)
    vAge = (u - fallT) / ${SPLASH};
    at = vec3(xz.x, gy, xz.y);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    float s = 0.09 * (0.75 + 0.5 * sz);
    c = vp * vec4(at + right * aCorner.x * s + vec3(0.0, aCorner.y * s - 0.02, 0.0), 1.0);
    vW = 9.0;
    vA = 1.0;
  }
  // (none at the camera itself, the far ones gone a dozen metres off, none far over or under it)
  float d = length(at - uCam);
  vA *= on * smoothstep(0.7, 2.2, d) * (1.0 - smoothstep(9.0, ${BOX / 2 - 1}.0, d)) * (1.0 - smoothstep(7.5, 10.5, abs(at.y - uCam.y)))
    * (0.55 + 0.45 * fract(aSeed.w * 7.31));
  vC = aCorner.xy; vSeed = fract(aSeed.x * 17.3 + aSeed.z * 5.1);
  gl_Position = c;
  if (on < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
// (a streak brightest at its head and fading to its tail; soft at its edges where it is a few pixels wide - a pixel's
// width even across, or a falling drop would flicker as it crossed the pixels. A splash: the flash where the drop
// strikes, and five droplets thrown up and out from it, each its own way and pace, falling back as they fly, gone in
// its seventh of a second. Each lit as a drop is - by the sky all round it, which it bends to the eye)
const DROP_FRAG = /* glsl */`
uniform vec3 uLight; uniform vec3 uZen; uniform vec3 uHor;
varying float vA; varying vec2 vC; varying float vW; varying float vS; varying float vAge; varying float vSeed;
float dropH(float n) { return fract(sin(n * 91.7 + vSeed * 47.3) * 43758.5453); }
void main() {
  float k;
  if (vS < 0.5) {
    k = mix(1.0, 1.0 - vC.x * vC.x, smoothstep(1.5, 3.0, vW)) * (1.0 - 0.6 * vC.y) * smoothstep(1.0, 0.85, vC.y);
  } else {
    float a = vAge, m = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i), th = mix(0.5, 2.64, (fi + 0.5) / 5.0) + (dropH(fi) - 0.5) * 0.5, sp = 0.55 + 0.45 * dropH(fi + 7.0);
      vec2 p = vec2(cos(th), sin(th)) * sp * a * 0.95 - vec2(0.0, a * a * 0.45);
      p.y = max(p.y, 0.0) + 0.06;
      m = max(m, 1.0 - smoothstep(0.07, 0.19, length(vC - p)));
    }
    m = max(m, (1.0 - smoothstep(0.1, 0.32, length(vec2(vC.x * 0.6, vC.y - 0.05)))) * (1.0 - smoothstep(0.0, 0.35, a)));
    k = m * (1.0 - a * a) * 2.2;
  }
  vec3 L = mix(uLight, mix(uZen, uHor, 0.5), 0.6);
  gl_FragColor = vec4(L, min(vA * 0.75 * k, 1.0));
  #include <colorspace_fragment>
}`;

export function makeDrizzle(U, { onThunder = null } = {}) {
  const group = new THREE.Group(); group.name = 'drizzle';
  // ---- the drops: a strip of two triangles each, its corners across (-1, 1) and along (head 0, tail 1) the streak, and
  // whether it is one seen only as it splashes (1)
  const M = N + SPLASHES, seeds = new Float32Array(M * 4 * 4), corners = new Float32Array(M * 4 * 3), index = new Uint32Array(M * 6);
  for (let i = 0; i < M; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < 4; k++) { seeds.set(s, (i * 4 + k) * 4); corners.set([k & 1 ? 1 : -1, k >> 1, i < N ? 0 : 1], (i * 4 + k) * 3); }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 4 * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corners, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  // ---- the ground under the rain: the grid in use, and the one being read for where the camera has got to
  const heights = new Float32Array(GRID * GRID), next = new Float32Array(GRID * GRID);
  const ground = new THREE.DataTexture(heights, GRID, GRID, THREE.RedFormat, THREE.FloatType);
  ground.minFilter = ground.magFilter = THREE.NearestFilter; ground.generateMipmaps = false; ground.needsUpdate = true;
  let held = null, reading = null;
  const DU = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uRain: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) },
    uGround: { value: ground }, uGroundO: { value: new THREE.Vector2() },
    uLight: { value: new THREE.Color(0.5, 0.52, 0.55) }, uZen: U.uZenith ?? { value: new THREE.Color(0.3, 0.4, 0.5) }, uHor: U.uHorizon ?? { value: new THREE.Color(0.6, 0.6, 0.6) } };
  const drops = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: DU, vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide }));
  drops.frustumCulled = false; drops.renderOrder = 5; drops.name = 'drizzle.drops'; drops.userData.noCast = true;
  // (the screen's size in pixels, for the streaks' width: from the renderer drawing them)
  drops.onBeforeRender = (r) => { r.getDrawingBufferSize(DU.uRes.value); };
  g.setDrawRange(0, 0);
  group.add(drops);
  // (a few rows of the grid being read: the land's height at each point; the whole of it in use once read)
  const readRows = (land) => {
    const x0 = reading.x - (GRID / 2) * CELL, z0 = reading.z - (GRID / 2) * CELL, end = Math.min(GRID, reading.row + ROWS);
    for (let j = reading.row; j < end; j++) for (let i = 0; i < GRID; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      next[j * GRID + i] = land.heightAt(x, z) + (land.townAt ? TOWN * ss(0.4, 0.6, land.townAt(x, z)) : 0);
    }
    reading.row = end;
    if (end < GRID) return;
    heights.set(next); ground.needsUpdate = true; DU.uGroundO.value.set(x0, z0);
    held = reading; reading = null;
  };

  // ---- the far storm: a peal now and then, from 7 to 16 km off, ahead of the walker or to either side; and between
  // them, rumbles from beyond the horizon
  let peal = 25 + Math.random() * 40, rumbleNext = 8 + Math.random() * 12;

  return {
    group, drops,
    /** Each frame: the walk's clock t, the frame's dt (s), the camera, the drizzle now (0..1), how far into its spell
     *  the weather is (0..1), the light the drops catch and the land the drops fall on (its heightAt, and its townAt
     *  if it has one). */
    update(t, dt, { cam, rain = 0, storm = 0, light = null, ground: land = null, onRumble = null }) {
      DU.uT.value = t % 3600; DU.uRain.value = rain;
      if (cam) DU.uCam.value.copy(cam.position);
      if (light) DU.uLight.value.copy(light);
      // (the ground under the rain read while the weather's spell is on, the drops falling once it is)
      if (land?.heightAt && cam && storm > 0) {
        const x = Math.round(cam.position.x / CELL) * CELL, z = Math.round(cam.position.z / CELL) * CELL;
        if (!reading && (!held || Math.hypot(x - held.x, z - held.z) > MOVE)) reading = { x, z, row: 0 };
        if (reading) readRows(land);
      }
      g.setDrawRange(0, rain > 0.002 && held ? M * 6 : 0);
      // (the storm: far off, only while the cover is over and the drizzle falls)
      if (storm > 0.5 && rain > 0.2) {
        peal -= dt;
        if (peal <= 0) { onThunder?.({ km: 7 + Math.random() * 9, yaw: (Math.random() - 0.5) * 2.2 }); peal = 45 + Math.random() * 75; }
        rumbleNext -= dt;
        if (rumbleNext <= 0) { onRumble?.(); rumbleNext = 20 + Math.random() * 35; }
      }
    },
  };
}
