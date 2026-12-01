// The loading picture (index.html .walk-load): the walk's own evening while its first view comes in. A sky drawn in
// ComfyUI, and in front of it the land and the things of the walk seen as one sees them against a sunset - its hills
// and woods, Moscow's and Petersburg's towers and domes, the birches, a wooden church, the estate's gate - each drawn
// in Blender from the walk's own models (dev/load: silhouettes_blender.py, frieze_compose.py). The land is there from
// the first moment; the rest rises out of the ground as the files come in, the far things first; when the first view
// is in, the picture finishes - the bar runs to its end, the rest rises - and fades, and the walk is under it, its own
// things still rising into place (world/arrive.js).
// In an older machine's look (hardware.js STYLES) the picture is drawn at that machine's lines and colours.
//
// Everything that moves here moves by the browser's compositor (a transform, an opacity), so it keeps moving while
// the page's own work - reading the world, making its shaders - holds the page up.
//
// index.html starts it as the page opens (so it is there before the walk's code has even come in); walk.js then tells
// it how far the load has come:
//   startLoading(el, { style, still, idle, base }) -> { stage(label), say(text), progress(p), done(), remove() }
//     done() returns how long the picture takes to finish and fade (ms): the walk keeps still until it has gone.
//     style: 'full' or an older machine's name; still: none (?still - tests); idle: the browser cannot draw the walk -
//     the picture stays, everything risen, with no words. A second call returns the same picture (its style updated).
//   makeLoading(el, opts): a picture of its own, the same in every way - a place chosen in the book is travelled to
//     under one (walk.js travel), told how far the place has come in (progress, 0 to 1).
//   carry(): the picture as it stands, kept for a moment (sessionStorage career-load-carry) when the page is about to
//     be loaded again by the walk itself - less of the world for a machine too slow for it (walk.js), a script that
//     did not come (index.html), the graphics card back after it was lost. The next page sets it up as it was before
//     its first paint (index.html) and goes on from there: what was up stands in its place, the bar where it was and
//     running on over what is left of it, the same words, the sky, the mist and the words' breathing where they had
//     come to. (1 Dec 2026: on a laptop the walk had loaded itself again twice under the picture, which had started
//     over each time - its land and its things rising again from nothing, the bar from its start.)

// (how far the load has come at each of the walk's stages: walk.js tl(), countryside.js load())
const STEPS = [
  ['scene load: start', 0.06], ['scene load: models', 0.24], ['scene load: world', 0.34],
  ['scene load: meadow, trees, stones', 0.42], ['scene load: land, woods', 0.48], ['scene load: built', 0.54],
  ['programs: made', 0.6], ['first view in', 0.66], ['shaders: start', 0.7], ['shaders: land compiled', 0.73],
  ['shaders: the look round drawn', 0.76], ['cities: loading', 0.8], ['cities: in', 0.88], ['cities: shown', 0.93],
  ['settling', 0.96], ['veil lifted', 1],
];
const STEP = new Map(STEPS);
// (each look's pictures: its lines for the whole screen - hardware.js STYLES)
const RES = { full: 'full', xbox360: 'full', gamecube: '480', dreamcast: '480', n64: '240', ps1: '240', gba: '160' };
// (the picture's end, done(): how long each thing still down takes to rise in the last run - or to come in where it
// stands, with less motion asked for - how long the whole picture stands once all is up, how long it takes to fade, ms)
const RISE = 900, SHOW_IN = 450, HOLD = 250, FADE = 1000;

let C = null;
// (where carry() keeps the picture for the next page: index.html reads it, before the first paint)
const CARRY = 'career-load-carry';

/** Start the loading picture in `el` (or return the one already started). */
export function startLoading(el, opts = {}) {
  if (C) { C.update(opts); return C; }
  if (!el) return null;
  // (the page's own picture only: one the page before left, set up again by index.html - never a travel's)
  const carried = window.__walkLoadCarry ?? null;
  window.__walkLoadCarry = null;
  C = make(el, { ...opts, carried });
  // (index.html's own loading again - a script that did not come - carries it on too)
  window.__walkLoadCarryNow = () => C?.carry();
  return C;
}

/** A loading picture of its own in `el`, apart from the page's first (a place travelled to). */
export function makeLoading(el, opts = {}) { return el ? make(el, { ...opts, carried: null }) : null; }

