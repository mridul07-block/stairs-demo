# STAIRS demo: development plan

18 December 2026. Screens, rules and the sample data story are in [product-spec.md](product-spec.md). This plan covers how we build it.

## 1. Decisions

| Topic | Decision |
|---|---|
| Hosting | **Vercel**, Mumbai region (`bom1`), on the Hobby account `mridul07-blocks-projects`. Final, 18 December 2026 |
| Database, sign-in, scheduled jobs | **Supabase**, Mumbai for the hosted project. Final, 18 December 2026 |
| Not used | AWS Amplify and its built-in database. Nothing was created in either AWS account |
| WhatsApp | Meta test number under the verified Branmart business |
| Demo date | None yet. We build in order; it can be shown after each step |
| Clinic Mx code | Reuse the generic parts. Movementology's clinical content, texts, prices, branding and data stay out |

Why this stack: Clinic Mx already runs on it, so the booking, WhatsApp and job code we reuse works unchanged. Everything is built and tested on this PC first. Nothing goes online until the demo is ready to show.

## 2. Stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript strict, one app (not a multi-package workspace) |
| Database | Supabase Postgres, Drizzle, `postgres` driver. Transaction pooler (port 6543, prepared statements off) at run time; session pooler (5432) for migrations |
| Sign-in | Supabase Auth, email and password, public sign-up off. The browser never talks to Supabase directly |
| Scheduled jobs | `pg_cron` calls `/api/jobs/tick` every minute; replies to WhatsApp are also sent straight after each message |
| Styling | Plain CSS from the chosen design (`docs/design/chosen/`), split into tokens and component files. No Tailwind |
| Behaviour parts | `@base-ui/react` for dialog, side drawer, search box, toast |
| Charts | Our own SVG charts from `charts.js`, as React components, each with a table view |
| Checks | Zod for every input; Vitest for unit and database tests; screens checked in Chrome on this PC at phone and desktop widths |
| WhatsApp | Cloud API, Graph v27.0, Flow JSON 7.3 |
| AI (step 5 only) | A small model through OpenRouter with zero retention, as in Clinic Mx. Picks from a fixed list; never writes advice |
| Tools | pnpm 12, Node 24, ESLint, Prettier, Supabase CLI with Docker for the local database |

Rules kept from Clinic Mx because they prevented real bugs:

- Money in whole paise. Times stored in UTC and shown in India time.
- Every write goes through one service function: permission, validate, one transaction, audit line.
- Every business rule is a setting. No names or phone numbers go to an AI model.
- Secrets only in environment variables. Generated fake data only.
- One database connection per server instance, so a service passes its transaction down and never opens a second query beside it.

## 3. Folder layout

```
Stairs/
  README.md              how to run, test, deploy, reset the demo
  CLAUDE.md              project rules for future sessions
  supabase/              config.toml and migrations (SQL)
  docs/                  research/ · product-spec.md · development-plan.md · design/chosen/ · runbooks/
  scripts/               demo data fill and reset, WhatsApp form and template upload, health check
  whatsapp/              flow JSON files and message templates
  src/
    app/
      (staff)/           home, today, calendar, clients, packages, leads, marketing, team, settings
      (client)/p/[token] short form, My plan (private link, no login)
      api/               whatsapp/webhook · flows/booking · flows/reschedule · jobs/tick · health
      sign-in/
    modules/             one folder per area: rules (pure), service (writes), queries (reads), tests
      access/ settings/ org/ (branches, staff, rosters, services)
      scheduling/ packages/ (with payments and fees) clients/ leads/
      messaging/ care/ (form and notes) insights/ (home, marketing, capacity) jobs/ demo/
    db/                  Drizzle tables, connection, the write helper that adds the audit line
    ui/                  tokens.css, components, charts
    lib/                 env, India time, money, ids
```

Screens import a module only through its `index.ts`. Only `src/db` opens database connections. Both are lint rules.

