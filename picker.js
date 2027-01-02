/* Picker: Dragon Tiger, Color Game and Roulette. Public page, no account, nothing leaves the device. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => RM.matches;
  const MS = 2000; // every pick takes exactly 2 seconds

  const GAMES = {
    dt: {
      hash: 'dragon-tiger', title: 'Dragon or Tiger',
      sub: 'Tap Pick for a random side. Each pick takes 2 seconds.',
      note: 'Each pick is a fair 50/50. It can’t predict the next card, and a tie can still happen.',
      opts: [{ k: 'D', name: 'Dragon', c: '#9e1b1b', ink: '#fff' }, { k: 'T', name: 'Tiger', c: '#a86c00', ink: '#fff' }],
      steps: 14, ring: [0, 1],
    },
    cg: {
      hash: 'color-game', title: 'Color Game',
      sub: 'Tap Pick for a random color. Each pick takes 2 seconds.',
      note: 'Each color has an equal 1 in 6 chance. It can’t predict the next roll.',
      opts: [{ k: 'Y', name: 'Yellow', c: '#f2c300', ink: '#1a1a1a' }, { k: 'W', name: 'White', c: '#ffffff', ink: '#1a1a1a' }, { k: 'P', name: 'Pink', c: '#e0559a', ink: '#fff' }, { k: 'B', name: 'Blue', c: '#1f5fd1', ink: '#fff' }, { k: 'R', name: 'Red', c: '#c62828', ink: '#fff' }, { k: 'G', name: 'Green', c: '#1d8a4a', ink: '#fff' }],
      steps: 26, ring: [0, 1, 2, 5, 4, 3], // the highlight travels around the 3 x 2 board
    },
    rl: {
      hash: 'roulette', title: 'Roulette', button: 'Spin', busy: 'Spinning',
      sub: 'Tap Spin for a random number. Each spin takes 2 seconds.',
      note: 'Single-zero wheel: each of the 37 numbers has an equal 1 in 37 chance. It can’t predict the next spin.',
      opts: [],
    },
  };
  const ORDER = ['dt', 'cg', 'rl'];
  const RL = window.Roulette;

  // a fair whole number below n from the browser's cryptographic random source (rejection sampling, no bias)
  const fair = n => {
    const a = new Uint32Array(1), lim = 4294967296 - (4294967296 % n);
    do crypto.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  };

  const KEY = 'picker:v1';
  const S = { mode: 'dt', hist: { dt: [], cg: [], rl: [] }, busy: false, run: 0 };
  try { const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (saved && saved.hist) { S.hist.dt = (saved.hist.dt || []).slice(0, 60); S.hist.cg = (saved.hist.cg || []).slice(0, 60); S.hist.rl = (saved.hist.rl || []).filter(n => Number.isInteger(n) && n >= 0 && n <= 36).slice(0, 60); } } catch {}
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ hist: S.hist })); } catch {} };
  const byK = (g, k) => GAMES[g].opts.find(o => o.k === k);

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const replay = (e, c) => { if (!e) return; e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };

  /* ---------- the dealer ---------- */
  function dealerSays(state, opt, anim) {
    const d = $('#dealer'), call = $('#call');
    d.dataset.state = state;
    d.disabled = state === 'shuffling';
    $('#callText').textContent = state === 'shuffling' ? (GAMES[S.mode].busy || 'Shuffling') : opt ? `${opt.name}!` : 'Tap to deal';
    if (opt) call.style.setProperty('--res', opt.c);
    if (anim && !calm()) { replay(call, 'pop'); if (state === 'result') replay(d, 'hit'); }
  }
  function initDealer() {
    const d = $('#dealer'), tilt = $('#tilt');
    d.addEventListener('click', pick);
    setTimeout(() => d.classList.remove('intro'), 1100);
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    d.addEventListener('pointermove', e => {
      if (calm()) return;
      const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      tilt.style.setProperty('--ry', (x * 16).toFixed(1) + 'deg'); tilt.style.setProperty('--rx', (-y * 12).toFixed(1) + 'deg');
    });
    d.addEventListener('pointerleave', () => { tilt.style.setProperty('--ry', '0deg'); tilt.style.setProperty('--rx', '0deg'); });
  }

  /* the chibi: dances big over the table while picking, then jumps onto the pick and keeps dancing there */
  const DANCE = '/chibi-dance.webp', STILL = '/chibi-still.webp';
  const rider = el('img', 'rider');
  rider.alt = ''; rider.width = 336; rider.height = 508; rider.decoding = 'async'; rider.setAttribute('aria-hidden', 'true');
  const unride = () => $$('.ridden').forEach(t => t.classList.remove('ridden'));
  // spot: the overlay over the table, a tile, or null. how === 'jump' animates the move from where he stands now.
  function ride(spot, how) {
    rider.getAnimations().forEach(a => a.cancel());
    if (!spot) { rider.remove(); unride(); return; }
    const want = calm() ? STILL : DANCE;
    if (!rider.src.endsWith(want)) rider.src = want;
    const from = how === 'jump' && !calm() && rider.isConnected ? rider.getBoundingClientRect() : null;
    if (rider.parentNode !== spot) { unride(); if (!spot.classList.contains('fly')) spot.classList.add('ridden'); spot.prepend(rider); }
    if (!from) return;
    const to = rider.getBoundingClientRect();
    if (!to.height || !from.height) return;
    // FLIP: start drawn where he was (big, over the table), crouch, arc up and over, squash on landing
    const s = from.height / to.height, dx = from.left + from.width / 2 - (to.left + to.width / 2), dy = from.bottom - to.bottom;
    const lift = Math.max(70, Math.abs(dx) * .25 + 60), mid = (s + 1) / 2;
    rider.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, easing: 'cubic-bezier(.3, 0, .6, 1)' },
      { transform: `translate(${dx}px, ${dy + 10}px) scale(${s * 1.06}, ${s * .88})`, offset: .16, easing: 'cubic-bezier(.2, .8, .4, 1)' },
      { transform: `translate(${dx * .45}px, ${dy * .45 - lift}px) scale(${mid * .98}, ${mid * 1.04})`, offset: .52, easing: 'cubic-bezier(.6, 0, .9, .6)' },
      { transform: 'translate(0, 0) scale(1.16, .82)', offset: .84, easing: 'cubic-bezier(.2, .8, .4, 1)' },
      { transform: 'none' },
    ], { duration: 860 });
  }
  new Image().src = DANCE; // warm the cache so the first dance starts at once

  /* ---------- boards ---------- */
  function buildBoards() {
    for (const g of ['dt', 'cg']) {
      const b = $('#board-' + g);
      GAMES[g].opts.forEach((o, i) => {
        const t = el('div', `opt o-${o.k} c-${o.k}`);
        t.style.setProperty('--i', i);
        t.append(el('span', 'k', o.k), el('b', null, o.name));
        b.append(t);
      });
    }
  }
  let wheel;
  function buildRoulette() {
    wheel = RL.create({ tile: 'opt', key: 'k' });
    $('#board-rl').append(wheel.el);
  }
  function showLast(g) {
    if (g === 'rl') return showLastRL();
    const b = $('#board-' + g), last = S.hist[g][0];
    const idx = last ? GAMES[g].opts.findIndex(o => o.k === last) : -1;
    b.classList.toggle('live', idx >= 0); b.classList.toggle('done', idx >= 0);
    $$('.opt', b).forEach((t, j) => { t.classList.toggle('hot', j === idx); t.classList.toggle('win', j === idx); });
    $('#bar').style.transform = `scaleX(${idx >= 0 ? 1 : 0})`;
    $('#out').textContent = idx >= 0 ? GAMES[g].opts[idx].name : 'Ready';
    ride(idx >= 0 ? $$('.opt', b)[idx] : null);
    dealerSays(idx >= 0 ? 'result' : 'idle', idx >= 0 ? GAMES[g].opts[idx] : null, false);
  }

  function showLastRL() {
    const n = S.hist.rl.length ? S.hist.rl[0] : null;
    $('#board-rl').classList.toggle('done', n != null);
    wheel.rest(n);
    $('#bar').style.transform = `scaleX(${n != null ? 1 : 0})`;
    $('#out').textContent = n != null ? RL.info(n).name : 'Ready';
    ride(n != null ? wheel.tile : null);
    dealerSays(n != null ? 'result' : 'idle', n != null ? RL.info(n) : null, false);
  }

  /* ---------- picking ---------- */
  function spinRL() {
    const b = $('#board-rl'), btn = $('#pick'), out = $('#out'), bar = $('#bar');
    const n = fair(37), run = ++S.run; // each of the 37 numbers equally likely
    S.busy = true; btn.disabled = true; $('#clear').disabled = true;
    b.classList.remove('done');
    out.textContent = 'Spinning…';
    ride(wheel.hub);
    dealerSays('shuffling', null, true);
    wheel.spin(n, MS, {
      alive: () => run === S.run,
      progress: k => { bar.style.transform = `scaleX(${k})`; },
      done: () => {
        const r = RL.info(n);
        b.classList.add('done');
        out.textContent = `${r.name}. ${r.tags.join(', ')}`;
        ride(wheel.tile, 'jump');
        dealerSays('result', r, true);
        S.hist.rl.unshift(n); if (S.hist.rl.length > 60) S.hist.rl.length = 60;
        S.busy = false; btn.disabled = false;
        save(); paintStats(true);
        if (navigator.vibrate) navigator.vibrate(18);
      },
    });
  }
  function pick() {
    if (S.busy) return;
    if (S.mode === 'rl') return spinRL();
    const g = S.mode, G = GAMES[g], b = $('#board-' + g), tiles = $$('.opt', b), btn = $('#pick'), out = $('#out'), bar = $('#bar');
    const result = fair(G.opts.length), N = G.steps, L = G.ring.length, endPos = G.ring.indexOf(result);
    const at = s => G.ring[(((endPos - N + s) % L) + L) % L];
    const run = ++S.run, t0 = performance.now(), reduce = calm();
    let last = -1;
    S.busy = true; btn.disabled = true; $('#clear').disabled = true;
    b.classList.add('live'); b.classList.remove('done');
    tiles.forEach(t => t.classList.remove('hot', 'win'));
    out.textContent = 'Picking…';
    ride($('#fly'));
    dealerSays('shuffling', null, true);
    const frame = now => {
      if (run !== S.run) return; // switched game mid-pick
      const k = Math.min(1, (now - t0) / MS);
      bar.style.transform = `scaleX(${k})`;
      if (!reduce) {
        const s = Math.min(N, Math.floor((1 - Math.pow(1 - k, 2.6)) * N)); // fast at first, slowing to a stop
        if (s !== last) { last = s; const on = at(s); tiles.forEach((t, j) => t.classList.toggle('hot', j === on)); }
      }
      if (k < 1) { requestAnimationFrame(frame); return; }
      tiles.forEach((t, j) => { t.classList.toggle('hot', j === result); t.classList.toggle('win', j === result); });
      b.classList.add('done');
      out.textContent = G.opts[result].name;
      ride(tiles[result], 'jump');
      dealerSays('result', G.opts[result], true);
      S.hist[g].unshift(G.opts[result].k); if (S.hist[g].length > 60) S.hist[g].length = 60;
      S.busy = false; btn.disabled = false; // before paintStats, so Clear turns back on
      save(); paintStats(true);
      if (navigator.vibrate) navigator.vibrate(18);
    };
    requestAnimationFrame(frame);
  }
  function stop() { S.run++; S.busy = false; $('#pick').disabled = false; $('#dealer').disabled = false; $('#clear').disabled = !S.hist[S.mode].length; }

  /* ---------- session stats ---------- */
  function paintStatsRL(bump) {
    const hs = S.hist.rl, info = RL.info;
    let streak = 0; while (streak < hs.length && RL.tone(hs[streak]) === RL.tone(hs[0])) streak++;
    const freq = new Map(); hs.forEach(n => freq.set(n, (freq.get(n) || 0) + 1));
    const top = Math.max(0, ...freq.values()), hot = [...freq].filter(([, c]) => c === top);
    const cell = (label, value) => { const d = el('div'); d.append(el('small', null, label), el('b', null, value)); return d; };
    $('#stats').replaceChildren(
      cell('Spins', String(hs.length)),
      cell('Streak', hs.length ? `${streak} ${RL.TONES[RL.tone(hs[0])].name}` : '—'),
      cell('Hot number', top < 2 ? '—' : hot.length > 1 ? 'Tie' : String(hot[0][0])),
      cell('Last', hs.length ? info(hs[0]).name : '—'));
    const groups = [
      ['Red', n => RL.tone(n) === 'red', 'c-rred s4'], ['Black', n => RL.tone(n) === 'black', 'c-rblack s4'], ['Zero', n => n === 0, 'c-rgreen s4'],
      ['Odd', n => n > 0 && n % 2 === 1, 'c-n s3'], ['Even', n => n > 0 && n % 2 === 0, 'c-n s3'], ['1–18', n => n >= 1 && n <= 18, 'c-n s3'], ['19–36', n => n >= 19, 'c-n s3'],
    ];
    const counts = groups.map(([, f]) => hs.filter(f).length), lead = Math.max(0, ...counts.slice(0, 3));
    $('#counts').replaceChildren(...groups.map(([name, , cls], i) => {
      const d = el('div', `count ${cls}` + (i < 3 && lead && counts[i] === lead ? ' lead-c' : ''));
      d.append(el('i'), el('small', null, name), el('b', null, String(counts[i])));
      return d;
    }));
    $('#hist').replaceChildren(...(hs.length
      ? hs.map((n, i) => { const m = el('span', `m c-r${RL.tone(n)}` + (i ? '' : ' last'), String(n)); m.title = info(n).name; return m; })
      : [el('em', null, 'Your spins show here, newest first.')]));
    $('#clear').disabled = !hs.length || S.busy;
    if (bump && !calm() && hs.length) {
      $$('#stats b').forEach(b => replay(b, 'bump'));
      groups.forEach(([, f], i) => { if (f(hs[0])) replay($$('#counts b')[i], 'bump'); });
    }
  }
  function paintStats(bump) {
    if (S.mode === 'rl') return paintStatsRL(bump);
    const g = S.mode, G = GAMES[g], hs = S.hist[g];
    let streak = 0; while (streak < hs.length && hs[streak] === hs[0]) streak++;
    const counts = G.opts.map(o => hs.filter(x => x === o.k).length);
    const top = Math.max(0, ...counts), leaders = G.opts.filter((o, i) => counts[i] === top);
    const cell = (label, value) => { const d = el('div'); d.append(el('small', null, label), el('b', null, value)); return d; };
    $('#stats').replaceChildren(
      cell('Picks', String(hs.length)),
      cell('Streak', hs.length ? `${streak} ${byK(g, hs[0]).name}` : '—'),
      cell('Most', !top ? '—' : leaders.length > 1 ? 'Tie' : leaders[0].name),
      cell('Last', hs.length ? byK(g, hs[0]).name : '—'));
    $('#counts').replaceChildren(...G.opts.map((o, i) => {
      const d = el('div', `count c-${o.k}` + (top && counts[i] === top ? ' lead-c' : ''));
      d.append(el('i'), el('small', null, o.name), el('b', null, String(counts[i])));
      return d;
    }));
    $('#hist').replaceChildren(...(hs.length
      ? hs.map((k, i) => { const m = el('span', `m c-${k}` + (i ? '' : ' last'), k); m.title = byK(g, k).name; return m; })
      : [el('em', null, 'Your picks show here, newest first.')]));
    $('#clear').disabled = !hs.length || S.busy;
    if (bump && !calm()) {
      $$('#stats b').forEach(b => replay(b, 'bump'));
      const k = hs[0], i = G.opts.findIndex(o => o.k === k);
      if (i >= 0) replay($$('#counts b')[i], 'bump');
    }
  }

  /* ---------- game switch ---------- */
  function setMode(g, first) {
    if (!GAMES[g]) g = 'dt';
    if (!first && g === S.mode) return;
    stop();
    S.mode = g;
    const G = GAMES[g], main = $('#main');
    main.dataset.mode = g;
    $$('#mode button').forEach(b => { const on = b.dataset.m === g; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $('#title').textContent = G.title; $('#sub').textContent = G.sub; $('#note').textContent = G.note;
    $('#pickLabel').textContent = G.button || 'Pick';
    document.title = `${G.title} · Picker`;
    if (!first) {
      history.replaceState(null, '', '#' + G.hash);
      if (!calm()) { replay($('#head'), 'swap'); replay($('#stage'), 'swap'); replay($('#board-' + g), 'intro'); }
    }
    showLast(g);
    paintStats(false);
  }

  /* ---------- theme ---------- */
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="8" y="8" width="8" height="8" rx="1"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>';
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  function paintTheme(anim) {
    const b = $('#theme'); b.innerHTML = isDark() ? SUN : MOON;
    if (anim) replay(b, 'spin');
  }
  function toggleTheme() {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch {}
      paintTheme(!window.FX);
    };
    if (window.FX) { FX.swap($('#theme'), apply); return; }
    if (!calm()) { root.classList.add('theming'); clearTimeout(toggleTheme.t); toggleTheme.t = setTimeout(() => root.classList.remove('theming'), 320); }
    apply();
  }

  /* ---------- boot ---------- */
  try { const t = localStorage.getItem('theme'); if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t; } catch {}
  buildBoards();
  buildRoulette();
  initDealer();
  const fromHash = Object.keys(GAMES).find(g => GAMES[g].hash === location.hash.slice(1));
  setMode(fromHash || 'dt', true);
  paintTheme(false);

  $('#pick').addEventListener('click', pick);
  $('#clear').addEventListener('click', () => {
    if (S.busy) return;
    S.hist[S.mode] = []; save(); showLast(S.mode); paintStats(false);
  });
  $$('#mode button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.m)));
  $('#mode').addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const g = ORDER[(ORDER.indexOf(S.mode) + (e.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length]; setMode(g); $('#tab-' + g).focus();
  });
  $('#theme').addEventListener('click', toggleTheme);
  addEventListener('hashchange', () => { const g = Object.keys(GAMES).find(k => GAMES[k].hash === location.hash.slice(1)); if (g) setMode(g); });
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target, onControl = t && t.closest && t.closest('button, a, input');
    if (e.key === ' ' || (e.key === 'Enter' && !onControl)) {
      if (onControl && t.id !== 'pick' && e.key === ' ') return; // let Space press other focused buttons
      e.preventDefault(); pick();
    }
  });
  addEventListener('scroll', () => $('#top').classList.toggle('scrolled', scrollY > 4), { passive: true });
})();
