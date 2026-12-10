// The graphics settings for the machine the walk runs on: one of eight levels, level8 the full one down to level1 the
// least (in the code a machine's level is its `tier`). Three steps:
//  1. guess: the graphics chip's own name (WEBGL_debug_renderer_info), the processor's threads and the memory place
//     the machine at a level - a software renderer or a phone's chip at the bottom, a laptop's built-in Intel or AMD
//     graphics in the middle-low, a separate NVIDIA RTX or Radeon RX card at the top. The machine's parts alone, never
//     the screen's size or what the browser calls the device (22 Nov 2026: until v0.0.155 a screen of more than 8.5
//     million pixels took a card a step lower, and a browser that called itself a phone's or a tablet's took the
//     phone's level whatever its chip);
//  2. measure: the first second and a half of frames under the loading veil (walk.js) - if they come far too slowly
//     for the level guessed, it steps down at once, before anyone sees a frame;
//  3. keep watching: the resolution scale follows the frame time while walking (walk.js), and if it sits at its
//     floor and still cannot keep up, the level steps down again (the page reloads its world at the new level, once).
// Each level's settings are what costs most on a weak card: the screen's resolution, the MSAA samples, the sun's
// shadow pictures, how far the trees, the yards' furniture and the grass are drawn, and the sky's panorama.
// What a machine settled on is remembered per browser (localStorage), with the reason, so a slow machine starts right
// the next time. Nothing is chosen by hand and nothing is read off the address. Every level draws the walk the same
// way - one look; what falls with the level is its resolution and, where the frames need it, how much of the world is
// drawn (below). No fog at any level: the land is seen to the horizon, and what stands far off is drawn by lighter
// means instead of hidden - the trees as one card each and then as the land's painted crowns, the houses as plain
// boxes, the landmarks as their light copies (dev\world\landmarks_lod.py).

