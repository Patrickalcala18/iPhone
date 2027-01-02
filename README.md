# Patrick's card

A one-page profile card: contact numbers, payment details, social links, and a QR code that an iPhone or Android camera can scan.

Live page (once GitHub Pages is on): https://patrickalcala18.github.io/iphone/

## Changing the details
Edit the `PROFILE` block near the top of `index.html`.

- A payment method only shows once it has a `number`, `url` or `qr` image.
- For a bank or e-wallet QR code (QR Ph / "Receive money"), upload the image to this repo
  (for example `qr-gcash.png`) and set `qr: "qr-gcash.png"`.
- For a photo, upload `photo.jpg` and set `photo: "photo.jpg"`.

`qrcode.js` is qrcode-generator by Kazuhiko Arase (MIT license).

## Private résumé
`resume.html` shows the résumé only after a visitor enters an access code. The résumé is stored
encrypted in `resume.enc.json` (AES-GCM, key wrapped per access code with PBKDF2). The plain résumé
is never committed. Manage codes with `node tools/resume-vault.mjs` (run it with no arguments for help);
every management command needs the owner code. Share a one-tap link as `/resume#code=XXXX-XXXX-XXXX`.

## Private vault (`/vault`)

An owner-only page for IDs, passport, family and personal details, saved in a Supabase database. It is not linked from the card.

- **Storage:** two Postgres tables, `vault_items` and `vault_photos`, reached through `api/vault.js` (a Vercel function). Row-level security means a signed-in account can only read and change its own rows.
- **Sign-in:** Supabase Auth with email and password. The first account is created from the page; after that, sign-up is closed. "Forgot password?" emails a reset link that opens `/vault`.
- **Settings:** connect Supabase to the Vercel project (Storage / Integrations), or set `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` by hand, then redeploy.
- **Tables:** run `supabase/vault.sql` once in Supabase's SQL Editor. The page shows it with a Copy button when the tables are missing.
- **Password reset links:** in Supabase, Authentication, URL Configuration, set the Site URL to this site's `/vault` address, or add it under Redirect URLs.
- The sign-in is kept in the page's memory only. The vault locks after 1, 5 or 15 minutes of no use, and 30 seconds after leaving the app.
- Settings can download an encrypted backup file and import one. A vault saved on a device by the older, on-device version is offered for moving to the cloud after sign-in.

## Workspace (`/app`)

A private app for running an independent contracting business: invoices (with PDF), clients, income, expenses, receipts, bills, tax set-aside, and the IDs vault. It is not linked from the card.

- **End-to-end encrypted.** The passphrase never leaves the device. PBKDF2-SHA256 (600,000 rounds) and HKDF derive a key that unwraps a random AES-256-GCM data key, plus a sync token. The data and every photo are encrypted on the device before they are stored or synced.
- **Sync** goes through `api/sync.js`, a Vercel function. It stores only ciphertext and the SHA-256 of the sync token in an Upstash Redis database connected to the Vercel project (`KV_REST_API_URL` / `KV_REST_API_TOKEN`). Saving uses compare-and-set, and edits from different devices are merged record by record. Failed sign-ins are rate-limited.
- **Without the database** the app still works, keeping everything on the device. The first sync after the database is connected uploads it.
- **Offline:** the app shell is cached by `app-sw.js`, and data lives in IndexedDB.
- **Backups:** Settings → Download encrypted backup. The file opens only with the passphrase.
