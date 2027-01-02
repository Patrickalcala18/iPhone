/*
 * Cloud endpoint for the private vault (/vault), backed by Supabase.
 *
 * - Sign-in is Supabase Auth (email + password). Tokens stay in the page's memory only.
 * - Data lives in two Postgres tables, vault_items and vault_photos, with row-level security:
 *   every request runs as the signed-in user, so Postgres itself only returns that user's rows.
 * - Only the first account can be created from the page; after that, sign-up is closed.
 *
 * Settings (set automatically by the Supabase integration on Vercel, or by hand):
 *   SUPABASE_URL                 https://<project>.supabase.co
 *   SUPABASE_ANON_KEY            the anon / publishable key
 *   SUPABASE_SERVICE_ROLE_KEY    optional: the service_role / secret key. Used only to create the
 *                                first account without an email round-trip and to close sign-up.
 * The table setup is in supabase/vault.sql.
 */
'use strict';

const pick = (env, names) => { for (const n of names) if (env[n]) return String(env[n]).trim(); return ''; };
function config(env = process.env) {
  const url = pick(env, ['SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'VITE_SUPABASE_URL']).replace(/\/+$/, '');
  const anon = pick(env, ['SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY']);
  const service = pick(env, ['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY']);
  return { url: /^https?:\/\//.test(url) ? url : '', anon, service };
}

const MAX_PHOTO = 2_000_000;  // chars of a data: URL (about 1.5 MB of JPEG)
const str = (s, min, max) => typeof s === 'string' && s.length >= min && s.length <= max;
const isId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(s);
const isEmail = s => str(s, 3, 254) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const CATS = ['id', 'personal', 'family', 'other'];

function cleanItem(it) {
  if (!it || typeof it !== 'object' || !isId(it.id)) return null;
  const fields = Array.isArray(it.fields) ? it.fields.slice(0, 60).map(f => ({
    l: String((f && f.l) || '').slice(0, 60), v: String((f && f.v) || '').slice(0, 500),
    k: ['secret', 'date'].includes(f && f.k) ? f.k : 'text',
  })) : [];
  const photos = Array.isArray(it.photos) ? it.photos.filter(isId).slice(0, 6) : [];
  return {
    id: it.id,
    cat: CATS.includes(it.cat) ? it.cat : 'other',
    tpl: str(it.tpl, 1, 40) ? it.tpl : null,
    title: String(it.title || '').slice(0, 80),
    fields,
    notes: String(it.notes || '').slice(0, 5000),
    photos,
    created_at: new Date(Number(it.created) || Date.now()).toISOString(),
    updated_at: new Date().toISOString(),
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  const send = (code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return send(405, { error: 'method' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') return send(400, { error: 'body' });
  const op = body.op;

  const cfg = config();
  if (!cfg.url || !cfg.anon) return op === 'meta' ? send(200, { configured: false }) : send(503, { error: 'not-configured' });

  const auth = String(req.headers.authorization || '');
  const jwt = /^Bearer [A-Za-z0-9._-]{20,4000}$/.test(auth) ? auth.slice(7) : '';

  // One call to Supabase. as: 'anon' | 'user' | 'service'
  async function sb(method, path, { as = 'anon', json, prefer } = {}) {
    const key = as === 'service' ? cfg.service : cfg.anon;
    const headers = { apikey: key, Authorization: 'Bearer ' + (as === 'user' ? jwt : key) };
    if (json !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    let r;
    try { r = await fetch(cfg.url + path, { method, headers, body: json === undefined ? undefined : JSON.stringify(json) }); }
    catch { return { ok: false, status: 0, data: { message: 'unreachable' } }; }
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { message: text.slice(0, 200) }; }
    return { ok: r.ok, status: r.status, data };
  }
  const session = d => ({ access_token: d.access_token, refresh_token: d.refresh_token, expires_in: d.expires_in, user: d.user && { id: d.user.id, email: d.user.email } });
  const authErr = (r, fallback) => {
    const m = String((r.data && (r.data.error_description || r.data.msg || r.data.message || r.data.error)) || '');
    if (r.status === 0) return send(502, { error: 'unreachable' });
    if (/invalid login credentials|invalid_grant|invalid refresh/i.test(m)) return send(401, { error: 'wrong' });
    if (/email not confirmed/i.test(m)) return send(403, { error: 'unconfirmed' });
    if (r.status === 429 || /rate limit|too many/i.test(m)) return send(429, { error: 'slow-down' });
    if (/already (been )?registered|already exists/i.test(m)) return send(409, { error: 'exists' });
    if (/password/i.test(m) && r.status === 422) return send(422, { error: 'weak', message: m.slice(0, 200) });
    if (/signups? not allowed|signup.*disabled/i.test(m)) return send(403, { error: 'closed' });
    return send(r.status >= 400 && r.status < 600 ? r.status : 500, { error: fallback, message: m.slice(0, 200) });
  };
  // Postgres / PostgREST errors. A missing table means the setup SQL has not been run yet.
  const dbErr = r => {
    const d = r.data || {};
    if (r.status === 0) return send(502, { error: 'unreachable' });
    if (r.status === 401 || d.code === 'PGRST301' || d.code === 'PGRST303') return send(401, { error: 'expired' });
    if (d.code === 'PGRST205' || d.code === '42P01' || /does not exist|schema cache/i.test(d.message || '')) return send(424, { error: 'no-tables' });
    return send(500, { error: 'db', message: String(d.message || '').slice(0, 200) });
  };
  // Is sign-up still open? Only while the project has no users (needs the service key to check).
  async function usersExist() {
    if (!cfg.service) return null;
    const r = await sb('GET', '/auth/v1/admin/users?page=1&per_page=1', { as: 'service' });
    if (!r.ok) return null;
    return Array.isArray(r.data && r.data.users) ? r.data.users.length > 0 : null;
  }

  switch (op) {
    case 'meta': {
      const exist = await usersExist();
      return send(200, { configured: true, signup: exist === null ? 'unknown' : exist ? 'closed' : 'open' });
    }

    case 'signup': {
      if (!isEmail(body.email) || !str(body.password, 8, 200)) return send(400, { error: 'input' });
      const exist = await usersExist();
      if (exist === true) return send(403, { error: 'closed' });
      if (cfg.service) {
        const r = await sb('POST', '/auth/v1/admin/users', { as: 'service', json: { email: body.email, password: body.password, email_confirm: true } });
        if (!r.ok) return authErr(r, 'signup');
        const s = await sb('POST', '/auth/v1/token?grant_type=password', { json: { email: body.email, password: body.password } });
        return s.ok ? send(200, { session: session(s.data) }) : authErr(s, 'signin');
      }
      const r = await sb('POST', '/auth/v1/signup', { json: { email: body.email, password: body.password } });
      if (!r.ok) return authErr(r, 'signup');
      if (r.data && r.data.access_token) return send(200, { session: session(r.data) });
      return send(200, { confirm: true });   // Supabase sent a confirmation email
    }

    case 'signin': {
      if (!isEmail(body.email) || !str(body.password, 1, 200)) return send(400, { error: 'input' });
      const r = await sb('POST', '/auth/v1/token?grant_type=password', { json: { email: body.email, password: body.password } });
      return r.ok ? send(200, { session: session(r.data) }) : authErr(r, 'signin');
    }

    case 'refresh': {
      if (!str(body.refresh_token, 6, 4000)) return send(400, { error: 'input' });
      const r = await sb('POST', '/auth/v1/token?grant_type=refresh_token', { json: { refresh_token: body.refresh_token } });
      return r.ok ? send(200, { session: session(r.data) }) : send(401, { error: 'expired' });
    }

    case 'recover': {
      if (!isEmail(body.email)) return send(400, { error: 'input' });
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
      const to = /^[A-Za-z0-9.-]+(:\d+)?$/.test(host) ? `${proto}://${host}/vault` : undefined;
      const r = await sb('POST', '/auth/v1/recover' + (to ? '?redirect_to=' + encodeURIComponent(to) : ''), { json: { email: body.email } });
      if (!r.ok && (r.status === 429 || r.status === 0)) return authErr(r, 'recover');
      return send(200, { ok: true });   // same answer whether or not the address has an account
    }
  }

  // Everything below needs a signed-in user.
  if (!jwt) return send(401, { error: 'expired' });

  switch (op) {
    case 'signout':
      await sb('POST', '/auth/v1/logout', { as: 'user' });
      return send(200, { ok: true });

    case 'whoami': {
      const r = await sb('GET', '/auth/v1/user', { as: 'user' });
      return r.ok && r.data ? send(200, { user: { id: r.data.id, email: r.data.email } }) : send(401, { error: 'expired' });
    }

    case 'password': {
      if (!str(body.password, 8, 200)) return send(400, { error: 'input' });
      const r = await sb('PUT', '/auth/v1/user', { as: 'user', json: { password: body.password } });
      return r.ok ? send(200, { ok: true }) : authErr(r, 'password');
    }

    case 'list': {
      const r = await sb('GET', '/rest/v1/vault_items?select=id,cat,tpl,title,fields,notes,photos,created_at,updated_at&order=title.asc', { as: 'user' });
      return r.ok ? send(200, { items: r.data || [] }) : dbErr(r);
    }

    case 'put': {
      const row = cleanItem(body.item);
      if (!row) return send(400, { error: 'input' });
      const r = await sb('POST', '/rest/v1/vault_items?on_conflict=id', { as: 'user', json: row, prefer: 'resolution=merge-duplicates,return=minimal' });
      return r.ok ? send(200, { ok: true, updated_at: row.updated_at }) : dbErr(r);
    }

    case 'del': {
      if (!isId(body.id)) return send(400, { error: 'input' });
      const r = await sb('DELETE', '/rest/v1/vault_items?id=eq.' + body.id, { as: 'user', prefer: 'return=minimal' });
      return r.ok ? send(200, { ok: true }) : dbErr(r);
    }

    case 'photos': {
      const ids = Array.isArray(body.ids) ? body.ids.filter(isId).slice(0, 6) : [];
      if (!ids.length) return send(200, { photos: [] });
      const r = await sb('GET', '/rest/v1/vault_photos?select=id,data&id=in.(' + ids.join(',') + ')', { as: 'user' });
      return r.ok ? send(200, { photos: r.data || [] }) : dbErr(r);
    }

    case 'photo-put': {
      if (!isId(body.id) || !isId(body.item_id) || !str(body.data, 30, MAX_PHOTO) || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.data)) return send(400, { error: 'input' });
      const r = await sb('POST', '/rest/v1/vault_photos?on_conflict=id', { as: 'user', json: { id: body.id, item_id: body.item_id, data: body.data }, prefer: 'resolution=merge-duplicates,return=minimal' });
      return r.ok ? send(200, { ok: true }) : dbErr(r);
    }

    case 'photo-del': {
      const ids = Array.isArray(body.ids) ? body.ids.filter(isId).slice(0, 12) : [];
      if (!ids.length) return send(200, { ok: true });
      const r = await sb('DELETE', '/rest/v1/vault_photos?id=in.(' + ids.join(',') + ')', { as: 'user', prefer: 'return=minimal' });
      return r.ok ? send(200, { ok: true }) : dbErr(r);
    }

    case 'wipe': {
      // Row-level security limits this to the signed-in user's own rows; photos go with their items.
      const r = await sb('DELETE', '/rest/v1/vault_items?id=neq.__none__', { as: 'user', prefer: 'return=minimal' });
      return r.ok ? send(200, { ok: true }) : dbErr(r);
    }
  }
  return send(400, { error: 'op' });
};
module.exports.config = config;