export const TIERS = {
  // pixelRatio: the cap on the screen's own; scale: the scene's picture against the canvas (the resolution
  // follows the frame time between minScale and scale; a picture drawn smaller than the canvas is brought up to it
  // edge by edge - backdrops/upscale.js: level7 draws two-thirds of the pixels each way, less still when its frames
  // come slowly; level8 draws them all and goes down to two-thirds only when its frames come slowly - on a card that
  // keeps up, two-thirds bought no time, the frame waited on other work); msaa: samples; scene:
  // the countryside's own 'high' | 'low'
  // (grass rings, shadow picture sizes, sky); woodsFar / canopyAt: trees drawn to here, the land's painted crowns from
  // there; propsNear / footNear / yardNear: the cities' furniture, pavements and yards drawn within; blocksFar: the
  // houses drawn within; shadows: 'both' | 'near' | 'none' of the sun's two shadow pictures, shadowSize their size;
  // woods: the trees' ladder, bands outward from the walker, each [to (m), the copy drawn, the copy that throws its
  // shadow]: 'full' (every leaf: 48,000 to 125,000 triangles a tree), 'mid' (a third of the leaves, each grown, on the
  // light trunk: 15,000 to 29,000), 'light' (5,600 to 16,000), 'lighter' (2,700 to 9,500), and one card a tree from the
  // last band out to woodsFar - world/woods.js; the cities' trees too. In a thick wood (11 Nov 2026) the trees were 86
  // million triangles a frame at medium and 56 million at low with the full copies out to 120 and 70 m: a laptop's
  // ladder keeps them for the trees walked among;
  // shadowFarEvery: the sun's far picture drawn every so many frames; reliefNear: the house fronts' mouldings and open
  // windows built within; tilesNear: (no longer read: since v0.0.92 every tile of houses is read under the loading picture, and drawn to blocksFar; a tile of houses is about 14,000 triangles and 0.4 MB); marksFar / bridgesFar: the
  // landmarks (churches, the Kremlin, the palaces) and the country bridges drawn within; blocksMerge: a camera farther
  // than this (m) from a 1.6 km square of the houses' tiles draws them joined, material by material - the same
  // triangles in a twentieth of the draws (world/supertiles.js; their copy on the card is the cost: the full levels
  // only); propsFull: the cities' furniture in its full models in the tiles this near, its light copies beyond; texMax: the longest side a picture
  // is kept at (texcap.js: the walk's 189 pictures are 2.3 GB on the card at their full size, 0.8 GB at 1024, and a
  // laptop's built-in graphics holds them in the machine's own memory); aniso: the most any texture is filtered at
  // a glancing angle (16 where not given); cribStones: a bridge pier's field stones drawn stone by stone within, as
  // one block of stone a crib beyond (always stone by stone where not given); smokeNear: the smoke over the houses'
  // chimneys drawn within (world/chimneys.js; 0: none); grass: the meadow's blades below the full levels - per (blades
  // to the square metre at the feet: 700 in the full look), reach (m: the full look's goes to 950), rows (each blade's:
  // 5), wide (how much wider each blade is: tufts, so a few still read as grass), floor (the least it thins to with
  // distance, of `per`), or null: none, the ground painted;
  // flowers: reach (m), far and near (the most of each kind and shape drawn as light and as full models; 0 near: all
  // light), thin (how many grow, of the full look's), or null: none (at 240 lines a flower is a dark stem a pixel
  // wide); landN: the land's rings' cells a side (96: 295,000 triangles of
  // ground; 48: a quarter of it); marks: 'light' - the landmarks' light copies only (landmarks/light.json), the full
  // models never read; placesFar: the country places (a village, a chapel) and the cities' own bridges drawn within;
  // cityTreesFar: the cities' own trees drawn on as cards past woodsFar out to here (a film's alone, dev\film\film.js:
  // no look sets it, and without it the walk draws them to woodsFar, as before).
  // Measured 11 Nov 2026 on the walk as published (v0.0.31): the meadow alone was 1.5 to 4.8 million triangles a frame
  // on every level below the full ones - its grass at a third of the full density out to 950 m, 21 kinds of flower by
  // the thousand - even in the 240-line pictures, even over a city.
  // (22 Nov 2026, his yes to it: the full trees to 130 m, the 'mid' copy from 130 to 220 m - by the rusalka pond the
  //  231 spruces from 60 to 220 m had been drawn whole, 29 million triangles, 45,000 of each tree's bark under its
  //  needles; the card's frame there 16.0 to 12.0 ms, the estate's 14.1 to 13.0, on his own card and screen in the
  //  browser, the far crowns' tops a little changed)
  level8: { pixelRatio: 2,    scale: 1,    minScale: 0.67, msaa: 8, scene: 'high', woods: [[60, 'full', 'full'], [130, 'full', 'light'], [220, 'mid', 'light'], [450, 'light']], shadowFarEvery: 1, woodsFar: 1800, canopyAt: 1650, propsFull: 150, propsNear: 600, footNear: 900, yardNear: 1400, shadows: 'both', shadowSize: 2048, reachNear: 3000, marksFar: Infinity, bridgesFar: 8000, tilesNear: 2500, reliefNear: 380, blocksFar: Infinity, blocksMerge: 250, smokeNear: 420 },
  level7: { pixelRatio: 1.5,  scale: 0.67, minScale: 0.5,  msaa: 4, scene: 'high', woods: [[12, 'full', 'full'], [45, 'full', 'mid'], [95, 'mid', 'light'], [140, 'mid', 'light'], [220, 'light', 'lighter'], [320, 'lighter']], shadowFarEvery: 2, woodsFar: 1500, canopyAt: 1350, propsFull: 130, propsNear: 500, footNear: 750, yardNear: 1100, shadows: 'both', shadowSize: 2048, reachNear: 3000, marksFar: 6000, bridgesFar: 4000, cribStones: 350, tilesNear: 1800, reliefNear: 380, blocksFar: 7000, blocksMerge: 250, smokeNear: 320 },
  // (level6: near the full world but a little less of it - the step between the full levels and level5)
  level6: { pixelRatio: 1, scale: 0.9, minScale: 0.7, msaa: 2, scene: 'high', texMax: 1024, aniso: 8, woods: [[12, 'full', 'mid'], [45, 'mid', 'light'], [110, 'light', 'lighter'], [220, 'lighter']], shadowFarEvery: 2, woodsFar: 1500, canopyAt: 1350, propsFull: 90, propsNear: 380, footNear: 600, yardNear: 850, shadows: 'both', shadowSize: 1024, marksFar: 5000, bridgesFar: 3000, cribStones: 250, tilesNear: 1200, reliefNear: 250, blocksFar: 5500, smokeNear: 260, grass: { per: 240, reach: 260, rows: 4, wide: 2.5, floor: 0.04 }, flowers: { reach: 120, far: 400, near: 60, thin: 0.75 }, landN: 96, placesFar: 4000 },
  level5: { pixelRatio: 0.9, scale: 0.8, minScale: 0.6, msaa: 2, scene: 'low', texMax: 512, aniso: 4, woods: [[14, 'mid', 'lighter'], [45, 'light', 'lighter'], [110, 'lighter']], shadowFarEvery: 1, woodsFar: 1500, canopyAt: 1350, propsFull: 50, propsNear: 220, footNear: 450, yardNear: 620, shadows: 'near', shadowSize: 1024, marks: 'light', marksFar: 4000, bridgesFar: 2000, cribStones: 160, tilesNear: 700, reliefNear: 120, blocksFar: 4000, smokeNear: 220, grass: { per: 110, reach: 90, rows: 3, wide: 4.5, floor: 0.05 }, flowers: { reach: 60, far: 200, near: 30, thin: 0.5 }, landN: 96, placesFar: 2500 },
  level4: { pixelRatio: 0.8, scale: 0.7, minScale: 0.55, msaa: 0, scene: 'low', texMax: 256, aniso: 2, woods: [[10, 'light'], [45, 'lighter']], shadowFarEvery: 1, woodsFar: 1100, canopyAt: 950, propsFull: 0, propsNear: 180, footNear: 300, yardNear: 420, shadows: 'none', shadowSize: 512, marks: 'light', marksFar: 2600, bridgesFar: 1200, cribStones: 90, tilesNear: 420, reliefNear: 60, blocksFar: 2600, smokeNear: 150, grass: { per: 50, reach: 90, rows: 2, wide: 7, floor: 0.13 }, flowers: { reach: 45, far: 120, near: 0, thin: 0.3 }, landN: 64, placesFar: 1600 },
  level3: { pixelRatio: 0.7, scale: 0.6, minScale: 0.5, msaa: 0, scene: 'low', texMax: 96, aniso: 1, woods: [[16, 'lighter']], shadowFarEvery: 1, woodsFar: 800, canopyAt: 680, propsFull: 0, propsNear: 110, footNear: 170, yardNear: 230, shadows: 'none', shadowSize: 512, marks: 'light', marksFar: 1500, bridgesFar: 600, cribStones: 60, tilesNear: 240, reliefNear: 0, blocksFar: 1500, smokeNear: 0, grass: null, flowers: null, landN: 48, placesFar: 900 },
  level2: { pixelRatio: 0.65, scale: 0.55, minScale: 0.45, msaa: 0, scene: 'low', texMax: 128, aniso: 1, woods: [[12, 'lighter']], shadowFarEvery: 1, woodsFar: 700, canopyAt: 600, propsFull: 0, propsNear: 95, footNear: 140, yardNear: 190, shadows: 'none', shadowSize: 512, marks: 'light', marksFar: 1300, bridgesFar: 500, cribStones: 50, tilesNear: 200, reliefNear: 0, blocksFar: 1300, smokeNear: 0, grass: null, flowers: null, landN: 48, placesFar: 800 },
  // (level1: the least the walk is drawn with, for the weakest machine)
  level1: { pixelRatio: 0.5, scale: 0.5, minScale: 0.4, msaa: 0, scene: 'low', texMax: 64, aniso: 1, woods: [[10, 'lighter']], shadowFarEvery: 1, woodsFar: 600, canopyAt: 500, propsFull: 0, propsNear: 80, footNear: 120, yardNear: 160, shadows: 'none', shadowSize: 512, marks: 'light', marksFar: 1100, bridgesFar: 400, cribStones: 40, tilesNear: 160, reliefNear: 0, blocksFar: 1100, smokeNear: 0, grass: null, flowers: null, landN: 48, placesFar: 700 },
};
// (what a returning visitor's browser had stored before the levels were numbered (3 Dec 2026, v0.0.190): each level's
// name then, read as the level it was - the one place those names are still written)
const WAS = { ultra: 'level8', high: 'level7', xbox360: 'level6', gamecube: 'level5', dreamcast: 'level4', n64: 'level3',
  ps1: 'level2', gba: 'level1' };

