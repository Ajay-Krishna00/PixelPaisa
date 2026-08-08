# THINKING.md

The decisions behind PixelPaisa: what was chosen, what lost, and the one real bug the
tests caught.

---

## The premise had a wrong assumption in it

The brief was "use the same DB as SafeBite, it's already hosted on Render."

SafeBite's database is **Supabase Postgres** (project `xjhrznkeiqdacovsyhrr`). Render
hosts SafeBite's *Express API* (`safebite-28tg.onrender.com`), which is a separate
thing — and that API touches the database in exactly one file
(`backend/routes/recommendation.js`), using the anon key, for a recommendation cache.

This mattered, because it changes the architecture. If the data lived behind the Render
service, this app would have needed a server tier. Because it lives in Supabase with
RLS, a browser can talk to it directly and the whole backend tier disappears — no
deploy, no cold start on a free Render dyno, no keep-alive ping, nothing to pay for.

**Verified rather than assumed.** Before writing the client I hit the REST endpoint
with the anon key:

```
$ GET /rest/v1/transactions?select=id&limit=1   (Accept-Profile: pixelpaisa)
406 {"code":"PGRST106","message":"Invalid schema: pixelpaisa",
     "hint":"Only the following schemas are exposed: public, graphql_public"}
```

That single response confirmed three things at once: the key is valid, the project is
reachable, and the schema-exposure step in the README is genuinely required rather
than defensive boilerplate.

---

## Own schema, not prefixed tables in `public`

Two apps sharing one database need a namespace story.

| Option | Why not |
| --- | --- |
| Unprefixed tables in `public` | `transactions`, `categories` are generic enough to collide with whatever SafeBite adds next. The dashboard becomes a soup of two apps' tables. |
| `pp_`-prefixed tables in `public` | Works with zero configuration, but `pp_` leaks into every query in the codebase and the dashboard is still a soup. |
| **A `pixelpaisa` schema** ← chosen | Complete isolation, clean unprefixed names in code, SafeBite's `public` untouched. |

The cost is one dashboard toggle (Settings → API → Exposed schemas), and if it's
missed the failure is a confusing 406 rather than a clear error. That's why it's the
loudest thing in both the README and the top of the SQL file, quoted verbatim with the
error it produces.

Worth noting what this does *not* isolate: `auth.users` is shared and global, which is
the entire point — that's where the shared login comes from.

---

## No server, and what that costs

Direct-to-Supabase means RLS *is* the security boundary. The anon key is public by
design; the only thing between one user's money and another's is
`auth.uid() = user_id` on every table.

So every table gets all four policies, following the pattern already established in
`safeBite/supabase/shop_products.sql`. Consistency with the existing project mattered
more than inventing something cleverer.

One thing deliberately **not** inherited from SafeBite: its Express API has no auth
middleware at all — no `Authorization` header is ever sent, and the client posts the
user's health profile in the request body for the server to trust. That's survivable
for a recommendation cache. It would not be survivable for financial records, which is
a second reason the server tier was cut rather than extended.

---

## Signup deliberately does less than SafeBite's

SafeBite's `lib/auth.ts` does three writes on signup: `auth.signUp()`, then a
`public.Users` row, then optionally `public.Shopkeepers`.

PixelPaisa's signup calls `auth.signUp()` and stops.

This was the explicit instruction, and it has a real consequence worth stating plainly
rather than burying: **an account created in PixelPaisa has no SafeBite profile row**,
so opening SafeBite with it hits that app's onboarding gate
(`safeBite/app/(auth)/onboarding.tsx`). Existing SafeBite accounts work here with no
friction at all — the asymmetry only runs one direction.

The alternative — a Postgres trigger on `auth.users` that creates the profile row for
both apps — is the *correct* long-term fix, since it would also close the same gap for
any third app. It's out of scope here because it changes SafeBite's behaviour, and
this project was not supposed to reach into SafeBite.

---

## Offline-first: Dexie as the source of truth

The rejected approach was the common one: React Query against Supabase, with a cache
persisted to IndexedDB and mutations queued when offline.

It fails on the thing that matters. In that model the local cache is a *copy* of server
state, so "am I online" leaks into every screen — loading states, stale-while-revalidate
flickers, mutations that can be in-flight or queued or failed. The app behaves
differently offline, which is exactly the property an offline-first app must not have.

Inverting it removes the problem:

- **Dexie is the truth. Supabase is a peer it gossips with.**
- Every read is `useLiveQuery` over IndexedDB — synchronous-feeling, no loading state,
  identical online and off.
