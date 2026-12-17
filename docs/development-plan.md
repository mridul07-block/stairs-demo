# STAIRS demo: development plan

18 December 2026. Product decisions (screens, rules, sample data story) are in [product-spec.md](product-spec.md). This plan covers how we build it.

## Context

We are building a working demo to sell clinic software to STAIRS Physiotherapy & Fitness (5 branches, Bengaluru, now on KiviHealth). The research, the concept and the look are done. Nothing of the real app exists yet: the folder holds four research documents, the design previews and a throwaway hosting test.

Decisions you made in this session:

| Topic | Decision |
|---|---|
| Hosting | **AWS Amplify (the new version), in your new normal AWS account, Mumbai** |
| Database and sign-in | **Amplify's own**, not Supabase (see "What changed") |
| WhatsApp | Meta **test number** under the verified Branmart business |
| Demo date | None yet, so we build the full plan in order. It can be shown after each step |
| Clinic Mx code | Reuse the generic parts. Movementology's clinical content, texts, prices, branding and data stay out |

### What changed after research

You were right that Amplify covers more than hosting. The new Amplify includes a **Postgres 17 database, sign-in, migrations and a local copy that runs on this PC**. Four facts from AWS's documents shape the design:

| Fact | What we do about it |
|---|---|
| Our server connects to the database as an admin that **skips row-level security** and cannot switch role | Access rules are enforced in one server layer, tested for every role. Tables live in a private schema that the public data address cannot reach |
| **No scheduled jobs** inside the database (`pg_cron` is refused) | Replies and confirmations are sent straight after each WhatsApp message (already proven on Amplify). Timed work (reminders, 8pm summary) uses an AWS schedule that calls one address in the app |
| Free plan: the database **sleeps after 5 idle minutes** and **pauses after 7 unused days** or when 100 monthly hours-units run out | The schedule runs hourly in the daytime, not every minute. Before any meeting we wake it and check. If it gets tight, the paid plan is $20 a month |
| Requests are cut at about 25 seconds; WhatsApp forms must answer in 10 | Every request is kept short; longer work is split into small jobs |

Still to prove on day one, because the documents don't say: overlap protection (`EXCLUDE` with `btree_gist`), booking locks, and how the connection behaves after sleep. **If one of these fails, I stop and show you the options** (a small AWS database in the same account, about $15 a month) before going further.

---

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js 16.5.3 (App Router), React 19.3, TypeScript strict | Same version that passed the Amplify test |
| Hosting | Amplify, `ap-south-1`, deployed from this PC with the CLI | GitHub push-to-deploy has an open bug; CLI deploy took 40 s in our test |
| Database | Amplify backend Postgres 17, reached with `@aws-amplifygen3/db-js` + `postgres` + Drizzle | Real transactions and SQL; documented by AWS |
| Sign-in | Amplify backend auth: email and password, public sign-up off, users created by command | Built in; no extra service |
| Styling | **Plain CSS** taken from the chosen design (`stairs.css`, `app.css`), split into tokens and component files | The design already exists in plain CSS. Converting it to Tailwind would only add work |
| Behaviour parts | `@base-ui/react` for dialog, side drawer, search box, toast | Keyboard and screen-reader handling we should not rewrite |
| Charts | Our own SVG charts from `charts.js`, turned into React components | Already designed, colour-checked, with a table view |
| Checks | Zod for every input; Vitest for unit and database tests | |
| Browser checks | Claude in Chrome on your PC at phone and desktop widths | Your standing rule; no headless browser |
| WhatsApp | Cloud API, Graph v27.0, Flow JSON 7.3 | Current versions |
| AI (step 5 only) | Small Claude model through Amazon Bedrock in the same AWS account; OpenRouter with zero retention as fallback | No extra key or bill. Availability in the new account is checked at step 5 |
| Tools | pnpm 12, Node 24, ESLint, Prettier | Node 24 is the only version Amplify runs |