// Resolution first, then cuts (v0.0.184, his of 29 Nov 2026: erring on the side of the frames on every machine, the
// picture kept whole enough to be in). A machine's parts decide its level's resolution alone: the canvas's pixels
// against the screen's (pixelRatio), the share of them the scene is drawn at (scale), and the samples that smooth its
// edges (msaa). Every machine draws the full world - level8's - at that resolution, and the frames bring the scene's
// share down, to LOWEST of the screen's pixels each way if they must; only a machine still too slow there draws less
// of the world - the world of a lower level (its `cut`), as much less as its frames say, kept for its next visits -
// and only with the least world, level1's, does the picture go lower still, to LAST.
// (Until v0.0.183 the level decided both, and a laptop's built-in graphics drew no grass, no sun's shadows and its
// trees and houses nearer from the first frame, whatever its resolution allowed.)
export const RES = ['pixelRatio', 'scale', 'minScale', 'msaa'];
/** The settings a machine draws with: the world of its cut (the full world, level8's, unless cut) at its level's
 *  resolution. */
export function settingsOf({ tier, cut = 'level8' }) {
  const out = { ...(TIERS[cut] ?? TIERS.level8) };
  for (const k of RES) out[k] = TIERS[tier][k];
  return out;
}
/** The least share of the screen's pixels each way the scene is drawn at before any of the world is cut: 35%. (Down
 *  to level1's 20%, the walk's least of all, a laptop's most common graphics drew its picture in blocks a hand
 *  wide - 29 Nov 2026.) LAST: that least of all, with level1's world alone. */
