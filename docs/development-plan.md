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
| Now | Your Facebook password on Meta's last "Create app" step, then the phones to register (5 at most) and their codes: `docs/runbooks/whatsapp.md` |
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

**Step 2, done 18 December 2026.** The full data model, the settings every rule reads from, the charts, and the sample-data generator.

- `pnpm demo:reset --target local` rebuilds the whole sample clinic around today in about half a minute: 49 invented staff, about 3,000 clients, about 32,000 visits and 6,000 leads, the same story every run (exact counts shift a little with the time of day it is run; the story figures do not). `--at "2027-01-12 10:20"` pretends it is that moment.
- The story comes out of the data itself: Koramangala 89% full, Indiranagar 81%, Ulsoor 76%, New BEL Road 64%, Whitefield 58%. Mornings and evenings are near full, 12 to 2 pm and Saturday afternoon are quiet.
- A client's need, form answers, exercises and ad source fit each other (a shoulder client has shoulder exercises).

**Step 3, done 18 December 2026.** Free-slot rules, booking under a lock, the calendar, the Today screen, live update.

- Two bookings for one slot at the same moment: exactly one wins, checked against the real database.
- A screen of visits asks every few seconds whether anything changed and redraws itself when it has.

**Step 4, done 18 December 2026.** Clients, packages and the package builder, selling, the wallet, fees and waivers, the Packages screen.

- Credit lines are append-only (a trigger refuses changes). A balance is always the sum of its lines.
- Late-cancellation and no-show fees, and a manager's waiver or "give the session back" with a reason and a name.

**Steps 5 to 7, done 18 December 2026.** The WhatsApp assistant, its two forms, the test phone, leads, marketing, team and capacity, the short health form, notes, My day, My clients and the client's own plan page.

- **WhatsApp test phone** plays the whole journey inside the app with the same code a real phone reaches: a new person from an ad, booking, changing, the fee warning before a late change, the owner's evening summary. Nothing is sent to anyone.
- The real WhatsApp connection is written and waits only for the Meta app and number (`docs/runbooks/whatsapp.md`).
- The front desk sees whether a form is in, never what it says. Marketing has no path to form answers, notes or pain scores.

**Step 8, done 18 December 2026.** The owner's Home, My figures, the five Settings tabs, an optional second opinion for the assistant, the guides.

- Home: how today is going, money that needs attention, this month against last, where the money comes from, how full each branch is with one suggested move and its working, which hours are full, the chosen branch's day, and tonight's WhatsApp summary.
- A Settings change that would strand booked visits is refused with a count, and nothing is changed.
- **A day that keeps moving** (`DEMO_PLAY_DAY=true`, demo only): the app plays the front desk's part, so as the clock passes a visit it is checked in, started and finished through the same path as the buttons. On this PC a once-a-minute timer does it; online the timed job does.
- The assistant's second opinion (`GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, optional): a message the word rules cannot place is shown to an AI model (Gemini's free tier for the demo, chosen on 18 December 2026 because Grok no longer has one) with names, numbers, emails and links removed. It may only pick one of the fixed choices. Without the key nothing changes.

**Checked at the end, 18 December 2026.**

- `pnpm verify`, `pnpm test:db` and `pnpm build` pass.
- In Chrome on this PC, at 360 px and desktop width, in both text sizes: every staff screen, the client's plan page and the health form. No sideways scroll.
- Walked through: sell a package, add a client, book, check in, waive a fee, give a session back, change a rule and change it back, time off refused when visits are booked, the health form filled in and sent from a phone-size screen, a late cancellation on the test phone with its ₹600 fee shown first, Home updating by itself as visits move.

**Security review, 18 December 2026.** A read of the whole app for sign-in, who can open what, health data, the private client links, the WhatsApp addresses, raw SQL, secrets in the repository and its history, and the database rules. Nothing critical or high. Found and fixed:

- After signing in, a specially written link could have sent the person on to another site. Closed, with tests.
- The assistant's optional second opinion hid a name only when it had a capital letter. It now lets through only everyday words from its own list and hides every other word.
- The test phone of a client could be held by front-desk staff of another branch, and the owner's by anyone working leads. Now a client's phone is for their branch and the owner's for the owner.
- "Run the schedule now" was open to the front desk. Now the owner only.
- Giving a session back did not check that the service belongs to the package. It does now.
- A new private link now ends the client's earlier link of the same kind, which is also how staff take a link back.
- Links shown to staff online are built from our own address (`APP_URL`), never from the request.
- Searching clients from another branch gives the name only, not what they came for.
- Two more headers on every page (`Referrer-Policy`, `Permissions-Policy`).

Looked at and found sound: every staff page and server action checks the signed-in person and their branch; Marketing and the front desk get no health data from any read; link tokens are 256 random bits kept only as a keyed hash; the WhatsApp address checks Meta's signature on the raw body; the timer address needs its secret; no secrets in the repository or its history; row-level security on all 33 tables with no policies.

Known and left for a real clinic, not the demo:

- No limit on sign-in attempts inside the app (Supabase has its own). Passwords are 12 random characters.
- `/api/health` tells anyone the short version, region and whether the database answers.
- A link sent by WhatsApp stays readable in that chat's history to staff who work leads. The front desk can make the same link themselves, so this gives them nothing new.
- The app connects as the owner of its tables. A separate, weaker database login for the app would add one more wall.
- Not looked at: known weaknesses in the packages we depend on (run `pnpm audit` before a real launch). The hosted Supabase and Vercel projects were set up after this review; what is switched on there is listed in `docs/runbooks/going-online.md`.

