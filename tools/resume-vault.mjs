#!/usr/bin/env node
// Encrypts the private résumé into resume.enc.json and manages access codes.
// Nothing secret lives in this file or in the repo: only ciphertext is committed.
//
//   node tools/resume-vault.mjs init   <resume.json>                 -> new vault, prints an owner code + share codes
//   node tools/resume-vault.mjs add    <owner code> [count]          -> prints new share codes
//   node tools/resume-vault.mjs remove <owner code> <id>             -> revokes one code by id
//   node tools/resume-vault.mjs update <owner code> <resume.json>    -> re-encrypts new résumé content
//   node tools/resume-vault.mjs list   <owner code>                  -> lists code ids
//
// Crypto: one random 256-bit content key encrypts the résumé (AES-GCM).
// Each access code -> PBKDF2-SHA256 (600k iterations, shared salt) -> AES-GCM wraps the content key.
// The page (resume.html) does the same in the browser to unlock.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const { subtle } = globalThis.crypto;
const VAULT = join(dirname(fileURLToPath(import.meta.url)), "..", "resume.enc.json");
const ITER = 600000;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // no 0/O/1/I

const b64 = (u8) => Buffer.from(u8).toString("base64");
const unb64 = (s) => new Uint8Array(Buffer.from(s, "base64"));
const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const norm = (code) => code.toUpperCase().replace(/[^0-9A-Z]/g, "");

function newCode() {
  const bytes = rand(12);
  const s = [...bytes].map((b) => ALPHABET[b % 32]).join(""); // 32 divides 256: no bias
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

async function kek(code, salt) {
  const base = await subtle.importKey("raw", new TextEncoder().encode(norm(code)), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function wrap(rawKey, code, salt, id) {
  const iv = rand(12);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, await kek(code, salt), rawKey));
  return { id, iv: b64(iv), key: b64(ct) };
}

async function seal(rawKey, obj) {
  const iv = rand(12);
  const k = await subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(obj))));
  return { iv: b64(iv), data: b64(ct) };
}

async function unlock(vault, code) {
  const k = await kek(code, unb64(vault.salt));
  for (const e of vault.keys) {
    try { return { raw: new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: unb64(e.iv) }, k, unb64(e.key))), id: e.id }; } catch {}
  }
  throw new Error("That code does not unlock the vault.");
}

const load = () => JSON.parse(readFileSync(VAULT, "utf8"));
const save = (v) => writeFileSync(VAULT, JSON.stringify(v, null, 1) + "\n");
const nextId = (v) => { let n = 1; while (v.keys.some((k) => k.id === `share-${n}`)) n++; return `share-${n}`; };

const [cmd, a, b] = process.argv.slice(2);
try {
  if (cmd === "init") {
    if (existsSync(VAULT) && !process.env.FORCE) throw new Error("resume.enc.json exists. Set FORCE=1 to replace it (all old codes stop working).");
    const resume = JSON.parse(readFileSync(a, "utf8"));
    const raw = rand(32), salt = rand(16);
    const owner = newCode(), shares = [newCode(), newCode(), newCode()];
    const v = { v: 1, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: ITER }, salt: b64(salt), keys: [], content: await seal(raw, resume) };
    v.keys.push(await wrap(raw, owner, salt, "owner"));
    for (const c of shares) v.keys.push(await wrap(raw, c, salt, nextId(v)));
    save(v);
    console.log(`owner   ${owner}`);
    v.keys.slice(1).forEach((k, i) => console.log(`${k.id} ${shares[i]}`));
  } else if (cmd === "add") {
    const v = load(); const { raw, id } = await unlock(v, a);
    if (id !== "owner") throw new Error("Only the owner code can add codes.");
    for (let i = 0; i < Number(b || 1); i++) { const c = newCode(); const e = await wrap(raw, c, unb64(v.salt), nextId(v)); v.keys.push(e); console.log(`${e.id} ${c}`); }
    save(v);
  } else if (cmd === "remove") {
    const v = load(); const { id } = await unlock(v, a);
    if (id !== "owner") throw new Error("Only the owner code can remove codes.");
    if (b === "owner") throw new Error("The owner code cannot be removed.");
    const before = v.keys.length; v.keys = v.keys.filter((k) => k.id !== b);
    if (v.keys.length === before) throw new Error(`No code with id ${b}.`);
    save(v); console.log(`removed ${b}`);
  } else if (cmd === "update") {
    const v = load(); const { raw, id } = await unlock(v, a);
    if (id !== "owner") throw new Error("Only the owner code can update the résumé.");
    v.content = await seal(raw, JSON.parse(readFileSync(b, "utf8"))); save(v); console.log("résumé updated");
  } else if (cmd === "list") {
    const v = load(); const { id } = await unlock(v, a);
    if (id !== "owner") throw new Error("Only the owner code can list codes.");
    console.log(v.keys.map((k) => k.id).join("\n"));
  } else {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 9).join("\n"));
  }
} catch (e) { console.error("Error:", e.message); process.exit(1); }
