# GTA IRL

A GTA-style mission map and HUD for tracking your real life. Your day shows up as missions pinned on a stylized city map, with stats (health, stamina, focus), money, a parked-car marker, and routes between pins. It is a phone-first web app (installable to the home screen), built with AI agents.

The app shows built-in sample data (names, missions and balances are placeholders) until it is connected to a private backend. Real data lives only behind a passkey-locked API, so none of it is in this repo.

## Stack

- Vanilla JS front end (`app.js`, `lib.js`, `app.css`), no build step
- [MapLibre GL](https://maplibre.org/) with a custom flat map style (`map-style.js`) and vector-tile helpers (vendored in `vendor/`)
- Vercel serverless functions in `api/` (missions, money, health, car, pins, routing proxy, passkey login)
- WebAuthn passkeys via `@simplewebauthn`, Vercel Blob for storage
- Environment variables (set in your own deployment, never committed): `BLOB_READ_WRITE_TOKEN`, `BOT_SECRET`, `HOOK_SECRET`, `SESSION_SECRET`. Direct Oura sync also needs `OURA_CLIENT_ID` and `OURA_CLIENT_SECRET`. Optional: `OURA_TOKEN_KEY` encrypts the stored refresh token at rest (falls back to `BOT_SECRET`).

## Live

https://life-hud-five.vercel.app (the API is locked behind a passkey; the page itself shows sample data only)

Projector wake-up dashboard: `/tv` or `/jarvis`. Morning mode: `/tv?morning=1`. Scene interval: `?seconds=10` (8 to 12).

## Run

```bash
npm install
npx vercel dev
```
