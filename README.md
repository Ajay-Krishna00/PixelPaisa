# PixelPaisa

An offline-first expense, income and savings tracker. Installable PWA, neo-pixel UI, no backend server.

<!-- Shares its account system with **SafeBite** — same Supabase project, same
`auth.users` table — so one login works across both apps. -->

```
┌──────────────────────────────┐
│ ▓ SPENT · AUG                │
│                              │
│   ₹ 12,480                   │
│   ▁▂▃▅▂▇▃▁   ▲ 12% vs jul    │
├──────────────────────────────┤
│ ■ FOOD        ₹3,200    26%  │
│ ■ TRANSPORT   ₹1,150     9%  │
│ ■ RENT        ₹6,000    48%  │
└──────────────────────────────┘
```

---
<!-- 
## Setup

### 1. Create the database schema

Open the [Supabase SQL editor](https://supabase.com/dashboard/project/xjhrznkeiqdacovsyhrr/sql)
and run [`supabase/001_init.sql`](supabase/001_init.sql). It is idempotent — safe to
re-run.

This creates a **`pixelpaisa` schema** inside the SafeBite project. SafeBite's own
tables in `public` are not touched.

### 2. Expose the schema — required

**Settings → API → Exposed schemas → add `pixelpaisa` → Save.**

Skip this and every request fails with:

```json
{"code":"PGRST106","message":"Invalid schema: pixelpaisa",
 "hint":"Only the following schemas are exposed: public, graphql_public"}
``` -->

### 3. Environment

```bash
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from
Settings → API. Use the **anon** key — never the service-role key; this is a
client-side app and RLS is what enforces access.

### 4. Run

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on :5173 (service worker disabled) |
| `npm run build` | Typecheck + production build + service worker |
| `npm run preview` | Serve the build — **required to test PWA behaviour** |
| `npm test` | Unit tests (55) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run icons` | Regenerate PWA icons from the pixel map |

---
<!-- 
## Accounts and SafeBite

Both apps point at Supabase project `xjhrznkeiqdacovsyhrr`, so `auth.users` is shared.

- **Sign in with an existing SafeBite account** → works immediately, no setup.
- **Sign up inside PixelPaisa** → creates an `auth.users` row only. It deliberately
  does *not* write to SafeBite's `public.Users` / `public.Customerdetails` tables the
  way `safeBite/lib/auth.ts` does.

  Consequence: opening SafeBite with an account created here lands on SafeBite's
  onboarding screen, because it has no profile row yet. That was the intended
  trade — PixelPaisa stays out of SafeBite's tables entirely. -->

---

## How offline works

Dexie (IndexedDB) is the source of truth. **The UI never awaits the network.**

```
   UI  ──read──▶  Dexie  ◀──write──  sync engine  ◀──▶  Supabase
        (useLiveQuery)                  (push, then pull)
```

- **Writes** commit to IndexedDB immediately and queue in an outbox.
- **Push before pull**, always — pulling first could overwrite an unsynced local edit with the server's older copy.
- **Pull** is watermarked on `updated_at` and never overwrites a row still marked dirty.
- **Deletes are soft** (`deleted_at`), so they propagate to your other devices instead of silently resurrecting on the next pull. Undo is just clearing the column.
- **Conflicts** resolve last-write-wins on `updated_at`.

The sync badge in the header is always visible: `SYNCED` / `3 PENDING` / `OFFLINE` /`SYNC FAILED`. Tap it to force a sync.

### Recurring transactions

There is no server, so no cron. Each rule carries `next_run_on`, and every app open generates whatever came due — including for months the app was never opened.

Double-generation across devices is prevented three ways: a local check, a
`unique (recurring_rule_id, occurred_on)` index in Postgres, and the sync engine treating the resulting `23505` as "another device got there first".

---

## Savings

Tracks FDs, RDs, SIPs, goals and plain savings pots.

| Instrument | Formula |
| --- | --- |
| FD / lump sum | `A = P(1 + r/n)^(nt)` |
| RD / SIP | each instalment compounds for its own remaining tenure; reduces exactly to the textbook SIP formula at monthly compounding |
| Goal | `saved / target`, no interest modelled |

Tenure is measured in **calendar months**, not `days / 365.2425` — see
[`THINKING.md`](THINKING.md#the-bug-the-tests-found) for why that distinction is worth five rupees on a one-lakh deposit. The formulas are pinned by tests in
`src/lib/interest.test.ts`.

---

## Stack

Vite 7 · React 19 · TypeScript (strict) · Tailwind v4 · Dexie · Supabase JS ·
framer-motion · vite-plugin-pwa · Vitest

No state library — `useLiveQuery` over Dexie makes the local DB the store, and a sync that writes to IndexedDB re-renders the open screen with no cache invalidation.

No chart library and no icon library. Both are hand-built on the pixel grid; smooth curves and 1.5px strokes fight a design made of hard 2px edges.

```
src/
├─ components/   pixel primitives, icon set, charts
├─ data/         Dexie schema, sync engine, queries, recurring
├─ features/     auth · home · add · history · savings · recurring · settings
├─ lib/          money · dates · interest · export · install · motion
└─ styles/       theme tokens
supabase/001_init.sql
scripts/generate-icons.mjs
```

---

## Deploy

Static SPA — Vercel, Netlify or Cloudflare Pages. Build `npm run build`, publish `dist`, set the two `VITE_` env vars in the dashboard.

Needs a SPA rewrite (all paths → `/index.html`). Vercel and Netlify infer this from a Vite project; if not, add `vercel.json` with a catch-all rewrite.

Must be served over **HTTPS** or the service worker will not register and the app will not be installable. `localhost` is exempt.