## 4. What we copy from Clinic Mx

Source: `D:\Developments\Climic MX` (read only).

| Copy almost as is | From |
|---|---|
| WhatsApp message builder, signature check, form encryption, form endpoint | `apps/web/modules/messaging/transport.ts`, `webhook-signature.ts`, `flow-crypto.ts`, `flow-endpoint.ts` |
| Event storing and de-duplication, send-now, template and form upload scripts, health script | `messaging/webhook.ts`, `send-now.ts`, `meta-templates.ts`, `meta-flows.ts`, `apps/web/scripts/whatsapp-*.ts` |
| Free-slot rules (pure functions) and India-time helpers | `packages/schemas/src/slots.ts`, `ist.ts` |
| Booking under a lock, slot holds, "taken" handling, overlap rules | `packages/db/src/slots.ts`, `supabase/migrations/20261022173217_appointment_rules.sql` |
| Job queue, runner and the every-minute tick | `packages/db/src/jobs/queue.ts`, `runner.ts`, `supabase/migrations/20261021133718_jobs_tick_cron.sql` |
| Sign-in on the server, cookie handling | `apps/web/lib/supabase/*`, `modules/auth/session.ts`, `proxy.ts` (cut down) |
| Private-link tokens, QR component, body picture | `packages/db/src/patient-links.ts`, `components/patient-link-qr.tsx`, `components/body-chart.tsx` |
| Dialog, drawer, search box, toast, date picker (behaviour only, restyled) | `packages/ui/src/components/` |
| How-full formula | `packages/schemas/src/dashboards.ts` (`utilisationMinutes`) |
| Lint, TypeScript and Supabase settings | `eslint.config.mjs`, `tsconfig.base.json`, `supabase/config.toml` |

**Adapt:** `router.ts`, `booking-flow.ts`, `reschedule-flow.ts`, `assistant.ts`, `send.ts`, both flow JSON files.

**Write new:** packages and credits, payments and fees, leads, marketing, capacity forecast, owner's home, demo data, the short form, session notes.

**Never copied:** the clinical knowledge base, MovementOS, SOPs, consent texts, exercise content, prices, branding, patient data.

Lessons already paid for there, which we follow: Meta refuses booking forms from an unverified business (error 139000); use a permanent system-user token; reply straight after the webhook; forms list forward routes only; a published form cannot be edited; no app-wide loading page in Next 16; private client pages need `Referrer-Policy: same-origin`; Supabase's built-in email does not reach arbitrary addresses, so demo users are created by command with a password.

## 5. Data