Rules kept from Clinic Mx because they prevented real bugs: money in whole paise; times stored in UTC and shown in India time; every write goes through one service function (permission, validate, transaction, audit line); every business rule is a setting; no names or phone numbers sent to an AI model; secrets only in environment variables; generated fake data only.

---

## 2. Tidy the folder first (step 0)

Nothing is in git today, so a deleted file would be gone for good. Order of work:

1. `git init`, then commit everything as it is now (without `node_modules`). Old files stay recoverable from this first commit.
2. Move and delete:

| Now | After | Why |
|---|---|---|
| `stairs-business-analysis.md`, `kivihealth-analysis.md`, `demo-concept-research.md` | `docs/research/` | Reference |
| `demo-plan.md` | `docs/product-spec.md`, with hosting and database sections updated | Source of truth for screens and rules |
| This plan | `docs/development-plan.md` | So it lives with the code |
| `ui-options/stairs.html`, `stairs.css`, `stairs.js`, `app.css`, `app.js`, `charts.js`, `icons.js` | `docs/design/chosen/` | The design we build from |
| `ui-options/` options A to H, `index.html`, `shared.js`, `shared.css` | **Deleted** (kept in the first commit) | Not chosen |
| `amplify-test/` (494 MB) | **Deleted** | Results are recorded; the account it ran on is not used |

3. Optional, **only with your OK**: a private GitHub repository under `mridul07-block` as a backup. Deploys do not need it.

### New layout

```
Stairs/
  README.md              how to run, test, deploy, reset the demo
  CLAUDE.md              project rules for future sessions
  amplify.jsonc          Amplify app, build and sign-in settings
  migrations/            SQL files, applied by Amplify on deploy
  docs/                  research/ · product-spec.md · development-plan.md · design/chosen/ · runbooks/
  scripts/               demo data fill and reset, WhatsApp form and template upload, health check
  whatsapp/              flow JSON files and message templates
  src/
    app/
      (staff)/           home, today, calendar, clients, packages, leads, marketing, team, settings
      (client)/p/[token] short form, My plan (private link, no login)
      api/               whatsapp/webhook · flows/booking · flows/reschedule · jobs/tick · health
      sign-in/
    modules/             one folder per area, each with: rules (pure), service (writes), queries (reads), tests
      access/ audit/ settings/ branches/ staff/ rosters/ services/
      scheduling/ packages/ payments/ clients/ leads/
      messaging/ intake/ notes/ marketing/ capacity/ home/ jobs/ demo/
    db/                  Drizzle tables, connection, transaction helper
    ui/                  tokens.css, components, charts
    lib/                 env, India time, money, ids
```

One app, not a multi-package workspace: fewer moving parts on Amplify, and nothing here is shared with a second app.

---

## 3. What we copy from Clinic Mx

Source: `D:\Developments\Climic MX` (read only).

| Copy almost as is | From |
|---|---|
| WhatsApp message builder, signature check, form encryption, form endpoint | `apps/web/modules/messaging/transport.ts`, `webhook-signature.ts`, `flow-crypto.ts`, `flow-endpoint.ts` |
| Event storing and de-duplication, send-now, template and form upload scripts, health script | `messaging/webhook.ts`, `send-now.ts`, `meta-templates.ts`, `meta-flows.ts`, `apps/web/scripts/whatsapp-*.ts` |
| Free-slot rules (pure functions) and India-time helpers | `packages/schemas/src/slots.ts`, `ist.ts` |
| Booking under a lock, slot holds, "taken" handling | `packages/db/src/slots.ts` (`lockAndCheck`, `placeHold`, `bookAppointment`) and the `EXCLUDE` constraints in `supabase/migrations/20261022173217_appointment_rules.sql` |
| Job queue and runner | `packages/db/src/jobs/queue.ts`, `runner.ts` |
| Private-link tokens, QR component, body picture | `packages/db/src/patient-links.ts`, `components/patient-link-qr.tsx`, `components/body-chart.tsx` |
| Dialog, drawer, search box, toast, date picker (behaviour only, restyled) | `packages/ui/src/components/` |
| How-full formula | `packages/schemas/src/dashboards.ts` (`utilisationMinutes`) |
| Lint and TypeScript settings | `eslint.config.mjs`, `tsconfig.base.json` |