function make(el, { style = 'full', still = false, idle = false, base = '', carried = null }) {
  const dir = base + 'assets/load/';
  const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
  const words = el.querySelector('.walk-load-words'), bar = el.querySelector('.walk-load-bar i');
  let frieze = null, atlasIn = false, gone = false, doneAt = 0, goneAt = 0, lastRise = 0, timer = 0;
  // (a picture carried on from the page before: its look, where its bar stood, and when its motion began, the clock's
  // time - the page before's own first moment, or the one before that)
  if (carried?.style) style = carried.style;
  const from0 = carried ? Math.min(0.99, Math.max(0, +carried.shown || 0)) : 0;
  const born = carried?.t0 ?? Date.now() - performance.now();
  // (the load's own progress drawn on what is left of the bar: a carried picture's bar runs on from where it stood)
  const onBar = (q) => from0 + (1 - from0) * q;
  // (before the walk's first word - its code still coming in - the picture creeps toward the models' stage, so the
  // first things rise while the page is still only reading files)
  let reached = 0, next = STEP.get('scene load: models'), since = performance.now(), shown = from0;
  const waiting = [];

  const api = {
    stage(label) {
      const p = STEP.get(label);
      if (p === undefined || p <= reached) return;
      reached = p; since = performance.now();
      next = STEPS.find(([, q]) => q > p)?.[1] ?? 1;
    },
    say(text) { if (words) words.textContent = text; },
    /** how far it has come in, 0 to 1 (a place travelled to): the bar and the things rising with it */
    progress(p) {
      p = Math.min(0.97, Math.max(0, p));
      if (p <= reached) return;
      reached = p; since = performance.now(); next = Math.min(0.99, p + 0.12);
    },
    /** The load in: the picture finishes, then fades over the walk. Returns how long until it has gone (ms). */
    done() {
      if (gone) return 0;
      if (doneAt) return Math.max(0, goneAt - performance.now());
      tick(); clearInterval(timer);
      const from = shown;                   // (where the bar stands)
      doneAt = performance.now();
      // (the picture finishes before it goes, however much of the load is still to come in behind it: the bar runs
      // on to its end, what has not yet risen rises in its turn, quickly, the far things first, and once the last is up
      // the picture fades over the walk, whose own things are rising under it. 29 Nov 2026: it had faded from wherever
      // the bar stood - half way, on a first visit - and the walk had snapped in. Every part of it the browser's
      // compositor's (a transition set going here, its delay with it), so it moves on whatever the walk's first frames
      // hold up). With less motion asked for, the same, each thing coming in where it stands instead of rising)
      const run = idle ? 0 : Math.round(700 + 900 * (1 - from));
      if (bar) { bar.style.transition = `transform ${run}ms cubic-bezier(.45, .05, .25, 1)`; bar.style.transform = 'scaleX(1)'; }
      let last = run;
      if (!idle && atlasIn && waiting.length) {
        const gap = Math.min(90, run * 0.6 / waiting.length), most = reduce ? SHOW_IN : RISE;
        waiting.splice(0).forEach((p, i) => {
          const delay = Math.round(i * gap);
          if (reduce) p.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SHOW_IN, delay, easing: 'ease', fill: 'backwards' });
          else { p.el.style.transitionDuration = RISE + 'ms'; p.el.style.transitionDelay = delay + 'ms'; }
          p.el.classList.add('is-up');
          last = Math.max(last, delay + most);
        });
      }
      const at = Math.round(last + (idle ? 0 : HOLD));
      el.style.transition = `opacity ${FADE}ms ease ${at}ms`;
      el.classList.add('is-done');
      goneAt = doneAt + at + FADE;
      setTimeout(remove, at + FADE + 100);
      return at + FADE;
    },
    remove,
    update(o) {
      if (o.style && o.style !== style) { style = o.style; el.dataset.style = style; dress(); }
      if (o.still) remove();
    },
    /** The picture as it stands, for the page about to be loaded again (index.html sets it up before that page's
     *  first paint). */
    carry() {
      if (gone || doneAt) return;
      try {
        // (the bar as it is drawn, which follows `shown` a little behind - so the next page's starts where this one's
        // stands, not ahead of it)
        const m = bar ? getComputedStyle(bar).transform.match(/matrix\(([^,]+)/) : null;
        const drawn = m ? Math.min(shown, +m[1]) : shown;
        sessionStorage.setItem(CARRY, JSON.stringify({
          at: Date.now(), t0: born, shown: +drawn.toFixed(4), words: words?.textContent ?? '', style,
          pieces: [...el.querySelectorAll('.walk-load-piece')].map((d) => ({
            name: d.dataset.name, layer: d.closest('.walk-load-layer')?.dataset.layer, css: d.style.cssText,
            up: d.classList.contains('is-up'),
          })),
        }));
      } catch { /* (no storage: the next page's picture starts as ever) */ }
    },
  };

  function remove() {
    if (gone) return;
    gone = true; clearInterval(timer); el.remove(); if (C === api) C = null;
  }

  el.dataset.style = style;
  if (still) { remove(); return api; }
  if (reduce) el.classList.add('is-calm');
  if (idle) { el.classList.add('is-idle'); if (words) words.parentElement.hidden = true; }

  // (a carried picture was set up as it stood, its motion stilled for its first paint - index.html is-placing: from
  // here on what rises rises as ever)
  if (carried) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-placing')));

  // ---- the land: each layer's hills and woods, rising first, far to near, once its picture is in (a carried
  // picture's already up)
  const lands = [...el.querySelectorAll('.walk-load-land')];
  lands.forEach((land, k) => {
    if (carried) { land.classList.add('is-up'); return; }
    const url = getComputedStyle(land).backgroundImage.match(/url\("?([^")]+)"?\)/)?.[1];
    const up = () => setTimeout(() => land.classList.add('is-up'), idle ? 0 : 120 + k * 380);
    if (!url) { up(); return; }
    const img = new Image(); img.src = url;
    (img.decode ? img.decode() : Promise.resolve()).then(up, up);
  });

  // ---- the things: placed from frieze.json, rising in their turn
  fetch(dir + 'frieze.json').then((r) => (r.ok ? r.json() : null)).then((f) => {
    if (!f || gone) return;
    frieze = f;
    const rises = Object.fromEntries([...el.querySelectorAll('.walk-load-layer')].map((l) => [l.dataset.layer, l.querySelector('.walk-load-rise')]));
    // (a carried picture's things are there already, each where the page before left it, up or still to rise)
    const kept = new Map(carried ? [...el.querySelectorAll('.walk-load-piece')].map((d) => [d.dataset.name, d]) : []);
    for (const p of [...f.pieces].sort((a, b) => a.at - b.at)) {
      let d = kept.get(p.name);
      if (!d) {
        d = document.createElement('div');
        d.className = 'walk-load-piece';
        d.dataset.name = p.name;
        rises[p.layer]?.appendChild(d);
      }
      p.el = d;
      if (!d.classList.contains('is-up')) waiting.push(p);
    }
    dress();
    if (idle) { for (const p of waiting.splice(0)) p.el.classList.add('is-up'); }
  }).catch(() => { /* (the land and the sky alone) */ });

  /** Every thing's picture and size in the look in force: its part of that look's one picture of them all. */
  function dress() {
    if (!frieze) return;
    const res = RES[style] ?? 'full', A = frieze.atlas[res], k = frieze.ppu[res];
    const url = dir + A.src;
    atlasIn = false;
    const img = new Image(); img.src = url;
    (img.decode ? img.decode() : Promise.resolve()).then(() => { atlasIn = true; }, () => { atlasIn = true; });
    const u = (v) => `calc(${+(v / k).toFixed(5)} * var(--u))`;
    for (const p of frieze.pieces) {
      const [sx, sy, sw, sh] = p.sprite[res], s = p.el.style;
      s.left = `calc(50% + ${p.x} * var(--u))`; s.width = u(sw); s.height = u(sh);
      s.backgroundImage = `url("${url}")`; s.backgroundSize = `${u(A.w)} ${u(A.h)}`; s.backgroundPosition = `${u(-sx)} ${u(-sy)}`;
      // (taller things take longer to rise; in an older machine's look they rise a line or two at a time)
      s.setProperty('--d', (1.25 + 1.5 * Math.min(1, p.h / 0.32)).toFixed(2) + 's');
      s.setProperty('--n', String(Math.max(4, Math.round(p.h * (res === 'full' ? 240 : +res) / 2))));
    }
  }

  // ---- the load's progress: the last stage reached, creeping toward the next while the files come in
  function tick() {
    if (gone) return;
    const now = performance.now();
    const creep = reached + (next - reached) * 0.85 * (1 - Math.exp(-(now - since) / 4000));
    shown = doneAt ? 1 : Math.max(shown, onBar(creep));
    if (bar) bar.style.transform = `scaleX(${shown.toFixed(4)})`;
    // (one thing at a time, its turn come, a little apart; once the walk is in, what has not risen stays down: the
    // picture fades as it stands, rather than everything left bursting up as it goes)
    if (!doneAt && atlasIn && waiting.length && waiting[0].at <= shown && now - lastRise > 170) {
      waiting.shift().el.classList.add('is-up'); lastRise = now;
    }
  }
  if (!idle) timer = setInterval(tick, 60);
  return api;
}