| Group | Tables |
|---|---|
| Places and people | `branch`, `staff` (role, kind, link to sign-in user), `staff_branch`, `staff_service`, `roster`, `leave` |
| What is sold | `service` (with a tax rate, default 0), `price`, `package_type`, `package_type_item` |
| Clients | `client` (phone and Meta user ID, both optional), `client_link` |
| Bookings | `appointment`, `slot_hold` |
| Money | `client_package`, `credit_entry`, `payment`, `fee` |
| Care | `intake`, `session_note`, `exercise`, `client_exercise` |
| WhatsApp | `conversation`, `message`, `whatsapp_event`, `flow_session`, `message_template` |
| Growth | `lead`, `campaign`, `ad`, `ad_day` (column names match Meta's Insights fields) |
| System | `setting`, `audit_event`, `job` |

Rules the database itself enforces:

- **No double booking:** an exclusion rule on staff and time, on live appointments and on holds.
- **Credits are append-only:** updates and deletes on `credit_entry` are refused. A balance is the sum of its lines.
- **A balance never goes below zero:** booking locks the package row first, so two bookings at the same moment cannot both take the last credit.
- **Row-level security is on for every table with no public policies**, so Supabase's public data address returns nothing. Our server is the only reader and writer.

One booking path: the front desk and WhatsApp both call the same booking function, which calls the packages module to hold a credit in the same transaction. Only the packages module writes credit lines.

A person with no package can still book (a new lead does). The visit is marked unpaid at the list price.

Credit lines (from [product-spec.md](product-spec.md) section 5): sold = grant; booked = hold; finished = use; cancelled in time = release; cancelled late = release plus a ₹600 fee (₹1,200 for the senior consultant); no-show = use; manager waiver = release with a reason and a name. "Late", the fee amounts and the no-show rule are settings.

## 6. Access

Six roles: Owner, Branch manager, Front desk, Physio, Coach, Marketing.

- One file lists what each role may do (`src/modules/access/permissions.ts`). Every service and query calls it. Menus are built from the same list.
- A signed-in user with no active staff record gets nothing.
- Health data (form answers, notes, pain scores) has its own query functions. The Marketing role has no path to them.
- Managers, front desk, physios and coaches are limited to their own branches or their own clients in the queries themselves.
- A test walks every role through every action and fails if a new action has no rule.
- **View as:** the owner can switch role from the top bar. It can only lower access, and a banner shows it.
- Client pages use a signed, expiring, single-purpose link. No login.
- The site sends "do not index" headers and needs sign-in, apart from the WhatsApp addresses and client links. A "Demo, sample data" label shows on every screen.

## 7. Build steps

Each step ends with tests passing and a check in Chrome at phone and desktop width.

| Step | What | Done when |
|---|---|---|
| 0 ✔ | Project set up on this PC: Next.js, local Supabase, lint, tests, health check | `pnpm dev` runs, `/api/health` reports the database, tests pass |
| 1 ✔ | Shell and look from the chosen design, sign-in, six roles, menus, View as | Each role sees only its menu on phone and desktop; ₹ shows correctly; no sideways scroll at 7 widths |
| 2 | Branches, team, services, prices, rosters as read-only lists; sample data generator | `pnpm demo:reset` fills an empty database; Koramangala comes out near 89% full and Whitefield near 58% from the data itself |
| 3 | Calendar, Today, booking, moving, cancelling, live updates | Two bookings for one slot at the same moment: exactly one wins. A booking in one browser appears in another without refreshing |
| 4 | Package builder, selling, wallet, payments, fees, rule settings | Fit2Run 3 months totals ₹45,000 and creates 5 balances; every row of the credit table has a passing test; the last credit cannot be taken twice |
| 5 | WhatsApp: webhook, menu, booking and reschedule forms, new-lead questions, assistant, messages we send | A registered phone books late at night and the calendar updates by itself |
| 6 | Check-in, short form, session note, My plan | Form to finished session works on a phone |
| 7 | Leads, marketing, team and capacity | Every figure on screen equals a direct count from the database |
| 7b | Edit screens for branches, services, prices, staff, rosters, leave | Changes show up in the calendar |
| 8 | Owner's home, evening summary, security review, go online, rehearsal | The 7 scenes run twice without a fault, with a backup video recorded |

Steps marked ✔ are built and checked. Progress is listed in section 12.

Notes for the steps:

- **Step 2.** The demo reset refuses to run unless told which database to use, and never touches sign-in users. The app always uses the real clock; the reset builds the history around the day it is run, so run it on the morning of a meeting.
- **Step 3.** The calendar asks "anything new since version N?" every few seconds while the tab is visible. The check is one small indexed read.
- **Step 5.** New people are asked four short questions (what they want, branch, how soon, been before). No symptom questions in chat; health answers go in the private form, in line with Meta's health-data policy. People are stored by Meta's user ID with the phone number optional. The ad click is simulated honestly: a QR code opens WhatsApp with a short code that maps to a sample ad, stored as "simulated". Failed sends show in the chat and on the lead. First-day checks with the test number: an encrypted form request arrives; a custom template is accepted; an unregistered phone is refused. If forms don't work on a test number, we need a real SIM.
- **Step 8.** Security review (`cso`) before anyone outside sees it. The hosted Supabase project and the Vercel project are created at this step, or earlier if you want to see it online sooner.

If time runs short, cut in this order: share card, My plan, edit screens, ads table detail. Never cut packages, live WhatsApp or the owner's home.

## 8. Tests

- `pnpm lint`, `pnpm typecheck`, `pnpm test` clean before each commit. Database tests run against the local Supabase.
- Written test-first: slots, credits, fees, package totals, permissions, forecast.
- Booking, holds, credits and the job queue each get tests for things happening at the same moment: conflict and expiry, a confirm sent twice, a job left half done.
- WhatsApp is tested end to end without Meta: signed sample messages go into our own addresses and a stand-in records what we would send.
- The assistant gets a fixed set of awkward messages (medical advice, emergencies, discounts) that it must answer safely.
- After any migration, the `database-reviewer` agent checks it.
- Commits are the user's alone, with no AI attribution.

## 9. Needed from the user

| When | What |
|---|---|
| Before step 5 | Meta app and test number under Branmart (click-by-click steps will be given); phones to register, 5 at most |
| Before going online | OK to create the hosted Supabase project and the Vercel project |
| Before the meeting | The date, and the owner's WhatsApp number |
| Separate, urgent | Check existing WhatsApp accounts are billed in INR before 31 December 2026 |

## 10. Risks

| Risk | Plan |
|---|---|
| Supabase free project pauses after about 7 quiet days | Open it and check a few days before any meeting |
| The Hobby account's monthly limits are shared with other sites | Watch usage after going online; keep background checks light |
| Test number cannot run forms, or only 5 phones | Checked on the first day of step 5; real SIM as the fallback |
| STAIRS policy questions (GST, consent wording, cancellation details) | Kept as settings with sensible defaults; listed for STAIRS in the product spec |

## 11. History

- 18 December 2026: hosting moved between AWS Amplify and Vercel several times during planning. A hosting test on Amplify passed (see product spec, section 12). An Amplify-based version of this plan is in git history (commit `6099c08`). A partial engineering review of it was stopped when the host changed. Three of its points apply to any host and are kept above: one booking path with a credit lock, a guarded demo reset, and visible failed sends.

## 12. Progress

**Step 0, done 18 December 2026.** The app runs on this PC at `http://127.0.0.1:3100` with its own local Supabase database (ports 553xx, so it runs beside other projects). `pnpm verify` runs formatting, lint, type check and tests. `/api/health` reports the database.

- Next.js is pinned at 16.4.6, not the newest 16.5.3: our install guard refuses any package published less than a day ago, and 16.4.6 is the version already proven in Clinic Mx.

**Step 1, done 18 December 2026.** Sign-in, six roles, menus, "View as", branch picker, "Bigger text", phone tabs.

- Checked in Chrome: each role sees only its menu; a role opening a screen it may not see goes to its own first screen; no sideways scroll at 320, 360, 390, 414, 768, 1024 and 1280 px in both text sizes.
- Tables so far: `branch`, `staff`, `staff_branch`. Row-level security is on with no policies, and Supabase's API roles (including the service key) have no rights on any table: the public data address answers "permission denied".
- `pnpm demo:users --target local` creates the five branches and six invented logins, one per role. Passwords go to `.secrets/demo-logins.md`, which git ignores.
- Every screen other than sign-in says "Not built yet" and names the step that builds it.

**To do when going online (step 8), from the database review:**

- Turn off the Data API in the hosted Supabase project (Settings, API). We never use it.
- Never run `drizzle-kit push` or `pull` against the database. Migrations only.
- Extensions go in the `extensions` schema (`btree_gist` at step 3). Exclusion rules and triggers are hand-written SQL in the migration; Drizzle does not track them.
- Every new table with `updated_at` adds the `set_updated_at` trigger in its migration.

