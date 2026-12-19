# STAIRS demo: project rules

A sales demo for STAIRS Physiotherapy & Fitness. Sample data only. The user is not technical: explain in plain words, decide technical matters yourself, and ask only what is truly their call.

## Fixed decisions (do not reopen)

- Stack: Next.js 16 (App Router), React 19, TypeScript strict, Supabase (Postgres + sign-in), Drizzle, Zod, plain CSS from `docs/design/chosen/`. Hosting: Vercel `bom1`, Hobby account.
- One app, not a workspace. No Tailwind.
- Source of truth: `docs/product-spec.md` (what) and `docs/development-plan.md` (how, in steps).

## Code rules

1. Only `src/db` opens database connections. The server is the only reader and writer; the browser never calls Supabase.
2. Every table has row-level security on with no public policy. Access is enforced in `src/modules/access`; every write and read checks it. Deny by default.
3. Screens import a module only through its `index.ts` (`@/modules/<name>`). Browser code may also import its `actions.ts`, and nothing else.
4. One database connection per instance: inside a transaction use the `tx` you were given, never `appDb()` again.
5. Money is whole paise (integers). Times are stored in UTC and shown in India time.
6. Every business rule that STAIRS might change is a setting, not a constant.
7. Credit lines are append-only. Only the packages module writes them. One booking path serves both the desk and WhatsApp.
8. Marketing role has no path to health data (form answers, notes, pain scores).
9. No names or phone numbers go to an AI model. No symptom questions in WhatsApp chat.
10. Secrets only in environment variables. `.env.local` is never committed.
11. No `any`. Every lint disable comment says why.

## Never

- Reuse Movementology or Clinic Mx clinical content, texts, prices, branding or data. `D:\Developments\Climic MX` is a read-only reference for generic code only.
- Use real client data, or real STAIRS staff names with made-up figures.
- Add AI attribution to commits or pull requests.

## Working

- `pnpm verify` must pass before each commit.
- After any migration or schema change: run the `database-reviewer` agent.
- Migrations: generate with `pnpm db:generate`; hand-written SQL (triggers, exclusion rules, revokes) goes in a `drizzle-kit generate --custom` file. Never `drizzle-kit push`. Every table: RLS on, no policies; `updated_at` tables add the `set_updated_at` trigger.
- Commands that write to a database take `--target local|hosted` (see `scripts/lib/target.ts`).
- A constant shared by server and browser code lives in a plain file, never in a `'use client'` file: the server would get a reference, not the value.
- Check screens in Claude in Chrome on the user's own PC, at phone and desktop widths. No headless browser.
- Type and sizes come from the tokens in `src/ui/styles/tokens.css` (Geist only, no decorative fonts; 15 px body and 16 px on phones, 12/13/14/16/20/24/28/40 scale, 38 px controls). Use the tokens, never a new size. The look is "Sage clinic": sage-white paper, a deep forest menu, white cards with soft corners, sage green as the one accent, gold for late or "needs a look", red only for something wrong. Dashboards show figures as cards with a tag and a trend line, and charts over words. It lives in `src/ui/styles/theme/studio.css`; no gradients, glass or glow. No text-size switch: the owner asked for it to go.
- Local database uses ports 553xx so it can run beside other projects. App runs on port 3100.
- Next.js traps already paid for: no app-wide `loading.tsx`; do not set cookies in a server-action response; `/p/*` needs `Referrer-Policy: same-origin`.