**Left as it is, on purpose.**

- A client's total counts sessions added by hand, so a 10-session package with one given back reads "1 of 11".
- A sports massage therapist's role reads "Physio" in Settings: the role decides what they may open, the service list says what they give.
- Two things only a real clinic's load would show: an hours change racing a booking made in the same second, and how many leads a day is "too slow to answer" (fixed thresholds, not yet settings).

**Rehearsal, 18 December 2026.** The seven scenes were run in order on fresh sample data, in Chrome on this PC: a lead from an ad booking on the test phone, the visit appearing on the calendar by itself, check-in and the short form, selling Fit2Run all-inclusive (₹45,000, five balances), a late move showing the ₹600 fee before confirming, the owner's Home, and the evening summary. Home's "received today" matched a direct count from the database.

- One fault found and fixed: when a client sent the form, an open visit panel kept saying "Not filled in yet" until the page was reloaded. Sending the form now gives the visit the next change number, so the panel updates by itself (with a test).
- A second run on rebuilt data, following the script, found one more and it is fixed too: straight after a rebuild, Home's "Try it on the test phone" opened the owner's phone without a name and the evening summary did not arrive, because that phone had never been opened. The summary now opens it by itself (with a test).
- The calendar was left open and untouched during the second run: the WhatsApp booking appeared on it by itself.
- During the second run every screen took 4 to 8 seconds. The cause was outside the app: a test run from another project was using every processor core on this PC, and the STAIRS database was idle. Before that started, screens opened in 0.4 to 1.1 seconds.
- The script for the meeting is `docs/runbooks/demo-script.md`.
- The backup video is not recorded: it is only worth recording once a real WhatsApp number is connected.

**Online, 18 December 2026.** The demo is at `https://stairs-demo.vercel.app` (Vercel project `stairs-demo`, Hobby, `bom1`; Supabase project `stairs-demo`, Mumbai, free). The code is in the private GitHub repository `mridul07-block/stairs-demo`, and a push to `main` goes online by itself. `docs/runbooks/going-online.md` says where everything is.

- All four migrations applied with `supabase db push`; six logins and the sample clinic created with the same commands as on this PC (`pnpm hosted:users`, `pnpm hosted:reset`).
- In Supabase: public sign-up off, Data API off (the public data address returns nothing), Site URL set.
- The database wakes the app every 5 minutes (`pg_cron` and `pg_net`, the secret kept in Supabase's vault). Checked from the database's own record: the site answers `200`, and refuses a call without the secret with `401`.
- **A fault found online and fixed.** Home and Team never finished loading, and the timer failed. Cause: Supabase's shared pooler lends a real connection for one question at a time, and the database library wrote a second question behind the first before its answer came, so the second answer was lost. It never shows on this PC, where there is no pooler. The app now sends questions one at a time (`oneAtATime` in `src/db/client.ts`), with a test that fails if the library's behaviour or our guard changes. The link to the hosted database is now encrypted as well.
- After the fix, signed in as the owner on the live site: Home 0.8 s, Calendar 0.6 s, Clients 0.4 s, Packages 0.6 s, Leads 0.2 s, Marketing 0.15 s, Team 0.4 s, Settings 0.4 s, test phone 0.7 s. The first page after a quiet spell takes about 4 s. Front desk, physio and marketing logins are each sent away from the screens they may not open.
- Checked by script, not in a browser: the screens above. Signing in on the live site in Chrome, at phone and desktop widths, is left for you (it means typing a password into a web page).

**Gemini key, 18 December 2026.** Set on the site and on this PC. Two sample sentences sent to the real service came back as `book` and `prices` in about a second, in the shape the code expects.

**Look and WhatsApp, revised 18 December 2026 (owner's requests).**

- The design was too big. After research (Atlassian, Carbon, Fluent, Primer, Polaris; fonts checked for the ₹ sign and same-width digits) the app uses Geist, a 14 px body and one type scale, 32 px controls, calm greys and near-black buttons. "Bigger text" is gone. Sizes live in `src/ui/styles/tokens.css`.
- WhatsApp for someone new: no questions first. One welcome (naming the ad they came from), then the booking form, opening on that ad's service. Name and time are required in the form. Every message was rewritten in a warmer, professional voice with a few marker emoji; the five timed messages were sent to Meta again as `_v2` for approval.
- Tested for real from WhatsApp Web, and the whole chat on the test phone.

**Not done, because each needs you.**

- **Real WhatsApp.** The Meta app `STAIRS demo` under Branmart is filled in up to the last button; Meta then asks for your Facebook password. After that come the phones to register and their codes, and the owner's number. `docs/runbooks/whatsapp.md` starts from exactly there. The site already has its check word and the draft-forms setting.
- The meeting date, the owner's WhatsApp number, and the backup video.

**To do when going online (step 8), from the database review:**

- Turn off the Data API in the hosted Supabase project (Settings, API). We never use it.
- Never run `drizzle-kit push` or `pull` against the database. Migrations only.
- Extensions go in the `extensions` schema (`btree_gist` at step 3). Exclusion rules and triggers are hand-written SQL in the migration; Drizzle does not track them.
- Every new table with `updated_at` adds the `set_updated_at` trigger in its migration.