export const LOWEST = 0.35, LAST = TIERS.level1.pixelRatio * TIERS.level1.minScale;
// (what each level's world costs a frame at the lowest resolution, against the full world's: the part of a frame that
// does not shrink with the resolution - its triangles, its draws, its shadows - as dev\tests\hwcal184.js measured it on
// his RTX 5090, 29 Nov 2026 (2.87 ms for the full world). A machine still too slow at the lowest resolution goes at once
// to the richest world that should keep it at 25 ms a frame there - room for a busier view than the one measured - not
// a step a visit)
const CUT_COST = { level8: 1, level7: 0.72, level6: 0.38, level5: 0.22, level4: 0.103, level3: 0.102, level2: 0.053, level1: 0.053 };
/** The cut for a machine measured at `ms` a frame at the lowest resolution with the world of `cut`: the richest world
 *  below it expected to take 25 ms a frame or less there - the least, level1's, if none is. */
export function cutFor(ms, cut) {
  for (let j = ORDER.indexOf(cut) + 1; j < ORDER.length; j++) if (ms * CUT_COST[ORDER[j]] / CUT_COST[cut] <= 25) return ORDER[j];
  return 'level1';
}

// (the levels from the full one down: step() moves along them, cutFor() down them)
export const ORDER = ['level8', 'level7', 'level6', 'level5', 'level4', 'level3', 'level2', 'level1'];
// (v2: the levels v1 remembered are dropped - a desktop card had been held low by them)
// (v4, 21 Nov 2026: nothing is chosen any more - the store keeps only what this machine settled on, by its parts and
//  by the frames it measured. A new key, so a look chosen in the old menu years ago can never decide what is shown.)
const KEY = 'career-gfx-v4';

/** What the browser says of the graphics chip: { vendor, renderer } (the unmasked names where allowed). */
export function gpuInfo(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return { vendor: String(vendor || ''), renderer: String(renderer || '') };
  } catch { return { vendor: '', renderer: '' }; }
}

