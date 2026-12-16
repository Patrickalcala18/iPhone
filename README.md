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

An owner-only page for IDs, passport, family and personal details. It is not linked from the card.

- Everything is encrypted **in the browser** with a passphrase the owner chooses: PBKDF2-SHA256 (600,000 rounds) wraps a random AES-256-GCM key.
- The encrypted vault is stored only in that browser's IndexedDB, plus any encrypted backup files the owner exports. Nothing is uploaded, and no vault data is in this repository.
- `connect-src 'none'` in the page's Content-Security-Policy blocks the page from sending anything over the network.
- It locks after inactivity (1, 5 or 15 minutes) and 30 seconds after leaving the app.
- On iPhone: open `/vault` in Safari, Share → Add to Home Screen, and create the vault from the Home Screen app.
- Back up from Settings → Back up vault, and keep the file in iCloud Drive. Restoring it on another device needs the same passphrase.
- There is no passphrase reset.
