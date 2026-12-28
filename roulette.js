/* Roulette wheel shared by the public picker and the workspace: a single-zero wheel drawn in SVG,
   with a result card beside it. No randomness here: the caller picks the number and the wheel shows it. */
(() => {
  'use strict';
  // pocket order around a single-zero wheel, clockwise from zero
  const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const TONES = { red: { name: 'Red', c: '#b3241f', ink: '#fff', k: 'R' }, black: { name: 'Black', c: '#191918', ink: '#fff', k: 'B' }, green: { name: 'Green', c: '#1a7a42', ink: '#fff', k: 'G' } };
  const STEP = 360 / 37;
  const tone = n => n === 0 ? 'green' : RED.has(n) ? 'red' : 'black';
  function info(n) {
    const t = TONES[tone(n)];
    const tags = n === 0 ? ['Zero', 'Green'] : [t.name, n % 2 ? 'Odd' : 'Even', n <= 18 ? '1–18' : '19–36', ['1st', '2nd', '3rd'][Math.ceil(n / 12) - 1] + ' 12'];
    return { n, tone: tone(n), name: `${n} ${t.name}`, c: t.c, ink: t.ink, k: t.k, tags };
  }

  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const a in attrs) e.setAttribute(a, attrs[a]); if (parent) parent.append(e); return e; };
  const xy = (r, a) => { const t = a * Math.PI / 180; return [r * Math.sin(t), -r * Math.cos(t)]; }; // a: degrees clockwise from the top
  const pt = (r, a) => xy(r, a).map(v => v.toFixed(3)).join(' ');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const bounce = u => { // ball settling into the pocket
    const n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) return n * (u -= 1.5 / d) * u + .75;
    if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + .9375;
    return n * (u -= 2.625 / d) * u + .984375;
  };

  // opts.tile / opts.key: the page's own class names for an option tile and its key badge
  function create(opts) {
    const div = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text != null) e.textContent = text; return e; };
    const board = div('rl-board'), inner = div('rl-in'), wheel = div('wheel');
    const svg = sv('svg', { viewBox: '-106 -106 212 212', 'aria-hidden': 'true', focusable: 'false' }, wheel);
    sv('circle', { r: 104, class: 'w-rim' }, svg);
    sv('circle', { r: 100, class: 'w-track' }, svg);
    const spinG = sv('g', { class: 'w-spin' }, svg);
    const pockets = sv('g', {}, spinG), labels = sv('g', { class: 'w-num' }, spinG);
    const wedges = ORDER.map((n, j) => {
      const a0 = j * STEP - STEP / 2, a1 = j * STEP + STEP / 2;
      const w = sv('path', { d: `M${pt(92, a0)}A92 92 0 0 1 ${pt(92, a1)}L${pt(62, a1)}A62 62 0 0 0 ${pt(62, a0)}Z`, class: 'w-p w-' + tone(n) }, pockets);
      sv('text', { transform: `rotate(${(j * STEP).toFixed(3)}) translate(0 -82)`, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, labels).textContent = String(n);
      return w;
    });
    sv('circle', { r: 62, class: 'w-bowl' }, spinG);
    sv('circle', { r: 47, class: 'w-cone' }, spinG);
    for (let q = 0; q < 4; q++) { // the turret in the middle
      const [x, y] = xy(19, q * 90);
      sv('line', { x1: 0, y1: 0, x2: x.toFixed(2), y2: y.toFixed(2), class: 'w-arm' }, spinG);
      sv('circle', { cx: x.toFixed(2), cy: y.toFixed(2), r: 2.8, class: 'w-knob' }, spinG);
    }
    sv('circle', { r: 7.5, class: 'w-knob' }, spinG);
    const ball = sv('g', { class: 'w-ball', opacity: 0 }, svg);
    sv('circle', { r: 4.4 }, ball); sv('circle', { r: 1.5, cx: -1.4, cy: -1.4, class: 'w-shine' }, ball);
    sv('path', { d: 'M-5 -106L5 -106L0 -98.5Z', class: 'w-mark' }, svg);
    const hub = div('fly hub'); hub.setAttribute('aria-hidden', 'true');
    wheel.append(hub);

    const tile = div(`${opts.tile} rl-res`), key = document.createElement('span'), num = document.createElement('b'), tags = document.createElement('small');
    key.className = opts.key; tags.className = 'tags';
    tile.append(key, num, tags);
    inner.append(wheel, tile); board.append(inner);

    let angle = 0, run = 0;
    const turn = a => spinG.setAttribute('transform', `rotate(${a.toFixed(3)})`);
    const placeBall = (r, a) => { const [x, y] = xy(r, a); ball.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`); };
    const mark = i => wedges.forEach((w, j) => { const on = j === i; w.classList.toggle('won', on); if (on) pockets.append(w); });

    function show(n, msg) {
      tile.classList.remove('on', 'hot', 'win');
      if (n == null) { key.textContent = '#'; num.textContent = '—'; tags.textContent = msg || 'Spin for a number'; return; }
      const r = info(n);
      tile.style.setProperty('--c', r.c); tile.style.setProperty('--ink', r.ink);
      key.textContent = r.k; num.textContent = String(n); tags.textContent = r.tags.join(' · ');
      tile.classList.add('on', 'hot', 'win');
    }
    // the wheel at rest: showing n in the top pocket with the ball in it, or empty
    function rest(n) {
      run++;
      if (n == null) { ball.setAttribute('opacity', 0); mark(-1); turn(angle); show(null); return; }
      const i = ORDER.indexOf(n);
      angle = -i * STEP; turn(angle);
      placeBall(71, 0); ball.setAttribute('opacity', 1); mark(i); show(n);
    }
    // spin for ms and land on n. cb.alive() false stops it; cb.progress(k) runs every frame; cb.done() at the end.
    function spin(n, ms, cb) {
      const me = ++run, i = ORDER.indexOf(n), from = angle, target = -i * STEP;
      const to = from + 720 + ((((target - from) % 360) + 360) % 360); // two full turns, then the pocket stops under the marker
      const t0 = performance.now(), reduce = RM.matches;
      mark(-1); show(null, 'No more bets');
      if (!reduce) { placeBall(96, 0); ball.setAttribute('opacity', 1); }
      const frame = now => {
        if (me !== run || !cb.alive()) return;
        const k = Math.min(1, (now - t0) / ms);
        if (cb.progress) cb.progress(k);
        if (!reduce) {
          turn(from + (to - from) * (1 - Math.pow(1 - k, 3)));            // the wheel turns clockwise and slows
          const a = (1 - (1 - Math.pow(1 - k, 2.4))) * 1080;               // the ball runs the other way, three laps
          const r = k < .58 ? 96 : 96 - 25 * bounce((k - .58) / .42);      // then drops off the track and bounces into the pocket
          placeBall(r, a);
        }
        if (k < 1) { requestAnimationFrame(frame); return; }
        angle = to - 360 * Math.floor(to / 360);
        turn(angle); placeBall(71, 0); ball.setAttribute('opacity', 1); mark(i); show(n);
        cb.done();
      };
      requestAnimationFrame(frame);
    }
    rest(null);
    return { el: board, hub, tile, rest, spin, show };
  }

  window.Roulette = { ORDER, info, tone, TONES, create };
})();