/** The level the machine's parts suggest, and why. */
export function guessTier(gl) {
  const { renderer: r } = gpuInfo(gl);
  const s = r.toLowerCase();
  const threads = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8;
  let tier, why, locked = false;
  if (/swiftshader|llvmpipe|softpipe|basic render|microsoft basic|software/.test(s)) { tier = 'level3'; why = 'software renderer'; }
  else if (/mali|adreno|powervr|apple gpu/.test(s)) { tier = 'level4'; why = 'phone or tablet graphics'; }
  // (a separate card: NVIDIA's GeForce RTX / GTX 16 and up, Radeon RX 5000 and up, Arc; the laptop versions of these
  // a step lower)
  else if (/rtx|gtx 1[6-9]\d\d|radeon rx [5-9]\d\d\d|rx [6-9]\d\d\d|arc(\(tm\))? a[3-7]/.test(s)) {
    const laptop = /laptop|mobile|max-q| m\b/.test(s);
    tier = laptop ? 'level7' : 'level8'; why = laptop ? 'laptop graphics card' : 'graphics card';
    // (a desktop card: level8, held there - full resolution always, never stepped down by a slow spell)
    if (!laptop) locked = true;
    if (/rtx 20[56]0|gtx 16|rx 5[5-6]00|arc(\(tm\))? a3/.test(s)) { tier = 'level7'; why = 'entry graphics card'; locked = false; }
  }
  else if (/gtx|quadro|radeon pro|radeon r9|rx 4\d\d|rx 5\d\d\b/.test(s)) { tier = 'level5'; why = 'older graphics card'; }
  else if (/apple m[1-9] (pro|max|ultra)/.test(s)) { tier = 'level7'; why = 'Apple silicon (Pro/Max)'; }
  else if (/apple m[1-9]|apple/.test(s)) { tier = 'level5'; why = 'Apple silicon'; }
  // (built-in graphics: Intel UHD / Iris / HD, AMD's "Radeon(TM) Graphics" or Vega on the processor)
  else if (/iris(\(r\))? xe|radeon 7\d0m|radeon 8\d0m|780m|680m/.test(s)) { tier = 'level5'; why = 'recent built-in graphics'; }
  else if (/intel|uhd|iris|hd graphics|radeon\(tm\) graphics|radeon graphics|vega/.test(s)) { tier = 'level4'; why = 'built-in graphics'; }
  else { tier = 'level5'; why = 'unknown graphics (' + (r || 'hidden') + ')'; }
  // (a weak processor or little memory: a step lower in resolution)
  if (!locked && (threads <= 4 || mem <= 4)) { tier = step(tier, 1); why += ', few cores or little memory'; }
  // (and the world it starts with, where its parts say the full one will not do even at the lowest resolution: Intel's
  // UHD and HD graphics on the processor - the most common laptops' - for which hwemu put the full world at 100 ms a
  // frame there on a UHD 620, level5's world at 37 and level4's at 26 (29 Nov 2026); and a machine of
  // 4 GB or less, which cannot hold the full world's pictures, 2.3 GB of them, in the memory its built-in graphics share.
  // The frames decide from there, a step back up the next visit where they have room to spare)
  let cut = 'level8';
  if (!locked && /intel/.test(s) && /uhd|hd graphics/.test(s) && !/iris|arc/.test(s)) { cut = 'level4'; why += ', the world of level4'; }
  if (!locked && mem <= 4) cut = ORDER.indexOf(cut) > ORDER.indexOf('level5') ? cut : 'level5';
  return { tier, cut, why, gpu: r, locked };
}

export const step = (tier, by) => ORDER[Math.min(ORDER.length - 1, Math.max(0, ORDER.indexOf(tier) + by))];

/** Where this machine starts: its level - the resolution its parts allow - and its cut, how much of the world it draws:
 * what this browser found this chip needs, else what its parts suggest (guessTier). { tier, cut, why, gpu, locked } */
export function chooseTier(gl) {
  const g = guessTier(gl);
  if (g.locked) return g;                                  // (a desktop card: level8 and the full world, whatever was kept)
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || 'null');
    // (only the cut is kept: the resolution is the parts' every visit. A level kept by v0.0.183, which cut the world
    // and the resolution together, is let go and measured again)
    // (and a cut stored under a level's name before they were numbered, read as that level: WAS)
    const cut = WAS[kept?.cut] ?? kept?.cut;
    if (kept && kept.gpu === g.gpu && TIERS[cut]) return { ...g, cut, why: kept.why };
  } catch { /* (no storage) */ }
  return g;
}

export function rememberTier(info) {
  try { localStorage.setItem(KEY, JSON.stringify({ tier: info.tier, cut: info.cut ?? 'level8', why: info.why, gpu: info.gpu, at: Date.now() })); } catch { /* (none) */ }
}
