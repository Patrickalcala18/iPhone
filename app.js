/*
 * Workspace: a private, end-to-end encrypted app for an independent contractor.
 * Invoices, clients, income, expenses, bills and a vault for IDs, synced between devices.
 *
 * Security model
 * - The passphrase never leaves the device. PBKDF2-SHA256 (600,000 rounds) + HKDF derive
 *   (1) a key that unwraps a random AES-256-GCM data key and (2) a sync token.
 * - Everything (the document and every photo) is encrypted with the data key before it is
 *   stored in IndexedDB or sent to /api/sync. The server only ever holds ciphertext and the
 *   SHA-256 of the sync token.
 * - No personal data is in this file or anywhere in the site's source.
 */
'use strict';
(() => {
  /* ======================= helpers ======================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : String(kid));
    }
    return el;
  }

  const ICONS = {
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    shuffle: '<path d="M16 4h4v4M4 18.5h3.2a4 4 0 0 0 3.3-1.7l3-4.6a4 4 0 0 1 3.3-1.7H20M20 4l-4.5 4.5M16 20h4v-4M4 5.5h3.2a4 4 0 0 1 3.1 1.5M20 20l-3.2-3.2"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.1 3.9M6.4 6.9A15.7 15.7 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9.3 9.3 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M14.5 10h4M14.5 13.5h3"/>',
    passport: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><circle cx="12" cy="10" r="3"/><path d="M9.5 16.5h5"/>',
    car: '<path d="M5 16.5V12l2-5h10l2 5v4.5M3.5 12h17"/><rect x="3.5" y="12" width="17" height="5" rx="1.5"/><path d="M6 17v2M18 17v2"/>',
    health: '<path d="M12 20s-7.5-4.4-7.5-10A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7.5 3c0 5.6-7.5 10-7.5 10Z"/><path d="M9.5 12h5M12 9.5v5"/>',
    family: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.6-3 2.8-5 5.5-5s4.9 2 5.5 5"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.8 14.6c2.3.1 4.1 1.8 4.7 4.4"/>',
    child: '<circle cx="12" cy="7" r="3"/><path d="M8 21v-6.5a4 4 0 0 1 8 0V21M8 17h8"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-6 7-6s6.2 2.4 7 6"/>',
    home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    note: '<path d="M14 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5V9L14 3.5Z"/><path d="M14 3.5V9h5.5M8.5 13h7M8.5 16.5h5"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-4.5-4.5L6 19.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 6l2.5 2.5M14 8l2 2"/>',
    alert: '<path d="M12 4 2.8 19.5h18.4L12 4Z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    shield: '<path d="M12 3.5 5 6v5.5c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-2.5Z"/><path d="m9 12 2 2 4-4"/>',
    invoice: '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17Z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16.5" height="11.5" rx="2.5"/><path d="M16 13.75h.5"/>',
    bill: '<rect x="4" y="4.5" width="16" height="16" rx="2.5"/><path d="M4 9.5h16M8.5 3v3M15.5 3v3"/><path d="m9 14.5 2 2 4-4"/>',
    more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 8.6a4 4 0 0 1-.5 9.9H7Z"/>',
    in: '<path d="M17 7 7 17M7 9v8h8"/>',
    out: '<path d="M7 17 17 7M9 7h8v8"/>',
    send: '<path d="M20.5 3.5 10 14M20.5 3.5l-6.5 17-4-6.5-6.5-4 17-6.5Z"/>',
    printer: '<path d="M7 8V3.5h10V8"/><rect x="3.5" y="8" width="17" height="8.5" rx="2"/><path d="M7 14h10v6.5H7z"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
    briefcase: '<rect x="3.5" y="7" width="17" height="12.5" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    bank: '<path d="M3.5 9.5 12 4l8.5 5.5M5 10v7M9.5 10v7M14.5 10v7M19 10v7M3.5 20h17"/>',
  };
  function icon(name, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.6');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.setAttribute('data-i', name);
    s.innerHTML = ICONS[name] || ICONS.note; // constant strings only
    return s;
  }
  $$('[data-icon]').forEach(el => el.prepend(icon(el.dataset.icon)));
  const MOD = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl ';
  { const km = $('#k-mod'); if (km) km.textContent = MOD.trim(); }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.remove('show'); void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }
  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  function busy(btn, on, label) {
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
    btn.classList.toggle('loading', !!on);
  }

  /* ======================= motion ======================= */
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => RM.matches;
  const MO = { view: null, sig: null, month: null, ind: {}, nums: {}, marks: [], segFrom: {}, ckT: 0 };
  const easeOut = t => 1 - Math.pow(1 - t, 4);
  // stagger: each element gets an index that CSS turns into a delay
  const seq = (els, max = 16) => els.forEach((el, i) => el.style.setProperty('--i', Math.min(i, max)));
  function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  // a marker that glides from where the last one sat to the active item (side nav, tab bar, filters)
  function glide(container, on, key, cls, shape) {
    if (!container || !on) return;
    const mk = h('i', { class: 'glide ' + cls, 'aria-hidden': 'true' });
    container.prepend(mk);
    const box = () => { const r = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }; return shape ? shape(r) : r; };
    const put = (r, still) => {
      mk.classList.toggle('still', !!still);
      mk.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`;
      mk.style.width = r.w + 'px'; mk.style.height = r.h + 'px';
      if (still) void mk.offsetWidth;
    };
    const mark = { mk, box, put, key };
    MO.marks = MO.marks.filter(m => m.mk.isConnected);
    MO.marks.push(mark);
    const r = box();
    if (!r.w) return;
    const prev = MO.ind[key];
    if (prev && !calm() && (prev.x !== r.x || prev.y !== r.y || prev.w !== r.w)) { put(prev, true); put(r, false); }
    else put(r, true);
    MO.ind[key] = r;
  }
  let rzT;
  addEventListener('resize', () => {
    clearTimeout(rzT);
    rzT = setTimeout(() => {
      MO.marks = MO.marks.filter(m => m.mk.isConnected);
      MO.marks.forEach(m => { const r = m.box(); if (r.w) { m.put(r, true); MO.ind[m.key] = r; } });
    }, 80);
  });
  // numbers roll to their new value
  function countUp(root, fromZero) {
    $$('.kpi b, .pk-stats b', root).forEach(b => {
      const lab = b.parentElement && b.parentElement.querySelector('small');
      const key = S.view + ':' + (lab ? lab.textContent : '');
      const m = /^([^\d]*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(b.textContent);
      if (!m) { delete MO.nums[key]; return; }
      const to = parseFloat(m[2].replace(/,/g, ''));
      const dec = (m[2].split('.')[1] || '').length;
      const from = fromZero ? 0 : MO.nums[key];
      MO.nums[key] = to;
      if (calm() || from == null || from === to) return;
      if (!fromZero) replay(b, 'bump');
      const commas = m[2].includes(',') || to >= 1000;
      const fmt = v => m[1] + (commas ? v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec)) + m[3];
      const final = b.textContent, t0 = performance.now();
      const dur = 360 + Math.min(300, Math.log10(Math.abs(to - from) + 1) * 50);
      const step = now => {
        if (!b.isConnected) return;
        const k = Math.min(1, (now - t0) / dur);
        b.textContent = k < 1 ? fmt(from + (to - from) * easeOut(k)) : final;
        if (k < 1) requestAnimationFrame(step);
      };
      b.textContent = fmt(from);
      requestAnimationFrame(step);
    });
  }
  // page enter, month slide and filter swap
  function pageMotion(v, entering) {
    const pg = $('#page');
    const sig = [S.invFilter, S.moneyType, S.vaultCat].join('|');
    const monthMove = !entering && v === 'money' && MO.month && MO.month !== S.month ? (S.month > MO.month ? 1 : -1) : 0;
    const swap = !entering && !monthMove && MO.sig !== null && MO.sig !== sig;
    MO.view = v; MO.sig = sig; MO.month = S.month;
    pg.classList.remove('pg-in', 'pg-l', 'pg-r', 'pg-swap');
    if (!calm()) {
      if (entering) {
        seq($$(':scope > *, .rows > *, .menu > .mi, .kpis > .kpi, .bargrp, .brk-row, .quickgrid > *, .tpls > *, .grid > .item', pg), 18);
        void pg.offsetWidth; pg.classList.add('pg-in');
        replay($('#t-title'), 't-swap');
      } else if (monthMove || swap) {
        seq($$('.rows > *, .kpis > .kpi, .panel2 .kpi, .grid > .item, .group', pg), 14);
        void pg.offsetWidth; pg.classList.add(monthMove > 0 ? 'pg-r' : monthMove < 0 ? 'pg-l' : 'pg-swap');
      }
    }
    countUp(pg, entering);
  }
  // header lifts off the page once it scrolls; the add button tucks away while scrolling down
  let lastY = 0;
  addEventListener('scroll', () => {
    const y = window.scrollY, top = $('.shell .top'), fab = $('#fab');
    if (top) top.classList.toggle('scrolled', y > 4);
    if (fab && Math.abs(y - lastY) > 6) { fab.classList.toggle('tuck', y > lastY && y > 160); lastY = y; }
    if (y < 8 && fab) fab.classList.remove('tuck');
  }, { passive: true });
  const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
  const round2 = n => Math.round((+n || 0) * 100) / 100;
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; };
  const clone = o => JSON.parse(JSON.stringify(o));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /* ---- dates (local, stored as YYYY-MM-DD) ---- */
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
  const daysFrom = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
  const monthOf = s => (s || '').slice(0, 7);
  const thisMonth = () => today().slice(0, 7);
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const daysInMonth = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
  const monthLabel = (m, short) => parseD(m + '-01').toLocaleDateString('en-US', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
  const fmtD = s => (isDate(s) ? parseD(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : s || '');
  const fmtDS = s => (isDate(s) ? parseD(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : s || '');
  function relDay(s) {
    const d = daysFrom(today(), s);
    if (d === 0) return 'today';
    if (d === 1) return 'tomorrow';
    if (d === -1) return 'yesterday';
    return d > 0 ? `in ${d} days` : `${-d} days ago`;
  }

  /* ---- money ---- */
  const CURRENCIES = ['PHP', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SGD'];
  const nfs = {};
  function money(n, cur = 'PHP') {
    const c = CURRENCIES.includes(cur) ? cur : 'PHP';
    nfs[c] = nfs[c] || new Intl.NumberFormat(c === 'PHP' ? 'en-PH' : 'en-US', { style: 'currency', currency: c });
    return nfs[c].format(round2(n));
  }
  const phpOf = t => (t.currency === 'PHP' ? num(t.amount) : num(t.php));
  function byCurrency(list, amt) {
    const m = {};
    list.forEach(x => { m[x.currency] = (m[x.currency] || 0) + amt(x); });
    const parts = Object.entries(m).filter(([, v]) => v).map(([c, v]) => money(v, c));
    return parts.length ? parts.join(' + ') : money(0, 'PHP');
  }

  /* ======================= crypto ======================= */
  function b64(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  const uid = () => b64url(rand(9));
  const ITER = 600000;
  const AAD_WRAP = enc.encode('hq/v1/wrap');
  const AAD_DOC = enc.encode('hq/v1/doc');
  const aadAtt = id => enc.encode('hq/v1/att/' + id);
  const err = code => Object.assign(new Error(code), { code });

  async function deriveKeys(pass, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256);
    const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey', 'deriveBits']);
    const zero = new Uint8Array(32);
    const kek = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: zero, info: enc.encode('hq/kek') }, hk,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const token = b64url(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: zero, info: enc.encode('hq/auth') }, hk, 256));
    return { kek, token };
  }
  const importDK = raw => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  async function seal(key, bytes, aad) {
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes);
    return { iv: b64(iv), data: b64(ct) };
  }
  async function unseal(key, box, aad) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: aad }, key, unb64(box.data)));
  }
  async function unwrap(kek, wrap) {
    try { return await unseal(kek, wrap, AAD_WRAP); } catch { throw err('wrong'); }
  }
  const sealDoc = doc => seal(S.dk, enc.encode(JSON.stringify(doc)), AAD_DOC);
  const openDoc = async box => JSON.parse(dec.decode(await unseal(S.dk, box, AAD_DOC)));

  /* ======================= local storage ======================= */
  const DBNAME = 'workspace';
  const idb = (() => {
    let dbp;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DBNAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('kv', mode);
        const req = fn(t.objectStore('kv'));
        t.oncomplete = () => res(req && req.result);
        t.onerror = t.onabort = () => rej(t.error);
      });
    };
    return {
      get: k => tx('readonly', s => s.get(k)),
      set: (k, v) => tx('readwrite', s => s.put(v, k)),
      del: k => tx('readwrite', s => s.delete(k)),
      clear: () => tx('readwrite', s => s.clear()),
    };
  })();

  /* ======================= server ======================= */
  async function api(op, payload = {}, auth = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth && S.token) headers.Authorization = 'Bearer ' + S.token;
    let r;
    try { r = await fetch('/api/sync', { method: 'POST', headers, body: JSON.stringify({ op, ...payload }), cache: 'no-store', credentials: 'same-origin' }); }
    catch { throw Object.assign(err('offline'), { status: 0 }); }
    let j = {};
    try { j = await r.json(); } catch { /* not JSON (no server) */ }
    if (!r.ok) throw Object.assign(err(j.error || 'http'), { status: r.status, body: j });
    return j;
  }
  async function serverMeta() {
    try { return await api('meta', {}, false); }
    catch (e) { return { configured: false, unreachable: e.status === 0, noService: e.status !== 0 }; }
  }

  /* ======================= state + model ======================= */
  const S = {
    meta: null, dk: null, token: null, doc: null, view: 'home', attCache: new Map(),
    month: thisMonth(), moneyType: 'all', invFilter: 'all', vaultCat: 'all', vaultQ: '', chartTable: false,
    sync: { s: 'off', at: 0, msg: '' }, fails: 0, waitUntil: 0, last: Date.now(), hiddenAt: 0, sheetTok: 0, gateMode: 'unlock',
  };
  const unlocked = () => !!(S.dk && S.doc);
  const COLS = ['clients', 'invoices', 'txns', 'bills', 'vault'];
  const PROFILE_DEF = { name: '', business: '', email: '', phone: '', address: '', tin: '', payTo: '', terms: 'Thank you for your business.', currency: 'USD', prefix: 'INV', dueDays: 5, dueBiz: true };
  const SETTINGS_DEF = { accounts: ['GCash', 'Maya', 'BPI', 'UnionBank', 'CIMB', 'Landbank', 'Wise', 'Cash'], taxRate: 8, taxExempt: false, autolock: 5 };
  const EXP_CATS = ['Food', 'Groceries', 'Transport', 'Bills & utilities', 'Internet & load', 'Rent', 'Health', 'Family', 'Education', 'Shopping', 'Subscriptions', 'Work tools', 'Fees & taxes', 'Travel', 'Entertainment', 'Other'];
  const INC_CATS = ['Client payment', 'Salary', 'Side project', 'Refund', 'Gift', 'Interest', 'Other'];

  function normalizeDoc(d) {
    const o = d && typeof d === 'object' ? d : {};
    o.v = 1;
    const rawP = o.profile && typeof o.profile === 'object' ? o.profile : {};
    if (!('dueBiz' in rawP)) { rawP.dueDays = 5; rawP.dueBiz = true; } // payment terms: 5 business days
    o.profile = { ...PROFILE_DEF, updated: 0, ...rawP };
    o.settings = { ...SETTINGS_DEF, updated: 0, ...(o.settings || {}) };
    if (!Array.isArray(o.settings.accounts)) o.settings.accounts = SETTINGS_DEF.accounts.slice();
    for (const c of COLS) o[c] = Array.isArray(o[c]) ? o[c].filter(x => x && typeof x.id === 'string') : [];
    return o;
  }
  const live = c => S.doc[c].filter(x => !x.deleted);
  const byId = (c, id) => S.doc[c].find(x => x.id === id && !x.deleted);
  function upsert(c, obj) {
    obj.updated = Date.now();
    const a = S.doc[c];
    const i = a.findIndex(x => x.id === obj.id);
    if (i >= 0) a[i] = obj; else a.push(obj);
    return obj;
  }
  function remove(c, id) {
    const a = S.doc[c];
    const i = a.findIndex(x => x.id === id);
    if (i >= 0) a[i] = { id, deleted: true, updated: Date.now() };
  }
  function mergeDocs(a, b) {
    const out = { v: 1 };
    for (const k of ['profile', 'settings']) out[k] = ((b[k] && b[k].updated) || 0) > ((a[k] && a[k].updated) || 0) ? b[k] : a[k];
    for (const c of COLS) {
      const m = new Map();
      for (const x of [...(a[c] || []), ...(b[c] || [])]) {
        const y = m.get(x.id);
        if (!y || (x.updated || 0) > (y.updated || 0)) m.set(x.id, x);
      }
      out[c] = [...m.values()].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    }
    return normalizeDoc(out);
  }
  const canon = d => JSON.stringify(mergeDocs(d, { profile: d.profile, settings: d.settings }));

  async function saveMeta() { await idb.set('meta', S.meta); }
  async function persistLocal() { await idb.set('doc', await sealDoc(S.doc)); }
  async function commit(msg) {
    try {
      await persistLocal();
      render();
      if (msg) toast(msg);
      scheduleSync();
      return true;
    } catch (e) {
      toast(e && e.name === 'QuotaExceededError' ? 'Storage is full. Remove some photos.' : 'Could not save. Try again.');
      return false;
    }
  }

  /* ---- attachments (photos), each encrypted separately ---- */
  async function queueAtt(kind, ids) {
    const p = (await idb.get('pending')) || { up: [], del: [] };
    for (const id of ids) {
      if (kind === 'up') { if (!p.up.includes(id)) p.up.push(id); }
      else { p.up = p.up.filter(x => x !== id); if (!p.del.includes(id)) p.del.push(id); }
    }
    await idb.set('pending', p);
  }
  async function putAtt(dataURL) {
    const id = uid();
    await idb.set('att:' + id, await seal(S.dk, enc.encode(dataURL), aadAtt(id)));
    S.attCache.set(id, dataURL);
    await queueAtt('up', [id]);
    return id;
  }
  async function getAtt(id) {
    if (S.attCache.has(id)) return S.attCache.get(id);
    let box = await idb.get('att:' + id);
    if (!box) { box = (await api('att-get', { id })).box; await idb.set('att:' + id, box); }
    const url = dec.decode(await unseal(S.dk, box, aadAtt(id)));
    S.attCache.set(id, url);
    return url;
  }
  async function dropAtts(ids) {
    ids = ids.filter(Boolean);
    if (!ids.length) return;
    for (const id of ids) { await idb.del('att:' + id); S.attCache.delete(id); }
    await queueAtt('del', ids);
  }
  function attImg(id) {
    const img = h('img', { alt: '' });
    getAtt(id).then(u => { img.src = u; }).catch(() => { img.replaceWith(h('span', { class: 'muted', text: 'Not available offline' })); });
    return img;
  }
  async function shrinkImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * sc));
      c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82); // re-encoding drops location and other metadata
    } finally { URL.revokeObjectURL(url); }
  }
  function pickFiles(accept, multiple) {
    return new Promise(res => {
      // a brand-new input each time, so choosing the same file twice still fires "change"
      const inp = h('input', { id: 'file-in', type: 'file', hidden: true });
      $('#file-in').replaceWith(inp);
      inp.accept = accept;
      inp.multiple = !!multiple;
      inp.addEventListener('change', () => res([...inp.files]), { once: true });
      inp.click();
    });
  }

  /* ======================= sync ======================= */
  let syncing = null, again = false, syncT;
  function scheduleSync(ms = 1200) { clearTimeout(syncT); syncT = setTimeout(sync, ms); }
  function setSync(s, msg) {
    S.sync = { s, msg: msg || '', at: s === 'ok' ? Date.now() : S.sync.at };
    const pill = $('#sync-pill');
    pill.dataset.s = s;
    const label = { ok: 'Synced', syncing: 'Syncing', offline: 'Offline', off: 'Not synced', error: 'Sync error' }[s];
    $('span', pill).textContent = label;
    pill.title = msg || label;
    const st = $('#sync-status');
    if (st) st.textContent = syncText();
  }
  function syncText() {
    const s = S.sync;
    if (s.s === 'ok') return `Synced ${new Date(s.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
    if (s.s === 'syncing') return 'Syncing…';
    if (s.s === 'offline') return 'Offline. Changes are saved here and sync when you are back online.';
    if (s.s === 'off') return {
      service: 'The sync service isn’t on this site yet. Everything is saved on this device.',
      storage: 'The sync database didn’t respond. Everything is saved on this device; it will retry.',
      db: 'No sync database is connected to this site yet. Everything is saved on this device.',
    }[S.syncWhy] || 'Not synced yet. Everything is saved on this device.';
    return s.msg || 'Sync error. Will retry.';
  }
  async function sync() {
    if (!unlocked()) return;
    if (syncing) { again = true; return syncing; }
    syncing = (async () => {
      setSync('syncing');
      try {
        const m = await serverMeta();
        if (!m.configured) {
          S.syncWhy = m.unreachable ? '' : m.noService ? 'service' : m.storageError ? 'storage' : 'db';
          setSync(m.unreachable ? 'offline' : 'off');
          return;
        }
        if (!S.meta.remote.init) {
          if (m.exists) { setSync('error', 'Another workspace already exists on the server. Sign in to it on this device to use it.'); return; }
          const r = await api('init', { token: S.token, salt: S.meta.salt, iter: S.meta.iter, wrap: S.meta.wrap, doc: await sealDoc(S.doc) }, false);
          S.meta.remote = { init: true, version: r.version };
          await saveMeta();
        } else {
          for (let i = 0; i < 4; i++) {
            const p = await api('pull');
            const remote = normalizeDoc(p.doc ? await openDoc(p.doc) : {});
            const merged = mergeDocs(S.doc, remote);
            const mc = JSON.stringify(merged);
            if (mc !== canon(S.doc)) { S.doc = merged; await persistLocal(); render(); }
            if (mc === canon(remote)) { S.meta.remote.version = p.version; break; }
            try {
              const r = await api('push', { base: p.version, doc: await sealDoc(merged) });
              S.meta.remote.version = r.version;
              break;
            } catch (e) { if (e.status !== 409) throw e; }
          }
          await saveMeta();
        }
        const pend = (await idb.get('pending')) || { up: [], del: [] };
        for (const id of pend.up.slice()) {
          const box = await idb.get('att:' + id);
          if (box) await api('att-put', { id, box });
          pend.up = pend.up.filter(x => x !== id);
          await idb.set('pending', pend);
        }
        if (pend.del.length) { await api('att-del', { ids: pend.del.slice(0, 200) }); pend.del = pend.del.slice(200); await idb.set('pending', pend); }
        setSync('ok');
      } catch (e) {
        if (e.status === 401) lock('Your passphrase was changed on another device. Unlock with the new passphrase.');
        else if (e.status === 0) setSync('offline');
        else if (e.status === 429) setSync('error', 'Too many attempts. Try again in 15 minutes.');
        else setSync('error');
      } finally {
        syncing = null;
        if (again && unlocked()) { again = false; scheduleSync(300); }
      }
    })();
    return syncing;
  }
  /* ======================= gate (create / unlock / sign in) ======================= */
  const COMMON = /password|passphrase|qwerty|asdf|letmein|iloveyou|admin|welcome|123456|abc123|111111|workspace|patrick|alcala/i;
  function strength(p) {
    if (!p) return 0;
    let pool = 0;
    if (/[a-z]/.test(p)) pool += 26;
    if (/[A-Z]/.test(p)) pool += 26;
    if (/\d/.test(p)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(p)) pool += 33;
    let bits = Math.log2(pool) * p.length;
    bits *= Math.min(1, new Set(p.toLowerCase()).size / Math.max(6, p.length * 0.5));
    if (/(.)\1{2,}/.test(p)) bits -= 10;
    if (/(?:0123|1234|2345|3456|4567|5678|6789|abcd|bcde)/i.test(p)) bits -= 10;
    if (COMMON.test(p)) bits -= 25;
    return Math.max(0, Math.round(bits));
  }
  function paintMeter(p, bar) {
    const b = strength(p);
    const lvl = b < 40 ? 1 : b < 60 ? 2 : b < 80 ? 3 : 4;
    bar.style.width = p ? Math.min(100, Math.max(8, b)) + '%' : '0';
    bar.className = 'l' + lvl;
    return lvl;
  }
  function passProblem(p1, p2) {
    if (p1.length < 12) return 'Use at least 12 characters.';
    if (strength(p1) < 60) return 'Too easy to guess. Add more random words.';
    if (p1 !== p2) return "The two passphrases don't match.";
    return '';
  }
  function show(view) {
    $$('.view').forEach(v => { v.hidden = v.id !== 'v-' + view; });
    document.body.dataset.view = view;
  }
  function gate(mode, msg) {
    S.gateMode = mode;
    const create = mode === 'setup';
    $('#g-title').textContent = create ? 'Your workspace' : mode === 'signin' ? 'Sign in' : 'Workspace locked';
    $('#g-lead').textContent = create
      ? 'Invoices, income, expenses, bills and your private vault in one place. Everything is encrypted with a passphrase only you know, then synced between your phone and computer.'
      : mode === 'signin' ? 'Enter your passphrase to open your workspace on this device.' : 'Enter your passphrase to unlock.';
    $('#g-l1').textContent = create ? 'Create a passphrase' : 'Passphrase';
    $('#g-p1').setAttribute('autocomplete', create ? 'new-password' : 'current-password');
    $('#g-p1').value = ''; $('#g-p2').value = ''; $('#g-ack').checked = false;
    ['#g-meter', '#g-hint', '#g-p2w', '#g-ackw'].forEach(s => { $(s).hidden = !create; });
    $('#g-hint').textContent = 'Use 4 or more random words that mean nothing together.';
    paintMeter('', $('#g-bar'));
    $('#g-btn').textContent = create ? 'Create workspace' : mode === 'signin' ? 'Sign in' : 'Unlock';
    $('#g-err').textContent = msg || '';
    $('#g-links').replaceChildren(...(create
      ? [h('button', { class: 'link', type: 'button', 'data-act': 'restore-backup' }, 'Restore from a backup file')]
      : mode === 'unlock' ? [h('button', { class: 'link danger', type: 'button', 'data-act': 'forget-device' }, 'Remove from this device')] : []));
    show('gate');
  }
  $('#g-p1').addEventListener('input', e => {
    if (S.gateMode !== 'setup') return;
    const lvl = paintMeter(e.target.value, $('#g-bar'));
    $('#g-hint').textContent = !e.target.value ? 'Use 4 or more random words that mean nothing together.' : ['', 'Weak: easy to guess.', 'Fair: add another random word.', 'Good.', 'Strong.'][lvl];
  });
  $('#f-gate').addEventListener('submit', async e => {
    e.preventDefault();
    const errEl = $('#g-err'), btn = $('#g-btn'), p1 = $('#g-p1').value;
    if (S.gateMode === 'setup') {
      const problem = passProblem(p1, $('#g-p2').value) || (!$('#g-ack').checked ? 'Tick the box to confirm you understand there is no reset.' : '');
      if (problem) { errEl.textContent = problem; shake($('#v-gate .panel')); return; }
      busy(btn, true, 'Creating…');
      try { await createWorkspace(p1); toast('Workspace created'); }
      catch { errEl.textContent = 'Could not create the workspace in this browser.'; }
      finally { busy(btn, false); }
      return;
    }
    if (!p1) return;
    const wait = S.waitUntil - Date.now();
    if (wait > 0) { errEl.textContent = `Too many tries. Wait ${Math.ceil(wait / 1000)} s.`; return; }
    busy(btn, true, S.gateMode === 'signin' ? 'Signing in…' : 'Unlocking…');
    try {
      await unlockWith(p1);
      S.fails = 0;
    } catch (x) {
      if (x.code === 'wrong') {
        S.fails++;
        if (S.fails >= 3) S.waitUntil = Date.now() + Math.min(300, 5 * 2 ** (S.fails - 3)) * 1000;
        errEl.textContent = S.fails >= 3 ? `Wrong passphrase. Wait ${Math.ceil((S.waitUntil - Date.now()) / 1000)} s.` : 'Wrong passphrase.';
      } else if (x.code === 'offline') errEl.textContent = 'Can’t reach your workspace. Check your connection and try again.';
      else if (x.code === 'slow') errEl.textContent = 'Too many attempts. Try again in 15 minutes.';
      else errEl.textContent = 'Could not open the workspace.';
      shake($('#v-gate .panel'));
      $('#g-p1').select();
    } finally { busy(btn, false); }
  });

  async function createWorkspace(pass) {
    const salt = rand(16);
    const keys = await deriveKeys(pass, salt, ITER);
    const raw = rand(32);
    const wrap = await seal(keys.kek, raw, AAD_WRAP);
    S.dk = await importDK(raw);
    raw.fill(0);
    S.token = keys.token;
    S.meta = { v: 1, salt: b64(salt), iter: ITER, wrap, remote: { init: false, version: 0 } };
    S.doc = normalizeDoc({});
    await saveMeta();
    await persistLocal();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    enterApp();
  }
  async function unlockWith(pass) {
    if (S.meta) {
      const keys = await deriveKeys(pass, unb64(S.meta.salt), S.meta.iter);
      let raw = null;
      try { raw = await unwrap(keys.kek, S.meta.wrap); } catch { if (!S.meta.remote.init) throw err('wrong'); }
      if (raw) {
        S.dk = await importDK(raw);
        raw.fill(0);
        S.token = keys.token;
        const box = await idb.get('doc');
        try { S.doc = normalizeDoc(box ? await openDoc(box) : {}); }
        catch { S.dk = null; throw err('damaged'); }
        enterApp();
        return;
      }
    }
    await signInRemote(pass);
  }
  async function signInRemote(pass) {
    const m = await serverMeta();
    if (!m.configured) throw err(S.meta ? 'wrong' : 'offline');
    if (!m.exists) throw err('wrong');
    const keys = await deriveKeys(pass, unb64(m.salt), m.iter);
    S.token = keys.token;
    let p;
    try { p = await api('pull'); }
    catch (e) { S.token = null; throw err(e.status === 401 ? 'wrong' : e.status === 429 ? 'slow' : 'offline'); }
    let raw;
    try { raw = await unwrap(keys.kek, p.wrap); } catch (e) { S.token = null; throw e; }
    S.dk = await importDK(raw);
    raw.fill(0);
    let doc = normalizeDoc(p.doc ? await openDoc(p.doc) : {});
    const lbox = await idb.get('doc');
    if (lbox) { try { doc = mergeDocs(normalizeDoc(await openDoc(lbox)), doc); } catch { /* a different workspace was here */ } }
    S.doc = doc;
    S.meta = { v: 1, salt: m.salt, iter: m.iter, wrap: p.wrap, remote: { init: true, version: p.version } };
    await saveMeta();
    await persistLocal();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    enterApp();
  }
  function enterApp() {
    S.last = Date.now();
    const panel = $('#v-gate .panel');
    if (!$('#v-gate').hidden && panel && !calm()) {
      panel.classList.add('opening');
      setTimeout(() => { panel.classList.remove('opening'); if (unlocked()) { MO.view = null; show('app'); route(); } }, 170);
      sync();
      return;
    }
    MO.view = null;
    show('app');
    route();
    sync();
  }
  function lock(msg) {
    S.dk = null; S.doc = null; S.token = null;
    S.attCache.clear();
    closeSheet(true);
    closeViewer();
    hideTip();
    $('#page').replaceChildren();
    $('#side').replaceChildren();
    $('#tabbar').replaceChildren();
    $('#print-root').replaceChildren();
    clearTimeout(toastT);
    $('#toast').classList.remove('show');
    closeCmdk();
    PICK.hist = []; PICK.cg = []; PICK.rl = []; PICK.wheel = null; stopPick();
    setSync('off');
    gate(S.meta ? 'unlock' : 'setup', msg);
  }

  /* ======================= shell + router ======================= */
  const VIEWS = {
    home: { label: 'Home', icon: 'home', key: 'H' },
    invoices: { label: 'Invoices', icon: 'invoice', key: 'I' },
    money: { label: 'Money', icon: 'wallet', key: 'M' },
    bills: { label: 'Bills', icon: 'bill', key: 'B' },
    clients: { label: 'Clients', icon: 'family', key: 'C' },
    pick: { label: 'Picker', icon: 'shuffle', key: 'P' },
    vault: { label: 'Vault', icon: 'shield', key: 'V' },
    settings: { label: 'Settings', icon: 'sliders', key: 'S' },
    more: { label: 'More', icon: 'more', key: 'O' },
  };
  const TABS = ['home', 'invoices', 'money', 'bills', 'more'];
  const SIDE = ['home', 'invoices', 'money', 'bills', 'clients', 'vault', 'settings'];
  function go(v) { if (location.hash !== '#/' + v) location.hash = '#/' + v; else route(); }
  function route() {
    const v = location.hash.replace(/^#\/?/, '');
    S.view = VIEWS[v] ? v : 'home';
    window.scrollTo(0, 0);
    render();
  }
  addEventListener('hashchange', () => { if (unlocked()) route(); });

  function render() {
    if (!unlocked()) return;
    hideTip();
    const v = S.view;
    document.body.dataset.page = v;
    const entering = MO.view !== v;
    const navActive = x => x === v || (x === 'more' && ['clients', 'vault', 'settings', 'pick'].includes(v));
    const navA = x => h('a', { class: 'nav' + (x === v ? ' on' + (entering ? ' just' : '') : ''), href: '#/' + x, 'aria-current': x === v ? 'page' : null }, icon(VIEWS[x].icon), VIEWS[x].label, h('kbd', { text: 'G ' + VIEWS[x].key }));
    $('#side').replaceChildren(
      h('div', { class: 'brand' }, h('span', { class: 'mark' }, icon('briefcase')), h('div', {}, h('b', { text: 'Workspace' }), h('small', { text: (S.doc.profile.business || S.doc.profile.name || 'Private') }))),
      h('div', { class: 'sec', text: 'Work' }), ...['home', 'invoices', 'clients'].map(navA),
      h('div', { class: 'sec', text: 'Money' }), ...['money', 'bills'].map(navA),
      h('div', { class: 'sec', text: 'Tools' }), navA('pick'),
      h('div', { class: 'sec', text: 'Private' }), ...['vault', 'settings'].map(navA),
      h('div', { class: 'grow' }),
      h('button', { class: 'nav', type: 'button', 'data-act': 'cmdk' }, icon('search'), 'Search', h('kbd', { text: MOD + 'K' })),
      h('button', { class: 'nav', type: 'button', 'data-act': 'keys' }, icon('key'), 'Shortcuts', h('kbd', { text: '?' })),
      h('button', { class: 'nav', type: 'button', 'data-act': 'lock' }, icon('lock'), 'Lock', h('kbd', { text: 'L' })),
      h('div', { class: 'foot', id: 'side-sync', text: 'AES-256 · end-to-end encrypted' }));
    glide($('#side'), $('#side .nav.on'), 'side', 'g-side');
    $('#tabbar').replaceChildren(...TABS.map(x => h('a', { class: 'tab' + (navActive(x) ? ' on' + (entering ? ' just' : '') : ''), href: '#/' + x, 'aria-current': navActive(x) ? 'page' : null }, icon(VIEWS[x].icon), VIEWS[x].label)));
    $('#t-title').textContent = VIEWS[v].label;
    $('#t-sub').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    glide($('#tabbar'), $('#tabbar .tab.on'), 'tab', 'g-tab', r => ({ x: r.x + r.w * .3, y: -1, w: r.w * .4, h: 2 }));
    const page = PAGES[v]();
    $('#page').replaceChildren(...[page].flat());
    $$('#page .chips').forEach(c => glide(c, $('.chip.on', c), 'chips:' + (c.getAttribute('aria-label') || ''), 'g-chip', r => ({ x: r.x, y: r.y + r.h - 2, w: r.w, h: 2 })));
    pageMotion(v, entering);
    const fab = FAB[v];
    const fabWas = $('#fab').hidden ? '' : $('b', $('#fab')).textContent;
    $('#fab').hidden = !fab;
    if (fab) $('b', $('#fab')).textContent = fab;
    if (fab && fab !== fabWas && !calm()) { $('#fab').classList.remove('tuck'); replay($('#fab'), 'pop'); }
    $('#hdr-action').hidden = !fab;
    if (fab) $('b', $('#hdr-action')).textContent = fab;
  }
  const FAB = { home: 'Add', invoices: 'New invoice', money: 'Add', bills: 'Add bill', clients: 'Add client', vault: 'Add' };
  function onFab() {
    const v = S.view;
    if (v === 'home') quickAdd();
    else if (v === 'invoices') openInvoiceEditor();
    else if (v === 'money') openTxnEditor(null, S.moneyType === 'income' ? 'income' : 'expense');
    else if (v === 'bills') openBillEditor();
    else if (v === 'clients') openClientEditor();
    else if (v === 'vault') openVaultPicker();
  }
  function quickAdd() {
    const q = (ic, cls, title, sub, fn, k) => h('button', { class: 'qbtn', type: 'button', onclick: fn }, h('span', { class: 'ic ' + cls }, icon(ic)), h('span', {}, title, h('small', { text: sub })), h('kbd', { text: k }));
    openSheet({
      title: 'Add',
      body: h('div', { class: 'quickgrid' },
        q('out', 'c-out', 'Expense', 'Something you paid for', () => openTxnEditor(null, 'expense'), 'E'),
        q('in', 'c-in', 'Income', 'Money you received', () => openTxnEditor(null, 'income'), 'R'),
        q('invoice', 'c-inv', 'Invoice', 'Bill a client', () => openInvoiceEditor(), 'I'),
        q('bill', 'c-bill', 'Bill', 'A recurring payment to track', () => openBillEditor(), 'B')),
    });
  }

  /* ======================= small UI builders ======================= */
  const inp = props => h('input', { class: 'in', autocomplete: 'off', ...props });
  const lab = (label, control, hint) => h('label', { class: 'f' }, h('span', { text: label }), control, hint ? h('small', { text: hint }) : null);
  const grp = (label, control, hint) => h('div', { class: 'f' }, h('span', { text: label }), control, hint ? h('small', { text: hint }) : null);
  function sel(options, value, props) {
    return h('select', { class: 'in', ...props }, options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: v === value }, l); }));
  }
  function seg(options, value, onChange, cls) {
    const el = h('div', { class: 'seg ' + (cls || ''), role: 'group' });
    const key = 'seg:' + options.map(o => o[0]).join('|');
    const th = h('i', { class: 'seg-thumb', 'aria-hidden': 'true' });
    el.value = value;
    const moveTo = (r, still) => { th.classList.toggle('still', !!still); th.style.transform = `translate3d(${r.x}px, 0, 0)`; th.style.width = r.w + 'px'; if (still) void th.offsetWidth; };
    const place = anim => {
      const b = $('button.on', el);
      if (!b || !b.offsetWidth) return;
      const r = { x: b.offsetLeft, w: b.offsetWidth };
      moveTo(r, !anim || calm());
      el.classList.add('has-thumb');
      MO.ind[key] = r;
    };
    const paint = anim => { $$('button', el).forEach(b => { const on = b.dataset.v === el.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); place(anim); };
    options.forEach(([v, l]) => el.append(h('button', { type: 'button', 'data-v': v, onclick: () => {
      MO.segFrom[key] = MO.ind[key]; setTimeout(() => { delete MO.segFrom[key]; }, 400);
      el.value = v; paint(true); if (onChange) onChange(v);
    } }, l)));
    el.prepend(th);
    paint(false);
    // once on screen: glide in from where this control's thumb was before the page re-rendered
    let laid = false;
    const ro = new ResizeObserver(() => {
      if (!el.isConnected) { if (laid) ro.disconnect(); return; }
      if (!laid) {
        laid = true;
        const from = MO.segFrom[key];
        const b = $('button.on', el);
        if (from && b && !calm() && from.x !== b.offsetLeft) { moveTo(from, true); el.classList.add('has-thumb'); place(true); return; }
      }
      place(false);
    });
    ro.observe(el);
    return el;
  }
  function chipset(options, value, onChange) {
    const el = h('div', { class: 'chipset', role: 'group' });
    el.value = value;
    const paint = () => $$('button', el).forEach(b => { const on = b.dataset.v === el.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    el.setOptions = (opts, val) => {
      el.replaceChildren(...opts.map(o => h('button', { class: 'chip', type: 'button', 'data-v': o, onclick: () => { el.value = o; paint(); if (onChange) onChange(o); } }, o)));
      if (val !== undefined) el.value = val;
      paint();
    };
    el.setOptions(options);
    return el;
  }
  const amountInput = (value, props) => inp({ type: 'text', inputmode: 'decimal', value: value ? String(value) : '', placeholder: '0.00', ...props });
  const panel = (title, aside, ...kids) => h('section', { class: 'panel2' }, title ? h('h3', {}, title, aside || null) : null, ...kids);
  const kpi = (ic, label, value, sub, cls) => h('div', { class: 'kpi' }, h('small', {}, icon(ic), label), h('b', { class: cls || '', text: value }), sub ? h('span', { text: sub }) : null);
  const emptyHint = (ic, title, text, btnLabel, fn) => h('div', { class: 'empty' },
    h('div', { class: 'ic c-id' }, icon(ic)), h('h2', { text: title }), h('p', { text: text }),
    btnLabel ? h('button', { class: 'btn primary', type: 'button', onclick: fn }, icon('plus'), btnLabel) : null);
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch { toast('Copy not allowed here'); }
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---- sheet ---- */
  function openSheet({ title, ic, body, foot, onClose }) {
    const tok = ++S.sheetTok;
    const card = $('#sheet-card');
    card.replaceChildren(
      h('div', { class: 'grab' }),
      h('header', { class: 'sh' }, h('h2', { id: 'sheet-title' }, ic || null, h('span', { text: title })),
        h('button', { class: 'ib', type: 'button', 'data-act': 'close', 'aria-label': 'Close' }, icon('x'))),
      h('div', { class: 'sb' }, body),
      foot ? h('footer', { class: 'sf' }, foot) : null);
    card.setAttribute('aria-labelledby', 'sheet-title');
    if (!calm()) {
      seq($$('.sb > *, .sb .form > *, .sb .rows > *, .sb .menu > .mi, .sb .quickgrid > *, .sb .fields > .frow, .sb .tpls > *, .sb .keys > div, .sb .lines > *', card), 16);
      replay(card, 'sh-in');
    }
    S.sheetClose = onClose || null;
    const s = $('#sheet');
    s.hidden = false;
    document.body.classList.add('noscroll');
    requestAnimationFrame(() => requestAnimationFrame(() => { if (tok === S.sheetTok) s.classList.add('open'); }));
    return card;
  }
  function closeSheet(now) {
    const s = $('#sheet');
    if (s.hidden) return;
    const fn = S.sheetClose; S.sheetClose = null;
    if (fn) fn();
    const tok = ++S.sheetTok;
    s.classList.remove('open');
    const done = () => {
      if (tok !== S.sheetTok) return;
      s.hidden = true;
      $('#sheet-card').replaceChildren();
      document.body.classList.remove('noscroll');
    };
    if (now) done(); else setTimeout(done, 170);
  }
  // phones: pull the sheet down by its handle or header to close it
  (() => {
    const sh = $('#sheet');
    let id = null, y0 = 0, t0 = 0, dy = 0;
    sh.addEventListener('pointerdown', e => {
      if (innerWidth >= 700 || !sh.classList.contains('open') || e.button > 0) return;
      if (!e.target.closest('.grab, .sh') || e.target.closest('button, a, input, select, textarea')) return;
      id = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0;
      sh.classList.add('dragging');
      try { e.target.setPointerCapture(id); } catch { /* fine */ }
    });
    sh.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const d = e.clientY - y0;
      dy = d > 0 ? d : d / 6;
      $('#sheet-card').style.transform = `translate3d(0, ${dy}px, 0)`;
      $('#sheet .scrim').style.opacity = String(Math.max(.15, 1 - Math.max(0, dy) / ($('#sheet-card').offsetHeight || 600)));
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null;
      const v = dy / Math.max(1, performance.now() - t0);
      sh.classList.remove('dragging');
      $('#sheet-card').style.transform = '';
      $('#sheet .scrim').style.opacity = '';
      if (dy > 110 || (v > .5 && dy > 30)) closeSheet();
    };
    sh.addEventListener('pointerup', end);
    sh.addEventListener('pointercancel', end);
  })();
  function confirmSheet(title, text, okLabel, onOk, back) {
    openSheet({
      title,
      body: h('p', { class: 'muted', text }),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => (back ? back() : closeSheet()) }, 'Cancel'),
        h('button', { class: 'btn danger', type: 'button', onclick: onOk }, okLabel)],
    });
  }
  function openViewer(src) { const v = $('#viewer'); $('img', v).src = src; v.hidden = false; }
  function closeViewer() { const v = $('#viewer'); v.hidden = true; $('img', v).removeAttribute('src'); }

  /* ---- chart tooltip ---- */
  function showTip(target, title, rows) {
    const t = $('#tip');
    t.replaceChildren(h('b', { text: title }), ...rows.map(([color, label, value]) =>
      h('div', {}, h('span', {}, h('i', { class: color }), label), h('span', { text: value }))));
    t.hidden = false;
    const r = target.getBoundingClientRect();
    const tw = t.offsetWidth, th = t.offsetHeight;
    let left = r.left + r.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, innerWidth - tw - 8));
    let top = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;
    t.style.left = left + 'px';
    t.style.top = top + 'px';
  }
  function hideTip() { const t = $('#tip'); if (t) t.hidden = true; $$('.bargrp.on').forEach(b => b.classList.remove('on')); }
  addEventListener('scroll', hideTip, { passive: true });

  /* ======================= derived data ======================= */
  function invTotals(inv) {
    const sub = round2(sum(inv.items || [], it => num(it.qty) * num(it.rate)));
    const disc = round2(num(inv.discount));
    const base = Math.max(0, sub - disc);
    const tax = round2(base * num(inv.taxRate) / 100);
    return { sub, disc, tax, total: round2(base + tax) };
  }
  function invStatus(inv) {
    if (inv.status === 'paid' || inv.status === 'void' || inv.status === 'draft') return inv.status;
    return isDate(inv.due) && inv.due < today() ? 'overdue' : 'sent';
  }
  const INV_BADGE = { draft: ['muted', 'Draft'], sent: ['info', 'Unpaid'], overdue: ['bad', 'Overdue'], paid: ['ok', 'Paid'], void: ['muted', 'Void'] };
  const clientName = inv => (inv.client && inv.client.name) || (byId('clients', inv.clientId) || {}).name || 'No client';
  function nextInvoiceNo(year = today().slice(0, 4)) {
    const numeric = live('invoices').filter(i => /^\d{1,9}$/.test(i.number || '')).sort((a, b) => (b.created || 0) - (a.created || 0) || (b.issued > a.issued ? 1 : -1));
    if (numeric.length) {
      const max = Math.max(...numeric.map(i => +i.number));
      return String(max + 1).padStart(numeric[0].number.length, '0');
    }
    const prefix = (S.doc.profile.prefix || 'INV').trim() || 'INV';
    const re = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-' + year + '-(\\d+)$');
    let max = 0;
    live('invoices').forEach(i => { const m = re.exec(i.number || ''); if (m) max = Math.max(max, +m[1]); });
    return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
  }
  function billCycle(b, ref = today()) {
    const paid = b.paid || {};
    if (b.repeat === 'once') return { key: 'once', due: b.date || ref, paid: !!paid.once };
    if (b.repeat === 'yearly') {
      const md = (b.date || ref).slice(5);
      let y = +ref.slice(0, 4);
      if (paid[String(y)]) y++;
      return { key: String(y), due: `${y}-${md}`, paid: false, paidPrev: !!paid[String(+ref.slice(0, 4))] && y > +ref.slice(0, 4) };
    }
    const m = monthOf(ref);
    const dueOf = mm => `${mm}-${pad(Math.min(+b.day || 1, daysInMonth(mm)))}`;
    if (paid[m]) { const n = shiftMonth(m, 1); return { key: n, due: dueOf(n), paid: false, paidPrev: true }; }
    return { key: m, due: dueOf(m), paid: false };
  }
  function billState(b) {
    const c = billCycle(b);
    if (b.repeat === 'once' && c.paid) return { ...c, tone: 'ok', text: 'Paid' };
    const d = daysFrom(today(), c.due);
    if (c.paidPrev) return { ...c, tone: 'ok', text: `Paid · next ${fmtDS(c.due)}` };
    if (d < 0) return { ...c, tone: 'bad', text: `Overdue ${-d}d` };
    if (d === 0) return { ...c, tone: 'warn', text: 'Due today' };
    if (d <= 7) return { ...c, tone: 'warn', text: `Due ${relDay(c.due)}` };
    return { ...c, tone: 'muted', text: `Due ${fmtDS(c.due)}` };
  }
  function txnsIn(month) { return live('txns').filter(t => monthOf(t.date) === month); }

  /* ======================= pages ======================= */
  const PAGES = {};

  PAGES.home = () => {
    const p = S.doc.profile;
    const m = thisMonth();
    const mt = txnsIn(m);
    const inc = sum(mt.filter(t => t.type === 'income'), phpOf);
    const exp = sum(mt.filter(t => t.type === 'expense'), phpOf);
    const invs = live('invoices');
    const unpaid = invs.filter(i => ['sent', 'overdue'].includes(invStatus(i)));
    const overdue = unpaid.filter(i => invStatus(i) === 'overdue');
    const out = [
      h('div', { class: 'ph-head' }, h('div', {}, h('div', { class: 'eyebrow', text: `${monthLabel(m)} · month to date` }), h('h2', { text: 'Overview' }))),
    ];
    if (!p.name && !p.business) {
      out.push(panel(null, null, h('div', { class: 'hint-card' }, h('span', { class: 'ic c-inv' }, icon('briefcase')),
        h('p', {}, h('b', { text: 'Add your business details' }), 'They appear on your invoices.'),
        h('button', { class: 'btn', type: 'button', onclick: openProfileEditor }, 'Add'))));
    }
    out.push(h('div', { class: 'kpis' },
      kpi('in', 'Income', money(inc), monthLabel(m, true) + ' · in pesos'),
      kpi('out', 'Expenses', money(exp), monthLabel(m, true) + ' · in pesos'),
      kpi('wallet', 'Net', money(inc - exp), inc - exp >= 0 ? 'Kept this month' : 'Spent more than earned', inc - exp > 0 ? 'pos' : ''),
      kpi('invoice', 'Unpaid invoices', unpaid.length ? byCurrency(unpaid, i => invTotals(i).total) : 'None',
        unpaid.length ? `${unpaid.length} open${overdue.length ? ` · ${overdue.length} overdue` : ''}` : 'All caught up')));
    out.push(chartPanel());

    const bills = live('bills').map(b => ({ b, s: billState(b) })).filter(x => !(x.b.repeat === 'once' && x.s.paid) && !x.s.paidPrev && daysFrom(today(), x.s.due) <= 14)
      .sort((a, b) => (a.s.due < b.s.due ? -1 : 1));
    const follow = [...overdue, ...unpaid.filter(i => invStatus(i) === 'sent')].slice(0, 4);
    out.push(h('div', { class: 'cols' },
      panel('Bills due soon', h('small', { text: 'Next 14 days' }), bills.length
        ? h('div', { class: 'rows' }, bills.slice(0, 5).map(({ b, s }) => billRow(b, s)))
        : h('p', { class: 'muted', text: live('bills').length ? 'Nothing due in the next two weeks.' : 'Add your bills to see what’s due.' })),
      panel('Invoices to follow up', null, follow.length
        ? h('div', { class: 'rows' }, follow.map(invRow))
        : h('p', { class: 'muted', text: invs.length ? 'No unpaid invoices.' : 'Your invoices will show up here.' }))));

    const yr = today().slice(0, 4);
    const ytd = sum(live('txns').filter(t => t.type === 'income' && t.scope === 'business' && (t.date || '').startsWith(yr)), phpOf);
    const st = S.doc.settings;
    const base = st.taxExempt ? Math.max(0, ytd - 250000) : ytd;
    const setAside = base * num(st.taxRate) / 100;
    out.push(h('div', { class: 'cols' },
      panel('Tax to set aside', h('small', { text: yr }), h('div', { class: 'kpi' },
        h('small', {}, icon('percent'), `${num(st.taxRate)}% of business income${st.taxExempt ? ' above ₱250,000' : ''}`),
        h('b', { text: money(setAside) }),
        h('span', { text: `From ${money(ytd)} business income this year` })),
        h('p', { class: 'fine', text: 'An estimate to help you save. Check your actual filing with the BIR or an accountant. You can change the rate in Settings.' })),
      panel('Recent activity', h('a', { class: 'textbtn', href: '#/money' }, 'See all'), (() => {
        const recent = live('txns').sort((a, b) => (b.date + b.updated > a.date + a.updated ? 1 : -1)).slice(0, 5);
        return recent.length ? h('div', { class: 'rows' }, recent.map(txnRow)) : h('p', { class: 'muted', text: 'Add an expense or income to get started.' });
      })())));
    return out;
  };

  function chartPanel() {
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(thisMonth(), i - 5));
    const data = months.map(m => {
      const t = txnsIn(m);
      return { m, inc: sum(t.filter(x => x.type === 'income'), phpOf), exp: sum(t.filter(x => x.type === 'expense'), phpOf) };
    });
    const peak = Math.max(1000, ...data.map(d => Math.max(d.inc, d.exp)));
    const mag = Math.pow(10, Math.floor(Math.log10(peak / 4)));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(x => x * 4 >= peak) || mag * 10;
    const max = step * 4;
    const short = n => n >= 1e6 ? '₱' + +(n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '₱' + +(n / 1e3).toFixed(1) + 'k' : '₱' + n;
    const toggle = h('button', { class: 'textbtn', type: 'button', onclick: () => { S.chartTable = !S.chartTable; render(); } }, S.chartTable ? 'Show chart' : 'Show table');
    if (S.chartTable) {
      return panel('Income and expenses', toggle, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Month' }), h('th', { text: 'Income' }), h('th', { text: 'Expenses' }), h('th', { text: 'Net' }))),
        h('tbody', {}, data.map(d => h('tr', {}, h('td', { text: monthLabel(d.m) }), h('td', { text: money(d.inc) }), h('td', { text: money(d.exp) }), h('td', { text: money(d.inc - d.exp) }))))));
    }
    const groups = data.map(d => {
      const label = `${monthLabel(d.m)}: income ${money(d.inc)}, expenses ${money(d.exp)}`;
      const g = h('button', { class: 'bargrp', type: 'button', 'aria-label': label },
        h('span', { class: 'bar s1' }), h('span', { class: 'bar s2' }));
      const [b1, b2] = $$('.bar', g);
      b1.style.height = (d.inc / max * 100) + '%';
      b2.style.height = (d.exp / max * 100) + '%';
      const tip = () => { hideTip(); g.classList.add('on'); showTip(g, monthLabel(d.m), [['s1', 'Income', money(d.inc)], ['s2', 'Expenses', money(d.exp)], ['', 'Net', money(d.inc - d.exp)]]); };
      g.addEventListener('pointerenter', tip);
      g.addEventListener('focus', tip);
      g.addEventListener('click', tip);
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('blur', hideTip);
      return g;
    });
    return panel('Income and expenses', toggle, h('div', { class: 'chart' },
      h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'bar s1' }), 'Income'), h('span', {}, h('i', { class: 'bar s2' }), 'Expenses'), h('span', { text: 'Last 6 months, in pesos' })),
      h('div', { class: 'plot' },
        h('div', { class: 'gridy', 'aria-hidden': 'true' }, [4, 3, 2, 1, 0].map(i => { const g = h('div', {}, h('span', { text: short(step * i) })); g.style.top = ((4 - i) * 25) + '%'; return g; })),
        h('div', { class: 'bars' }, groups)),
      h('div', { class: 'xlab', 'aria-hidden': 'true' }, data.map(d => h('span', { text: monthLabel(d.m, true) })))));
  }

  /* ---- rows ---- */
  function invRow(inv) {
    const st = invStatus(inv);
    const [tone, label] = INV_BADGE[st];
    const t = invTotals(inv);
    return h('button', { class: 'row', type: 'button', onclick: () => openInvoice(inv.id) },
      h('span', { class: 'ic c-inv' }, icon('invoice')),
      h('span', { class: 'tx' }, h('b', { text: clientName(inv) }), h('small', { text: `${inv.number} · ${st === 'paid' ? 'Paid ' + fmtDS(inv.paidAt) : 'Due ' + fmtDS(inv.due)}` })),
      h('span', { class: 'amt' }, money(t.total, inv.currency), h('small', {}, h('span', { class: 'badge ' + tone, text: label }))));
  }
  function txnRow(t) {
    const isIn = t.type === 'income';
    const sub = [t.category, t.account, t.scope === 'business' ? 'Business' : null].filter(Boolean).join(' · ');
    return h('button', { class: 'row', type: 'button', onclick: () => openTxnEditor(t.id) },
      h('span', { class: 'ic ' + (isIn ? 'c-in' : 'c-out') }, icon(isIn ? 'in' : 'out')),
      h('span', { class: 'tx' }, h('b', { text: t.note || t.category || (isIn ? 'Income' : 'Expense') }), h('small', { text: sub })),
      h('span', { class: 'amt' + (isIn ? ' pos' : '') }, (isIn ? '+' : '−') + money(t.amount, t.currency),
        t.currency !== 'PHP' && num(t.php) ? h('small', { text: money(t.php) }) : null, t.att ? h('small', { text: 'Receipt' }) : null));
  }
  function billRow(b, s = billState(b)) {
    const payBtn = s.paid || s.paidPrev ? null : h('span', { class: 'act' }, h('button', { class: 'btn', type: 'button', onclick: e => { e.stopPropagation(); payBill(b.id); } }, 'Pay'));
    return h('div', { class: 'row', role: 'button', tabindex: '0', onclick: () => openBillEditor(b.id), onkeydown: e => { if (e.key === 'Enter') openBillEditor(b.id); } },
      h('span', { class: 'ic c-bill' }, icon('bill')),
      h('span', { class: 'tx' }, h('b', { text: b.name }), h('small', {}, h('span', { class: 'badge ' + s.tone, text: s.text }))),
      h('span', { class: 'amt', text: money(b.amount, b.currency) }),
      payBtn);
  }

  /* ---- invoices ---- */
  PAGES.invoices = () => {
    const all = live('invoices').sort((a, b) => ((b.issued || '') + b.number > (a.issued || '') + a.number ? 1 : -1));
    const counts = { all: all.length, draft: 0, unpaid: 0, overdue: 0, paid: 0 };
    all.forEach(i => { const s = invStatus(i); if (s === 'draft') counts.draft++; if (s === 'sent' || s === 'overdue') counts.unpaid++; if (s === 'overdue') counts.overdue++; if (s === 'paid') counts.paid++; });
    const f = S.invFilter;
    const shown = all.filter(i => { const s = invStatus(i); return f === 'all' || (f === 'unpaid' ? s === 'sent' || s === 'overdue' : s === f); });
    const unpaid = all.filter(i => ['sent', 'overdue'].includes(invStatus(i)));
    const yr = today().slice(0, 4);
    const paidYr = all.filter(i => i.status === 'paid' && (i.paidAt || '').startsWith(yr));
    return [
      h('div', { class: 'kpis' },
        kpi('invoice', 'Unpaid', unpaid.length ? byCurrency(unpaid, i => invTotals(i).total) : 'None', `${unpaid.length} invoice${unpaid.length === 1 ? '' : 's'}`),
        kpi('check', `Paid in ${yr}`, paidYr.length ? byCurrency(paidYr, i => invTotals(i).total) : money(0, S.doc.profile.currency), `${paidYr.length} invoice${paidYr.length === 1 ? '' : 's'}`)),
      h('nav', { class: 'chips', 'aria-label': 'Filter invoices' }, [['all', 'All'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue'], ['draft', 'Drafts'], ['paid', 'Paid']].map(([k, l]) =>
        h('button', { class: 'chip' + (f === k ? ' on' : ''), type: 'button', 'aria-pressed': String(f === k), onclick: () => { S.invFilter = k; render(); } }, l, h('span', { class: 'n', text: counts[k] })))),
      all.length
        ? panel(null, null, shown.length ? h('div', { class: 'rows' }, shown.map(invRow)) : h('p', { class: 'muted', text: 'No invoices here.' }))
        : (() => { const e = emptyHint('invoice', 'No invoices yet', 'Create an invoice, save it as a PDF and send it to your client. When they pay, mark it paid and it’s added to your income.', 'New invoice', () => openInvoiceEditor()); e.append(h('button', { class: 'btn', type: 'button', onclick: importInvoices }, icon('upload'), 'Import past invoices')); return e; })(),
    ];
  };


  /* payment terms */
  function addBizDays(ds, n) {
    const d = parseD(ds);
    let left = Math.max(0, Math.round(+n || 0));
    while (left > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) left--; }
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const dueFrom = (issued, days, biz) => (biz ? addBizDays(issued, days) : addDays(issued, Math.round(+days || 0)));
  function termsInput(days, biz, onChange) {
    const n = inp({ type: 'number', inputmode: 'numeric', min: '0', max: '365', step: '1', value: String(days ?? ''), 'aria-label': 'Number of days' });
    const kind = seg([['biz', 'Business days'], ['cal', 'Calendar days']], biz ? 'biz' : 'cal', () => onChange && onChange());
    n.addEventListener('input', () => onChange && onChange());
    const el = h('div', { class: 'terms-in' }, n, kind);
    el.read = () => ({ days: n.value === '' ? '' : Math.max(0, Math.min(365, Math.round(+n.value))), biz: kind.value === 'biz' });
    return el;
  }
  /* "Label: value" lines of payment details; URLs become links */
  function payLines(text) {
    return String(text || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => {
      const m = /^([^:]{1,40}):\s*(.+)$/.exec(x);
      const isLabel = m && !/^https?$/i.test(m[1]);
      const value = isLabel ? m[2] : x;
      return { label: isLabel ? m[1] : '', value, url: /^https?:\/\/\S+$/i.test(value) ? value : null };
    });
  }
  function invDoc(inv) {
    const p = S.doc.profile;
    const t = invTotals(inv);
    const c = inv.client || {};
    const st = invStatus(inv);
    const cur = inv.currency;
    const line = (label, value, link) => value ? h('div', {}, label ? label + ': ' : '', link ? h('a', { href: link, text: value }) : value) : null;
    const mailto = v => /^[^\s@]+@[^\s@]+$/.test(v) ? 'mailto:' + v : null;
    // "Label: value" lines of the payment details become a two-column list; links stay clickable in the PDF
    const payRows = payLines(inv.payTo).map(({ label, value, url }) => {
      const val = url ? h('a', { href: url, text: value.replace(/^https?:\/\//, '') }) : h('span', { text: value });
      return label ? [h('dt', { text: label }), h('dd', {}, val)] : [h('dd', { class: 'full' }, val)];
    });
    const fromName = p.business || p.name || 'Your name';
    return h('article', { class: 'invdoc' },
      h('header', { class: 'ih' },
        h('div', { class: 'who' },
          h('div', { class: 'nm', text: fromName }),
          p.business && p.name ? h('div', { text: p.name }) : null,
          p.address ? h('div', { class: 'addr', text: p.address }) : null,
          line('Phone', p.phone),
          line('Email', p.email, mailto(p.email)),
          p.tin ? line('TIN', p.tin) : null),
        h('div', { class: 'ttl' }, h('h1', { text: 'Invoice' }),
          st === 'paid' ? h('div', { class: 'stamp', text: 'PAID' }) : st === 'void' ? h('div', { class: 'stamp void', text: 'VOID' }) : null)),
      h('section', { class: 'imeta' },
        h('div', { class: 'billto' }, h('div', { class: 'lbl', text: 'Bill To' }),
          h('div', {},
            c.contact ? h('div', { text: c.contact }) : null,
            h('div', { text: c.name || '—' }),
            c.address ? h('div', { class: 'addr', text: c.address }) : null,
            line('Email', c.email, mailto(c.email)))),
        h('dl', { class: 'kv' },
          h('dt', { text: 'Invoice Number' }), h('dd', { text: inv.number }),
          h('dt', { text: 'Date' }), h('dd', { text: fmtD(inv.issued) }),
          inv.due && inv.due !== inv.issued ? [h('dt', { text: 'Due Date' }), h('dd', { text: fmtD(inv.due) })] : null,
          st === 'paid' && inv.paidAt ? [h('dt', { text: 'Paid On' }), h('dd', { text: fmtD(inv.paidAt) })] : null)),
      h('table', { class: 'items' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Description' }), h('th', { class: 'r q', text: 'Quantity' }), h('th', { class: 'r', text: 'Unit Price' }), h('th', { class: 'r', text: 'Amount' }))),
        h('tbody', {}, (inv.items || []).map(it => h('tr', {},
          h('td', { text: it.desc || '' }), h('td', { class: 'r q', text: String(num(it.qty)) }), h('td', { class: 'r', text: money(it.rate, cur) }), h('td', { class: 'r', text: money(num(it.qty) * num(it.rate), cur) }))))),
      h('div', { class: 'sum' },
        t.disc || t.tax ? h('div', {}, h('span', { text: 'Subtotal' }), h('span', { text: money(t.sub, cur) })) : null,
        t.disc ? h('div', {}, h('span', { text: 'Discount' }), h('span', { text: '−' + money(t.disc, cur) })) : null,
        t.tax ? h('div', {}, h('span', { text: `Tax (${num(inv.taxRate)}%)` }), h('span', { text: money(t.tax, cur) })) : null,
        h('div', { class: 'tot' }, h('span', { text: 'Total' }), h('span', { text: money(t.total, cur) })),
        st === 'paid' ? h('div', { class: 'bal' }, h('span', { text: 'Balance Due' }), h('span', { text: money(0, cur) })) : null),
      payRows.length ? h('section', { class: 'pay' }, h('div', { class: 'lbl', text: 'Payment Method' }), h('dl', {}, payRows)) : null,
      inv.notes ? h('footer', { class: 'foot', text: inv.notes }) : null);
  }
  function invoiceModel(inv) {
    const p = S.doc.profile, c = inv.client || {}, st = invStatus(inv), t = invTotals(inv), cur = inv.currency;
    const mail = v => (/^[^\s@]+@[^\s@]+$/.test(v || '') ? 'mailto:' + v : null);
    const totals = [];
    if (t.disc || t.tax) totals.push(['Subtotal', money(t.sub, cur)]);
    if (t.disc) totals.push(['Discount', '−' + money(t.disc, cur)]);
    if (t.tax) totals.push([`Tax (${num(inv.taxRate)}%)`, money(t.tax, cur)]);
    totals.push(['Total', money(t.total, cur), 'total']);
    if (st === 'paid') totals.push(['Balance Due', money(0, cur), 'ok']);
    return {
      title: 'Invoice', stamp: st === 'paid' ? 'PAID' : st === 'void' ? 'VOID' : null,
      from: { name: p.business || p.name || 'Your name', sub: p.business && p.name ? p.name : '',
        lines: [p.address ? ['', p.address] : null, p.phone ? ['Phone', p.phone] : null, p.email ? ['Email', p.email, mail(p.email)] : null, p.tin ? ['TIN', p.tin] : null].filter(Boolean) },
      billTo: { lines: [c.contact ? ['', c.contact] : null, ['', c.name || '—'], c.address ? ['', c.address] : null, c.email ? ['Email', c.email, mail(c.email)] : null].filter(Boolean) },
      meta: [['Invoice Number', inv.number], ['Date', fmtD(inv.issued)],
        inv.due && inv.due !== inv.issued ? ['Due Date', fmtD(inv.due)] : null, st === 'paid' && inv.paidAt ? ['Paid On', fmtD(inv.paidAt)] : null].filter(Boolean),
      rows: (inv.items || []).map(it => [it.desc || '', String(num(it.qty)), money(it.rate, cur), money(num(it.qty) * num(it.rate), cur)]),
      totals,
      pay: payLines(inv.payTo).map(x => [x.label, x.value, x.url]),
      notes: inv.notes || '',
      docTitle: `Invoice ${inv.number}`, author: p.name || p.business || '',
      fileName: CleanPDF.safeName(`Invoice ${inv.number} - ${clientName(inv)}`) + '.pdf',
    };
  }
  async function downloadInvoicePdf(inv, btn) {
    if (!window.CleanPDF) { toast('PDF tool not loaded. Check your connection.'); return; }
    try {
      if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
      if (!CleanPDF.isReady()) await CleanPDF.ready();
      const m = invoiceModel(inv);
      const r = await CleanPDF.deliver(CleanPDF.invoice(m), m.fileName);
      if (r === 'downloaded') toast('PDF downloaded');
    } catch { toast('Could not make the PDF. Try again.'); }
    finally { if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } }
  }
  function openInvoice(id) {
    const inv = byId('invoices', id);
    if (!inv) return;
    if (window.CleanPDF) CleanPDF.ready().catch(() => {});
    const st = invStatus(inv);
    const [tone, label] = INV_BADGE[st];
    const tool = (ic, text, fn, cls) => h('button', { class: 'btn ' + (cls || ''), type: 'button', onclick: fn }, icon(ic), text);
    const primary = st === 'draft' ? h('button', { class: 'btn primary', type: 'button', onclick: () => markSent(id) }, icon('send'), 'Mark as sent')
      : st === 'paid' ? h('button', { class: 'btn', type: 'button', onclick: () => markUnpaid(id) }, icon('undo'), 'Mark as unpaid')
        : st === 'void' ? null : h('button', { class: 'btn primary', type: 'button', onclick: () => openMarkPaid(id) }, icon('check'), 'Mark as paid');
    openSheet({
      title: inv.number,
      ic: h('span', { class: 'ic c-inv' }, icon('invoice')),
      body: h('div', { class: 'stack' },
        h('div', { class: 'chipset' }, h('span', { class: 'badge ' + tone, text: label }),
          h('span', { class: 'muted', text: `${clientName(inv)} · ${money(invTotals(inv).total, inv.currency)}` })),
        h('div', { class: 'adds' }, tool('download', 'PDF', e => downloadInvoicePdf(inv, e.currentTarget)), tool('copy', 'Duplicate', () => openInvoiceEditor(null, inv.id)), tool('edit', 'Edit', () => openInvoiceEditor(inv.id))),
        invDoc(inv)),
      foot: [h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete invoice', onclick: () => confirmSheet('Delete this invoice?', `${inv.number} will be deleted.${inv.txnId ? ' Its payment stays in your income.' : ''}`, 'Delete', async () => { remove('invoices', id); if (await commit('Invoice deleted')) closeSheet(); }, () => openInvoice(id)) }, icon('trash')), primary],
    });
  }
  async function markSent(id) {
    const inv = byId('invoices', id);
    upsert('invoices', { ...inv, status: 'sent', sentAt: today() });
    if (await commit('Marked as sent')) openInvoice(id);
  }
  async function markUnpaid(id) {
    const inv = byId('invoices', id);
    if (inv.txnId && byId('txns', inv.txnId)) remove('txns', inv.txnId);
    upsert('invoices', { ...inv, status: 'sent', paidAt: '', txnId: '' });
    if (await commit('Marked as unpaid')) openInvoice(id);
  }
  function openMarkPaid(id) {
    const inv = byId('invoices', id);
    const t = invTotals(inv);
    const accounts = S.doc.settings.accounts;
    const date = inp({ type: 'date', value: today() });
    const amt = amountInput(t.total);
    const php = amountInput('', { placeholder: 'Pesos that reached your account' });
    const acc = chipset(accounts, accounts.includes(inv.currency === 'PHP' ? 'GCash' : 'Wise') ? (inv.currency === 'PHP' ? 'GCash' : 'Wise') : accounts[0]);
    const errEl = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save payment');
    save.addEventListener('click', async () => {
      if (num(amt.value) <= 0) { errEl.textContent = 'Enter the amount received.'; return; }
      const tx = upsert('txns', {
        id: uid(), type: 'income', date: date.value || today(), amount: round2(num(amt.value)), currency: inv.currency,
        php: inv.currency === 'PHP' ? round2(num(amt.value)) : round2(num(php.value)),
        category: 'Client payment', account: acc.value || '', scope: 'business', note: `${clientName(inv)} · ${inv.number}`, invoiceId: inv.id, created: Date.now(),
      });
      upsert('invoices', { ...inv, status: 'paid', paidAt: tx.date, txnId: tx.id });
      if (await commit('Payment recorded')) openInvoice(id);
    });
    openSheet({
      title: 'Mark as paid',
      body: h('div', { class: 'form' },
        lab('Date received', date),
        lab(`Amount received (${inv.currency})`, amt),
        inv.currency !== 'PHP' ? lab('Pesos received', php, 'What actually arrived after conversion and fees. Used for your peso totals.') : null,
        grp('Received in', acc), errEl),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => openInvoice(id) }, 'Cancel'), save],
    });
  }
  function openInvoiceEditor(id, dupFrom) {
    const p = S.doc.profile;
    const src = id ? byId('invoices', id) : dupFrom ? byId('invoices', dupFrom) : null;
    const isNew = !id;
    const inv = src ? clone(src) : { items: [{ desc: '', qty: 1, rate: '' }], currency: p.currency || 'USD', discount: '', taxRate: '', notes: p.terms || '', payTo: p.payTo || '' };
    if (isNew) {
      Object.assign(inv, { id: uid(), number: nextInvoiceNo(), issued: today(), status: 'draft', paidAt: '', txnId: '', sentAt: '', created: Date.now() });
      if (!dupFrom || inv.termsDays == null || inv.termsDays === '') { inv.termsDays = p.dueDays ?? 5; inv.termsBiz = p.dueBiz !== false; }
      inv.due = dueFrom(inv.issued, inv.termsDays, inv.termsBiz);
      if (dupFrom) inv.items = inv.items.map(x => ({ ...x }));
    }
    const clients = live('clients').sort((a, b) => a.name.localeCompare(b.name));
    const clientSel = sel([['', 'Choose a client'], ...clients.map(c => [c.id, c.name]), ['__new', '+ New client']], inv.clientId && byId('clients', inv.clientId) ? inv.clientId : (clients.length ? '' : '__new'));
    const ncName = inp({ placeholder: 'Client or company name', maxlength: '120' });
    const ncEmail = inp({ type: 'email', placeholder: 'Email (optional)', maxlength: '160' });
    const ncAddr = h('textarea', { class: 'in', rows: '2', placeholder: 'Address (optional)', maxlength: '400' });
    const newBox = h('div', { class: 'form' }, ncName, ncEmail, ncAddr);
    const number = inp({ value: inv.number, maxlength: '40' });
    const issued = inp({ type: 'date', value: inv.issued });
    const due = inp({ type: 'date', value: inv.due });
    const termsEl = termsInput(inv.termsDays ?? '', inv.termsBiz !== false, () => { const r = termsEl.read(); if (r.days !== '' && isDate(issued.value)) due.value = dueFrom(issued.value, r.days, r.biz); });
    issued.addEventListener('change', () => { const r = termsEl.read(); if (r.days !== '' && isDate(issued.value)) due.value = dueFrom(issued.value, r.days, r.biz); });
    const cur = sel(CURRENCIES, inv.currency);
    const lines = h('div', { class: 'lines' });
    const disc = amountInput(inv.discount);
    const tax = amountInput(inv.taxRate, { placeholder: '0' });
    const notes = h('textarea', { class: 'in', rows: '3', maxlength: '2000', placeholder: 'Thank-you note or terms' });
    notes.value = inv.notes || '';
    const payTo = h('textarea', { class: 'in', rows: '3', maxlength: '1000', placeholder: 'How to pay you, for example bank or Wise details' });
    payTo.value = inv.payTo || '';
    const totals = h('div', { class: 'totals' });
    const read = () => ({
      ...inv, number: number.value.trim() || inv.number, issued: issued.value, due: due.value, currency: cur.value,
      items: $$('.line', lines).map(l => l.read()).filter(x => x.desc || num(x.rate)),
      discount: num(disc.value) || '', taxRate: num(tax.value) || '', notes: notes.value.trim(), payTo: payTo.value.trim(),
      termsDays: termsEl.read().days, termsBiz: termsEl.read().biz,
    });
    const paintTotals = () => {
      const t = invTotals(read());
      const c = cur.value;
      totals.replaceChildren(
        h('div', {}, h('span', { text: 'Subtotal' }), h('span', { text: money(t.sub, c) })),
        t.disc ? h('div', {}, h('span', { text: 'Discount' }), h('span', { text: '−' + money(t.disc, c) })) : null,
        t.tax ? h('div', {}, h('span', { text: 'Tax' }), h('span', { text: money(t.tax, c) })) : null,
        h('div', { class: 'grand' }, h('span', { text: 'Total' }), h('span', { text: money(t.total, c) })));
      $$('.line', lines).forEach(l => l.paint());
    };
    const addLine = it => {
      const d = inp({ value: it.desc || '', placeholder: 'Description', maxlength: '300', 'aria-label': 'Description' });
      const q = amountInput(it.qty ?? 1, { 'aria-label': 'Quantity', placeholder: 'Qty' });
      const r = amountInput(it.rate, { 'aria-label': 'Rate' });
      const lt = h('span', { class: 'lt' });
      const row = h('div', { class: 'line' }, d,
        h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Remove line', onclick: () => { row.remove(); paintTotals(); } }, icon('trash')),
        h('div', { class: 'nums' }, q, r, lt));
      row.read = () => ({ desc: d.value.trim(), qty: num(q.value) || (q.value.trim() === '' ? 1 : 0), rate: num(r.value) });
      row.paint = () => { const x = row.read(); lt.textContent = money(x.qty * x.rate, cur.value); };
      [d, q, r].forEach(x => x.addEventListener('input', paintTotals));
      lines.append(row);
      return d;
    };
    (inv.items.length ? inv.items : [{ desc: '', qty: 1, rate: '' }]).forEach(addLine);
    [disc, tax].forEach(x => x.addEventListener('input', paintTotals));
    cur.addEventListener('change', paintTotals);
    const syncClient = () => {
      newBox.hidden = clientSel.value !== '__new';
      const c = byId('clients', clientSel.value);
      if (c && isNew) {
        if (c.currency) cur.value = c.currency;
        const first = $('.line', lines);
        if (first && c.rate && !num(first.read().rate)) $$('input', first)[2].value = c.rate;
        paintTotals();
      }
    };
    clientSel.addEventListener('change', syncClient);
    newBox.hidden = clientSel.value !== '__new';
    paintTotals();
    const errEl = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      const next = read();
      let client;
      if (clientSel.value === '__new') {
        if (!ncName.value.trim()) { errEl.textContent = 'Enter the client’s name.'; ncName.focus(); return; }
        client = upsert('clients', { id: uid(), name: ncName.value.trim(), email: ncEmail.value.trim(), address: ncAddr.value.trim(), contact: '', currency: cur.value, rate: '', notes: '', created: Date.now() });
      } else client = byId('clients', clientSel.value);
      if (!client) { errEl.textContent = 'Choose a client.'; return; }
      if (!next.items.length) { errEl.textContent = 'Add at least one line.'; return; }
      if (!isDate(next.issued) || !isDate(next.due)) { errEl.textContent = 'Set the issue and due dates.'; return; }
      next.clientId = client.id;
      next.client = { name: client.name, contact: client.contact || '', email: client.email || '', address: client.address || '' };
      upsert('invoices', next);
      if (await commit(isNew ? 'Invoice saved as draft' : 'Invoice saved')) openInvoice(next.id);
    });
    openSheet({
      title: isNew ? (dupFrom ? 'Duplicate invoice' : 'New invoice') : 'Edit invoice',
      body: h('div', { class: 'form' },
        lab('Client', clientSel), newBox,
        h('div', { class: 'grid2' }, lab('Invoice no.', number), lab('Currency', cur)),
        grp('Payment terms', termsEl, 'Sets the due date from the issue date. Weekends are skipped for business days.'),
        h('div', { class: 'grid2' }, lab('Issue date', issued), lab('Due date', due)),
        grp('Items', h('div', {}, lines, h('div', { class: 'adds' }, h('button', { class: 'btn', type: 'button', onclick: () => addLine({ qty: 1 }).focus() }, icon('plus'), 'Add line'))), 'Quantity can be hours, days or 1 for a fixed fee.'),
        h('div', { class: 'grid2' }, lab('Discount (amount)', disc), lab('Tax (%)', tax)),
        totals,
        lab('Payment details', payTo, 'Saved as your default in Settings → Business details.'),
        lab('Notes', notes),
        errEl),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => (isNew ? closeSheet() : openInvoice(id)) }, 'Cancel'), save],
    });
  }

  /* ---- money ---- */
  PAGES.money = () => {
    const m = S.month;
    const all = txnsIn(m);
    const inc = sum(all.filter(t => t.type === 'income'), phpOf);
    const exp = sum(all.filter(t => t.type === 'expense'), phpOf);
    const shown = all.filter(t => S.moneyType === 'all' || t.type === S.moneyType)
      .sort((a, b) => (b.date === a.date ? (b.created || b.updated) - (a.created || a.updated) : b.date > a.date ? 1 : -1));
    const byCat = {};
    all.filter(t => t.type === 'expense').forEach(t => { byCat[t.category || 'Other'] = (byCat[t.category || 'Other'] || 0) + phpOf(t); });
    let cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    if (cats.length > 6) cats = [...cats.slice(0, 5), ['Everything else', sum(cats.slice(5), c => c[1])]];
    const topCat = cats.length ? cats[0][1] : 1;
    const days = [];
    shown.forEach(t => { const last = days[days.length - 1]; if (!last || last.d !== t.date) days.push({ d: t.date, list: [t] }); else last.list.push(t); });
    const tabs = seg([['all', 'All'], ['expense', 'Expenses'], ['income', 'Income']], S.moneyType, v => { S.moneyType = v; render(); });
    return [
      h('div', { class: 'ph-head' },
        h('div', { class: 'monthnav' },
          h('button', { class: 'ib', type: 'button', 'aria-label': 'Previous month', onclick: () => { S.month = shiftMonth(S.month, -1); render(); } }, icon('left')),
          h('b', { text: monthLabel(m) }),
          h('button', { class: 'ib', type: 'button', 'aria-label': 'Next month', onclick: () => { S.month = shiftMonth(S.month, 1); render(); } }, icon('chevron'))),
        tabs),
      h('div', { class: 'kpis' },
        kpi('in', 'Income', money(inc), plural(all.filter(t => t.type === 'income').length, 'entry', 'entries')),
        kpi('out', 'Expenses', money(exp), plural(all.filter(t => t.type === 'expense').length, 'entry', 'entries')),
        kpi('wallet', 'Net', money(inc - exp), 'In pesos', inc - exp > 0 ? 'pos' : ''),
        kpi('briefcase', 'Business expenses', money(sum(all.filter(t => t.type === 'expense' && t.scope === 'business'), phpOf)), 'Keep receipts for these')),
      cats.length && S.moneyType !== 'income' ? panel('Where your money went', h('small', { text: monthLabel(m, true) }), h('div', { class: 'brk' }, cats.map(([c, v]) => {
        const fill = h('div', { class: 'fill' });
        fill.style.width = Math.max(2, v / topCat * 100) + '%';
        return h('div', { class: 'brk-row' }, h('span', { text: c }), h('span', { text: money(v) }), h('div', { class: 'track', role: 'img', 'aria-label': `${c}: ${money(v)}, ${Math.round(v / (exp || 1) * 100)}% of expenses` }, fill));
      }))) : null,
      shown.length ? panel(null, null, days.map(d => [h('div', { class: 'dayhead', text: fmtD(d.d) }), h('div', { class: 'rows' }, d.list.map(txnRow))]))
        : emptyHint('wallet', `Nothing in ${monthLabel(m)}`, 'Log what you spend and receive. It takes a few seconds and shows you where your money goes.', 'Add entry', () => openTxnEditor(null, S.moneyType === 'income' ? 'income' : 'expense')),
    ].filter(Boolean);
  };

  function openTxnEditor(id, type) {
    const st = S.doc.settings;
    const src = id ? byId('txns', id) : null;
    const t = src ? clone(src) : { id: uid(), type: type || 'expense', date: today(), amount: '', currency: 'PHP', php: '', category: '', account: st.accounts[0] || '', scope: type === 'income' ? 'business' : 'personal', note: '', att: '', created: Date.now() };
    let att = t.att || '';
    const added = [];
    const cats = () => (typeSeg.value === 'income' ? INC_CATS : EXP_CATS);
    const amt = amountInput(t.amount, { class: 'in amount', 'aria-label': 'Amount' });
    const cur = sel(CURRENCIES, t.currency, { 'aria-label': 'Currency' });
    const php = amountInput(t.php, { placeholder: 'Amount in pesos' });
    const phpWrap = lab('In pesos', php, 'What it came to in PHP, so your totals stay in pesos.');
    const date = inp({ type: 'date', value: t.date });
    const catSet = chipset([], t.category);
    const accSet = chipset(st.accounts, t.account);
    const scope = seg([['personal', 'Personal'], ['business', 'Business']], t.scope || 'personal');
    const note = inp({ value: t.note || '', placeholder: 'What was it for?', maxlength: '200' });
    const typeSeg = seg([['expense', 'Expense'], ['income', 'Income']], t.type, v => {
      catSet.setOptions(cats(), cats().includes(catSet.value) ? catSet.value : '');
      if (!src) scope.querySelector(`[data-v="${v === 'income' ? 'business' : 'personal'}"]`).click();
    }, 'big');
    catSet.setOptions(cats(), t.category);
    const paintPhp = () => { phpWrap.hidden = cur.value === 'PHP'; };
    cur.addEventListener('change', paintPhp);
    paintPhp();
    const photo = h('div', { class: 'photos' });
    const paintPhoto = () => photo.replaceChildren(att
      ? h('div', { class: 'ph' }, (() => { const i = attImg(att); i.addEventListener('click', () => openViewer(i.src)); return i; })(),
        h('button', { class: 'x', type: 'button', 'aria-label': 'Remove receipt', onclick: () => { att = ''; paintPhoto(); } }, icon('x')))
      : h('button', { class: 'addph', type: 'button', onclick: async () => {
        const [f] = await pickFiles('image/*');
        if (!f) return;
        try { att = await putAtt(await shrinkImage(f)); added.push(att); paintPhoto(); } catch { toast('Could not read that photo'); }
      } }, icon('image'), 'Add receipt'));
    paintPhoto();
    const errEl = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      const a = round2(num(amt.value));
      if (a <= 0) { errEl.textContent = 'Enter an amount.'; amt.focus(); return; }
      if (!isDate(date.value)) { errEl.textContent = 'Pick a date.'; return; }
      const next = { ...t, type: typeSeg.value, amount: a, currency: cur.value, php: cur.value === 'PHP' ? a : round2(num(php.value)), date: date.value, category: catSet.value || 'Other', account: accSet.value || '', scope: scope.value, note: note.value.trim(), att };
      const dropped = [src && src.att && src.att !== att ? src.att : null, ...added.filter(x => x !== att)];
      added.length = 0;
      upsert('txns', next);
      await dropAtts(dropped);
      if (await commit(src ? 'Saved' : next.type === 'income' ? 'Income added' : 'Expense added')) { S.month = monthOf(next.date); closeSheet(); render(); }
    });
    const del = src ? h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete', onclick: () => confirmSheet('Delete this entry?', src.invoiceId ? 'It was recorded from an invoice payment. The invoice will go back to unpaid.' : 'This entry will be removed from your records.', 'Delete', async () => {
      remove('txns', src.id);
      const inv = src.invoiceId && byId('invoices', src.invoiceId);
      if (inv && inv.txnId === src.id) upsert('invoices', { ...inv, status: 'sent', paidAt: '', txnId: '' });
      const bill = src.billId && byId('bills', src.billId);
      if (bill) { const paid = { ...(bill.paid || {}) }; for (const k of Object.keys(paid)) if (paid[k] === src.id) delete paid[k]; upsert('bills', { ...bill, paid }); }
      await dropAtts([src.att]);
      if (await commit('Deleted')) closeSheet();
    }, () => openTxnEditor(id)) }, icon('trash')) : null;
    openSheet({
      title: src ? 'Edit entry' : 'New entry',
      body: h('div', { class: 'form' },
        typeSeg,
        h('div', { class: 'money-in' }, amt, cur),
        phpWrap,
        lab('Date', date),
        grp('Category', catSet),
        grp('Account', accSet),
        grp('Type', scope, 'Mark work costs as Business to see them separately.'),
        lab('Note', note),
        grp('Receipt', photo),
        errEl),
      foot: [del, h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save],
      onClose: () => { if (added.length) dropAtts(added.splice(0)); },
    });
  }

  /* ---- bills ---- */
  PAGES.bills = () => {
    const bills = live('bills').map(b => ({ b, s: billState(b) }));
    const active = bills.filter(x => !(x.b.repeat === 'once' && x.s.paid));
    const monthly = sum(live('bills').filter(b => b.currency === 'PHP' && b.repeat !== 'once'), b => (b.repeat === 'yearly' ? num(b.amount) / 12 : num(b.amount)));
    const order = x => (x.s.paidPrev || x.s.paid ? 1 : 0) * 1e9 + daysFrom(today(), x.s.due);
    const dueSoon = active.filter(x => !x.s.paidPrev && daysFrom(today(), x.s.due) <= 7);
    return [
      h('div', { class: 'kpis' },
        kpi('bill', 'Bills per month', money(monthly), `${live('bills').filter(b => b.repeat !== 'once').length} recurring`),
        kpi('alert', 'Due this week', String(dueSoon.length), dueSoon.length ? money(sum(dueSoon.filter(x => x.b.currency === 'PHP'), x => num(x.b.amount))) : 'Nothing urgent')),
      bills.length
        ? panel('Your bills', h('button', { class: 'textbtn', type: 'button', onclick: exportIcs }, 'Add to Calendar'),
          h('div', { class: 'rows' }, active.sort((a, b) => order(a) - order(b)).map(({ b, s }) => billRow(b, s))))
        : emptyHint('bill', 'No bills yet', 'Add electricity, water, internet, rent, subscriptions and loans. You’ll see what’s due and can mark them paid in one tap.', 'Add bill', () => openBillEditor()),
    ];
  };
  async function payBill(id) {
    const b = byId('bills', id);
    const s = billCycle(b);
    if (s.paid || s.paidPrev) return;
    const tx = upsert('txns', {
      id: uid(), type: 'expense', date: today(), amount: round2(num(b.amount)), currency: b.currency, php: b.currency === 'PHP' ? round2(num(b.amount)) : '',
      category: b.category || 'Bills & utilities', account: b.account || '', scope: b.scope || 'personal', note: b.name, billId: b.id, created: Date.now(),
    });
    upsert('bills', { ...b, paid: { ...(b.paid || {}), [s.key]: tx.id } });
    await commit(`${b.name} marked paid`);
  }
  function openBillEditor(id) {
    const st = S.doc.settings;
    const src = id ? byId('bills', id) : null;
    const b = src ? clone(src) : { id: uid(), name: '', amount: '', currency: 'PHP', repeat: 'monthly', day: String(new Date().getDate()), date: today(), account: st.accounts[0] || '', category: 'Bills & utilities', scope: 'personal', notes: '', paid: {}, created: Date.now() };
    const name = inp({ value: b.name, placeholder: 'For example Electricity, Internet, Rent', maxlength: '80' });
    const amt = amountInput(b.amount);
    const cur = sel(CURRENCIES, b.currency);
    const day = sel(Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)]), String(b.day || 1));
    const date = inp({ type: 'date', value: b.date || today() });
    const dayWrap = lab('Due every month on day', day, 'For days 29–31, shorter months use their last day.');
    const dateWrap = lab('Due date', date);
    const repeat = seg([['monthly', 'Monthly'], ['yearly', 'Yearly'], ['once', 'Once']], b.repeat, () => paint());
    const paint = () => { dayWrap.hidden = repeat.value !== 'monthly'; dateWrap.hidden = repeat.value === 'monthly'; };
    paint();
    const acc = chipset(st.accounts, b.account);
    const cat = chipset(EXP_CATS, b.category);
    const scope = seg([['personal', 'Personal'], ['business', 'Business']], b.scope || 'personal');
    const notes = inp({ value: b.notes || '', placeholder: 'Account no. or reference (optional)', maxlength: '200' });
    const errEl = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      if (!name.value.trim()) { errEl.textContent = 'Give the bill a name.'; name.focus(); return; }
      if (num(amt.value) <= 0) { errEl.textContent = 'Enter the usual amount.'; return; }
      upsert('bills', { ...b, name: name.value.trim(), amount: round2(num(amt.value)), currency: cur.value, repeat: repeat.value, day: day.value, date: date.value || today(), account: acc.value, category: cat.value || 'Bills & utilities', scope: scope.value, notes: notes.value.trim() });
      if (await commit(src ? 'Bill saved' : 'Bill added')) closeSheet();
    });
    let extra = null;
    if (src) {
      const keys = Object.keys(src.paid || {}).sort().reverse();
      if (keys.length) {
        const k = keys[0];
        extra = grp('Last payment', h('div', { class: 'adds' }, h('button', { class: 'btn', type: 'button', onclick: async () => {
          const paid = { ...(src.paid || {}) };
          const txId = paid[k];
          delete paid[k];
          if (txId && byId('txns', txId)) remove('txns', txId);
          upsert('bills', { ...src, paid });
          if (await commit('Marked unpaid')) closeSheet();
        } }, icon('undo'), `Undo payment for ${k === 'once' ? 'this bill' : /^\d{4}$/.test(k) ? k : monthLabel(k)}`)));
      }
    }
    openSheet({
      title: src ? src.name : 'New bill',
      ic: h('span', { class: 'ic c-bill' }, icon('bill')),
      body: h('div', { class: 'form' },
        lab('Name', name),
        grp('Usual amount', h('div', { class: 'money-in' }, amt, cur)),
        grp('Repeats', repeat), dayWrap, dateWrap,
        grp('Paid from', acc), grp('Category', cat), grp('Type', scope), lab('Notes', notes), extra, errEl),
      foot: [src ? h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete bill', onclick: () => confirmSheet('Delete this bill?', 'Past payments stay in your expenses.', 'Delete', async () => { remove('bills', src.id); if (await commit('Bill deleted')) closeSheet(); }, () => openBillEditor(id)) }, icon('trash')) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save],
    });
  }
  function exportIcs() {
    const esc = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Workspace//Bills//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Bills'];
    live('bills').forEach(b => {
      const c = billCycle(b);
      if (b.repeat === 'once' && c.paid) return;
      let start = c.due;
      let rule = null;
      if (b.repeat === 'monthly') {
        const d = +b.day || 1;
        if (d > 28) { const mm = monthOf(start); start = `${mm}-${pad(daysInMonth(mm))}`; rule = 'FREQ=MONTHLY;BYMONTHDAY=-1'; }
        else rule = `FREQ=MONTHLY;BYMONTHDAY=${d}`;
      } else if (b.repeat === 'yearly') rule = 'FREQ=YEARLY';
      const dt = start.replace(/-/g, '');
      lines.push('BEGIN:VEVENT', `UID:${b.id}@workspace`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dt}`, `DTEND;VALUE=DATE:${addDays(start, 1).replace(/-/g, '')}`,
        `SUMMARY:${esc(`Pay ${b.name} (${money(b.amount, b.currency)})`)}`, rule ? `RRULE:${rule}` : null,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${b.name} is due`)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    download('bills.ics', lines.filter(Boolean).join('\r\n') + '\r\n', 'text/calendar');
    toast('Calendar file ready. Open it to add your bills.');
  }

  /* ---- clients ---- */
  PAGES.clients = () => {
    const clients = live('clients').sort((a, b) => a.name.localeCompare(b.name));
    if (!clients.length) return emptyHint('family', 'No clients yet', 'Save each client’s details once. New invoices fill them in for you.', 'Add client', () => openClientEditor());
    return panel(null, null, h('div', { class: 'rows' }, clients.map(c => {
      const invs = live('invoices').filter(i => i.clientId === c.id);
      const open = invs.filter(i => ['sent', 'overdue'].includes(invStatus(i)));
      return h('button', { class: 'row', type: 'button', onclick: () => openClient(c.id) },
        h('span', { class: 'ic c-client' }, icon('user')),
        h('span', { class: 'tx' }, h('b', { text: c.name }), h('small', { text: c.email || c.contact || `${invs.length} invoice${invs.length === 1 ? '' : 's'}` })),
        h('span', { class: 'amt' }, open.length ? byCurrency(open, i => invTotals(i).total) : '', h('small', { text: open.length ? 'Unpaid' : `${invs.length} invoice${invs.length === 1 ? '' : 's'}` })));
    })));
  };
  function openClient(id) {
    const c = byId('clients', id);
    const invs = live('invoices').filter(i => i.clientId === id).sort((a, b) => (b.issued > a.issued ? 1 : -1));
    const paid = invs.filter(i => i.status === 'paid');
    const open = invs.filter(i => ['sent', 'overdue'].includes(invStatus(i)));
    openSheet({
      title: c.name,
      ic: h('span', { class: 'ic c-client' }, icon('user')),
      body: h('div', { class: 'stack' },
        h('div', { class: 'kpis' }, kpi('check', 'Paid', paid.length ? byCurrency(paid, i => invTotals(i).total) : '—', `${paid.length} invoices`), kpi('invoice', 'Unpaid', open.length ? byCurrency(open, i => invTotals(i).total) : '—', `${open.length} invoices`)),
        [c.contact, c.email, c.address, c.notes].some(Boolean) ? h('div', { class: 'notes', text: [c.contact, c.email, c.address, c.notes].filter(Boolean).join('\n') }) : null,
        invs.length ? h('div', { class: 'rows' }, invs.map(invRow)) : h('p', { class: 'muted', text: 'No invoices for this client yet.' })),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => openClientEditor(id) }, icon('edit'), 'Edit'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { openInvoiceEditor(); const s = $('#sheet select'); if (s) { s.value = id; s.dispatchEvent(new Event('change')); } } }, icon('plus'), 'New invoice')],
    });
  }
  function openClientEditor(id) {
    const src = id ? byId('clients', id) : null;
    const c = src ? clone(src) : { id: uid(), name: '', contact: '', email: '', address: '', currency: S.doc.profile.currency || 'USD', rate: '', notes: '', created: Date.now() };
    const name = inp({ value: c.name, placeholder: 'Client or company name', maxlength: '120' });
    const contact = inp({ value: c.contact, placeholder: 'Contact person (optional)', maxlength: '120' });
    const email = inp({ type: 'email', value: c.email, placeholder: 'billing@example.com', maxlength: '160' });
    const addr = h('textarea', { class: 'in', rows: '3', maxlength: '400', placeholder: 'Billing address' }); addr.value = c.address || '';
    const cur = sel(CURRENCIES, c.currency);
    const rate = amountInput(c.rate, { placeholder: 'Optional' });
    const notes = h('textarea', { class: 'in', rows: '2', maxlength: '1000' }); notes.value = c.notes || '';
    const errEl = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      if (!name.value.trim()) { errEl.textContent = 'Enter a name.'; name.focus(); return; }
      upsert('clients', { ...c, name: name.value.trim(), contact: contact.value.trim(), email: email.value.trim(), address: addr.value.trim(), currency: cur.value, rate: num(rate.value) || '', notes: notes.value.trim() });
      if (await commit(src ? 'Client saved' : 'Client added')) { closeSheet(); if (S.view !== 'clients') go('clients'); }
    });
    openSheet({
      title: src ? 'Edit client' : 'New client',
      body: h('div', { class: 'form' }, lab('Name', name), lab('Contact person', contact), lab('Email', email), lab('Address', addr),
        h('div', { class: 'grid2' }, lab('Currency', cur), lab('Default rate', rate)), lab('Notes', notes), errEl),
      foot: [src ? h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete client', onclick: () => confirmSheet('Delete this client?', 'Their invoices are kept.', 'Delete', async () => { remove('clients', src.id); if (await commit('Client deleted')) closeSheet(); }, () => openClientEditor(id)) }, icon('trash')) : null,
        h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save],
    });
  }

  /* ---- vault (IDs, personal, family) ---- */
  const VCATS = { id: { label: 'IDs', icon: 'id' }, personal: { label: 'Personal', icon: 'user' }, family: { label: 'Family', icon: 'family' }, other: { label: 'Notes', icon: 'note' } };
  const VORDER = ['id', 'personal', 'family', 'other'];
  const SC = 'secret', DT = 'date';
  const TPL = {
    passport: { cat: 'id', icon: 'passport', title: 'Passport', fields: [['Passport no.', SC], ['Name as printed'], ['Date of issue', DT], ['Expiry date', DT], ['Issuing authority']] },
    philsys: { cat: 'id', title: 'National ID (PhilSys)', fields: [['PhilSys Card Number (PCN)', SC], ['PhilSys Number (PSN)', SC]] },
    sss: { cat: 'id', title: 'SSS', fields: [['SS number', SC]] },
    philhealth: { cat: 'id', icon: 'health', title: 'PhilHealth', fields: [['PhilHealth ID (PIN)', SC]] },
    pagibig: { cat: 'id', title: 'Pag-IBIG', fields: [['MID number', SC]] },
    tin: { cat: 'id', title: 'TIN', fields: [['TIN', SC], ['RDO code']] },
    umid: { cat: 'id', title: 'UMID', fields: [['CRN', SC]] },
    license: { cat: 'id', icon: 'car', title: "Driver's license", fields: [['License no.', SC], ['Expiry date', DT], ['DL codes / restrictions']] },
    otherid: { cat: 'id', title: 'Other ID', fields: [['ID number', SC], ['Expiry date', DT]] },
    bank: { cat: 'other', icon: 'bank', title: 'Bank account', fields: [['Bank'], ['Account name'], ['Account no.', SC]] },
    about: { cat: 'personal', icon: 'user', title: 'About me', fields: [['Full legal name'], ['Date of birth', DT], ['Place of birth']] },
    address: { cat: 'personal', icon: 'home', title: 'Address', fields: [['House no. / Street'], ['Barangay'], ['City / Municipality'], ['Province'], ['ZIP code']] },
    parent: { cat: 'family', title: 'Parent', fields: [['Full name'], ['Relationship'], ['Date of birth', DT], ['Place of birth'], ['Mobile no.']] },
    sibling: { cat: 'family', title: 'Sibling', fields: [['Full name'], ['Relationship'], ['Date of birth', DT], ['Mobile no.']] },
    child: { cat: 'family', icon: 'child', title: 'Child', fields: [['Full name'], ['Relationship'], ['Date of birth', DT], ['Place of birth']] },
    note: { cat: 'other', icon: 'note', title: 'Secure note', fields: [] },
  };
  const TPL_GROUPS = [['IDs & numbers', ['passport', 'philsys', 'sss', 'philhealth', 'pagibig', 'tin', 'umid', 'license', 'otherid']], ['Personal', ['about', 'address']], ['Family', ['parent', 'sibling', 'child']], ['Other', ['bank', 'note']]];
  const vIcon = it => (TPL[it.tpl] && TPL[it.tpl].icon) || VCATS[it.cat].icon;
  const isExpiry = f => f.k === DT && /expir|valid until|validity/i.test(f.l);
  const isBirth = f => f.k === DT && /birth|born|birthday/i.test(f.l);
  function ageOf(v) {
    if (!isDate(v)) return null;
    const [y, m, d] = v.split('-').map(Number);
    const n = new Date();
    let a = n.getFullYear() - y;
    if (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--;
    return a >= 0 && a < 130 ? a : null;
  }
  function expiryOf(v) {
    if (!isDate(v)) return null;
    const days = daysFrom(today(), v);
    if (days < 0) return { tone: 'bad', text: 'Expired', long: `Expired ${fmtD(v)}` };
    if (days === 0) return { tone: 'bad', text: 'Expires today', long: 'Expires today' };
    if (days <= 180) { const t = days <= 60 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.round(days / 30)} months`; return { tone: 'warn', text: `Expires in ${t}`, long: `Expires in ${t}` }; }
    const yrs = days / 365.25;
    return { tone: 'ok', text: 'Valid', long: yrs >= 2 ? `Valid for ${Math.floor(yrs)} more years` : 'Valid for over a year' };
  }
  const itemExpiry = it => { const f = (it.fields || []).find(x => isExpiry(x) && x.v); const e = f && expiryOf(f.v); return e && e.tone !== 'ok' ? e : null; };
  const dots = s => '•'.repeat(Math.min(12, Math.max(6, s.length)));
  const tail = v => '•••• ' + v.replace(/[\s-]/g, '').slice(-4);
  function vSubtitle(it) {
    const fs = it.fields || [];
    if (it.cat === 'family') {
      const rel = fs.find(f => /relationship/i.test(f.l) && f.v);
      const dob = fs.find(f => isBirth(f) && f.v);
      const age = dob && ageOf(dob.v);
      const parts = [rel && rel.v, age != null && `Age ${age}`].filter(Boolean);
      if (parts.length) return parts.join(' · ');
    }
    const sec = fs.find(f => f.k === SC && f.v);
    if (sec) return tail(sec.v);
    const any = fs.find(f => f.v);
    if (any) return any.k === DT ? fmtD(any.v) : any.v;
    return it.notes ? it.notes.split('\n')[0] : 'No details yet';
  }
  const vHay = it => [it.title, it.notes, ...(it.fields || []).flatMap(f => [f.l, f.v, f.k === DT ? fmtD(f.v) : ''])].join(' ').toLowerCase();

  PAGES.vault = () => {
    const items = live('vault');
    const counts = { all: items.length };
    items.forEach(i => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
    const q = S.vaultQ.trim().toLowerCase();
    const shown = items.filter(i => (S.vaultCat === 'all' || i.cat === S.vaultCat) && (!q || q.split(/\s+/).every(w => vHay(i).includes(w))))
      .sort((a, b) => VORDER.indexOf(a.cat) - VORDER.indexOf(b.cat) || a.title.localeCompare(b.title));
    const search = inp({ type: 'search', value: S.vaultQ, placeholder: 'Search your vault', 'aria-label': 'Search your vault' });
    search.addEventListener('input', () => { S.vaultQ = search.value; const pos = search.selectionStart; render(); const s2 = $('#page input[type=search]'); if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); } });
    const card = it => {
      const exp = itemExpiry(it);
      return h('button', { class: 'item', type: 'button', onclick: () => openVaultItem(it.id) },
        h('span', { class: 'ic c-' + it.cat }, icon(vIcon(it))),
        h('span', { class: 'tx' }, h('b', { text: it.title || 'Untitled' }), h('small', { text: vSubtitle(it) })),
        exp ? h('span', { class: 'badge ' + exp.tone, text: exp.text }) : null,
        (it.photos || []).length ? h('span', { class: 'pc' }, icon('image'), it.photos.length) : null,
        icon('chevron', 'chev'));
    };
    let list;
    if (!items.length) {
      list = h('div', { class: 'empty' }, h('div', { class: 'ic c-id' }, icon('shield')), h('h2', { text: 'Your vault' }),
        h('p', { text: 'IDs, passport, addresses and family details. Numbers stay hidden until you tap them.' }),
        h('div', { class: 'quick' }, ['passport', 'philsys', 'sss', 'philhealth', 'pagibig', 'tin', 'about', 'address', 'child'].map(k =>
          h('button', { class: 'btn', type: 'button', onclick: () => openVaultEditor(null, k) }, icon(TPL[k].icon || VCATS[TPL[k].cat].icon), TPL[k].title))));
    } else if (!shown.length) list = h('p', { class: 'none', text: 'No matches.' });
    else if (S.vaultCat !== 'all' || q) list = h('div', { class: 'grid' }, shown.map(card));
    else list = VORDER.filter(c => shown.some(i => i.cat === c)).map(c => h('section', { class: 'group' }, h('h3', { text: VCATS[c].label }), h('div', { class: 'grid' }, shown.filter(i => i.cat === c).map(card))));
    return [
      h('label', { class: 'search' }, h('span', {}, icon('search')), h('span', { class: 'vh', text: 'Search' }), search),
      h('nav', { class: 'chips', 'aria-label': 'Vault categories' }, ['all', ...VORDER].map(c => h('button', { class: 'chip' + (S.vaultCat === c ? ' on' : ''), type: 'button', 'aria-pressed': String(S.vaultCat === c), onclick: () => { S.vaultCat = c; render(); } },
        c === 'all' ? 'All' : VCATS[c].label, h('span', { class: 'n', text: counts[c] || 0 })))),
      h('div', {}, list),
      h('p', { class: 'fine' }, 'Have a backup from the old Vault page? ', h('button', { class: 'textbtn', type: 'button', onclick: importOldVault }, 'Import it')),
    ];
  };
  function vFieldRow(f) {
    const secret = f.k === SC;
    const shownText = f.k === DT ? fmtD(f.v) : f.v;
    const val = h('span', { class: 'val' + (secret || (/\d{4}/.test(f.v) && f.k !== DT) ? ' mono' : '') + (secret ? ' masked' : '') });
    val.textContent = secret ? dots(shownText) : shownText;
    const extra = [];
    if (isBirth(f)) { const a = ageOf(f.v); if (a != null) val.append(h('span', { class: 'age', text: ` · age ${a}` })); }
    if (isExpiry(f)) { const e = expiryOf(f.v); if (e) extra.push(h('span', { class: 'badge ' + e.tone, text: e.long })); }
    const btns = [];
    if (secret) {
      const eye = h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Show ' + f.l, 'aria-pressed': 'false' }, icon('eye'));
      eye.addEventListener('click', () => {
        const masked = val.classList.toggle('masked');
        val.textContent = masked ? dots(shownText) : shownText;
        eye.replaceChildren(icon(masked ? 'eye' : 'eyeoff'));
        eye.setAttribute('aria-pressed', String(!masked));
        eye.setAttribute('aria-label', (masked ? 'Show ' : 'Hide ') + f.l);
      });
      btns.push(eye);
    }
    btns.push(h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Copy ' + f.l, onclick: () => copy(f.k === DT ? shownText : f.v) }, icon('copy')));
    return h('div', { class: 'frow' }, h('div', { class: 'fl' }, h('small', { text: f.l }), val, extra), h('div', { class: 'fb' }, btns));
  }
  function openVaultItem(id) {
    const it = byId('vault', id);
    if (!it) return;
    const rows = (it.fields || []).filter(f => f.v);
    openSheet({
      title: it.title || 'Untitled',
      ic: h('span', { class: 'ic c-' + it.cat }, icon(vIcon(it))),
      body: [
        rows.length ? h('div', { class: 'fields' }, rows.map(vFieldRow)) : h('p', { class: 'muted', text: 'No details yet. Tap Edit to add some.' }),
        (it.photos || []).length ? [h('div', { class: 'sec', text: 'Photos' }), h('div', { class: 'photos' }, it.photos.map((p, i) => {
          const img = attImg(p);
          return h('button', { class: 'ph', type: 'button', 'aria-label': `Open photo ${i + 1}`, onclick: () => img.src && openViewer(img.src) }, img);
        }))] : null,
        it.notes ? [h('div', { class: 'sec', text: 'Notes' }), h('div', { class: 'notes', text: it.notes })] : null,
        h('p', { class: 'meta', text: it.updated ? `Updated ${new Date(it.updated).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` : '' }),
      ],
      foot: [h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete', onclick: () => confirmSheet('Delete this item?', `“${it.title || 'Untitled'}” will be removed from your vault.`, 'Delete', async () => { remove('vault', id); await dropAtts(it.photos || []); if (await commit('Deleted')) closeSheet(); }, () => openVaultItem(id)) }, icon('trash')),
        h('button', { class: 'btn primary', type: 'button', onclick: () => openVaultEditor(id) }, icon('edit'), 'Edit')],
    });
  }
  function openVaultPicker() {
    openSheet({
      title: 'Add to vault',
      body: TPL_GROUPS.map(([label, keys]) => [h('div', { class: 'sec', text: label }),
        h('div', { class: 'tpls' }, keys.map(k => h('button', { class: 'tpl', type: 'button', onclick: () => openVaultEditor(null, k) },
          h('span', { class: 'ic c-' + TPL[k].cat }, icon(TPL[k].icon || VCATS[TPL[k].cat].icon)), TPL[k].title)))]),
    });
  }
  function vFieldEditor(f) {
    const row = h('div', { class: 'erow' });
    row.dataset.k = f.k || 'text';
    const l = h('input', { class: 'in lab', type: 'text', value: f.l, placeholder: 'Label', 'aria-label': 'Field label', autocomplete: 'off', maxlength: '60' });
    const isD = row.dataset.k === DT;
    const v = h('input', { class: 'in val-in', type: isD ? 'date' : 'text', value: f.v, placeholder: isD ? '' : 'Value', 'aria-label': f.l || 'Value', autocomplete: 'off', autocapitalize: row.dataset.k === SC ? 'characters' : 'sentences', spellcheck: 'false', maxlength: '500' });
    l.addEventListener('input', () => v.setAttribute('aria-label', l.value || 'Value'));
    const rb = h('div', { class: 'rb' });
    if (!isD) {
      const m = h('button', { class: 'ib sm', type: 'button', title: 'Hide this value until tapped' });
      const paint = () => { const on = row.dataset.k === SC; m.classList.toggle('on', on); m.replaceChildren(icon(on ? 'eyeoff' : 'eye')); m.setAttribute('aria-label', on ? 'Hidden by default (tap to always show)' : 'Always shown (tap to hide by default)'); m.setAttribute('aria-pressed', String(on)); };
      m.addEventListener('click', () => { row.dataset.k = row.dataset.k === SC ? 'text' : SC; paint(); });
      paint();
      rb.append(m);
    }
    rb.append(h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Remove field', onclick: () => row.remove() }, icon('trash')));
    row.append(l, rb, v);
    row.read = () => ({ l: l.value.trim(), v: v.value.trim(), k: row.dataset.k });
    return row;
  }
  function openVaultEditor(id, tplKey) {
    const isNew = !id;
    const t = TPL[tplKey] || TPL.note;
    const it = isNew ? { id: uid(), tpl: TPL[tplKey] ? tplKey : 'note', cat: t.cat, title: t.title, fields: t.fields.map(([l, k]) => ({ l, v: '', k: k || 'text' })), notes: '', photos: [], created: Date.now() } : clone(byId('vault', id));
    const title = inp({ value: it.title, placeholder: 'Title', maxlength: '80', 'aria-label': 'Title' });
    const cat = sel(VORDER.map(c => [c, VCATS[c].label]), it.cat, { 'aria-label': 'Category' });
    const flist = h('div');
    (it.fields || []).forEach(f => flist.append(vFieldEditor(f)));
    const addField = k => { const r = vFieldEditor({ l: '', v: '', k }); flist.append(r); $('.lab', r).focus(); };
    const notes = h('textarea', { class: 'in', rows: '4', placeholder: 'Anything else worth keeping…', 'aria-label': 'Notes', maxlength: '5000' });
    notes.value = it.notes || '';
    let photos = (it.photos || []).slice();
    const added = [];
    const pgrid = h('div', { class: 'photos' });
    const paintPhotos = () => pgrid.replaceChildren(
      ...photos.map(p => h('div', { class: 'ph' }, attImg(p), h('button', { class: 'x', type: 'button', 'aria-label': 'Remove photo', onclick: () => { photos = photos.filter(x => x !== p); paintPhotos(); } }, icon('x')))),
      photos.length < 6 ? h('button', { class: 'addph', type: 'button', onclick: async () => {
        const files = (await pickFiles('image/*', true)).slice(0, 6 - photos.length);
        for (const f of files) { try { const a = await putAtt(await shrinkImage(f)); photos.push(a); added.push(a); } catch { toast('Could not read that photo'); } }
        paintPhotos();
      } }, icon('image'), 'Add photo') : null);
    paintPhotos();
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      const fields = $$('.erow', flist).map(r => r.read()).filter(f => f.l || f.v).map(f => ({ ...f, l: f.l || 'Field' }));
      const tplTitle = TPL[it.tpl] && TPL[it.tpl].title;
      const nm = fields.find(f => /^full (legal )?name$/i.test(f.l) && f.v);
      let tt = title.value.trim();
      if (cat.value === 'family' && nm && (!tt || tt === tplTitle)) tt = nm.v;
      const before = isNew ? [] : (byId('vault', id).photos || []);
      upsert('vault', { ...it, title: tt || tplTitle || 'Untitled', cat: cat.value, fields, notes: notes.value.trim(), photos });
      const dropped = [...before.filter(p => !photos.includes(p)), ...added.filter(p => !photos.includes(p))];
      added.length = 0;
      await dropAtts(dropped);
      busy(save, true, 'Saving…');
      const ok = await commit(isNew ? 'Added' : 'Saved');
      busy(save, false);
      if (ok) openVaultItem(it.id);
    });
    openSheet({
      title: isNew ? `New ${it.title}` : 'Edit',
      body: h('div', { class: 'stack' },
        h('div', {}, h('span', { class: 'flabel', text: 'Title' }), title),
        h('div', {}, h('span', { class: 'flabel', text: 'Category' }), cat),
        h('div', {}, h('span', { class: 'flabel', text: 'Details' }), flist,
          h('div', { class: 'adds' },
            h('button', { class: 'btn', type: 'button', onclick: () => addField('text') }, icon('plus'), 'Field'),
            h('button', { class: 'btn', type: 'button', onclick: () => addField(SC) }, icon('eyeoff'), 'Hidden'),
            h('button', { class: 'btn', type: 'button', onclick: () => addField(DT) }, icon('calendar'), 'Date'))),
        h('div', {}, h('span', { class: 'flabel', text: 'Photos (front and back of an ID, for example)' }), pgrid),
        h('div', {}, h('span', { class: 'flabel', text: 'Notes' }), notes)),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => (isNew ? closeSheet() : openVaultItem(id)) }, 'Cancel'), save],
      onClose: () => { if (added.length) dropAtts(added.splice(0)); },
    });
  }
  async function importOldVault() {
    const [f] = await pickFiles('.json,application/json');
    if (!f) return;
    let env;
    try { env = JSON.parse(await f.text()); } catch { env = null; }
    if (!env || env.app !== 'pa-vault' || !env.kdf || !env.wrap || !env.content) { toast('That is not a Vault backup file'); return; }
    const pass = inp({ type: 'password', autocomplete: 'current-password', placeholder: 'Passphrase of the old Vault', 'aria-label': 'Old Vault passphrase' });
    const errEl = h('p', { class: 'err', role: 'alert' });
    const go_ = h('button', { class: 'btn primary', type: 'button' }, 'Import');
    go_.addEventListener('click', async () => {
      if (!pass.value) return;
      busy(go_, true, 'Importing…');
      try {
        const base = await crypto.subtle.importKey('raw', enc.encode(pass.value.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
        const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(env.kdf.salt), iterations: Math.min(5e6, Math.max(1e5, +env.kdf.iter || ITER)) }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        let raw;
        try { raw = await unseal(kek, env.wrap, enc.encode('pa-vault/v1/wrap')); } catch { throw err('wrong'); }
        const dk = await importDK(raw); raw.fill(0);
        const data = JSON.parse(dec.decode(await unseal(dk, env.content, enc.encode('pa-vault/v1/data'))));
        let n = 0;
        for (const old of (data.items || [])) {
          const photos = [];
          for (const p of (old.photos || [])) if (p && typeof p.data === 'string' && p.data.startsWith('data:image/')) photos.push(await putAtt(p.data));
          upsert('vault', { id: uid(), tpl: TPL[old.tpl] ? old.tpl : 'note', cat: VCATS[old.cat] ? old.cat : 'other', title: String(old.title || 'Untitled'),
            fields: (old.fields || []).map(x => ({ l: String(x.l || ''), v: String(x.v || ''), k: [SC, DT].includes(x.k) ? x.k : 'text' })), notes: String(old.notes || ''), photos, created: Date.now() });
          n++;
        }
        if (await commit(`Imported ${n} item${n === 1 ? '' : 's'}`)) closeSheet();
      } catch (e) {
        errEl.textContent = e.code === 'wrong' ? 'Wrong passphrase for that backup.' : 'Could not import that file.';
        shake(pass);
      } finally { busy(go_, false); }
    });
    openSheet({ title: 'Import old Vault', body: h('div', { class: 'form' }, h('p', { class: 'muted', text: 'Items are copied into this vault and encrypted with your workspace passphrase.' }), pass, errEl),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), go_] });
  }

  /* ---- more + settings ---- */

  /* ======================= picker: Dragon or Tiger / Color Game / Roulette ======================= */
  const PICK = { hist: [], busy: false, mode: 'dt', cg: [], rl: [], wheel: null, run: 0 };
  const SIDES = { D: 'Dragon', T: 'Tiger' };
  // a fair coin from the browser's cryptographic random source
  const coin = () => (crypto.getRandomValues(new Uint32Array(1))[0] & 1 ? 'T' : 'D');
  // a fair 1-in-6 (rejection sampling keeps every color exactly equal)
  const die6 = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4294967292); return a[0] % 6; };
  // a fair roulette number, 0 to 36 (same rejection sampling, so all 37 are equally likely)
  const spin37 = () => { const a = new Uint32Array(1), lim = 4294967296 - (4294967296 % 37); do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % 37; };
  const RL = window.Roulette;
  const COLORS = [
    { k: 'Y', name: 'Yellow', c: '#f2c300', ink: '#1a1a1a' },
    { k: 'W', name: 'White', c: '#ffffff', ink: '#1a1a1a' },
    { k: 'P', name: 'Pink', c: '#e0559a', ink: '#ffffff' },
    { k: 'B', name: 'Blue', c: '#1f5fd1', ink: '#ffffff' },
    { k: 'R', name: 'Red', c: '#c62828', ink: '#ffffff' },
    { k: 'G', name: 'Green', c: '#1d8a4a', ink: '#ffffff' },
  ];
  const CG_MS = 2000;                 // a Color Game pick always takes exactly 2 seconds
  const CG_RING = [0, 1, 2, 5, 4, 3]; // the highlight travels around the 3 x 2 board
  const paintColor = (el, col) => { el.style.setProperty('--c', col.c); el.style.setProperty('--ink', col.ink); return el; };
  /* the dealer card (styles in dealer.css, shared with the public /picker page) */
  const SIDE_COLOR = { D: '#9e1b1b', T: '#a86c00' };
  const SPADE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C9.5 5.6 4 8.6 4 13a4 4 0 0 0 6.6 3L9 22h6l-1.6-6A4 4 0 0 0 20 13c0-4.4-5.5-7.4-8-11z"/></svg>';
  function dealerCard() {
    const idx = cls => { const e = h('span', { class: 'idx ' + cls }, 'A'); e.insertAdjacentHTML('beforeend', SPADE); return e; };
    const tilt = h('span', { class: 'tilt' },
      h('i', { class: 'back b2' }), h('i', { class: 'back b1' }),
      h('span', { class: 'dcard' }, h('img', { src: '/dealer.webp', alt: '', width: '560', height: '784', decoding: 'async' }), idx('tl'), idx('br')));
    const d = h('button', { class: 'dealer' + (calm() ? '' : ' intro'), id: 'pk-dealer', type: 'button', 'data-state': 'idle', 'aria-label': 'Tap the dealer to pick', onclick: () => pickNow() },
      tilt,
      h('span', { class: 'call', 'aria-hidden': 'true' }, h('i', { class: 'sw' }), h('span', { class: 'call-t', text: 'Tap to deal' }), h('span', { class: 'dots' }, h('i'), h('i'), h('i'))));
    setTimeout(() => d.classList.remove('intro'), 1100);
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
      d.addEventListener('pointermove', e => {
        if (calm()) return;
        const r = d.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        tilt.style.setProperty('--ry', (x * 16).toFixed(1) + 'deg'); tilt.style.setProperty('--rx', (-y * 12).toFixed(1) + 'deg');
      });
      d.addEventListener('pointerleave', () => { tilt.style.setProperty('--ry', '0deg'); tilt.style.setProperty('--rx', '0deg'); });
    }
    return d;
  }
  function dealerSays(state, name, color, anim) {
    const d = $('#pk-dealer'); if (!d) return;
    const call = $('.call', d);
    d.dataset.state = state;
    d.disabled = state === 'shuffling';
    $('.call-t', d).textContent = state === 'shuffling' ? (PICK.mode === 'rl' ? 'Spinning' : 'Shuffling') : name ? `${name}!` : 'Tap to deal';
    if (color) call.style.setProperty('--res', color);
    if (anim && !calm()) { replay(call, 'pop'); if (state === 'result') replay(d, 'hit'); }
  }
  /* the chibi: dances big over the table while picking, then jumps onto the pick and keeps dancing there */
  const DANCE = '/chibi-dance.webp', STILL = '/chibi-still.webp';
  const rider = document.createElement('img');
  rider.className = 'rider'; rider.alt = ''; rider.width = 336; rider.height = 508; rider.decoding = 'async'; rider.setAttribute('aria-hidden', 'true');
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
  // runs one 2-second pick: the highlight slows down and lands at exactly CG_MS
  function spin(steps, bar, onStep, onEnd) {
    const run = ++PICK.run, t0 = performance.now(), reduce = calm();
    let last = -1;
    const frame = now => {
      if (run !== PICK.run) return;                 // left the page or switched game
      const k = Math.min(1, (now - t0) / CG_MS);
      if (bar) bar.style.transform = `scaleX(${k})`;
      if (!reduce) { const s = Math.min(steps, Math.floor((1 - Math.pow(1 - k, 2.6)) * steps)); if (s !== last) { last = s; onStep(s); } }
      if (k < 1) { requestAnimationFrame(frame); return; }
      onEnd(reduce);
    };
    requestAnimationFrame(frame);
  }
  function pickNow() {
    if (PICK.busy || S.view !== 'pick') return;
    if (PICK.mode === 'cg') return pickColor();
    if (PICK.mode === 'rl') return pickRoulette();
    const stage = $('#pk-stage'), btn = $('#pk-btn'), out = $('#pk-out');
    if (!stage) return;
    const result = coin(), other = result === 'D' ? 'T' : 'D', N = 14;
    PICK.busy = true; btn.disabled = true;
    stage.dataset.r = ''; stage.classList.remove('won'); stage.classList.add('rolling');
    out.textContent = 'Picking…';
    ride($('#pk-fly'));
    dealerSays('shuffling', '', '', true);
    spin(N, $('#pk-bar i'), st => { const side = (N - st) % 2 ? other : result; stage.dataset.r = side; }, reduce => {
      stage.classList.remove('rolling');
      stage.dataset.r = result;
      ride($('.pk-' + result.toLowerCase(), stage), 'jump');
      if (!reduce) { replay(stage, 'won'); replay(out, 'pop'); }
      out.textContent = SIDES[result];
      dealerSays('result', SIDES[result], SIDE_COLOR[result], true);
      PICK.hist.unshift(result); if (PICK.hist.length > 60) PICK.hist.length = 60;
      paintPickStats();
      if (navigator.vibrate) navigator.vibrate(18);
      PICK.busy = false; btn.disabled = false; btn.focus({ preventScroll: true });
    });
  }
  function pickColor() {
    const board = $('#cg-board'), btn = $('#pk-btn'), out = $('#pk-out');
    if (!board) return;
    const result = die6();
    const tiles = $$('.cg-tile', board);
    const N = 26;                                   // highlight moves, slowing down toward the end
    const endPos = CG_RING.indexOf(result);
    const at = st => CG_RING[(((endPos - N + st) % 6) + 6) % 6];
    PICK.busy = true; btn.disabled = true;
    board.classList.add('live'); board.classList.remove('done');
    tiles.forEach(t => t.classList.remove('hot', 'win'));
    out.textContent = 'Picking…';
    ride($('#pk-fly'));
    dealerSays('shuffling', '', '', true);
    spin(N, $('#cg-bar i'), st => { const on = at(st); tiles.forEach((t, j) => t.classList.toggle('hot', j === on)); }, reduce => {
      tiles.forEach((t, j) => { t.classList.toggle('hot', j === result); t.classList.toggle('win', j === result); });
      board.classList.add('done');
      ride(tiles[result], 'jump');
      const col = COLORS[result];
      out.textContent = col.name;
      if (!reduce) replay(out, 'pop');
      dealerSays('result', col.name, col.c, true);
      PICK.cg.unshift(col.k); if (PICK.cg.length > 60) PICK.cg.length = 60;
      paintPickStats();
      if (navigator.vibrate) navigator.vibrate(18);
      PICK.busy = false; btn.disabled = false; btn.focus({ preventScroll: true });
    });
  }
  function pickRoulette() {
    const w = PICK.wheel, btn = $('#pk-btn'), out = $('#pk-out'), board = $('#rl-board');
    if (!w || !board) return;
    const n = spin37(), run = ++PICK.run;
    PICK.busy = true; btn.disabled = true;
    board.classList.remove('done');
    out.textContent = 'Spinning…';
    ride(w.hub);
    dealerSays('shuffling', '', '', true);
    const bar = $('#rl-bar i');
    w.spin(n, CG_MS, {
      alive: () => run === PICK.run,
      progress: k => { bar.style.transform = `scaleX(${k})`; },
      done: () => {
        const r = RL.info(n);
        board.classList.add('done');
        out.textContent = `${r.name}. ${r.tags.join(', ')}`;
        ride(w.tile, 'jump');
        dealerSays('result', r.name, r.c, true);
        PICK.rl.unshift(n); if (PICK.rl.length > 60) PICK.rl.length = 60;
        paintPickStats();
        if (navigator.vibrate) navigator.vibrate(18);
        PICK.busy = false; btn.disabled = false; btn.focus({ preventScroll: true });
      },
    });
  }
  function stopPick() { PICK.run++; PICK.busy = false; }
  function paintPickStats() {
    if (!$('#pk-stats')) return;
    if (PICK.mode === 'cg') return paintColorStats();
    if (PICK.mode === 'rl') return paintRouletteStats();
    const hs = PICK.hist, d = hs.filter(x => x === 'D').length, t = hs.length - d;
    let run = 0; while (run < hs.length && hs[run] === hs[0]) run++;
    $('#pk-stats').replaceChildren(
      h('div', {}, h('small', { text: 'Picks' }), h('b', { text: String(hs.length) })),
      h('div', {}, h('small', { text: 'Dragon' }), h('b', { class: 'pk-d', text: String(d) })),
      h('div', {}, h('small', { text: 'Tiger' }), h('b', { class: 'pk-t', text: String(t) })),
      h('div', {}, h('small', { text: 'Streak' }), h('b', { text: hs.length ? `${run} ${SIDES[hs[0]]}` : '—' })));
    $('#pk-hist').replaceChildren(...(hs.length ? hs.map((x, k) => h('span', { class: 'pk-m ' + (x === 'D' ? 'pk-d' : 'pk-t') + (k ? '' : ' last'), title: SIDES[x], text: x })) : [h('em', { text: 'Your picks show here, newest first.' })]));
    $('#pk-clear').disabled = !hs.length;
    countUp($('#pk-stats'), false);
  }
  function paintColorStats() {
    const hs = PICK.cg, byK = k => COLORS.find(c => c.k === k);
    let run = 0; while (run < hs.length && hs[run] === hs[0]) run++;
    const counts = COLORS.map(c => hs.filter(x => x === c.k).length);
    const top = Math.max(0, ...counts);
    $('#pk-stats').replaceChildren(
      h('div', {}, h('small', { text: 'Picks' }), h('b', { text: String(hs.length) })),
      h('div', {}, h('small', { text: 'Streak' }), h('b', { text: hs.length ? `${run} ${byK(hs[0]).name}` : '—' })),
      h('div', {}, h('small', { text: 'Most' }), h('b', { text: !top ? '—' : (lead => lead.length > 1 ? 'Tie' : lead[0].name)(COLORS.filter((c, i) => counts[i] === top)) })),
      h('div', {}, h('small', { text: 'Last' }), h('b', { text: hs.length ? byK(hs[0]).name : '—' })));
    $('#cg-counts').replaceChildren(...COLORS.map((c, i) => h('div', { class: 'cg-count' + (counts[i] && counts[i] === top ? ' cg-lead' : '') },
      paintColor(h('i', { 'aria-hidden': 'true' }), c), h('small', { text: c.name }), h('b', { text: String(counts[i]) }))));
    $('#pk-hist').replaceChildren(...(hs.length ? hs.map((x, k) => paintColor(h('span', { class: 'pk-m cg-m' + (k ? '' : ' last'), title: byK(x).name, text: x }), byK(x))) : [h('em', { text: 'Your picks show here, newest first.' })]));
    $('#pk-clear').disabled = !hs.length;
    countUp($('#pk-stats'), false);
  }
  function paintRouletteStats() {
    const hs = PICK.rl, tone = RL.tone;
    let run = 0; while (run < hs.length && tone(hs[run]) === tone(hs[0])) run++;
    const freq = new Map(); hs.forEach(n => freq.set(n, (freq.get(n) || 0) + 1));
    const top = Math.max(0, ...freq.values()), hot = [...freq].filter(([, c]) => c === top);
    $('#pk-stats').replaceChildren(
      h('div', {}, h('small', { text: 'Spins' }), h('b', { text: String(hs.length) })),
      h('div', {}, h('small', { text: 'Streak' }), h('b', { text: hs.length ? `${run} ${RL.TONES[tone(hs[0])].name}` : '—' })),
      h('div', {}, h('small', { text: 'Hot number' }), h('b', { text: top < 2 ? '—' : hot.length > 1 ? 'Tie' : String(hot[0][0]) })),
      h('div', {}, h('small', { text: 'Last' }), h('b', { text: hs.length ? RL.info(hs[0]).name : '—' })));
    const groups = [
      ['Red', n => tone(n) === 'red', 'c-rred s4'], ['Black', n => tone(n) === 'black', 'c-rblack s4'], ['Zero', n => n === 0, 'c-rgreen s4'],
      ['Odd', n => n > 0 && n % 2 === 1, 'c-n s3'], ['Even', n => n > 0 && n % 2 === 0, 'c-n s3'], ['1–18', n => n >= 1 && n <= 18, 'c-n s3'], ['19–36', n => n >= 19, 'c-n s3'],
    ];
    const counts = groups.map(([, f]) => hs.filter(f).length), lead = Math.max(0, ...counts.slice(0, 3));
    $('#cg-counts').replaceChildren(...groups.map(([name, , cls], i) => h('div', { class: `cg-count ${cls}` + (i < 3 && lead && counts[i] === lead ? ' cg-lead' : '') },
      h('i', { 'aria-hidden': 'true' }), h('small', { text: name }), h('b', { text: String(counts[i]) }))));
    $('#pk-hist').replaceChildren(...(hs.length ? hs.map((n, k) => h('span', { class: `pk-m cg-m c-r${tone(n)}` + (k ? '' : ' last'), title: RL.info(n).name, text: String(n) })) : [h('em', { text: 'Your spins show here, newest first.' })]));
    $('#pk-clear').disabled = !hs.length;
    countUp($('#pk-stats'), false);
  }
  function clearPicks() {
    if (PICK.busy) return;
    ride(null);
    if (PICK.mode === 'rl') {
      PICK.rl = [];
      if (PICK.wheel) PICK.wheel.rest(null);
      const b = $('#rl-board'); if (b) b.classList.remove('done');
      const bar = $('#rl-bar i'); if (bar) bar.style.transform = 'scaleX(0)';
    } else if (PICK.mode === 'cg') {
      PICK.cg = [];
      const b = $('#cg-board'); if (b) { b.classList.remove('live', 'done'); $$('.cg-tile', b).forEach(t => t.classList.remove('hot', 'win')); $('#cg-bar i').style.transform = 'scaleX(0)'; }
    } else { PICK.hist = []; const st = $('#pk-stage'); if (st) { st.dataset.r = ''; $('#pk-bar i').style.transform = 'scaleX(0)'; } }
    $('#pk-out').textContent = 'Ready';
    dealerSays('idle', '', '', true);
    paintPickStats();
  }
  PAGES.pick = () => {
    stopPick();
    const cg = PICK.mode === 'cg';
    const rl = PICK.mode === 'rl';
    const mode = seg([['dt', 'Dragon Tiger'], ['cg', 'Color Game'], ['rl', 'Roulette']], PICK.mode, v => { if (v === PICK.mode) return; stopPick(); PICK.mode = v; render(); }, 'big');
    const dealer = dealerCard();
    const head = h('div', { class: 'ph-head pk-head' }, h('div', { class: 'dealer-hero' }, dealer, h('div', {}, h('div', { class: 'eyebrow', text: 'Your dealer · Randomizer' }), h('h2', { text: rl ? 'Roulette' : cg ? 'Color Game' : 'Dragon or Tiger' }), h('p', { text: rl ? 'Tap Spin for a random number. Each spin takes 2 seconds.' : cg ? 'Tap Pick for a random color. Each pick takes 2 seconds.' : 'Tap Pick for a random side. Each pick takes 2 seconds.' }))), mode);
    let stage, note;
    PICK.wheel = null;
    if (rl) {
      const w = PICK.wheel = RL.create({ tile: 'cg-tile', key: 'pk-k' });
      w.el.id = 'rl-board';
      const last = PICK.rl.length ? PICK.rl[0] : null;
      w.rest(last);
      if (last != null) w.el.classList.add('done');
      stage = h('div', { class: 'cg cg-rl' }, w.el, h('div', { class: 'cg-bar', id: 'rl-bar', 'aria-hidden': 'true' }, h('i')));
      if (last != null) $('.cg-bar i', stage).style.transform = 'scaleX(1)';
      note = 'Single-zero wheel: each of the 37 numbers has an equal 1 in 37 chance. It can’t predict the next spin.';
    } else if (cg) {
      const lastK = PICK.cg[0], lastI = COLORS.findIndex(c => c.k === lastK);
      stage = h('div', { class: 'cg' },
        h('div', { class: 'cg-board' + (lastK ? ' live done' : ''), id: 'cg-board' }, ...COLORS.map((c, i) => paintColor(h('div', { class: 'cg-tile' + (i === lastI ? ' hot win' : '') }, h('span', { class: 'pk-k', text: c.k }), h('b', { text: c.name })), c))),
        h('div', { class: 'cg-bar', id: 'cg-bar', 'aria-hidden': 'true' }, h('i')),
        h('div', { class: 'fly', id: 'pk-fly', 'aria-hidden': 'true' }));
      if (lastK) $('.cg-bar i', stage).style.transform = 'scaleX(1)';
      note = 'Each color has an equal 1 in 6 chance. It can’t predict the next roll.';
    } else {
      const last = PICK.hist[0] || '';
      const half = k => h('div', { class: 'pk-half pk-' + k.toLowerCase() }, h('span', { class: 'pk-k', text: k }), h('b', { text: SIDES[k] }));
      stage = h('div', { class: 'cg cg-dt' }, h('div', { class: 'pk-stage', id: 'pk-stage', 'data-r': last }, half('D'), half('T')),
        h('div', { class: 'cg-bar', id: 'pk-bar', 'aria-hidden': 'true' }, h('i')),
        h('div', { class: 'fly', id: 'pk-fly', 'aria-hidden': 'true' }));
      if (last) $('.cg-bar i', stage).style.transform = 'scaleX(1)';
      note = 'Each pick is a fair 50/50. It can’t predict the next card, and a tie can still happen.';
    }
    const lastText = rl ? (PICK.rl.length ? RL.info(PICK.rl[0]).name : 'Ready') : cg ? (PICK.cg[0] ? COLORS.find(c => c.k === PICK.cg[0]).name : 'Ready') : (PICK.hist[0] ? SIDES[PICK.hist[0]] : 'Ready');
    const els = [
      head,
      h('section', { class: 'panel2 pk' },
        stage,
        h('p', { class: 'vh', id: 'pk-out', role: 'status', 'aria-live': 'polite', text: lastText }),
        h('button', { class: 'btn primary pk-btn', id: 'pk-btn', type: 'button', onclick: pickNow }, icon('shuffle'), rl ? 'Spin' : 'Pick', h('kbd', { text: 'Space' })),
        h('p', { class: 'pk-note', text: note })),
      h('section', { class: 'panel2' },
        h('h3', {}, 'This session', h('button', { class: 'btn sm', id: 'pk-clear', type: 'button', onclick: clearPicks }, 'Clear')),
        h('div', { class: 'pk-stats', id: 'pk-stats' }),
        cg || rl ? h('div', { class: 'cg-counts' + (rl ? ' rl-counts' : ''), id: 'cg-counts' }) : null,
        h('div', { class: 'pk-hist', id: 'pk-hist' })),
    ];
    queueMicrotask(() => {
      paintPickStats();
      if (rl && PICK.rl.length) { const r = RL.info(PICK.rl[0]); dealerSays('result', r.name, r.c, false); ride(PICK.wheel.tile); }
      else if (cg && PICK.cg[0]) { const c = COLORS.find(x => x.k === PICK.cg[0]); dealerSays('result', c.name, c.c, false); ride($$('.cg-tile')[COLORS.indexOf(c)]); }
      else if (!cg && PICK.hist[0]) { dealerSays('result', SIDES[PICK.hist[0]], SIDE_COLOR[PICK.hist[0]], false); ride($('.pk-' + PICK.hist[0].toLowerCase())); }
    });
    return els;
  };
  PAGES.more = () => [
    h('div', { class: 'menu' },
      h('a', { class: 'mi', href: '#/clients' }, icon('family'), h('span', {}, 'Clients', h('small', { text: `${live('clients').length} saved` })), icon('chevron', 'chev')),
      h('a', { class: 'mi', href: '#/vault' }, icon('shield'), h('span', {}, 'Vault', h('small', { text: 'IDs, passport, family details' })), icon('chevron', 'chev')),
      h('a', { class: 'mi', href: '#/pick' }, h('img', { class: 'mi-face', src: '/picker-icon.png', alt: '', width: '24', height: '24' }), h('span', {}, 'Picker', h('small', { text: 'Dragon Tiger, Color Game or Roulette, picked at random' })), icon('chevron', 'chev')),
      h('a', { class: 'mi', href: '#/settings' }, icon('sliders'), h('span', {}, 'Settings', h('small', { text: 'Business details, accounts, security, backup' })), icon('chevron', 'chev'))),
    h('div', { class: 'sec', text: 'Sync' }),
    h('div', { class: 'menu' }, h('button', { class: 'mi', type: 'button', 'data-act': 'sync-now' }, icon('cloud'), h('span', {}, 'Sync now', h('small', { id: 'sync-status', text: syncText() })))),
    h('div', { class: 'sec', text: 'Security' }),
    h('div', { class: 'menu' }, h('button', { class: 'mi', type: 'button', 'data-act': 'lock' }, icon('lock'), h('span', {}, 'Lock now'))),
  ];
  PAGES.settings = () => {
    const p = S.doc.profile, st = S.doc.settings;
    const mi = (ic, title, sub, fn, cls) => h('button', { class: 'mi ' + (cls || ''), type: 'button', onclick: fn }, icon(ic), h('span', {}, title, sub ? h('small', { text: sub }) : null), icon('chevron', 'chev'));
    const autolock = seg([[1, '1 min'], [5, '5 min'], [15, '15 min']].map(([v, l]) => [String(v), l]), String(st.autolock), async v => { S.doc.settings = { ...st, autolock: +v, updated: Date.now() }; await commit(`Auto-lock after ${v} min`); });
    return [
      h('div', { class: 'sec', text: 'Business' }),
      h('div', { class: 'menu settings-list' },
        mi('briefcase', 'Business details', [p.business || p.name, p.email].filter(Boolean).join(' · ') || 'Shown on your invoices', openProfileEditor),
        mi('bank', 'Accounts', st.accounts.join(', '), openAccountsEditor),
        mi('percent', 'Tax set-aside', `${num(st.taxRate)}%${st.taxExempt ? ' above ₱250,000' : ''}`, openTaxEditor)),
      h('div', { class: 'sec', text: 'Security' }),
      h('div', { class: 'menu' },
        mi('key', 'Change passphrase', 'Changes it on all your devices', openChangePass),
        mi('lock', 'Lock now', null, () => lock())),
      h('div', { class: 'sec', text: 'Auto-lock after inactivity' }), autolock,
      h('div', { class: 'sec', text: 'Sync' }),
      h('div', { class: 'menu' }, h('button', { class: 'mi', type: 'button', 'data-act': 'sync-now' }, icon('cloud'), h('span', {}, 'Sync now', h('small', { id: 'sync-status', text: syncText() })))),
      h('div', { class: 'sec', text: 'Your data' }),
      h('div', { class: 'menu' },
        mi('upload', 'Import invoices', 'Add past invoices from an import file', importInvoices),
        mi('download', 'Download encrypted backup', 'Everything, including photos. Opens only with your passphrase.', exportBackup),
        mi('download', 'Export entries as spreadsheet', 'CSV of income and expenses. Not encrypted.', () => exportCsv('txns')),
        mi('download', 'Export invoices as spreadsheet', 'CSV list of invoices. Not encrypted.', () => exportCsv('invoices'))),
      h('div', { class: 'sec', text: 'This device' }),
      h('div', { class: 'menu' }, mi('trash', 'Remove from this device', 'Your synced copy stays safe', forgetDevice, 'danger')),
      h('p', { class: 'fine', text: 'Encrypted on your device with AES-256-GCM before it is saved or synced. Your key comes from your passphrase (PBKDF2-SHA256, 600,000 rounds). The sync server stores only encrypted data and cannot read it. Locks 30 seconds after you leave the app.' }),
    ];
  };
  function openProfileEditor() {
    const p = S.doc.profile;
    const f = {};
    const field = (k, label, props, hint) => { f[k] = props.rows ? h('textarea', { class: 'in', maxlength: '1000', ...props }) : inp({ value: p[k] || '', maxlength: '160', ...props }); if (props.rows) f[k].value = p[k] || ''; return lab(label, f[k], hint); };
    const cur = sel(CURRENCIES, p.currency || 'USD');
    const due = termsInput(p.dueDays ?? 5, p.dueBiz !== false);
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => {
      const tr = due.read();
      const next = { ...p, updated: Date.now(), currency: cur.value, dueDays: tr.days === '' ? 5 : tr.days, dueBiz: tr.biz };
      for (const [k, el] of Object.entries(f)) next[k] = el.value.trim();
      if (!next.prefix) next.prefix = 'INV';
      S.doc.profile = next;
      if (await commit('Business details saved')) closeSheet();
    });
    openSheet({
      title: 'Business details',
      body: h('div', { class: 'form' },
        h('p', { class: 'muted', text: 'These appear at the top of your invoices.' }),
        field('name', 'Your name', { placeholder: 'Full name' }),
        field('business', 'Business name', { placeholder: 'Optional' }),
        field('email', 'Email', { type: 'email' }),
        field('phone', 'Phone', { type: 'tel' }),
        field('address', 'Address', { rows: '3' }),
        field('tin', 'TIN', { placeholder: 'Optional' }),
        field('payTo', 'Payment details', { rows: '4', placeholder: 'For example: Wise account, bank name, account name and number' }, 'Added to every new invoice.'),
        field('terms', 'Default invoice note', { rows: '2' }),
        lab('Default currency', cur),
        grp('Payment terms', due, 'Used for new invoices. You can change it on any invoice.'),
        field('prefix', 'Invoice number prefix', { placeholder: 'INV', maxlength: '12' }, `Next number: ${nextInvoiceNo()}`)),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save],
    });
  }
  function openAccountsEditor() {
    let accounts = S.doc.settings.accounts.slice();
    const list = h('div', { class: 'rows' });
    const paint = () => list.replaceChildren(...accounts.map(a => h('div', { class: 'row' }, h('span', { class: 'ic c-out' }, icon('bank')), h('span', { class: 'tx' }, h('b', { text: a })),
      h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Remove ' + a, onclick: () => { accounts = accounts.filter(x => x !== a); paint(); } }, icon('trash')))));
    paint();
    const add = inp({ placeholder: 'Add an account, for example Metrobank', maxlength: '40' });
    const addBtn = h('button', { class: 'btn', type: 'button', onclick: () => { const v = add.value.trim(); if (v && !accounts.includes(v)) { accounts.push(v); paint(); } add.value = ''; add.focus(); } }, icon('plus'), 'Add');
    add.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addBtn.click(); } });
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => { S.doc.settings = { ...S.doc.settings, accounts: accounts.length ? accounts : ['Cash'], updated: Date.now() }; if (await commit('Accounts saved')) closeSheet(); });
    openSheet({ title: 'Accounts', body: h('div', { class: 'form' }, h('p', { class: 'muted', text: 'Where money comes in and goes out. Names only, no account numbers.' }), list, h('div', { class: 'money-in' }, add, addBtn)),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save] });
  }
  function openTaxEditor() {
    const st = S.doc.settings;
    const rate = amountInput(st.taxRate, { placeholder: '8' });
    const ex = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.taxExempt }), h('span', { text: 'Don’t count the first ₱250,000 of yearly income (applies to the 8% option for purely self-employed people).' }));
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    save.addEventListener('click', async () => { S.doc.settings = { ...st, taxRate: Math.max(0, Math.min(50, num(rate.value))), taxExempt: $('input', ex).checked, updated: Date.now() }; if (await commit('Saved')) closeSheet(); });
    openSheet({ title: 'Tax set-aside', body: h('div', { class: 'form' }, lab('Percent of business income to set aside', rate), ex,
      h('p', { class: 'fine', text: 'This only helps you save. It is not tax advice; confirm your rate and filing with the BIR or an accountant.' })),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), save] });
  }
  function openChangePass() {
    const cur = inp({ type: 'password', autocomplete: 'current-password', placeholder: 'Current passphrase', 'aria-label': 'Current passphrase' });
    const p1 = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'New passphrase', 'aria-label': 'New passphrase' });
    const p2 = inp({ type: 'password', autocomplete: 'new-password', placeholder: 'Repeat new passphrase', 'aria-label': 'Repeat new passphrase' });
    const bar = h('i');
    p1.addEventListener('input', () => paintMeter(p1.value, bar));
    const errEl = h('p', { class: 'err', role: 'alert' });
    const go_ = h('button', { class: 'btn primary', type: 'button' }, 'Change');
    go_.addEventListener('click', async () => {
      const problem = passProblem(p1.value, p2.value);
      if (problem) { errEl.textContent = problem; return; }
      busy(go_, true, 'Changing…');
      try {
        const old = await deriveKeys(cur.value, unb64(S.meta.salt), S.meta.iter);
        const raw = await unwrap(old.kek, S.meta.wrap);
        const salt = rand(16);
        const nk = await deriveKeys(p1.value, salt, ITER);
        const wrap = await seal(nk.kek, raw, AAD_WRAP);
        raw.fill(0);
        if (S.meta.remote.init) {
          try { await api('rekey', { token: nk.token, salt: b64(salt), iter: ITER, wrap }); }
          catch (e) { throw err(e.status === 0 ? 'offline' : 'server'); }
        }
        S.meta = { ...S.meta, salt: b64(salt), iter: ITER, wrap };
        S.token = nk.token;
        await saveMeta();
        closeSheet();
        toast('Passphrase changed');
      } catch (e) {
        errEl.textContent = e.code === 'wrong' ? 'Current passphrase is wrong.' : e.code === 'offline' ? 'You need to be online to change it.' : 'Could not change it. Try again.';
        shake(cur);
      } finally { busy(go_, false); }
    });
    openSheet({ title: 'Change passphrase', body: h('div', { class: 'stack' }, cur, p1, h('div', { class: 'meter' }, bar), p2,
      h('p', { class: 'hint', text: 'Your other devices will ask for the new passphrase. Old backup files still open with the old one.' }), errEl),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), go_] });
  }
  async function exportBackup() {
    await persistLocal();
    const ids = new Set([...live('vault').flatMap(v => v.photos || []), ...live('txns').map(t => t.att).filter(Boolean)]);
    const atts = {};
    let missing = 0;
    for (const id of ids) {
      let box = await idb.get('att:' + id);
      if (!box) { try { box = (await api('att-get', { id })).box; } catch { missing++; } }
      if (box) atts[id] = box;
    }
    const out = { app: 'workspace', v: 1, salt: S.meta.salt, iter: S.meta.iter, wrap: S.meta.wrap, doc: await idb.get('doc'), atts, at: Date.now() };
    download(`workspace-backup-${today()}.json`, JSON.stringify(out), 'application/json');
    toast(missing ? `Backup saved, ${missing} photo${missing === 1 ? '' : 's'} not available offline` : 'Encrypted backup saved');
  }
  function csvCell(v) { const s = String(v ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv(kind) {
    let rows;
    if (kind === 'txns') {
      rows = [['Date', 'Type', 'Amount', 'Currency', 'Pesos', 'Category', 'Account', 'Personal/Business', 'Note']];
      live('txns').sort((a, b) => (a.date > b.date ? 1 : -1)).forEach(t => rows.push([t.date, t.type, t.amount, t.currency, phpOf(t), t.category, t.account, t.scope, t.note]));
    } else {
      rows = [['Number', 'Client', 'Issued', 'Due', 'Currency', 'Total', 'Status', 'Paid on']];
      live('invoices').sort((a, b) => (a.issued > b.issued ? 1 : -1)).forEach(i => rows.push([i.number, clientName(i), i.issued, i.due, i.currency, invTotals(i).total, INV_BADGE[invStatus(i)][1], i.paidAt || '']));
    }
    download(`${kind === 'txns' ? 'income-expenses' : 'invoices'}-${today()}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
    toast('Spreadsheet downloaded');
  }
  function forgetDevice() {
    confirmSheet('Remove from this device?', unlocked() && S.meta && S.meta.remote.init
      ? 'The workspace is deleted from this device only. Your synced copy stays, and you can sign in again with your passphrase.'
      : 'This workspace has not synced yet. Removing it deletes it for good unless you have a backup file.', 'Remove', async () => {
      await idb.clear();
      S.meta = null;
      closeSheet(true);
      lock();
      await boot();
      toast('Removed from this device');
    });
  }
  /* ---- import invoices from a file (made outside the app, e.g. from old PDF invoices) ---- */
  async function importInvoices() {
    const [f] = await pickFiles('.json,application/json');
    if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); } catch { d = null; }
    if (!d || d.app !== 'workspace-import' || !Array.isArray(d.invoices)) { toast('That is not an invoice import file'); return; }
    const have = new Set(live('invoices').map(i => String(i.number)));
    const rows = d.invoices.filter(i => i && i.number && isDate(i.issued) && Array.isArray(i.items) && i.items.length);
    const fresh = rows.filter(i => !have.has(String(i.number)));
    const recent = addDays(today(), -14);
    const accounts = S.doc.settings.accounts;
    const checks = new Map();
    const list = h('div', { class: 'menu' }, rows.map(i => {
      const dup = have.has(String(i.number));
      const cb = h('input', { type: 'checkbox', 'aria-label': `Invoice ${i.number} already paid` });
      cb.checked = !dup && (i.status === 'paid' || (i.status !== 'sent' && i.issued < recent));
      cb.disabled = dup;
      checks.set(i, cb);
      const total = invTotals({ items: i.items, discount: i.discount, taxRate: i.taxRate }).total;
      return h('label', { class: 'mi imp' + (dup ? ' dup' : '') },
        h('span', {}, `${i.number} · ${money(total, i.currency || 'PHP')}`, h('small', { text: dup ? 'Already in your workspace, skipped' : `${fmtD(i.issued)} · ${(d.clients || []).find(c => c.key === i.client)?.name || ''}` })),
        dup ? null : h('span', { class: 'imp-paid' }, cb, 'Paid'));
    }));
    const acc = chipset(accounts, accounts.includes('Wise') ? 'Wise' : accounts[0]);
    const prof = h('input', { type: 'checkbox' }); prof.checked = true;
    const go_ = h('button', { class: 'btn primary', type: 'button', disabled: !fresh.length }, fresh.length ? `Import ${plural(fresh.length, 'invoice', 'invoices')}` : 'Nothing new');
    go_.addEventListener('click', async () => {
      const clientIds = {};
      for (const c of d.clients || []) {
        if (!c || !c.key || !c.name) continue;
        const found = live('clients').find(x => x.name.trim().toLowerCase() === String(c.name).trim().toLowerCase());
        clientIds[c.key] = found ? found.id : upsert('clients', { id: uid(), name: String(c.name), contact: String(c.contact || ''), email: String(c.email || ''), address: String(c.address || ''), currency: c.currency || 'PHP', rate: num(c.rate) || '', notes: '', created: Date.now() }).id;
      }
      for (const i of fresh) {
        const client = byId('clients', clientIds[i.client]) || {};
        const inv = {
          id: uid(), number: String(i.number), issued: i.issued, currency: i.currency || 'PHP',
          termsDays: i.termsDays ?? '', termsBiz: i.termsBiz !== false,
          due: isDate(i.due) ? i.due : i.termsDays !== undefined ? dueFrom(i.issued, i.termsDays, i.termsBiz !== false) : i.issued,
          items: i.items.map(x => ({ desc: String(x.desc || ''), qty: num(x.qty) || 1, rate: round2(num(x.rate)) })),
          discount: num(i.discount) || '', taxRate: num(i.taxRate) || '', notes: String(i.notes || ''), payTo: String(i.payTo || ''),
          clientId: client.id || '', client: { name: client.name || '', contact: client.contact || '', email: client.email || '', address: client.address || '' },
          status: 'sent', sentAt: i.issued, paidAt: '', txnId: '', created: Date.now(),
        };
        if (checks.get(i).checked) {
          const total = invTotals(inv).total;
          const tx = upsert('txns', {
            id: uid(), type: 'income', date: inv.issued, amount: total, currency: inv.currency, php: inv.currency === 'PHP' ? total : '',
            category: 'Client payment', account: acc.value || '', scope: 'business', note: `${inv.client.name || 'Client'} · ${inv.number}`, invoiceId: inv.id, created: Date.now(),
          });
          Object.assign(inv, { status: 'paid', paidAt: inv.issued, txnId: tx.id });
        }
        upsert('invoices', inv);
      }
      if (prof.checked && d.profile && typeof d.profile === 'object') {
        const p = { ...S.doc.profile };
        let changed = false;
        for (const k of ['name', 'business', 'email', 'phone', 'address', 'tin', 'payTo', 'currency']) {
          const v = d.profile[k];
          if (typeof v === 'string' && v.trim() && (!p[k] || (k === 'currency' && !live('invoices').length))) { p[k] = v.trim(); changed = true; }
        }
        if (changed) { p.updated = Date.now(); S.doc.profile = p; }
      }
      if (await commit(`Imported ${plural(fresh.length, 'invoice', 'invoices')}`)) { closeSheet(); go('invoices'); }
    });
    openSheet({
      title: 'Import invoices',
      body: h('div', { class: 'form' },
        h('p', { class: 'muted', text: 'Tick the invoices your client already paid. Paid ones are added to your income on their invoice date; you can change the date later.' }),
        list,
        grp('Paid into', acc),
        d.profile ? h('label', { class: 'check' }, prof, h('span', { text: 'Also fill in my business details from these invoices (only fields that are empty)' })) : null),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), go_],
    });
  }
  async function restoreBackup() {
    const [f] = await pickFiles('.json,application/json');
    if (!f) return;
    let b;
    try { b = JSON.parse(await f.text()); } catch { b = null; }
    if (!b || b.app !== 'workspace' || !b.wrap || !b.doc || !b.salt) { toast('That is not a workspace backup file'); return; }
    const pass = inp({ type: 'password', autocomplete: 'current-password', placeholder: 'Passphrase used for this backup', 'aria-label': 'Backup passphrase' });
    const errEl = h('p', { class: 'err', role: 'alert' });
    const go_ = h('button', { class: 'btn primary', type: 'button' }, 'Restore');
    go_.addEventListener('click', async () => {
      if (!pass.value) return;
      busy(go_, true, 'Checking…');
      try {
        const keys = await deriveKeys(pass.value, unb64(b.salt), Math.min(5e6, Math.max(1e5, +b.iter || ITER)));
        const raw = await unwrap(keys.kek, b.wrap);
        S.dk = await importDK(raw); raw.fill(0);
        S.token = keys.token;
        S.doc = normalizeDoc(await openDoc(b.doc));
        S.meta = { v: 1, salt: b.salt, iter: +b.iter || ITER, wrap: b.wrap, remote: { init: false, version: 0 } };
        const ids = Object.keys(b.atts || {});
        for (const id of ids) await idb.set('att:' + id, b.atts[id]);
        await idb.set('pending', { up: ids, del: [] });
        await saveMeta();
        await persistLocal();
        closeSheet(true);
        enterApp();
        toast('Backup restored');
      } catch (e) {
        S.dk = null; S.doc = null; S.token = null;
        errEl.textContent = e.code === 'wrong' ? 'Wrong passphrase for this backup.' : 'This backup file could not be opened.';
        shake(pass);
      } finally { busy(go_, false); }
    });
    openSheet({ title: 'Restore backup', body: h('div', { class: 'form' }, h('p', { class: 'muted', text: 'Open your backup with the passphrase you used when you made it.' }), pass, errEl),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => closeSheet() }, 'Cancel'), go_] });
  }

  /* ======================= command palette + shortcuts ======================= */
  const CMDK = { items: [], sel: 0 };
  function cmdkCommands() {
    const nav = Object.keys(VIEWS).filter(k => k !== 'more').map(k => ({ g: 'Go to', ic: VIEWS[k].icon, t: VIEWS[k].label, k: 'G ' + VIEWS[k].key, run: () => go(k) }));
    const acts = [
      { g: 'Create', ic: 'invoice', t: 'New invoice', k: 'I', run: () => openInvoiceEditor() },
      { g: 'Create', ic: 'out', t: 'Add expense', k: 'E', run: () => openTxnEditor(null, 'expense') },
      { g: 'Create', ic: 'in', t: 'Add income', k: 'R', run: () => openTxnEditor(null, 'income') },
      { g: 'Create', ic: 'bill', t: 'Add bill', k: 'B', run: () => openBillEditor() },
      { g: 'Create', ic: 'user', t: 'Add client', run: () => openClientEditor() },
      { g: 'Create', ic: 'shield', t: 'Add to vault', run: () => { go('vault'); openVaultPicker(); } },
      { g: 'Workspace', ic: 'refresh', t: 'Sync now', k: 'S', run: () => ACTIONS['sync-now']() },
      { g: 'Workspace', ic: 'download', t: 'Download encrypted backup', run: () => exportBackup() },
      { g: 'Workspace', ic: 'upload', t: 'Import invoices', run: () => importInvoices() },
      { g: 'Workspace', ic: 'user', t: 'Edit business details', run: () => openProfileEditor() },
      { g: 'Workspace', ic: 'key', t: 'Keyboard shortcuts', k: '?', run: () => showKeys() },
      { g: 'Workspace', ic: 'lock', t: 'Lock', k: 'L', run: () => lock() },
    ];
    return [...acts, ...nav];
  }
  function cmdkRecords(q) {
    const hit = (...xs) => xs.filter(Boolean).join(' ').toLowerCase().includes(q);
    const out = [];
    live('invoices').forEach(inv => { if (hit(inv.number, clientName(inv))) out.push({ g: 'Invoices', ic: 'invoice', t: clientName(inv), sub: inv.number, k: money(invTotals(inv).total, inv.currency), run: () => { go('invoices'); openInvoice(inv.id); } }); });
    live('clients').forEach(c => { if (hit(c.name, c.email, c.company)) out.push({ g: 'Clients', ic: 'user', t: c.name || 'Client', sub: c.email || '', run: () => { go('clients'); openClient(c.id); } }); });
    live('bills').forEach(b => { if (hit(b.name, b.category)) out.push({ g: 'Bills', ic: 'bill', t: b.name, sub: b.category || '', k: money(b.amount, b.currency), run: () => { go('bills'); openBillEditor(b.id); } }); });
    live('txns').sort((a, b) => (b.date > a.date ? 1 : -1)).forEach(t => { if (hit(t.note, t.category, t.account)) out.push({ g: 'Money', ic: t.type === 'income' ? 'in' : 'out', t: t.note || t.category || 'Entry', sub: fmtDS(t.date), k: (t.type === 'income' ? '+' : '−') + money(t.amount, t.currency), run: () => { go('money'); openTxnEditor(t.id); } }); });
    live('vault').forEach(it => { if (hit(it.title)) out.push({ g: 'Vault', ic: 'shield', t: it.title || 'Untitled', run: () => { go('vault'); openVaultItem(it.id); } }); });
    return out.slice(0, 40);
  }
  function cmdkPaint() {
    const raw = $('#cmdk-q').value.trim();
    const q = raw.toLowerCase();
    const cmds = cmdkCommands().filter(c => !q || c.t.toLowerCase().includes(q) || c.g.toLowerCase().startsWith(q));
    CMDK.items = q ? [...cmdkRecords(q), ...cmds] : cmds;
    CMDK.sel = Math.min(CMDK.sel, Math.max(0, CMDK.items.length - 1));
    const list = $('#cmdk-list');
    if (!CMDK.items.length) { list.replaceChildren(h('div', { class: 'cmdk-empty', text: `No results for “${raw}”` })); return; }
    const els = []; let last = '';
    CMDK.items.forEach((c, i) => {
      if (c.g !== last) { els.push(h('div', { class: 'cmdk-g', text: c.g })); last = c.g; }
      els.push(h('button', { class: 'cmdk-i', type: 'button', role: 'option', id: 'ck-' + i, 'aria-selected': String(i === CMDK.sel),
        onclick: () => cmdkRun(i), onpointermove: () => { if (CMDK.sel !== i) { CMDK.sel = i; cmdkMark(); } } },
        icon(c.ic), h('span', {}, c.t, c.sub ? h('small', { text: c.sub }) : null), c.k ? h('em', { text: c.k }) : null));
    });
    list.replaceChildren(...els);
    seq(els, 12);
    ckHl(false);
    $('#cmdk-q').setAttribute('aria-activedescendant', 'ck-' + CMDK.sel);
  }
  function ckHl(anim) {
    const list = $('#cmdk-list'), el = $('#ck-' + CMDK.sel);
    let hl = $('.cmdk-hl', list);
    if (!el) { if (hl) hl.remove(); return; }
    if (!hl) { hl = h('i', { class: 'cmdk-hl', 'aria-hidden': 'true' }); list.prepend(hl); anim = false; }
    hl.classList.toggle('still', !anim || calm());
    hl.style.transform = `translate3d(0, ${el.offsetTop}px, 0)`;
    hl.style.height = el.offsetHeight + 'px';
  }
  function cmdkMark() {
    $$('.cmdk-i').forEach(b => b.setAttribute('aria-selected', String(b.id === 'ck-' + CMDK.sel)));
    const el = $('#ck-' + CMDK.sel);
    ckHl(true);
    if (el) el.scrollIntoView({ block: 'nearest' });
    $('#cmdk-q').setAttribute('aria-activedescendant', 'ck-' + CMDK.sel);
  }
  function cmdkRun(i) { const c = CMDK.items[i]; if (!c) return; closeCmdk(); closeSheet(true); c.run(); }
  function openCmdk() {
    if (!unlocked()) return;
    hideTip();
    clearTimeout(MO.ckT);
    const c = $('#cmdk');
    c.hidden = false;
    document.body.classList.add('noscroll');
    $('#cmdk-list').classList.add('intro');
    $('#cmdk-q').value = ''; CMDK.sel = 0; cmdkPaint();
    $('#cmdk-q').focus();
    requestAnimationFrame(() => c.classList.add('open'));
    MO.ckT = setTimeout(() => $('#cmdk-list').classList.remove('intro'), 300);
  }
  function closeCmdk() {
    const c = $('#cmdk');
    if (c.hidden) return;
    clearTimeout(MO.ckT);
    c.classList.remove('open');
    if ($('#sheet').hidden) document.body.classList.remove('noscroll');
    if (calm()) c.hidden = true;
    else MO.ckT = setTimeout(() => { if (!c.classList.contains('open')) c.hidden = true; }, 100);
  }
  $('#cmdk-q').addEventListener('input', () => { CMDK.sel = 0; cmdkPaint(); });
  $('#cmdk-q').addEventListener('keydown', e => {
    const n = Math.max(1, CMDK.items.length);
    if (e.key === 'ArrowDown') { e.preventDefault(); CMDK.sel = (CMDK.sel + 1) % n; cmdkMark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); CMDK.sel = (CMDK.sel - 1 + n) % n; cmdkMark(); }
    else if (e.key === 'Enter') { e.preventDefault(); cmdkRun(CMDK.sel); }
  });
  function showKeys() {
    const k = (...ks) => h('span', {}, ks.map(x => h('kbd', { text: x })));
    const r = (label, ...ks) => h('div', {}, h('span', { text: label }), k(...ks));
    openSheet({ title: 'Keyboard shortcuts', body: h('div', { class: 'stack' },
      h('div', { class: 'sec', text: 'General' }),
      h('div', { class: 'keys' }, r('Search and commands', MOD.trim(), 'K'), r('Search', '/'), r('Add on this page', 'N'), r('Sync now', 'S'), r('Lock', 'L'), r('This list', '?')),
      h('div', { class: 'sec', text: 'Create' }),
      h('div', { class: 'keys' }, r('New invoice', 'I'), r('Add expense', 'E'), r('Add income', 'R'), r('Add bill', 'B')),
      h('div', { class: 'sec', text: 'Go to' }),
      h('div', { class: 'keys' }, ...Object.keys(VIEWS).filter(x => x !== 'more').map(x => r(VIEWS[x].label, 'G', VIEWS[x].key)))) });
  }
  let gPending = 0;
  document.addEventListener('keydown', e => {
    if (!unlocked()) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('#cmdk').classList.contains('open')) openCmdk(); else closeCmdk(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
    if ($('#cmdk').classList.contains('open') || !$('#viewer').hidden) return;
    const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (gPending && Date.now() - gPending < 1200) {
      gPending = 0;
      const v = Object.keys(VIEWS).find(x => VIEWS[x].key === key && x !== 'more');
      if (v) { e.preventDefault(); closeSheet(true); go(v); }
      return;
    }
    gPending = 0;
    const map = {
      '/': openCmdk, '?': showKeys, G: () => { gPending = Date.now(); },
      N: () => { if (FAB[S.view]) onFab(); }, I: () => openInvoiceEditor(), E: () => openTxnEditor(null, 'expense'),
      R: () => openTxnEditor(null, 'income'), B: () => openBillEditor(), L: () => lock(), S: () => ACTIONS['sync-now'](),
    };
    if (!$('#sheet').hidden) {
      // inside the quick-add sheet, its letters pick an option; otherwise letters do nothing while a sheet is open
      if ($('#sheet .quickgrid') && 'ERIB'.includes(key) && key.length === 1) { e.preventDefault(); closeSheet(true); map[key](); }
      return;
    }
    if (S.view === 'pick' && (e.key === ' ' || (e.key === 'Enter' && !(t && t.closest && t.closest('button, a'))))) { e.preventDefault(); pickNow(); return; }
    if (map[key]) { e.preventDefault(); map[key](); }
  });

  /* ======================= global events ======================= */
  const ACTIONS = {
    lock: () => lock(),
    close: () => closeSheet(),
    'close-viewer': () => closeViewer(),
    fab: () => onFab(),
    'sync-now': () => { if (unlocked()) { sync().then(() => toast(syncText().split('.')[0])); } },
    'restore-backup': () => restoreBackup(),
    'forget-device': () => forgetDevice(),
    cmdk: () => openCmdk(),
    'cmdk-close': () => closeCmdk(),
    keys: () => showKeys(),
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act](el);
    if (!e.target.closest('.bargrp')) hideTip();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if ($('#cmdk').classList.contains('open')) closeCmdk();
    else if (!$('#viewer').hidden) closeViewer();
    else if (!$('#sheet').hidden) closeSheet();
  });

  /* ---- auto-lock ---- */
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(t => addEventListener(t, () => { S.last = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (unlocked() && Date.now() - S.last > (S.doc.settings.autolock || 5) * 60000) lock('Locked after inactivity.'); }, 5000);
  setInterval(() => { if (unlocked() && document.visibilityState === 'visible') sync(); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      S.hiddenAt = Date.now();
      if (!document.body.classList.contains('printing')) document.body.classList.add('shielded');
    } else {
      document.body.classList.remove('shielded');
      if (unlocked() && Date.now() - S.hiddenAt > 30000) lock('Locked while you were away.');
      else if (unlocked()) sync();
    }
  });
  addEventListener('online', () => { if (unlocked()) sync(); });
  addEventListener('pageshow', e => { if (e.persisted && unlocked()) lock(); });

  /* ======================= boot ======================= */
  async function boot() {
    if (!window.crypto || !crypto.subtle || !window.indexedDB) {
      gate('setup', 'This browser cannot run the workspace. Open it in Safari or Chrome over https.');
      $('#g-btn').disabled = true;
      return;
    }
    try { S.meta = (await idb.get('meta')) || null; } catch { S.meta = null; }
    if (S.meta) { gate('unlock'); return; }
    const m = await serverMeta();
    gate(m.configured && m.exists ? 'signin' : 'setup');
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/app-sw.js', { scope: '/app' }).catch(() => {});
  boot();
})();