**Adapt:** `router.ts`, `booking-flow.ts`, `reschedule-flow.ts`, `assistant.ts`, `send.ts`, both flow JSON files (add branch, service, package balance, fee warning, lead questions; remove episodes, consultations, treadmill).

**Write new:** packages and credits, payments and fees, leads, marketing, capacity forecast, owner's home, demo data, the short form, session notes.

**Never copied:** the clinical knowledge base, MovementOS, SOPs, consent texts, exercise content, prices, branding, patient data.

Lessons already paid for there, which we follow: Meta refuses booking forms from an unverified business (error 139000); use a permanent system-user token; reply straight after the webhook, not on a timer; forms list forward routes only; a published form cannot be edited; no app-wide loading page in Next 16; private client pages need `Referrer-Policy: same-origin`.

---

## 4. Data

All tables in a private `app` schema. Staff, clients and results are invented; branches, services and prices are STAIRS' public ones.

| Group | Tables |
|---|---|
| Places and people | `branch`, `staff` (role, kind, link to sign-in user), `staff_branch`, `staff_service`, `roster`, `leave` |
| What is sold | `service`, `price`, `package_type`, `package_type_item` |
| Clients | `client` (phone and Meta user ID, both optional), `client_link` |
| Bookings | `appointment`, `slot_hold` |
| Money | `client_package`, `credit_entry`, `payment`, `fee` |
| Care | `intake`, `session_note`, `exercise`, `client_exercise` |
| WhatsApp | `conversation`, `message`, `whatsapp_event`, `flow_session`, `message_template` |
| Growth | `lead`, `campaign`, `ad`, `ad_day` (column names match Meta's Insights fields) |
| System | `setting`, `audit_event`, `job` |

Rules the database itself enforces, so no code path can break them:

- **No double booking:** `EXCLUDE USING gist (staff_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` on live appointments and on holds.
- **Credits are append-only:** a trigger refuses any update or delete on `credit_entry`. A balance is always the sum of its lines.
- **Package totals are computed**, never typed: total = sum of item quantity × unit price.
- **Audit:** every write through a service adds one `audit_event` line with who, what, before and after.

Credit lines (from [product-spec.md](product-spec.md) section 5): sold = grant; booked = hold; finished = use; cancelled in time = release; cancelled late = release plus a ₹600 fee (₹1,200 for the senior consultant); no-show = use; manager waiver = release with a reason and a name. "Late", the fee amounts and the no-show rule are settings.

---

## 5. Access

Six roles: Owner, Branch manager, Front desk, Physio, Coach, Marketing.

- One file lists what each role may do (`src/modules/access/permissions.ts`). Every service and every query calls it.
- Health data (form answers, notes, pain scores) has its own query functions. The Marketing role has no path to them.
- Managers, front desk, physios and coaches are limited to their own branches or their own clients in the queries themselves.
- A test walks every role through every action and fails if a new action has no rule.
- **View as:** the owner can switch role from the top bar. The server stores it in a signed cookie, can only lower access, and a banner shows it.
- Client pages use a signed, expiring, single-purpose link. No login.
- The whole site sends "do not index" headers and needs sign-in, apart from the WhatsApp addresses and client links. A "Demo, sample data" label shows on every screen.

---

## 6. Build steps

Each step ends with tests passing and a check in Chrome at phone and desktop width. I stop after each step and show you.

### Step 0. Foundations and proof

1. Tidy the folder and start git (section 2). Then one engineering review of this plan (`plan-eng-review`), which could not run while plan mode was on; any changes it suggests come to you first.
2. **AWS sign-in** (you asked for this already; it is the first thing I open after approval) to your new account with a new profile `stairs-mumbai` (`ap-south-1`). You sign in in the browser; I never see a password. I confirm the account number with you before creating anything. The Sydney profile and the getlandy profiles are left alone.
3. Start the project and Amplify's local copy on this PC (needs Docker Desktop running).
4. **Proof app** on the preview environment. It must pass before real work starts:
   - `btree_gist` and one `EXCLUDE` rule work, locally and in the cloud
   - a booking lock and a transaction work through the database relay
   - two bookings for the same slot at the same moment: exactly one wins
   - the connection recovers after the database sleeps and after its one-hour password expires; time to wake is measured
   - sign-in works from a server page; public sign-up is refused
   - the private schema cannot be read from the public data address
   - a webhook answers at once and finishes work afterwards
   - one day of database usage is measured against the free allowance

   Creating the app makes cloud resources in your account on the free Basic plan ($0).

### Step 1. Shell, look, sign-in, roles

- Tokens and components from the chosen design: black logo band, white sidebar with eight labelled sections, 18 px text with a "Bigger text" button, buttons, tags, panels, tables, side drawer, toast.
- Sign-in, sign-out, the six roles, role menus, View as.
- Done when: each role sees only its menu on phone and desktop; ₹ shows correctly everywhere; no sideways scroll at 7 widths.

### Step 2. Branches, team, services, sample data

- Settings screens for branches, services, prices, staff and weekly rosters; leave.
- Demo data generator: 5 branches, invented staff in the team sizes from their site, about 400 clients, 90 days of history, built from a fixed seed so every run gives the same story.
- `pnpm demo:reset --date <day>` rebuilds everything around a chosen "today".
- Done when: one command fills an empty database; Koramangala comes out near 89% full and Whitefield near 58% from the data itself.

### Step 3. Calendar and booking

- Free-slot engine: roster minus leave minus bookings minus other people's holds, on a 15-minute grid, per service length.
- Calendar: one column per physio or coach, branch and day pickers, coloured by service with the name written; a list on phones. Click an empty slot to book, a booking to move or cancel.
- Today screen for the front desk: Check in, Start, Finish, No-show.
- Live updates: the screen asks "anything new since version N?" every few seconds while the tab is visible.
- Done when: the concurrency test passes against the real database; a booking made in one browser appears in another without refreshing.

### Step 4. Packages, wallet, payments, fees

- Package builder with computed totals and plan-comparison warnings, loaded with STAIRS' real packages so their three pricing issues appear on their own.
- Sell a package (payment recorded as UPI, card or cash; the payment link is simulated and labelled).
- Client page with the wallet on top: one bar per service, expiry date, history of every credit line.
- Booking holds a credit; finishing uses it; cancelling applies the notice rule; fees and waivers.
- Packages screen: Active, Expiring soon, Gone quiet, Finished, and **Sessions owed**.
- Done when: Fit2Run 3 months totals ₹45,000 and creates 5 balances; every row of the credit table has a passing test; balances always equal the sum of their lines.

### Step 5. WhatsApp

Needs from you first: a Meta app and test number under Branmart (I give click-by-click steps), and the phones to register (5 at most).

- Webhook: verify signature, store, de-duplicate, answer at once, work afterwards.
- People are stored by Meta's user ID, with the phone number optional (numbers can now be hidden).
- Menu for a known client: balance and next visit, then Book, Change or cancel, Talk to us.
- Booking form and reschedule form inside WhatsApp with live slots and a slot hold. A late change shows the fee **before** they confirm and offers other times.
- New person: four short questions (what they want, branch, how soon, been before). **No symptom questions in chat**; health answers go in the private form. This follows Meta's health-data policy.
- Assistant for typed questions: picks from a fixed list of answers and actions, never writes medical advice. Emergency words are checked before any AI.
- Staff can take over a chat; the bot goes quiet.
- Messages we send: confirmation with map pin, reminder, 2 sessions left, package expiring, missed you, owner's evening summary.
- The ad click is simulated honestly: a QR code opens WhatsApp with a short code that maps to a sample ad, stored as "simulated".
- First-day checks with the test number: an encrypted form request arrives; a custom template is accepted; an unregistered phone is refused. **If forms don't work on a test number, we need a real SIM**, and I'll tell you at once.
- Done when: a registered phone books late at night and the calendar updates by itself.

### Step 6. Check-in, short form, session note, My plan

- QR or link opens the 8-question form with a body picture and consent. Warning signs alert the physio.
- My day for physios and coaches; first-visit note on one screen; follow-up note with "Same as last time"; finishing uses one credit.
- Client's My plan page: sessions left, next visit, exercises (written by us), pain line, share card.

### Step 7. Leads, marketing, team and capacity

- Leads board: New, Qualified, Booked, Came in, Bought, Lost; chat, summary, source.
- Marketing (sample ad data, real results from our own tables): funnel with cost at each stage, ads table, sources side by side, up to three plain suggestions.
- Team: branch fullness with the 80% mark; people beside the branch average, no ranking; next 4 weeks with sliders. `staff needed = hours needed ÷ (hours per person × target fullness)`. Suggestions in this order: move staff, run ads, hire.
- Done when: every figure on screen equals a direct count from the database, checked by a test.

### Step 8. Owner's home, schedules, rehearsal

- Home: money at risk (four cards, each with an amount and one action), today, the charts, one suggested move with its working.
- AWS schedule calling `/api/jobs/tick` hourly in the daytime for reminders and the 8pm summary, plus a "send now" control for the meeting.
- Security review (`cso`) before anyone outside sees it.
- Production deploy, demo reset for the meeting date, the 7 scenes run twice, backup video recorded.

If time runs short, cut in this order: share card, My plan, settings screens, ads table detail. Never cut packages, live WhatsApp or the owner's home.

---

## 7. How each step is checked

- `pnpm lint`, `pnpm typecheck`, `pnpm test` clean before each commit. Database tests run against Amplify's local copy.
- Rules that matter (slots, credits, fees, package totals, permissions, forecast) are written test-first.
- After any migration: the `database-reviewer` agent checks it.
- Each screen is opened in Chrome on your PC at 360 px and desktop, in both text sizes.
- After each deploy: `/api/health` reports the database, the region and the version.
- Commits are yours alone, with no AI attribution.

## 8. What I need from you

| When | What |
|---|---|
| Now | Approval of this plan. It includes: deleting the unused design options and the hosting test (after the first commit), and creating the Amplify app in your new account |
| Step 0 | Sign in to the new AWS account when the browser opens, and confirm its account number. Start Docker Desktop |
| Step 0, optional | Yes or no to a private GitHub backup |
| Before step 5 | Meta app and test number under Branmart; phones to register |
| Before the meeting | The date, and the owner's WhatsApp number |
| Separate, urgent | Check your existing WhatsApp accounts are billed in INR before 31 December 2026 |

## 9. Risks

| Risk | Plan |
|---|---|
| Amplify's database is three weeks old | Day-one proof; fallback is a small AWS database in the same account |
| Free database pauses or runs out of hours | Hourly schedule, usage measured in step 0, wake-and-check before a meeting, $20 plan if needed |
| Test number cannot run forms, or only 5 phones | Checked on the first day of step 5; real SIM as the fallback |
| Slow first reply after the database sleeps | Measured in step 0; the webhook wakes it before the form opens |
| New AWS free plan may close after 6 months or when credits end | Noted; upgrade or move to STAIRS' own account when they buy |
| Meta or STAIRS policy questions (GST, consent wording, cancellation details) | Kept as settings with sensible defaults; listed for STAIRS in `docs/product-spec.md` |