- Every write commits locally and enqueues. The UI never awaits the network.
- A pull writing to Dexie re-renders the open screen automatically, because Dexie
  notifies its observers. No cache invalidation, no subscriptions, **no state library
  at all** — no Redux, no Zustand, no React Query.

### Four decisions inside the sync engine

**Push before pull.** If a pull ran first, a row edited offline could be overwritten by
the server's older copy before the local version ever left the device. That's silent
data loss. For money, unacceptable — so push always goes first, and a pull skips any
row still marked `_dirty`.

**Client-generated UUIDs.** Rows get their primary key from `crypto.randomUUID()` at
creation, not from the server. An offline-created row therefore already has its final
identity, which makes re-pushing it a plain idempotent `upsert` and removes the entire
class of "temporary local id, remap after insert" bugs.

**Soft deletes.** A hard `DELETE` is invisible to peers — device B, not having synced,
still holds the row and pushes it straight back. `deleted_at` makes a deletion an
ordinary update that syncs like anything else. Undo then costs nothing: clear the
column. That's why the delete toast can offer UNDO with no risk window at all.

**Server-owned `updated_at`.** A trigger overwrites whatever the client sends. Since
`updated_at` is the pull watermark, one device with a skewed clock writing a future
timestamp would permanently hide rows from every other device.

Conflict resolution is last-write-wins. Honest about the limits: this is a personal
finance app used by one person on two or three devices, so genuine concurrent edits to
the *same row* are vanishingly rare. Losing the older of two edits to one expense is
acceptable. Silently dropping an unsynced write is not — which is why the dirty-row
guard exists and LWW does not.

---

## Recurring transactions without a cron

No server means no scheduler. Options:

1. **Supabase `pg_cron`** — correct, but puts business logic in a place the repo can't
   see and the user can't debug. Also can't be tested with the rest of the codebase.
2. **Generate lazily at read time** — never materialises real rows, so a recurring
   expense can't be edited, deleted for one month, or exported.
3. **Materialise on app open** ← chosen.

Each rule carries `next_run_on`. Every app open generates everything due up to today —
including for months the app was never opened — then advances the pointer.

Two devices opening on the same morning is the obvious hazard, and one guard isn't
enough:

1. a local check against Dexie before inserting,
2. `unique (recurring_rule_id, occurred_on)` in Postgres — the actual authority,
3. the sync engine treating the resulting `23505` as *"another device got there first"*
   and discarding the duplicate, rather than retrying it forever.

### The monthly-stepping trap

Stepping from the previous *occurrence* is the obvious implementation and it is wrong.
A rule set to the 31st does this:

```
Jan 31 → +1 month → Feb 28  (clamped, fine)
Feb 28 → +1 month → Mar 28  ← wrong. Should be Mar 31.
Mar 28 → +1 month → Apr 28  ← permanently drifted
```

The rule silently walks backwards and never returns. Stepping from the *start of the
month* and re-clamping fixes it, and there's a test named for exactly this behaviour so
it can't regress.

---

## The bug the tests found

`interest.test.ts` asserted that a 1-year FD of ₹1,00,000 at 7% quarterly matures at
₹1,07,185.90 — `100000 × 1.0175⁴`, the number a bank's own calculator prints.

It returned **₹1,07,180.96**. Five rupees light.

The cause was in `yearsBetween`:

```ts
return daysBetween(from, to) / 365.2425;   // average Gregorian year
```

2026-01-01 → 2027-01-01 is exactly 365 days. Divided by 365.2425 that's **0.99934
years**, so the deposit compounded 3.997 times instead of 4.

The average-year constant is right for "roughly how long ago" and wrong for financial
tenure, because a bank doesn't pay interest by the average length of a year — it pays
by the calendar. The fix anchors tenure to calendar months plus a day remainder, so
whole-month and whole-year terms are exact:

```ts
const months = completedMonthsBetween(fromISO, toISO);
const anchor = addMonths(from, months);
const fraction = daysInto(anchor → nextAnchor);
return (months + fraction) / 12;
```

The failure was small enough to be invisible in the UI and would have grown with
principal and tenure. It was caught only because the test asserted against the external
formula rather than against whatever the code produced — which is the entire reason to
write the test that way.

The same pass surfaced a second, quieter error: `monthsBetween` uses calendar months, so
an RD started on 31 Jan was credited an instalment on 1 Feb — a day before it was paid.
Elapsed-time calculations now use `completedMonthsBetween`, which requires the monthly
anniversary to actually arrive.

A third bug was caught by an assertion rather than a test: the icon generator's
divisibility guard rejected a 512px maskable icon on a 20-cell grid (512/20 = 25.6).
Resampling would have blurred a pixel icon, which is the one thing it must never do.
Fixed by scaling the glyph 3× on a 64-cell grid — 64 divides 512 exactly.

