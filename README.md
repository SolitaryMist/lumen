# Lumen

English | [简体中文](./README.zh-CN.md)

*Where light learns to move.* — A collection of interaction, motion and 3D studies across Web, SwiftUI, Jetpack Compose, React, and Vue — shaders, spring physics, WebGL, and tactile micro-interactions.

Live: https://lumen-motion.vercel.app

## Structure

```
public/index.html      # gallery home page (auto-lists pieces)
pieces/
  001-some-slug/
    index.html         # the piece — self-contained (inline JS/CSS or local files, CDN imports OK)
    meta.json          # optional: { "title": "...", "date": "2026-11-04", "tags": ["gsap"] }
    ...assets
scripts/build.mjs      # copies public/ + pieces/ into dist/ and writes dist/pieces.json
vercel.json            # Vercel build config (no dependencies, no framework)
```

Each piece is served at `/<folder>/`, e.g. `/001-some-slug/`.

## Add a new piece

1. Create `pieces/NNN-slug/` (three-digit, incrementing number + kebab-case slug).
2. Add `index.html` (required) and `meta.json` (recommended).
3. `npm run dev` to preview locally.
4. Commit and push to `main` — Vercel deploys automatically and the piece appears on the home page.

Pieces that need their own bundler can build into their folder before committing, or live in a separate repo and be linked.

## Backend & Storage (Optional — Vercel + Upstash Redis)

The `api/` directory contains zero-dependency Vercel Functions powering study **Sparks (`✦`)**, **Views**, **Email Subscriptions**, and the **Guestbook**:

- `api/stats.js` — `GET/POST /api/stats` (sparks with 10-per-visitor rate limit & daily-deduplicated views)
- `api/subscribe.js` — `GET/POST /api/subscribe` (email signup stored in Redis Set `lumen:subscribers`)
- `api/guestbook.js` — `GET/POST /api/guestbook` (visitor notes with 30s per-IP cooldown)

To enable persistence on Vercel, open your project's **Storage** tab, create a free **Upstash Redis** database, and connect it to the project (automatically injects `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`). Local development without Redis gracefully falls back to `localStorage`.

## License

Code is MIT unless a piece states otherwise.
