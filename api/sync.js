/*
 * Sync endpoint for the private workspace (/app).
 *
 * Stores only data that was encrypted on the owner's device. The server never sees the
 * passphrase or any key that can decrypt it. Requests are authorised with a token derived
 * from the passphrase on the device; only its SHA-256 hash is stored here.
 *
 * Storage: an Upstash Redis database connected to the Vercel project
 * (env KV_REST_API_URL + KV_REST_API_TOKEN, or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
 */
'use strict';
const crypto = require('crypto');

// Find the Upstash database however the Vercel integration named its variables
// (KV_REST_API_*, UPSTASH_REDIS_REST_*, a custom prefix, or only a rediss:// URL).
function findDb(env = process.env) {
  for (const [u, t] of [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']]) {
    if (env[u] && env[t]) return { url: env[u], token: env[t] };
  }
  for (const k of Object.keys(env).sort()) {
    let m = /^(.*)REST_API_URL$/.exec(k);
    if (m && env[m[1] + 'REST_API_TOKEN'] && /^https:\/\//.test(env[k])) return { url: env[k], token: env[m[1] + 'REST_API_TOKEN'] };
    m = /^(.*)REDIS_REST_URL$/.exec(k);
    if (m && env[m[1] + 'REDIS_REST_TOKEN'] && /^https:\/\//.test(env[k])) return { url: env[k], token: env[m[1] + 'REDIS_REST_TOKEN'] };
  }
  for (const k of Object.keys(env).sort()) {
    if (!/(REDIS_URL|KV_URL)$/.test(k) || !/^rediss?:\/\//.test(env[k] || '')) continue;
    try {
      const u = new URL(env[k]);
      if (u.hostname.endsWith('.upstash.io') && u.password) return { url: 'https://' + u.hostname, token: decodeURIComponent(u.password) };
    } catch { /* not a URL */ }
  }
  return null;
}
const DB = findDb();
const DB_URL = DB && DB.url;
const DB_TOKEN = DB && DB.token;
const P = 'hq:';
const MAX_DOC = 3_500_000;   // chars of base64 ciphertext per document
const MAX_ATT = 3_500_000;   // chars of base64 ciphertext per attachment

async function redis(...cmd) {
  const r = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${DB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd.map(String)),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('storage: ' + (j.error || r.status));
  return j.result;
}

// Compare-and-set so two devices can't overwrite each other's changes.
const PUSH_LUA = `
local v = tonumber(redis.call('GET', KEYS[1]) or '0')
if v ~= tonumber(ARGV[1]) then return {0, v} end
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SET', KEYS[1], v + 1)
return {1, v + 1}`;

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (s, min, max) => typeof s === 'string' && s.length >= min && s.length <= max;
const isBox = (b, max) => b && typeof b === 'object' && str(b.iv, 8, 64) && str(b.data, 16, max);
const isId = s => typeof s === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(s);
const isIter = n => Number.isInteger(n) && n >= 100000 && n <= 5000000;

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

  if (!DB_URL || !DB_TOKEN) return op === 'meta' ? send(200, { configured: false, service: true }) : send(503, { error: 'not-configured' });

  try {
    if (op === 'meta') {
      const m = await redis('GET', P + 'meta');
      if (!m) return send(200, { configured: true, exists: false });
      const meta = JSON.parse(m);
      return send(200, { configured: true, service: true, exists: true, salt: meta.salt, iter: meta.iter });
    }

    if (op === 'init') {
      const { token, salt, iter, wrap, doc } = body;
      if (!str(token, 20, 200) || !str(salt, 8, 64) || !isIter(iter) || !isBox(wrap, 200) || !isBox(doc, MAX_DOC)) return send(400, { error: 'invalid' });
      const meta = { salt, iter, wrap, auth: sha(token), created: Date.now() };
      const ok = await redis('SET', P + 'meta', JSON.stringify(meta), 'NX');
      if (ok !== 'OK') return send(409, { error: 'exists' });
      await redis('SET', P + 'doc', JSON.stringify(doc));
      await redis('SET', P + 'ver', 1);
      return send(200, { version: 1 });
    }

    // Everything below needs the owner's token. Failed attempts are rate-limited per IP.
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || 'unknown';
    const rl = P + 'rl:' + sha(ip).slice(0, 20);
    if (Number(await redis('GET', rl) || 0) >= 20) return send(429, { error: 'too-many-attempts' });
    const m = await redis('GET', P + 'meta');
    if (!m) return send(404, { error: 'none' });
    const meta = JSON.parse(m);
    const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const good = str(tok, 20, 200) && crypto.timingSafeEqual(Buffer.from(sha(tok)), Buffer.from(String(meta.auth)));
    if (!good) {
      await redis('INCR', rl);
      await redis('EXPIRE', rl, 900);
      return send(401, { error: 'auth' });
    }

    switch (op) {
      case 'pull': {
        const doc = await redis('GET', P + 'doc');
        const ver = await redis('GET', P + 'ver');
        return send(200, { version: Number(ver || 0), wrap: meta.wrap, doc: doc ? JSON.parse(doc) : null });
      }
      case 'push': {
        if (!Number.isInteger(body.base) || !isBox(body.doc, MAX_DOC)) return send(400, { error: 'invalid' });
        const r = await redis('EVAL', PUSH_LUA, 2, P + 'ver', P + 'doc', body.base, JSON.stringify(body.doc));
        return Number(r[0]) === 1 ? send(200, { version: Number(r[1]) }) : send(409, { version: Number(r[1]) });
      }
      case 'att-put': {
        if (!isId(body.id) || !isBox(body.box, MAX_ATT)) return send(400, { error: 'invalid' });
        await redis('SET', P + 'att:' + body.id, JSON.stringify(body.box));
        return send(200, { ok: true });
      }
      case 'att-get': {
        if (!isId(body.id)) return send(400, { error: 'invalid' });
        const b = await redis('GET', P + 'att:' + body.id);
        return b ? send(200, { box: JSON.parse(b) }) : send(404, { error: 'missing' });
      }
      case 'att-del': {
        const ids = Array.isArray(body.ids) ? body.ids.filter(isId).slice(0, 200) : [];
        if (ids.length) await redis('DEL', ...ids.map(id => P + 'att:' + id));
        return send(200, { ok: true });
      }
      case 'rekey': {
        const { token, salt, iter, wrap } = body;
        if (!str(token, 20, 200) || !str(salt, 8, 64) || !isIter(iter) || !isBox(wrap, 200)) return send(400, { error: 'invalid' });
        await redis('SET', P + 'meta', JSON.stringify({ ...meta, salt, iter, wrap, auth: sha(token), rekeyed: Date.now() }));
        return send(200, { ok: true });
      }
      default:
        return send(400, { error: 'op' });
    }
  } catch (e) {
    return send(op === 'meta' ? 200 : 502, op === 'meta' ? { configured: false, service: true, storageError: true } : { error: 'storage' });
  }
};

module.exports.findDb = findDb;
