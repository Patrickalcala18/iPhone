/*
 * Private vault: an owner-only store for IDs, passport, family and personal details.
 *
 * - Everything is saved in the owner's Supabase database (Postgres), through /api/vault.
 * - Sign-in is Supabase Auth with email and password. Row-level security in the database
 *   means a signed-in account can only read and change its own rows.
 * - Nothing from the vault is stored on the device: items, photos and the sign-in live in this
 *   page's memory only, and closing or leaving the app signs out. (Only the auto-lock choice is kept.)
 * - An older vault saved only on this device (encrypted with a passphrase) can be moved to the
 *   cloud, and encrypted backup files can be made and imported.
 * - No personal data is in this file or anywhere in the site's source.
 */
'use strict';
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  /* ---------------- DOM helpers ---------------- */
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
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.1 3.9M6.4 6.9A15.7 15.7 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9.3 9.3 0 0 0 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M14.5 10h4M14.5 13.5h3"/>',
    passport: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><circle cx="12" cy="10" r="3"/><path d="M9.5 16.5h5"/>',
    car: '<path d="M5 16.5V12l2-5h10l2 5v4.5M3.5 12h17"/><rect x="3.5" y="12" width="17" height="5" rx="1.5"/><path d="M6 17v2M18 17v2"/><circle cx="7.5" cy="14.5" r=".6"/><circle cx="16.5" cy="14.5" r=".6"/>',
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
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    shield: '<path d="M12 3.5 5 6v5.5c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6l-7-2.5Z"/><path d="m9 12 2 2 4-4"/>',
    cloud: '<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5Z"/>',
    database: '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6"/><path d="M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6"/>',
    out: '<path d="M14 4.5h3.5A2 2 0 0 1 19.5 6.5v11a2 2 0 0 1-2 2H14"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
  };
  function icon(name, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    s.innerHTML = ICONS[name] || ICONS.note; // constant strings only
    return s;
  }
  $$('[data-icon]').forEach(el => el.prepend(icon(el.dataset.icon)));

  let toastT;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  function busy(btn, on, label) {
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------------- encoding + crypto (for backup files and the older on-device vault) ---------------- */
  function b64(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rand = n => crypto.getRandomValues(new Uint8Array(n));
  const uid = () => b64(rand(9)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
  const ITER = 600000;
  const AAD_WRAP = enc.encode('pa-vault/v1/wrap');
  const AAD_DATA = enc.encode('pa-vault/v1/data');

  async function deriveKek(pass, salt, iterations) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const importDataKey = raw => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  async function seal(key, bytes, aad) {
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes);
    return { iv: b64(iv), data: b64(ct) };
  }
  async function unseal(key, box, aad) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: aad }, key, unb64(box.data)));
  }
  async function makeBackup(pass, data) {
    const salt = rand(16);
    const kek = await deriveKek(pass, salt, ITER);
    const raw = rand(32);
    const wrap = await seal(kek, raw, AAD_WRAP);
    const dk = await importDataKey(raw);
    raw.fill(0);
    const content = await seal(dk, enc.encode(JSON.stringify(data)), AAD_DATA);
    return { v: 1, app: 'pa-vault', kdf: { name: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt) }, wrap, content };
  }
  async function openEnvelope(env, pass) {
    const kek = await deriveKek(pass, unb64(env.kdf.salt), env.kdf.iter);
    let raw;
    try { raw = await unseal(kek, env.wrap, AAD_WRAP); } catch { throw Object.assign(new Error('wrong'), { code: 'wrong' }); }
    const dk = await importDataKey(raw);
    raw.fill(0);
    try { return JSON.parse(dec.decode(await unseal(dk, env.content, AAD_DATA))); }
    catch { throw Object.assign(new Error('damaged'), { code: 'damaged' }); }
  }
  function validEnvelope(env) {
    const s = x => typeof x === 'string' && x.length > 0 && x.length < 60e6;
    return env && env.v === 1 && env.app === 'pa-vault' && env.kdf && Number.isInteger(env.kdf.iter)
      && env.kdf.iter >= 100000 && env.kdf.iter <= 5000000 && s(env.kdf.salt)
      && env.wrap && s(env.wrap.iv) && s(env.wrap.data) && env.content && s(env.content.iv) && s(env.content.data);
  }

  /* ---------------- the older on-device vault (IndexedDB), read once to move it to the cloud ---------------- */
  const legacy = (() => {
    const open = () => new Promise((res, rej) => {
      const r = indexedDB.open('private-vault', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = async (mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction('kv', mode);
        const req = fn(t.objectStore('kv'));
        t.oncomplete = () => { res(req && req.result); db.close(); };
        t.onerror = t.onabort = () => { rej(t.error); db.close(); };
      });
    };
    return {
      get: async () => {
        try {
          // Look without creating anything: only open the database if an older vault left one here.
          if (!indexedDB.databases) return null;
          if (!(await indexedDB.databases()).some(d => d.name === 'private-vault')) return null;
          const e = await tx('readonly', s => s.get('vault'));
          return validEnvelope(e) ? e : null;
        } catch { return null; }
      },
      del: () => new Promise(res => { const r = indexedDB.deleteDatabase('private-vault'); r.onsuccess = r.onerror = r.onblocked = () => res(); }),
    };
  })();

  /* ---------------- vault model ---------------- */
  const CATS = {
    id: { label: 'IDs', icon: 'id' },
    personal: { label: 'Personal', icon: 'user' },
    family: { label: 'Family', icon: 'family' },
    other: { label: 'Notes', icon: 'note' },
  };
  const CAT_ORDER = ['id', 'personal', 'family', 'other'];
  // Templates hold labels only — never any personal values.
  const S_ = 'secret', D_ = 'date';
  const TPL = {
    passport: { cat: 'id', icon: 'passport', title: 'Passport', fields: [['Passport no.', S_], ['Name as printed'], ['Date of issue', D_], ['Expiry date', D_], ['Issuing authority']] },
    philsys: { cat: 'id', title: 'National ID (PhilSys)', fields: [['PhilSys Card Number (PCN)', S_], ['PhilSys Number (PSN)', S_]] },
    sss: { cat: 'id', title: 'SSS', fields: [['SS number', S_]] },
    philhealth: { cat: 'id', icon: 'health', title: 'PhilHealth', fields: [['PhilHealth ID (PIN)', S_]] },
    pagibig: { cat: 'id', title: 'Pag-IBIG', fields: [['MID number', S_]] },
    tin: { cat: 'id', title: 'TIN', fields: [['TIN', S_], ['RDO code']] },
    umid: { cat: 'id', title: 'UMID', fields: [['CRN', S_]] },
    license: { cat: 'id', icon: 'car', title: "Driver's license", fields: [['License no.', S_], ['Expiry date', D_], ['DL codes / restrictions']] },
    otherid: { cat: 'id', title: 'Other ID', fields: [['ID number', S_], ['Expiry date', D_]] },
    about: { cat: 'personal', icon: 'user', title: 'About me', fields: [['Full legal name'], ['Date of birth', D_], ['Place of birth']] },
    address: { cat: 'personal', icon: 'home', title: 'Address', fields: [['House no. / Street'], ['Barangay'], ['City / Municipality'], ['Province'], ['ZIP code']] },
    parent: { cat: 'family', title: 'Parent', fields: [['Full name'], ['Relationship'], ['Date of birth', D_], ['Place of birth'], ['Mobile no.']] },
    sibling: { cat: 'family', title: 'Sibling', fields: [['Full name'], ['Relationship'], ['Date of birth', D_], ['Mobile no.']] },
    child: { cat: 'family', icon: 'child', title: 'Child', fields: [['Full name'], ['Relationship'], ['Date of birth', D_], ['Place of birth']] },
    note: { cat: 'other', icon: 'note', title: 'Secure note', fields: [] },
  };
  const TPL_GROUPS = [
    ['IDs & numbers', ['passport', 'philsys', 'sss', 'philhealth', 'pagibig', 'tin', 'umid', 'license', 'otherid']],
    ['Personal', ['about', 'address']],
    ['Family', ['parent', 'sibling', 'child']],
    ['Other', ['note']],
  ];

  const pref = (k, d) => { try { const v = localStorage.getItem('vault:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('vault:' + k, JSON.stringify(v)); } catch { /* private mode */ } };

  const S = {
    sess: null, items: null, photos: new Map(), legacy: null,
    mode: 'signin', signup: 'unknown',
    cat: 'all', q: '', fails: 0, waitUntil: 0, last: Date.now(), hiddenAt: 0, sheetTok: 0,
    autolock: [1, 5, 15].includes(pref('autolock', 5)) ? pref('autolock', 5) : 5,
  };
  const unlocked = () => !!(S.sess && S.items);

  function normItem(i) {
    if (!i || typeof i !== 'object') return null;
    const it = {
      id: typeof i.id === 'string' ? i.id : uid(),
      tpl: typeof i.tpl === 'string' ? i.tpl : null,
      cat: CATS[i.cat] ? i.cat : 'other',
      title: String(i.title || ''),
      fields: Array.isArray(i.fields) ? i.fields.map(f => ({ l: String((f && f.l) || ''), v: String((f && f.v) || ''), k: [S_, D_].includes(f && f.k) ? f.k : 'text' })) : [],
      notes: String(i.notes || ''),
      photos: Array.isArray(i.photos) ? i.photos.filter(p => typeof p === 'string') : [],
      created: i.created || Date.parse(i.created_at) || Date.now(),
      updated: i.updated || Date.parse(i.updated_at) || 0,
    };
    return it;
  }

  /* ---------------- cloud ---------------- */
  const errOf = (code, extra) => Object.assign(new Error(code), { code }, extra);
  let refreshing = null;
  async function call(op, payload = {}, retry = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (S.sess) headers.Authorization = 'Bearer ' + S.sess.access_token;
    let r;
    try { r = await fetch('/api/vault', { method: 'POST', headers, body: JSON.stringify({ op, ...payload }), cache: 'no-store', credentials: 'same-origin' }); }
    catch { throw errOf('offline'); }
    let j = {};
    try { j = await r.json(); } catch { /* not JSON */ }
    if (r.status === 401 && j.error === 'expired' && S.sess && retry) {
      if (await refresh()) return call(op, payload, false);
      lock('Your session ended. Sign in again.');
      throw errOf('expired');
    }
    if (!r.ok) throw errOf(j.error || 'http', { status: r.status, detail: j.message || '' });
    return j;
  }
  function refresh() {
    if (!S.sess || !S.sess.refresh_token) return Promise.resolve(false);
    return refreshing || (refreshing = (async () => {
      try {
        const j = await call('refresh', { refresh_token: S.sess.refresh_token }, false);
        if (j.session && j.session.access_token) { S.sess = j.session; return true; }
        return false;
      } catch { return false; } finally { refreshing = null; }
    })());
  }
  function cloudMsg(e) {
    switch (e && e.code) {
      case 'offline': case 'unreachable': return 'No connection to the database. Check your internet and try again.';
      case 'no-tables': return 'The vault tables are missing in Supabase.';
      case 'expired': return 'Your session ended. Sign in again.';
      case 'not-configured': return 'Supabase is not connected to this site yet.';
      default: return 'Could not save. Try again.';
    }
  }
  async function loadItems() {
    const j = await call('list');
    S.items = (j.items || []).map(normItem).filter(Boolean);
  }
  async function loadPhotos(ids) {
    const need = ids.filter(id => !S.photos.has(id));
    if (need.length) {
      const j = await call('photos', { ids: need });
      (j.photos || []).forEach(p => { if (p && typeof p.data === 'string' && p.data.startsWith('data:image/')) S.photos.set(p.id, p.data); });
    }
    return ids.filter(id => S.photos.has(id)).map(id => ({ id, data: S.photos.get(id) }));
  }
  // Save one item and its photos. photos: [{ id, data }] as they should be after the save.
  async function saveItem(next, photos) {
    const prev = S.items.find(i => i.id === next.id);
    const item = { ...next, photos: photos.map(p => p.id) };
    const j = await call('put', { item });
    item.updated = Date.parse(j.updated_at) || Date.now();
    let failed = 0;
    for (const p of photos) {
      if (S.photos.has(p.id) && prev && prev.photos.includes(p.id)) continue;   // already saved
      try { await call('photo-put', { id: p.id, item_id: item.id, data: p.data }); S.photos.set(p.id, p.data); }
      catch (e) { if (e.code === 'expired') throw e; failed++; }
    }
    const gone = prev ? prev.photos.filter(id => !item.photos.includes(id)) : [];
    if (gone.length) { try { await call('photo-del', { ids: gone }); gone.forEach(id => S.photos.delete(id)); } catch { /* the rows stay; harmless */ } }
    const i = S.items.findIndex(x => x.id === item.id);
    if (i >= 0) S.items[i] = item; else S.items.push(item);
    return { item, failed };
  }
  function handleCloudError(e) {
    if (e && e.code === 'no-tables') { showDbSetup(); return; }
    if (e && e.code === 'expired') return;
    toast(cloudMsg(e), 3200);
  }

  /* ---------------- formatting ---------------- */
  const todayUTC = () => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); };
  const isISODate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v + 'T00:00:00Z'));
  function fmtDate(v) {
    if (!isISODate(v)) return v;
    return new Date(v + 'T00:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  const isExpiry = f => f.k === D_ && /expir|valid until|validity/i.test(f.l);
  const isBirth = f => f.k === D_ && /birth|born|birthday/i.test(f.l);
  function ageOf(v) {
    if (!isISODate(v)) return null;
    const [y, m, d] = v.split('-').map(Number);
    const n = new Date();
    let a = n.getFullYear() - y;
    if (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--;
    return a >= 0 && a < 130 ? a : null;
  }
  function expiryOf(v) {
    if (!isISODate(v)) return null;
    const days = Math.round((Date.parse(v + 'T00:00:00Z') - todayUTC()) / 864e5);
    if (days < 0) return { tone: 'bad', text: 'Expired', long: `Expired ${fmtDate(v)}` };
    if (days === 0) return { tone: 'bad', text: 'Expires today', long: 'Expires today' };
    if (days <= 180) {
      const t = days <= 60 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.round(days / 30)} months`;
      return { tone: 'warn', text: `Expires in ${t}`, long: `Expires in ${t}` };
    }
    const yrs = days / 365.25;
    return { tone: 'ok', text: 'Valid', long: yrs >= 1 ? `Valid for ${yrs < 2 ? 'over a year' : Math.floor(yrs) + ' more years'}` : `Valid for ${Math.round(days / 30)} more months` };
  }
  function itemExpiry(it) {
    const f = it.fields.find(f => isExpiry(f) && f.v);
    const e = f && expiryOf(f.v);
    return e && e.tone !== 'ok' ? e : null;
  }
  const dots = s => '•'.repeat(Math.min(12, Math.max(6, s.length)));
  const tail = v => '•••• ' + v.replace(/[\s-]/g, '').slice(-4);
  function subtitle(it) {
    if (it.cat === 'family') {
      const rel = it.fields.find(f => /relationship/i.test(f.l) && f.v);
      const dob = it.fields.find(f => isBirth(f) && f.v);
      const age = dob && ageOf(dob.v);
      const parts = [rel && rel.v, age != null && `Age ${age}`].filter(Boolean);
      if (parts.length) return parts.join(' · ');
    }
    const sec = it.fields.find(f => f.k === S_ && f.v);
    if (sec) return tail(sec.v);
    const any = it.fields.find(f => f.v);
    if (any) return any.k === D_ ? fmtDate(any.v) : any.v;
    if (it.notes) return it.notes.split('\n')[0];
    return 'No details yet';
  }
  const iconFor = it => (TPL[it.tpl] && TPL[it.tpl].icon) || CATS[it.cat].icon;
  const haystack = it => [it.title, it.notes, ...it.fields.flatMap(f => [f.l, f.v, f.k === D_ ? fmtDate(f.v) : ''])].join(' ').toLowerCase();

  /* ---------------- views ---------------- */
  function show(view) {
    $$('.view').forEach(v => { v.hidden = v.id !== 'v-' + view; });
    document.body.dataset.view = view;
    if (view !== 'app') window.scrollTo(0, 0);
  }
  async function enterApp() {
    S.last = Date.now();
    S.legacy = await legacy.get();
    show('app');
    render();
  }
  function wipeMemory() {
    S.items = null;
    S.photos.clear();
    closeSheet(true);
    closeViewer();
    $('#a-list').replaceChildren();
    $('#a-chips').replaceChildren();
    $('#a-banner').replaceChildren();
    $('#a-q').value = '';
    S.q = '';
    S.cat = 'all';
  }
  function lock(msg) {
    const sess = S.sess;
    S.sess = null;
    if (sess) fetch('/api/vault', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sess.access_token }, body: '{"op":"signout"}', keepalive: true }).catch(() => {});
    wipeMemory();
    $('#au-p1').value = '';
    $('#au-p2').value = '';
    clearTimeout(toastT);
    $('#toast').classList.remove('show');
    setAuthMode(S.signup === 'open' ? 'signup' : 'signin');
    $('#au-err').textContent = msg || '';
    show('auth');
  }

  function render() {
    if (!unlocked()) return;
    const items = S.items;
    $('#a-count').textContent = (items.length === 1 ? '1 item' : `${items.length} items`) + ' · cloud';

    const counts = { all: items.length };
    items.forEach(i => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
    $('#a-chips').replaceChildren(...['all', ...CAT_ORDER].map(c => h('button', {
      class: 'chip' + (S.cat === c ? ' on' : ''), type: 'button', 'data-act': 'cat', 'data-cat': c, 'aria-pressed': String(S.cat === c),
    }, c === 'all' ? 'All' : CATS[c].label, h('span', { class: 'n', text: counts[c] || 0 }))));

    const banner = $('#a-banner');
    banner.hidden = !S.legacy;
    banner.replaceChildren(...(S.legacy ? [
      icon('cloud'),
      h('p', { text: 'This device still has a vault saved only here, from before the cloud. Move it to your database.' }),
      h('button', { class: 'btn', type: 'button', 'data-act': 'move-legacy' }, 'Move'),
    ] : []));

    const list = $('#a-list');
    if (!items.length) {
      list.replaceChildren(h('div', { class: 'empty' },
        h('div', { class: 'ic c-id' }, icon('shield')),
        h('h2', { text: 'Your vault is ready' }),
        h('p', { text: 'Add your IDs, passport, addresses and family details. They are saved in your database and open only with your sign-in, on any device.' }),
        h('div', { class: 'quick' }, ['passport', 'philsys', 'sss', 'philhealth', 'pagibig', 'tin', 'about', 'address', 'child'].map(k =>
          h('button', { class: 'btn', type: 'button', 'data-act': 'new', 'data-tpl': k }, icon(TPL[k].icon || CATS[TPL[k].cat].icon), TPL[k].title)))));
      return;
    }
    const q = S.q.trim().toLowerCase();
    const shown = items
      .filter(i => (S.cat === 'all' || i.cat === S.cat) && (!q || q.split(/\s+/).every(w => haystack(i).includes(w))))
      .sort((a, b) => CAT_ORDER.indexOf(a.cat) - CAT_ORDER.indexOf(b.cat) || a.title.localeCompare(b.title));
    if (!shown.length) { list.replaceChildren(h('p', { class: 'none', text: q ? 'No matches.' : 'Nothing here yet.' })); return; }
    let n = 0;
    const card = it => {
      const exp = itemExpiry(it);
      const el = h('button', { class: 'item', type: 'button', 'data-act': 'open', 'data-id': it.id },
        h('span', { class: 'ic c-' + it.cat }, icon(iconFor(it))),
        h('span', { class: 'tx' }, h('b', { text: it.title || 'Untitled' }), h('small', { text: subtitle(it) })),
        exp && h('span', { class: 'badge ' + exp.tone, text: exp.text }),
        it.photos.length ? h('span', { class: 'pc' }, icon('image'), it.photos.length) : null,
        icon('chevron', 'chev'));
      el.style.animationDelay = Math.min(n++ * 25, 250) + 'ms';
      return el;
    };
    if (S.cat !== 'all' || q) { list.replaceChildren(h('div', { class: 'grid' }, shown.map(card))); return; }
    list.replaceChildren(...CAT_ORDER.filter(c => shown.some(i => i.cat === c)).map(c =>
      h('section', { class: 'group' }, h('h3', { text: CATS[c].label }), h('div', { class: 'grid' }, shown.filter(i => i.cat === c).map(card)))));
  }

  /* ---------------- sheet ---------------- */
  function openSheet({ title, ic, body, foot }) {
    const tok = ++S.sheetTok;
    const card = $('#sheet-card');
    card.replaceChildren(
      h('div', { class: 'grab' }),
      h('header', { class: 'sh' }, h('h2', { id: 'sheet-title' }, ic, h('span', { text: title })),
        h('button', { class: 'ib', type: 'button', 'data-act': 'close', 'aria-label': 'Close' }, icon('x'))),
      h('div', { class: 'sb' }, body),
      ...(foot ? [h('footer', { class: 'sf' }, foot)] : []));
    card.setAttribute('aria-labelledby', 'sheet-title');
    const s = $('#sheet');
    s.hidden = false;
    document.body.classList.add('noscroll');
    requestAnimationFrame(() => requestAnimationFrame(() => { if (tok === S.sheetTok) s.classList.add('open'); }));
    return card;
  }
  function closeSheet(now) {
    const s = $('#sheet');
    if (s.hidden) return;
    const tok = ++S.sheetTok;
    s.classList.remove('open');
    const done = () => {
      if (tok !== S.sheetTok) return;
      s.hidden = true;
      $('#sheet-card').replaceChildren();
      document.body.classList.remove('noscroll');
    };
    if (now) done(); else setTimeout(done, 260);
  }
  function openViewer(src) { const v = $('#viewer'); $('img', v).src = src; v.hidden = false; }
  function closeViewer() { const v = $('#viewer'); v.hidden = true; $('img', v).removeAttribute('src'); }

  /* ---------------- item detail ---------------- */
  const findItem = id => S.items.find(i => i.id === id);
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch { toast('Copy not allowed here'); return; }
    setTimeout(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) navigator.clipboard.writeText('').catch(() => {});
    }, 60000);
  }
  function fieldRow(f) {
    const secret = f.k === S_;
    const shownText = f.k === D_ ? fmtDate(f.v) : f.v;
    const val = h('span', { class: 'val' + (secret || /\d{4}/.test(f.v) && f.k !== D_ ? ' mono' : '') + (secret ? ' masked' : '') });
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
    btns.push(h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Copy ' + f.l, onclick: () => copy(f.k === D_ ? shownText : f.v) }, icon('copy')));
    return h('div', { class: 'frow' }, h('div', { class: 'fl' }, h('small', { text: f.l }), val, extra), h('div', { class: 'fb' }, btns));
  }
  function openItem(id) {
    const it = findItem(id);
    if (!it) return;
    const rows = it.fields.filter(f => f.v);
    const pgrid = it.photos.length ? h('div', { class: 'photos' }, it.photos.map(() => h('div', { class: 'ph loading', 'aria-label': 'Loading photo' }))) : null;
    const body = [
      rows.length ? h('div', { class: 'fields' }, rows.map(fieldRow)) : h('p', { class: 'muted', text: 'No details yet. Tap Edit to add some.' }),
      pgrid ? [h('div', { class: 'sec', text: 'Photos' }), pgrid] : null,
      it.notes ? [h('div', { class: 'sec', text: 'Notes' }), h('div', { class: 'notes', text: it.notes })] : null,
      h('p', { class: 'meta', text: it.updated ? `Updated ${new Date(it.updated).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}` : '' }),
    ];
    const tok = S.sheetTok + 1;
    openSheet({
      title: it.title || 'Untitled',
      ic: h('span', { class: 'ic c-' + it.cat }, icon(iconFor(it))),
      body,
      foot: [
        h('button', { class: 'btn ghost-danger shrink', type: 'button', 'aria-label': 'Delete', onclick: () => confirmDelete(it.id) }, icon('trash')),
        h('button', { class: 'btn primary', type: 'button', onclick: () => openEditor(it.id) }, icon('edit'), 'Edit'),
      ],
    });
    if (pgrid) loadPhotos(it.photos).then(list => {
      if (tok !== S.sheetTok || !pgrid.isConnected) return;
      pgrid.replaceChildren(...list.map((p, i) =>
        h('button', { class: 'ph', type: 'button', 'aria-label': `Open photo ${i + 1}`, onclick: () => openViewer(p.data) }, h('img', { src: p.data, alt: '' }))));
      if (!list.length) pgrid.replaceChildren(h('p', { class: 'muted', text: 'Photos could not be loaded.' }));
    }).catch(e => { if (pgrid.isConnected) pgrid.replaceChildren(h('p', { class: 'muted', text: cloudMsg(e) })); });
  }
  function confirmDelete(id) {
    const it = findItem(id);
    const go = h('button', { class: 'btn danger', type: 'button' }, 'Delete');
    go.addEventListener('click', async () => {
      busy(go, true, 'Deleting…');
      try {
        await call('del', { id });
        it.photos.forEach(p => S.photos.delete(p));
        S.items = S.items.filter(i => i.id !== id);
        closeSheet(); render(); toast('Deleted');
      } catch (e) { busy(go, false); handleCloudError(e); }
    });
    openSheet({
      title: 'Delete this item?',
      body: h('p', { class: 'muted', text: `“${it.title || 'Untitled'}” will be removed from your vault on every device. Backup files you already made still contain it.` }),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => openItem(id) }, 'Cancel'), go],
    });
  }

  /* ---------------- editor ---------------- */
  function openPicker() {
    openSheet({
      title: 'Add to vault',
      body: TPL_GROUPS.map(([label, keys]) => [
        h('div', { class: 'sec', text: label }),
        h('div', { class: 'tpls' }, keys.map(k => h('button', { class: 'tpl', type: 'button', 'data-act': 'new', 'data-tpl': k },
          h('span', { class: 'ic c-' + TPL[k].cat }, icon(TPL[k].icon || CATS[TPL[k].cat].icon)), TPL[k].title))),
      ]),
    });
  }
  function fromTemplate(key) {
    const t = TPL[key] || TPL.note;
    return {
      id: uid(), tpl: TPL[key] ? key : 'note', cat: t.cat, title: t.title,
      fields: t.fields.map(([l, k]) => ({ l, v: '', k: k || 'text' })),
      notes: '', photos: [], created: Date.now(), updated: 0,
    };
  }
  function fieldEditor(f) {
    const row = h('div', { class: 'erow' });
    row.dataset.k = f.k || 'text';
    const lab = h('input', { class: 'in lab', type: 'text', value: f.l, placeholder: 'Label', 'aria-label': 'Field label', autocomplete: 'off', maxlength: '60' });
    const isDate = row.dataset.k === D_;
    const val = h('input', {
      class: 'in val-in', type: isDate ? 'date' : 'text', value: f.v, placeholder: isDate ? '' : 'Value', 'aria-label': f.l || 'Value',
      autocomplete: 'off', autocapitalize: row.dataset.k === S_ ? 'characters' : 'sentences', spellcheck: 'false', maxlength: '500',
    });
    lab.addEventListener('input', () => val.setAttribute('aria-label', lab.value || 'Value'));
    const rb = h('div', { class: 'rb' });
    if (!isDate) {
      const m = h('button', { class: 'ib sm' + (row.dataset.k === S_ ? ' on' : ''), type: 'button', title: 'Hide this value until tapped' });
      const paint = () => {
        const on = row.dataset.k === S_;
        m.classList.toggle('on', on);
        m.replaceChildren(icon(on ? 'eyeoff' : 'eye'));
        m.setAttribute('aria-label', on ? 'Hidden by default (tap to always show)' : 'Always shown (tap to hide by default)');
        m.setAttribute('aria-pressed', String(on));
      };
      m.addEventListener('click', () => { row.dataset.k = row.dataset.k === S_ ? 'text' : S_; paint(); });
      paint();
      rb.append(m);
    }
    rb.append(h('button', { class: 'ib sm', type: 'button', 'aria-label': 'Remove field', onclick: () => row.remove() }, icon('trash')));
    row.append(lab, rb, val);
    row.read = () => ({ l: lab.value.trim(), v: val.value.trim(), k: row.dataset.k });
    return row;
  }
  async function shrinkImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const max = 1600;
      const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * sc));
      c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82); // re-encoding drops location and other metadata
    } finally { URL.revokeObjectURL(url); }
  }
  async function openEditor(id, tplKey) {
    const isNew = !id;
    const it = isNew ? fromTemplate(tplKey) : clone(findItem(id));
    let photos = [];
    if (!isNew && it.photos.length) {
      try { photos = await loadPhotos(it.photos); }
      catch (e) { handleCloudError(e); return; }
    }
    const title = h('input', { class: 'in', type: 'text', value: it.title, placeholder: 'Title', maxlength: '80', autocomplete: 'off', 'aria-label': 'Title' });
    const cat = h('select', { class: 'in', 'aria-label': 'Category' }, CAT_ORDER.map(c => h('option', { value: c, selected: c === it.cat }, CATS[c].label)));
    const flist = h('div');
    it.fields.forEach(f => flist.append(fieldEditor(f)));
    const addField = k => { const r = fieldEditor({ l: '', v: '', k }); flist.append(r); $('.lab', r).focus(); };
    const notes = h('textarea', { class: 'in', rows: '4', placeholder: 'Anything else worth keeping…', 'aria-label': 'Notes', maxlength: '5000' });
    notes.value = it.notes;
    const pgrid = h('div', { class: 'photos' });
    const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
    const paintPhotos = () => pgrid.replaceChildren(
      ...photos.map(p => h('div', { class: 'ph' }, h('img', { src: p.data, alt: '' }),
        h('button', { class: 'x', type: 'button', 'aria-label': 'Remove photo', onclick: () => { photos = photos.filter(x => x !== p); paintPhotos(); } }, icon('x')))),
      photos.length < 6 ? h('button', { class: 'addph', type: 'button', onclick: () => picker.click() }, icon('image'), 'Add photo') : null);
    picker.addEventListener('change', async () => {
      const files = [...picker.files].slice(0, 6 - photos.length);
      picker.value = '';
      for (const f of files) {
        try { photos.push({ id: uid(), data: await shrinkImage(f) }); } catch { toast('Could not read that photo'); }
      }
      paintPhotos();
    });
    paintPhotos();

    const saveBtn = h('button', { class: 'btn primary', type: 'button' }, 'Save');
    saveBtn.addEventListener('click', async () => {
      const fields = $$('.erow', flist).map(r => r.read()).filter(f => f.l || f.v).map(f => ({ ...f, l: f.l || 'Field' }));
      const tplTitle = TPL[it.tpl] && TPL[it.tpl].title;
      const name = fields.find(f => /^full (legal )?name$/i.test(f.l) && f.v);
      let t = title.value.trim();
      if (it.cat === 'family' && name && (!t || t === tplTitle)) t = name.v; // show the person's name
      const next = { ...it, title: t || tplTitle || 'Untitled', cat: cat.value, fields, notes: notes.value.trim() };
      busy(saveBtn, true, 'Saving…');
      try {
        const { item, failed } = await saveItem(next, photos);
        render();
        toast(failed ? `Saved, but ${failed} photo${failed === 1 ? '' : 's'} did not upload. Try again.` : isNew ? 'Added' : 'Saved', failed ? 3600 : 2200);
        openItem(item.id);
      } catch (e) { busy(saveBtn, false); handleCloudError(e); }
    });

    openSheet({
      title: isNew ? `New ${it.title}` : 'Edit',
      body: h('div', { class: 'stack' },
        h('div', {}, h('span', { class: 'flabel', text: 'Title' }), title),
        h('div', {}, h('span', { class: 'flabel', text: 'Category' }), cat),
        h('div', {}, h('span', { class: 'flabel', text: 'Details' }), flist,
          h('div', { class: 'adds' },
            h('button', { class: 'btn', type: 'button', onclick: () => addField('text') }, icon('plus'), 'Field'),
            h('button', { class: 'btn', type: 'button', onclick: () => addField(S_) }, icon('eyeoff'), 'Hidden field'),
            h('button', { class: 'btn', type: 'button', onclick: () => addField(D_) }, icon('calendar'), 'Date'))),
        h('div', {}, h('span', { class: 'flabel', text: 'Photos (front and back of an ID, for example)' }), pgrid, picker),
        h('div', {}, h('span', { class: 'flabel', text: 'Notes' }), notes)),
      foot: [h('button', { class: 'btn', type: 'button', onclick: () => (isNew ? closeSheet() : openItem(it.id)) }, 'Cancel'), saveBtn],
    });
  }

  /* ---------------- settings ---------------- */
  function openMenu() {
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Lock after' }, [1, 5, 15].map(m =>
      h('button', { type: 'button', class: S.autolock === m ? 'on' : '', 'aria-pressed': String(S.autolock === m), onclick: () => {
        S.autolock = m; setPref('autolock', m);
        $$('button', seg).forEach(b => { const on = b.textContent === `${m} min`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        toast(`Locks after ${m} min of no use`);
      } }, `${m} min`)));
    openSheet({
      title: 'Vault settings',
      body: [
        h('div', { class: 'acct' }, icon('cloud'), h('span', {}, h('small', { text: 'Signed in as' }), h('b', { text: (S.sess && S.sess.user && S.sess.user.email) || '' }))),
        h('div', { class: 'menu' },
          h('button', { class: 'mi', type: 'button', 'data-act': 'backup' }, icon('download'), h('span', {}, 'Download a backup', h('small', { text: 'An encrypted file for iCloud Drive or Files' }))),
          h('button', { class: 'mi', type: 'button', 'data-act': 'restore' }, icon('upload'), h('span', {}, 'Import a backup file', h('small', { text: 'Adds its items to your cloud vault' }))),
          h('button', { class: 'mi', type: 'button', 'data-act': 'password' }, icon('key'), h('span', {}, 'Change password')),
          h('button', { class: 'mi', type: 'button', 'data-act': 'lock' }, icon('out'), h('span', {}, 'Sign out'))),
        h('div', { class: 'sec', text: 'Lock after no use' }), seg,
        h('div', { class: 'sec', text: 'Danger zone' }),
        h('div', { class: 'menu' }, h('button', { class: 'mi danger', type: 'button', 'data-act': 'erase' }, icon('trash'), h('span', {}, 'Delete everything in the vault'))),
        h('p', { class: 'fine', text: 'Saved in your Supabase database. Row-level security means only your account can read these rows. Signing in happens over https, and the vault signs out when you leave the app for 30 seconds or stop using it.' }),
      ],
    });
  }

  async function backup() {
    const p1 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', 'aria-label': 'File passphrase', placeholder: 'Passphrase for this file' });
    const p2 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', 'aria-label': 'Repeat passphrase', placeholder: 'Type it again' });
    const bar = h('i'); const meter = h('div', { class: 'meter' }, bar);
    p1.addEventListener('input', () => paintMeter(p1.value, bar));
    const err = h('p', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Download');
    go.addEventListener('click', async () => {
      const problem = passProblem(p1.value, p2.value);
      if (problem) { err.textContent = problem; return; }
      busy(go, true, 'Preparing…');
      try {
        const items = [];
        for (const it of S.items) items.push({ ...it, photos: await loadPhotos(it.photos) });
        const env = await makeBackup(p1.value, { v: 1, items, settings: {} });
        await saveFile(env);
        closeSheet();
        toast('Backup saved. Keep it in iCloud Drive or Files.');
      } catch (e) { busy(go, false); if (e && e.name === 'AbortError') return; handleCloudError(e); }
    });
    openSheet({
      title: 'Download a backup',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted', text: 'A copy of everything, photos included, locked with a passphrase you choose now. You need that passphrase to import it.' }),
        p1, meter, p2, err),
      foot: [h('button', { class: 'btn', type: 'button', 'data-act': 'menu' }, 'Cancel'), go],
    });
  }
  async function saveFile(env) {
    const name = `vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(env)], { type: 'application/json' });
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Vault backup' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') throw e; }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // Upload items from a backup or the older on-device vault. Items keep their ids, so importing twice doesn't duplicate.
  async function importItems(list, onStep) {
    let done = 0, failed = 0;
    for (const raw of list) {
      const it = normItem({ ...raw, photos: [] });
      if (!it) continue;
      const photos = (Array.isArray(raw.photos) ? raw.photos : [])
        .filter(p => p && typeof p.data === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(p.data))
        .slice(0, 6).map(p => ({ id: typeof p.id === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(p.id) ? p.id : uid(), data: p.data }));
      try { const r = await saveItem(it, photos); failed += r.failed ? 1 : 0; }
      catch (e) { if (e.code === 'expired' || e.code === 'no-tables') throw e; failed++; }
      onStep(++done, list.length);
    }
    return { done, failed };
  }
  function askPassphraseThenImport({ title, intro, env, after }) {
    const pass = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', 'aria-label': 'Passphrase', placeholder: 'Passphrase' });
    const err = h('p', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Move to cloud');
    go.addEventListener('click', async () => {
      if (!pass.value) return;
      busy(go, true, 'Checking…');
      let data;
      try { data = await openEnvelope(env, pass.value); }
      catch (x) { busy(go, false); err.textContent = x.code === 'wrong' ? 'Wrong passphrase.' : 'This vault is damaged and cannot be opened.'; shake(pass); return; }
      const list = data && Array.isArray(data.items) ? data.items : [];
      try {
        const { done, failed } = await importItems(list, (n, total) => { go.textContent = `Saving ${n} of ${total}…`; });
        render();
        if (failed) { busy(go, false); err.textContent = `${failed} of ${done} items did not save fully. Tap to try again.`; return; }
        if (after) await after();
        closeSheet();
        render();
        toast(`${done} item${done === 1 ? '' : 's'} saved to the cloud`, 3000);
      } catch (e) { busy(go, false); closeSheet(true); handleCloudError(e); }
    });
    openSheet({ title, body: h('div', { class: 'stack' }, h('p', { class: 'muted', text: intro }), pass, err), foot: [h('button', { class: 'btn', type: 'button', 'data-act': 'close' }, 'Cancel'), go] });
  }
  function moveLegacy() {
    if (!S.legacy) return;
    askPassphraseThenImport({
      title: 'Move to the cloud',
      intro: 'Enter the passphrase of the vault saved on this device. Its items are saved to your database, then the copy on this device is removed.',
      env: S.legacy,
      after: async () => { try { await legacy.del(); } catch { /* keep it */ } S.legacy = null; },
    });
  }
  function startRestore() { $('#restore-file').click(); }
  $('#restore-file').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !unlocked()) return;
    let env;
    try { env = JSON.parse(await file.text()); } catch { env = null; }
    if (!validEnvelope(env)) { toast('That is not a vault backup file'); return; }
    askPassphraseThenImport({ title: 'Import backup', intro: 'Enter the passphrase you chose when you made this backup. Its items are added to your cloud vault.', env });
  });

  function changePassword() {
    const cur = h('input', { class: 'in', type: 'password', autocomplete: 'current-password', 'aria-label': 'Current password', placeholder: 'Current password' });
    const p1 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', 'aria-label': 'New password', placeholder: 'New password' });
    const p2 = h('input', { class: 'in', type: 'password', autocomplete: 'new-password', 'aria-label': 'Repeat new password', placeholder: 'Repeat new password' });
    const bar = h('i'); const meter = h('div', { class: 'meter' }, bar);
    p1.addEventListener('input', () => paintMeter(p1.value, bar));
    const err = h('p', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Change');
    go.addEventListener('click', async () => {
      const problem = passProblem(p1.value, p2.value);
      if (problem) { err.textContent = problem; return; }
      busy(go, true, 'Changing…');
      try {
        const chk = await call('signin', { email: S.sess.user.email, password: cur.value });
        if (chk.session) S.sess = chk.session;
        await call('password', { password: p1.value });
        closeSheet();
        toast('Password changed');
      } catch (e) {
        busy(go, false);
        err.textContent = e.code === 'wrong' ? 'Current password is wrong.' : e.code === 'weak' ? (e.detail || 'Choose a stronger password.') : cloudMsg(e);
        if (e.code === 'wrong') shake(cur);
      }
    });
    openSheet({
      title: 'Change password',
      body: h('div', { class: 'stack' }, cur, p1, meter, p2, err),
      foot: [h('button', { class: 'btn', type: 'button', 'data-act': 'menu' }, 'Cancel'), go],
    });
  }
  function startErase() {
    const conf = h('input', { class: 'in', type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'Type DELETE', 'aria-label': 'Type DELETE to confirm' });
    const go = h('button', { class: 'btn danger', type: 'button', disabled: true }, 'Delete everything');
    conf.addEventListener('input', () => { go.disabled = conf.value.trim().toUpperCase() !== 'DELETE'; });
    go.addEventListener('click', async () => {
      busy(go, true, 'Deleting…');
      try {
        await call('wipe');
        S.items = []; S.photos.clear();
        closeSheet(); render(); toast('Everything in the vault was deleted');
      } catch (e) { busy(go, false); handleCloudError(e); }
    });
    openSheet({
      title: 'Delete everything?',
      body: h('div', { class: 'stack' },
        h('div', { class: 'warnbox', text: 'Every item and photo in your vault is deleted from the database, on every device. Only a backup file can bring it back.' }), conf),
      foot: [h('button', { class: 'btn', type: 'button', 'data-act': 'close' }, 'Cancel'), go],
    });
  }
  function forgot() {
    const email = h('input', { class: 'in', type: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Email', placeholder: 'Email', value: $('#au-email').value });
    const err = h('p', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Send reset link');
    go.addEventListener('click', async () => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { err.textContent = 'Enter your email address.'; return; }
      busy(go, true, 'Sending…');
      try {
        await call('recover', { email: email.value.trim() });
        closeSheet();
        $('#au-err').textContent = '';
        toast('If that address has an account, a reset link is on its way. Open it on this device.', 4200);
      } catch (e) { busy(go, false); err.textContent = e.code === 'slow-down' ? 'Too many tries. Wait a minute, then try again.' : cloudMsg(e); }
    });
    openSheet({
      title: 'Reset your password',
      body: h('div', { class: 'stack' }, h('p', { class: 'muted', text: 'We will email you a link. Open it, and this page asks for a new password.' }), email, err),
      foot: [h('button', { class: 'btn', type: 'button', 'data-act': 'close' }, 'Cancel'), go],
    });
  }

  /* ---------------- password strength ---------------- */
  const COMMON = /password|passphrase|qwerty|asdf|letmein|iloveyou|admin|welcome|123456|abc123|111111|vault|patrick|alcala/i;
  function strength(p) {
    if (!p) return 0;
    let pool = 0;
    if (/[a-z]/.test(p)) pool += 26;
    if (/[A-Z]/.test(p)) pool += 26;
    if (/\d/.test(p)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(p)) pool += 33;
    let bits = Math.log2(pool) * p.length;
    const uniq = new Set(p.toLowerCase()).size;
    bits *= Math.min(1, uniq / Math.max(6, p.length * 0.5));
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
    if (p1 !== p2) return "The two passwords don't match.";
    return '';
  }

  /* ---------------- sign in / create account ---------------- */
  function setAuthMode(mode) {
    S.mode = mode;
    const up = mode === 'signup';
    $('#au-title').textContent = up ? 'Create your vault' : 'Sign in';
    $('#au-lead').textContent = up
      ? 'Make the account that opens your vault. Your IDs and details are saved in your database, so you can open them on any device.'
      : 'Your IDs, passport and family details, saved in your database. Sign in to open them on any device.';
    $('#au-btn').textContent = up ? 'Create account' : 'Sign in';
    $('#au-p1').setAttribute('autocomplete', up ? 'new-password' : 'current-password');
    $('#au-p1').placeholder = up ? 'At least 12 characters' : '';
    $('#au-p2-row').hidden = !up;
    $('#au-meter').hidden = !up;
    $('#au-hint').hidden = !up;
    $('#au-hint').textContent = 'Use 4 or more random words. Don\'t reuse a password from another site.';
    $('#au-forgot').hidden = up;
    const sw = $('#au-switch');
    sw.hidden = S.signup === 'closed' && !up;
    sw.textContent = up ? 'I already have an account' : 'Create your account';
    $('#au-err').textContent = '';
    paintMeter(up ? $('#au-p1').value : '', $('#au-bar'));
  }
  $('#au-p1').addEventListener('input', e => { if (S.mode === 'signup') paintMeter(e.target.value, $('#au-bar')); });

  async function afterSignIn(session) {
    S.sess = session;
    S.fails = 0;
    try { await loadItems(); }
    catch (e) {
      if (e.code === 'no-tables') { showDbSetup(); return; }
      if (e.code === 'expired') return;
      S.sess = null;
      throw e;
    }
    await enterApp();
  }
  $('#f-auth').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#au-err');
    const email = $('#au-email').value.trim(), p1 = $('#au-p1').value, p2 = $('#au-p2').value;
    const up = S.mode === 'signup';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Enter your email address.'; shake($('#v-auth .panel')); return; }
    if (!p1) { err.textContent = 'Enter your password.'; return; }
    if (up) { const pr = passProblem(p1, p2); if (pr) { err.textContent = pr; shake($('#v-auth .panel')); return; } }
    const wait = S.waitUntil - Date.now();
    if (!up && wait > 0) { err.textContent = `Too many tries. Wait ${Math.ceil(wait / 1000)} s.`; return; }
    err.textContent = '';
    const btn = $('#au-btn');
    busy(btn, true, up ? 'Creating…' : 'Signing in…');
    try {
      const j = await call(up ? 'signup' : 'signin', { email, password: p1 });
      if (j.confirm) { setAuthMode('signin'); $('#au-err').textContent = 'Check your email and tap the confirmation link, then sign in here.'; return; }
      $('#au-p1').value = ''; $('#au-p2').value = '';
      if (up) { S.signup = 'closed'; }
      await afterSignIn(j.session);
      if (up && unlocked()) toast('Vault created');
    } catch (x) {
      const m = {
        wrong: 'Wrong email or password.',
        unconfirmed: 'Confirm your email first: tap the link Supabase sent you, then sign in.',
        exists: 'That email already has an account. Sign in instead.',
        closed: 'New accounts are turned off. Sign in with your existing account.',
        'slow-down': 'Too many tries. Wait a minute, then try again.',
        weak: x.detail || 'Choose a stronger password.',
        'not-configured': 'Supabase is not connected to this site yet.',
      }[x.code] || cloudMsg(x);
      if (x.code === 'wrong') {
        S.fails++;
        if (S.fails >= 3) S.waitUntil = Date.now() + Math.min(300, 5 * 2 ** (S.fails - 3)) * 1000;
      }
      if (x.code === 'closed') { S.signup = 'closed'; setAuthMode('signin'); }
      if (x.code === 'exists') setAuthMode('signin');
      $('#au-err').textContent = m;
      shake($('#v-auth .panel'));
    } finally { busy(btn, false); }
  });

  /* ---------------- password reset link ---------------- */
  $('#rs-p1').addEventListener('input', e => paintMeter(e.target.value, $('#rs-bar')));
  $('#f-reset').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#rs-err');
    const problem = passProblem($('#rs-p1').value, $('#rs-p2').value);
    if (problem) { err.textContent = problem; shake($('#v-reset .panel')); return; }
    const btn = $('#rs-btn');
    busy(btn, true, 'Saving…');
    try {
      await call('password', { password: $('#rs-p1').value });
      $('#rs-p1').value = ''; $('#rs-p2').value = '';
      await afterSignIn(S.sess);
      toast('Password changed');
    } catch (x) {
      err.textContent = x.code === 'weak' ? (x.detail || 'Choose a stronger password.') : x.code === 'expired' ? 'This reset link has expired. Ask for a new one.' : cloudMsg(x);
    } finally { busy(btn, false); }
  });

  /* ---------------- one-time database setup ---------------- */
  let sqlText = '';
  async function showDbSetup() {
    wipeMemory();
    $('#db-err').textContent = '';
    show('db');
    if (!sqlText) {
      try { const r = await fetch('/supabase/vault.sql', { cache: 'no-store' }); if (r.ok) sqlText = await r.text(); } catch { /* offline */ }
    }
    $('#db-sql').textContent = sqlText || 'Could not load the setup. Reload this page.';
  }
  async function dbRetry() {
    const btn = $('#db-go');
    busy(btn, true, 'Checking…');
    try { await loadItems(); await enterApp(); toast('Vault ready'); }
    catch (e) { $('#db-err').textContent = e.code === 'no-tables' ? "The tables aren't there yet. Run the setup in Supabase's SQL Editor, then try again." : cloudMsg(e); }
    finally { busy(btn, false); }
  }

  /* ---------------- actions ---------------- */
  const ACTIONS = {
    lock: () => lock(),
    menu: () => openMenu(),
    add: () => openPicker(),
    new: el => openEditor(null, el.dataset.tpl),
    open: el => openItem(el.dataset.id),
    cat: el => { S.cat = el.dataset.cat; render(); },
    close: () => closeSheet(),
    'close-viewer': () => closeViewer(),
    backup: () => backup(),
    restore: () => startRestore(),
    password: () => changePassword(),
    erase: () => startErase(),
    'move-legacy': () => moveLegacy(),
    'auth-mode': () => setAuthMode(S.mode === 'signup' ? 'signin' : 'signup'),
    forgot: () => forgot(),
    'copy-sql': () => copy(sqlText),
    'db-retry': () => dbRetry(),
  };
  const NEEDS_UNLOCK = new Set(['menu', 'add', 'new', 'open', 'cat', 'backup', 'restore', 'password', 'erase', 'move-legacy']);
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (NEEDS_UNLOCK.has(act) && !unlocked()) return;
    if (ACTIONS[act]) ACTIONS[act](el);
  });
  $('#a-q').addEventListener('input', e => { S.q = e.target.value; render(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('#viewer').hidden) closeViewer();
    else if (!$('#sheet').hidden) closeSheet();
  });

  /* ---------------- auto-lock ---------------- */
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(t =>
    addEventListener(t, () => { S.last = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => {
    if (S.sess && Date.now() - S.last > S.autolock * 60000) lock('Locked after inactivity.');
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      S.hiddenAt = Date.now();
      document.body.classList.add('shielded');
    } else {
      if (S.sess && Date.now() - S.hiddenAt > 30000) lock('Locked while you were away.');
      document.body.classList.remove('shielded');
    }
  });
  addEventListener('pagehide', e => { if (S.sess && !e.persisted) lock(); });
  addEventListener('pageshow', e => { if (e.persisted && S.sess) lock(); });

  /* ---------------- boot ---------------- */
  // A reset link opened in a tab that already shows the vault changes only the #part: start over to read it.
  addEventListener('hashchange', () => { if (/access_token=|error_description=/.test(location.hash)) location.reload(); });
  (async () => {
    // A password-reset link from Supabase lands here as #access_token=…&type=recovery
    const hp = new URLSearchParams(location.hash.slice(1));
    const recovery = hp.get('type') === 'recovery' && hp.get('access_token') ? { access_token: hp.get('access_token'), refresh_token: hp.get('refresh_token') || '', user: null } : null;
    const linkErr = hp.get('error_description');
    if (location.hash) history.replaceState(null, '', location.pathname);

    let meta = null;
    try { meta = await call('meta'); } catch { meta = null; }
    if (meta && meta.configured === false) { show('config'); return; }
    S.signup = (meta && meta.signup) || 'unknown';
    try { localStorage.removeItem('vault:email'); } catch { /* private mode */ }

    if (recovery) {
      S.sess = recovery;
      try {
        const w = await call('whoami', {}, false);
        S.sess.user = w.user;
        show('reset');
        return;
      } catch (e) {
        S.sess = null;
        setAuthMode('signin');
        show('auth');
        $('#au-err').textContent = e.code === 'expired' ? 'That reset link has expired. Ask for a new one.' : cloudMsg(e);
        return;
      }
    }
    setAuthMode(S.signup === 'open' ? 'signup' : 'signin');
    show('auth');
    if (!meta) $('#au-err').textContent = 'No connection to the vault right now. Check your internet, then sign in.';
    else if (linkErr) $('#au-err').textContent = /expired|invalid/i.test(linkErr) ? 'That reset link has expired. Ask for a new one.' : linkErr.slice(0, 160);
  })();
})();
