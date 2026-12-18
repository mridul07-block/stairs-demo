# STAIRS demo

A working demo of clinic and studio software for STAIRS Physiotherapy & Fitness (Bengaluru, 5 branches). It runs on sample data only.

- What it does and why: [docs/product-spec.md](docs/product-spec.md)
- How it is built, step by step: [docs/development-plan.md](docs/development-plan.md)
- The look we build from: [docs/design/chosen/](docs/design/chosen/)
- Background research: [docs/research/](docs/research/)

## Run it on this PC

You need Node 24, pnpm 12 and Docker Desktop (running).

```bash
pnpm install
pnpm db:start        # local Supabase database in Docker (its own ports, 553xx)
cp .env.example .env.local   # then fill the keys from: pnpm db:status
pnpm demo:users --target local   # five branches and six logins; passwords land in .secrets/
pnpm demo:reset --target local   # the sample clinic: clients, visits, packages, chats, ads
pnpm dev             # http://127.0.0.1:3100
```

Check it: <http://127.0.0.1:3100/api/health> should answer `"database":"ok"`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app at port 3100 |
| `pnpm verify` | Formatting, lint, type check and tests, in that order |
| `pnpm test` | Tests only |
| `pnpm test:db` | Tests that need the local database (booking, packages, WhatsApp, settings) |
| `pnpm build` | Build the app the way Vercel does |
| `pnpm db:start` / `pnpm db:stop` | Start or stop the local database |
| `pnpm db:reset` | Empty the local database and apply every migration again |
| `pnpm db:generate` | Turn a change in `src/db/schema` into a migration file |
| `pnpm demo:users --target local` | Create the branches and the six demo logins (add `--new-passwords` to change passwords) |
| `pnpm demo:reset --target local` | Rebuild the whole sample clinic around today. Run it on the morning of a meeting. Add `--at "2027-01-12 10:20"` to pretend it is that moment |
| `pnpm whatsapp:setup <step>` | Connect a real WhatsApp number: `key`, `flows --url …`, `templates --target …`, `check` |
| `pnpm hosted:reset` | Rebuild the sample clinic on the online copy. Run it on the morning of a meeting |
| `pnpm hosted:users` | Create the branches and logins on the online copy |
| `pnpm hosted:env` | Send the settings in `.env.hosted` to Vercel without showing them (`--from-clipboard NAME` saves what you just copied first) |
| `pnpm hosted:whatsapp <step>` | The WhatsApp steps, with the online copy's settings |

Commands that write to a database need `--target local` or `--target hosted`, so the online copy is never changed by accident.

## Showing it without WhatsApp

**WhatsApp test phone** (a button on the Leads screen) plays the whole WhatsApp journey inside the app: a new person from an ad, a client booking or changing a visit, the fee warning, the owner's evening summary. It runs the same steps a real phone does and sends nothing to anyone.

## A day that keeps moving

With `DEMO_PLAY_DAY=true` in `.env.local` the app plays the front desk's part while it runs: as the clock passes a visit it is checked in, started and finished, so Home, Today and the calendar always look like a clinic at work. Every step goes through the same path as the buttons and is recorded as the app's own work. For the demo only: a real clinic leaves it out.

## Guides

| Guide | For |
|---|---|
| [docs/runbooks/demo-script.md](docs/runbooks/demo-script.md) | Showing the demo: the seven scenes, click by click, and what to say |
| [docs/runbooks/going-online.md](docs/runbooks/going-online.md) | The online copy: where everything is, what to run before a meeting, how it was set up |
| [docs/runbooks/whatsapp.md](docs/runbooks/whatsapp.md) | Connecting a real WhatsApp number through Meta, and the timed jobs |

## Folders

| Folder | Holds |
|---|---|
| `src/app` | Screens and addresses (staff screens, client links, WhatsApp and job addresses) |
| `src/modules` | One folder per area (access, scheduling, packages, messaging…). Each has rules, writes, reads and tests |
| `src/db` | Tables and the only database connection |
| `src/ui` | Design tokens, components, charts |
| `src/lib` | Small shared helpers (settings from the environment, India time, money) |
| `supabase` | Local database settings and migrations |
| `scripts` | Commands: sample data, WhatsApp forms and templates |
| `whatsapp` | WhatsApp form files and message templates |
| `docs` | Spec, plan, design, research, runbooks |

## Hosting

Vercel (Mumbai, `bom1`) for the app and Supabase (Mumbai) for the database and sign-in. The demo is online at <https://stairs-demo.vercel.app>; its six logins are in `.secrets/demo-logins-hosted.md` on this PC. A push to `main` on GitHub (`mridul07-block/stairs-demo`, private) goes online by itself. [docs/runbooks/going-online.md](docs/runbooks/going-online.md) says where everything is, what to run before a meeting, and how it was set up.

The free Gemini key is set and was tried against the real service on 18 December 2026. Real WhatsApp is connected to Meta's test number; [docs/runbooks/whatsapp.md](docs/runbooks/whatsapp.md) says where it stands.

## Optional: a second opinion for the assistant

The WhatsApp assistant understands messages with word rules. If `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` is set, a message the rules cannot place is also shown to an AI model (Google's Gemini or Claude; Gemini if both are set), which may only pick one of the assistant's fixed choices. Before anything is sent, phone numbers, emails and links are removed and only everyday words from the app's own list (`src/modules/messaging/vocabulary.ts`) are let through: every other word, which is where a name would be, is hidden. Urgent messages never go, and without a key nothing changes.

The demo uses Gemini's free tier (model `gemini-3.5-flash-lite`). On the free tier Google may use what it is sent to improve its products, and people there may read it. That is acceptable for a demo with sample people, because only everyday words leave the app. For real clients, turn on billing for the same key in Google AI Studio: paid use is not used that way, and the cost for this small job is very low. Grok was looked at too: it no longer has a free tier.
