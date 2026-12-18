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
pnpm dev             # http://127.0.0.1:3100
```

Check it: <http://127.0.0.1:3100/api/health> should answer `"database":"ok"`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Run the app at port 3100 |
| `pnpm verify` | Formatting, lint, type check and tests, in that order |
| `pnpm test` | Tests only |
| `pnpm db:start` / `pnpm db:stop` | Start or stop the local database |
| `pnpm db:reset` | Empty the local database and apply every migration again |
| `pnpm db:generate` | Turn a change in `src/db/schema` into a migration file |
| `pnpm demo:users --target local` | Create the branches and the six demo logins (add `--new-passwords` to change passwords) |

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

Vercel (Mumbai, `bom1`) for the app and Supabase (Mumbai) for the database and sign-in. Nothing is online yet; that happens at build step 8.