---

## Why the pixel UI is hand-built

**Charts.** Recharts, Chart.js and D3 all map a value to a continuous pixel height.
Quantising every value to whole cells first *is* the aesthetic, so a library would have
been fought at every turn — and Recharts alone is ~100 KB for four small components.

Quantising properly turned out to be a genuine (small) problem: naive rounding makes
the parts stop summing to the whole. A 3-way split of 10 cells rounds to 3+3+3 = 9 and
leaves a visible gap in the stacked bar. `allocateCells` uses largest-remainder
apportionment — the same algorithm used to allocate parliamentary seats — so the cells
always total exactly. It has a property test over several weight/total combinations.

Two smaller judgement calls in the same file: bar heights use `Math.ceil` so any
non-zero spend shows at least one cell (a small month must not read as "nothing
happened"), while progress meters use `Math.floor` so a meter only reads full at a
genuine 100%.

**Icons.** Lucide's 1.5px strokes land between device pixels and antialias, which looks
blurry beside hard 2px borders. The 30 icons here are literal 12×12 pixel maps rendered
as `<rect>` runs with `shapeRendering="crispEdges"` — exact at any integer scale.
Adjacent filled cells are collapsed into single rects, cutting node count ~5×, which
matters when the category grid renders 20 icons at once.

**PNG icons.** `sharp` and `canvas` are native dependencies with platform-specific
binaries, for what is a few hundred bytes of RGBA and one `zlib.deflateSync` call Node
already ships. `scripts/generate-icons.mjs` hand-rolls the PNG encoder — CRC32 table,
IHDR/IDAT/IEND chunks, filter-type-0 scanlines — and the icons are generated from the
same wallet glyph the app header uses, so they can never drift out of sync with it.

**Motion.** framer-motion, but with `steps(n)` easing so transitions quantise into
visible frames instead of ramping smoothly. Sheets are the exception — quantising a
spring made it feel broken rather than retro, so those kept a real spring. The easings
are precomputed at module scope because `steps()` allocates a closure and the bar chart
animates dozens of cells per render.

---

## Smaller calls, briefly

**Custom keypad, not `<input type="number">`.** The native numeric keyboard on Android
covers half the screen, reflows the layout, and differs on every device. A fixed keypad
is always in the same place — and this is the screen that has to be fast.

**Deleting a category archives it if it's in use.** The FK is `on delete set null`, so
a real delete would quietly turn historical transactions into "Uncategorised" and
destroy the meaning of past months. Archiving hides it from pickers and keeps history
readable.

**`registerType: "prompt"`, not `"autoUpdate"`.** Auto-update reloads the tab whenever a
new build lands — potentially mid-expense. The user gets a toast and reloads when ready.

**Supabase is excluded from service-worker caching.** Dexie is the offline layer; a
stale cached API response would be strictly worse than no response.

**Sign-out wipes IndexedDB.** RLS protects the server, but the local cache would
otherwise be readable by whoever signs in next on the same device.

**`round2` on every sum.** Amounts are plain JS numbers, not integer paise. Doubles are
exact for every value here, and the only arithmetic is summing and multiplying rupee
amounts — but every result is rounded before display or storage so `0.1 + 0.2` never
surfaces. There's a test that adds `0.1` a thousand times and expects exactly `100`.

**Dark theme only.** Tokens are CSS variables so a light theme is additive, but a
near-black pixel UI is the design; a half-hearted light mode would have been worse than
none.

**Latin font subsets only.** The bare `@fontsource/*/400.css` entry points pull Cyrillic,
Greek, Vietnamese and Latin-Ext in both woff and woff2 — ~250 KB of service-worker
precache for glyphs this UI never renders.

---

## What isn't here

Stated plainly rather than left to be discovered:

- **Budgets.** Not selected for v1. The schema has room; nothing depends on their absence.
- **Multi-currency.** Hardcoded INR with `en-IN` lakh/crore grouping.
- **Receipt scanning / OCR.** Would need a server or a large client-side model.
- **Backfilled recurring rules can't be un-generated in bulk.** Creating a rule
  backdated two years generates 24 transactions immediately; removing them means
  deleting them individually.
- **The 55 tests cover the data layer and the money/date math, not the React
  components.** That's where correctness is falsifiable — a screenshot can't prove an
  RD maturity value, but a test can.
- **No browser-automated verification.** Typecheck, tests and the production build all
  pass, and the dev server serves; the UI itself has not been driven in a real browser.
  The install prompt and offline reload in particular need a manual pass — see the
  verification checklist in the handover.
