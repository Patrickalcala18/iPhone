/* =====================================================================
   Shared motion layer, loaded by every page (plain script, runs in <head>).
   - Sets the day / night theme before first paint and keeps the browser bar colour in step.
   - FX.swap(button, apply): switches theme behind a rotating hexagonal shutter that opens
     from the button, then sends a ripple through the background.
   - A living background: a dot field that breathes in slow waves, swells around the pointer,
     ripples where you tap, and drifts as you scroll. Pauses in hidden tabs; still when
     Reduce Motion is on.
   - Cards and buttons catch a soft light that follows the pointer.
   ===================================================================== */
(() => {
  const root = document.documentElement;
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const BAR = { light: '#F1EDE6', dark: '#16100E' };
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch {}
  root.dataset.theme = saved === 'dark' || saved === 'light' ? saved : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

  function paintBar() {
    const t = root.dataset.theme === 'dark' ? 'dark' : 'light';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = BAR[t]; m.removeAttribute('media'); });
  }

  /* ---------- the shutter ---------- */
  const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function shutterFrames(x, y, R) {
    const frames = [], N = 18;
    for (let i = 0; i <= N; i++) {
      const k = ease(i / N), r = Math.max(.5, R * 1.2 * k), turn = (Math.PI / 2) * k;
      const pts = [];
      for (let s = 0; s < 6; s++) {
        const a = turn + (s * Math.PI) / 3;
        pts.push(`${(x + r * Math.cos(a)).toFixed(1)}px ${(y + r * Math.sin(a)).toFixed(1)}px`);
      }
      frames.push({ clipPath: `polygon(${pts.join(',')})`, offset: i / N });
    }
    return frames;
  }
  let busy = false;
  function swap(origin, apply) {
    const done = () => { paintBar(); };
    if (RM.matches || busy) { apply(); done(); return; }
    const r = origin && origin.getBoundingClientRect ? origin.getBoundingClientRect() : null;
    const x = r && r.width ? r.left + r.width / 2 : innerWidth / 2;
    const y = r && r.height ? r.top + r.height / 2 : 0;
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const frames = shutterFrames(x, y, R);
    const opts = { duration: 1000, easing: 'linear' };
    busy = true;
    const finish = () => { busy = false; field.ripple(x, y, true); };
    if (origin && origin.classList) { origin.classList.remove('fx-spin'); void origin.offsetWidth; origin.classList.add('fx-spin'); }
    if (document.startViewTransition) {
      let vt;
      try { vt = document.startViewTransition(() => { apply(); done(); }); } catch { apply(); done(); busy = false; return; }
      vt.ready.then(() => {
        root.animate(frames, { ...opts, pseudoElement: '::view-transition-new(root)' });
        root.animate([{ filter: 'none' }, { filter: 'brightness(.82) saturate(.8)' }], { ...opts, pseudoElement: '::view-transition-old(root)' });
      }).catch(() => {});
      vt.finished.then(finish, finish);
    } else {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      const iris = document.createElement('div');
      iris.className = 'fx-iris'; iris.style.background = BAR[next];
      document.body.appendChild(iris);
      iris.animate(frames, opts).finished.then(() => {
        apply(); done();
        iris.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260 }).finished.then(() => iris.remove());
        finish();
      });
    }
  }

  /* ---------- theme helpers for pages that have no switch of their own ---------- */
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/></svg>';
  const painters = [];
  function setTheme(t) { root.dataset.theme = t; try { localStorage.setItem('theme', t); } catch {} painters.forEach((f) => f()); }
  function mountSwitch() {
    document.querySelectorAll('.view.center > .panel').forEach((p) => {
      if (!p.querySelector(':scope > .fx-corner')) { const d = document.createElement('div'); d.className = 'fx-corner'; d.setAttribute('data-fx-theme-slot', ''); p.appendChild(d); }
    });
    const slots = document.querySelectorAll('[data-fx-theme-slot]');
    slots.forEach((slot) => {
      if (slot.querySelector('.fx-theme-btn')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'fx-theme-btn'; b.setAttribute('data-fx-theme', '');
      b.setAttribute('aria-label', 'Switch day or night mode'); b.title = 'Day / night';
      const paint = () => { b.innerHTML = root.dataset.theme === 'dark' ? SUN : MOON; };
      paint(); painters.push(paint);
      b.addEventListener('click', () => swap(b, () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark')));
      slot.insertBefore(b, slot.firstChild);
    });
  }

  /* ---------- the living background ---------- */
  const field = (() => {
    let cv, cx, W = 0, H = 0, dpr = 1, gap = 26, raf = 0, t0 = 0;
    const px = { x: -9999, y: -9999, on: false };
    const waves = [];
    let col = { dot: [58, 45, 40], hot: [164, 131, 116], night: false };
    function readColors() {
      const cs = getComputedStyle(root);
      const p = (v, d) => { const s = cs.getPropertyValue(v).trim(); return s ? s.split(',').map(Number) : d; };
      col = { dot: p('--fx-dot', [58, 45, 40]), hot: p('--fx-dot-hot', [164, 131, 116]), night: root.dataset.theme === 'dark' };
    }
    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = innerWidth; H = innerHeight; gap = W < 700 ? 22 : 28;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function ripple(x, y, big) {
      if (!cv) return;
      waves.push({ x, y, t: performance.now(), big: !!big });
      if (waves.length > 6) waves.shift();
      kick();
    }
    let nextPing = 0;
    function draw(now) {
      raf = 0;
      if (document.hidden) return;
      if (!t0) t0 = now;
      const t = (now - t0) / 1000;
      if (!RM.matches && now > nextPing) { // a quiet sonar ping somewhere on screen every few seconds
        nextPing = now + 4200 + Math.random() * 2600;
        if (t > 1) waves.push({ x: Math.random() * W, y: Math.random() * H, t: now, big: false, soft: true });
      }
      cx.clearRect(0, 0, W, H);
      const off = (window.scrollY * 0.18) % gap;
      const base = col.night ? .07 : .09, lift = col.night ? .22 : .26;
      const live = waves.filter((w) => now - w.t < (w.big ? 2600 : 2000));
      waves.length = 0; waves.push(...live);
      const [dr, dg, db] = col.dot, [hr, hg, hb] = col.hot;
      for (let y = -off; y < H + gap; y += gap) {
        for (let x = (Math.round((y + off) / gap) % 2) * (gap / 2) - gap / 2; x < W + gap; x += gap) {
          // a slow diagonal swell that keeps travelling across the screen
          let a = base + lift * Math.pow(Math.max(0, Math.sin(x * 0.006 + y * 0.004 - t * 0.7)), 6);
          let s = 1.4, heat = 0;
          if (px.on) {
            const d = Math.hypot(x - px.x, y - px.y);
            if (d < 170) { const k = 1 - d / 170; heat = Math.max(heat, k * k); s += 2.2 * k * k; }
          }
          for (const w of waves) {
            const age = (now - w.t) / 1000, R = age * (w.big ? 900 : 520), band = w.big ? 90 : 60;
            const d = Math.abs(Math.hypot(x - w.x, y - w.y) - R);
            if (d < band) { const k = (1 - d / band) * (1 - age / (w.big ? 2.6 : 2)) * (w.soft ? .55 : 1); heat = Math.max(heat, k); s += 1.6 * k; }
          }
          a += heat * (col.night ? .55 : .5);
          if (heat > .05) cx.fillStyle = `rgba(${Math.round(dr + (hr - dr) * heat)},${Math.round(dg + (hg - dg) * heat)},${Math.round(db + (hb - db) * heat)},${a.toFixed(3)})`;
          else cx.fillStyle = `rgba(${dr},${dg},${db},${a.toFixed(3)})`;
          cx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
      if (!RM.matches) kick();
    }
    function kick() { if (!raf && cv && !document.hidden) raf = requestAnimationFrame(draw); }
    function mount() {
      const aura = document.createElement('div');
      aura.className = 'fx-aura'; aura.setAttribute('aria-hidden', 'true'); aura.innerHTML = '<i></i><i></i><i></i>';
      cv = document.createElement('canvas'); cv.className = 'fx-field'; cv.setAttribute('aria-hidden', 'true');
      document.body.prepend(cv); document.body.prepend(aura);
      cx = cv.getContext('2d');
      readColors(); size(); kick();
      addEventListener('resize', () => { size(); kick(); }, { passive: true });
      addEventListener('scroll', kick, { passive: true });
      document.addEventListener('visibilitychange', kick);
      new MutationObserver(() => { readColors(); kick(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
      addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { px.x = e.clientX; px.y = e.clientY; px.on = true; kick(); } }, { passive: true });
      document.addEventListener('pointerleave', () => { px.on = false; kick(); });
      addEventListener('pointerdown', (e) => ripple(e.clientX, e.clientY, false), { passive: true });
    }
    return { mount, ripple, kick };
  })();

  /* ---------- pointer light on cards and buttons ---------- */
  const LIT = '.tile, .vault, .xp-panel, .qrcard, .line, .lnk, .btn, .ib, .search, .panel, .panel2, .card, .item, .row, .stat, .sheet, .fx-lit-me';
  function mountLight() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let cur = null, ev = null, queued = false;
    const paint = () => {
      queued = false;
      const el = ev.target instanceof Element ? ev.target.closest(LIT) : null;
      if (cur && cur !== el) cur.classList.remove('fx-lit');
      cur = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${ev.clientX - r.left}px`); el.style.setProperty('--my', `${ev.clientY - r.top}px`);
      el.classList.add('fx-lit');
    };
    addEventListener('pointermove', (e) => { ev = e; if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  }

  /* ---------- beams around chosen panels ---------- */
  function mountBeams() {
    document.querySelectorAll('.fx-beam, .view.center > .panel').forEach((el) => {
      if (!el.querySelector(':scope > .fx-beam-ring')) { const i = document.createElement('i'); i.className = 'fx-beam-ring'; i.setAttribute('aria-hidden', 'true'); el.appendChild(i); }
    });
  }

  function boot() {
    paintBar(); field.mount(); mountLight(); mountSwitch(); mountBeams();
    new MutationObserver(() => { mountSwitch(); mountBeams(); }).observe(document.body, { childList: true, subtree: true });
  }
  window.FX = { swap, ripple: (x, y, big) => field.ripple(x, y, big) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
