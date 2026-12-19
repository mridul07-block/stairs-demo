# STAIRS demo: product spec

18 December 2026. Screens, rules and sample data. The reasons behind each choice are in [research/demo-concept-research.md](research/demo-concept-research.md). How it is built is in [development-plan.md](development-plan.md).

## 1. Decisions

| Decision | Choice |
|---|---|
| Reusing Clinic Mx code | Yes (your decision). Movementology's clinical content, consent texts, prices, branding and data stay out |
| What really works | WhatsApp booking, reschedule and cancel; calendar; packages; cancellation rule; check-in; assessment |
| What runs on sample data | Ads figures, team history, staffing forecast. Marked "Sample data" on screen |
| Project | **A new project in `d:\Developments\Stairs`**, copying in the parts we need |
| Stack | Next.js, Supabase (database, sign-in, scheduled jobs), Drizzle, plain CSS from the chosen design, WhatsApp Cloud API |
| Hosting | **Vercel + Supabase**, both in Mumbai. Final, 18 December 2026. See [development-plan.md](development-plan.md) |

### Why a new project and not a full copy

Clinic Mx has about 300 database migrations. Every session there must first pass a consultation, a signed plan and two consents, and each package belongs to one clinical episode with a single session count. STAIRS needs several services in one package, coaches as well as physios, and leads who are not patients yet. Removing those rules would be more work, and riskier, than copying the good parts.

| Part | From Clinic Mx | Work |
|---|---|---|
| WhatsApp sending, signature check, form encryption | `modules/messaging` | Copy almost unchanged |
| Booking and reschedule forms, router, assistant | `modules/messaging` | Adapt: service, coach, balance, fee warning, lead questions |
| Free-slot rules | `packages/schemas/src/slots.ts` | Copy the rules, rewrite the database part |
| Buttons, tables, drawers, charts | `packages/ui` | Copy, then STAIRS colours and fonts |
| Tablet and QR check-in | `modules/kiosk`, `patient-links` | Adapt to the short form |
| Rosters, leave, branch fullness | `modules/rosters`, `reporting` | Adapt |
| Packages, leads, ads, forecast, money at risk | None | **New** |

---

## 2. Look

**Chosen on 18 December 2026:** option E, with F's coloured day view, bigger text and interactive charts. Open [design/chosen/stairs.html](design/chosen/stairs.html). The other seven options were removed from the folder on 18 December 2026 and remain in the first git commit.

Charts, each picked for the question it answers:

| Question | Chart | Where |
|---|---|---|
| How is today going? | Ring | Home |
| Are we earning more than last month? | Stepped running total, or columns for 6 months | Home |
| Where does the money come from? | Pie | Home |
| Which hours are full? | Heat grid | Home |
| How full is each branch? | Bars with an 80% mark | Home, Team |
| Where do leads come from? How fast do we reply? | Ring, columns | Leads |
| Where do people drop out? Which ads pay? | Funnel, paired bars | Marketing |
| When do packages end? What do we still owe? | Columns, ring | Packages |
| Do we have enough physio hours? | Columns with a limit line | Team |

Chart rules: pies and rings only for 2 to 5 parts of one total; every chart can be shown as a table; colours pass a colour-blind check and are never the only clue.

To avoid an AI-made look: no row of identical number cards, no coloured pills, no gradients or tinted boxes, nearly square corners, and shapes taken from their brand (black logo band, stepped money line).

Rules from the research, used in E to H:
- **Light screens.** Nielsen Norman Group advises against dark by default; people generally read better in light mode.
- **All sections always visible on the left, with words.** Hidden menus made people at least 39% slower on computers.
- **Icons always have a label.**
- **Revised 18 December 2026, at the owner's request ("everything looks so big"):** Geist, 14 px main text on a computer and 15 px on a phone (16 px on client pages), one scale of 12 / 13 / 14 / 16 / 20 / 24 / 28 px, 32 px buttons (40 px on phones), a 240 px menu and a 48 px top bar, the sizes most product design systems share (Atlassian, IBM Carbon, Microsoft Fluent, GitHub Primer, Shopify Polaris). Calm greys, near-black buttons; STAIRS red only for brand marks. The "Bigger text" button was removed.
- **Details open at the side**, so the list stays in view.
- **Colour shows the service, and the name is always written too.**

Fixed whichever you choose:
- Their red `#E8372C` with white text has 4.19:1 contrast, below the 4.5:1 accessibility minimum. Buttons use the slightly darker `#D92D22` (4.83:1).
- **Barlow, their website's body font, has no ₹ sign**, so we use a font that does. Bebas Neue has it and stays for titles in option A.
- Problems are shown with a word, never by colour alone.
- Works on a phone first.

---

## 3. Who sees what

| Role | Lands on | Menu |
|---|---|---|
| Owner | Home | Home, Calendar, Clients, Packages, Leads, Marketing, Team, Settings |
| Branch manager | Today | Today, Calendar, Clients, Packages, Leads, Team (own branch) |
| Front desk | Today | Today, Calendar, Clients, Packages, Leads |
| Physio or coach | My day | My day, Calendar, My clients, My figures |
| Marketing | Marketing | Marketing, Leads (name, source and stage only; no health answers) |

For the demo, a "View as" switch changes role in one click.

---

## 4. Screens

### Staff

**1. Home (owner)**
- **Money at risk**, four cards: packages expiring, clients gone quiet, fees not collected, leads not answered. Each shows a count, an amount and one button, such as "Message 8 clients".
- **Today:** sessions, money received, new leads, how full each branch is.
- **Suggested move:** one sentence from the forecast, with its working shown on tap.

**2. Today (front desk)**
- List by time: name, service, with whom, status, sessions left, anything unpaid.
- Buttons: Check in, Open form on tablet, Show QR, Take payment, No-show.

**3. Calendar**
- One column per physio or coach; branch and day at the top. Phones show a list.
- WhatsApp bookings appear without refreshing and carry a WhatsApp mark.
- Click an empty slot to book, or a booking to move or cancel it.

**4. Client**
- **Wallet at the top:** one bar per service, for example "Physio 4 of 6 left", with the expiry date.
- Below: next visits, past visits, notes, pain line, payments, WhatsApp messages, where they came from.

**5. Packages**
- Tabs: Active, Expiring soon, Gone quiet, Finished.
- **Sessions owed:** money collected for sessions not yet delivered.

**6. Package builder**
- Add services with quantity and price. The total is worked out, never typed.
- Warnings: "6 months costs ₹1,600 more than buying 3 months twice", "12 months gives no saving over 3 months".
- Loaded with their real packages, so their own pricing issues show up.

**7. Sell a package** (drawer)
- Pick a package, start date, payment by UPI, card or cash. Credits appear in the wallet at once.
- The payment link is simulated in the demo. No real money moves.

**8. Leads**
- Columns: New, Qualified, Booked, Came in, Bought, Lost.
- Opening one shows the chat, the bot's summary, source and ad. Staff can take over and the bot goes quiet.

**9. Marketing** (sample data)
- **Funnel:** spend → chats → qualified → booked → came in → paid, with the cost at each step.
- **Ads table:** spend, chats, paying clients, cost per paying client, package value.
- **What to do:** up to three plain sentences.
- All sources side by side: ads, Google, Instagram, referral, walk-in.

**10. Team and capacity** (sample history, real calculations)
- **Branches:** hours available, booked, how full, next free slot.
- **People:** hours, clients, show-up rate, book-again rate, pain improvement, notes on time. Figures sit beside the branch average. No ranking.
- **Next 4 weeks:** hours needed against hours available, staff needed, suggestion. Sliders for target fullness and new leads.

**11. My day (physio or coach)**
- Today's clients, each with the form summary and any warning sign.

**12. Session note**
- **First visit, one screen:** pain, movement, strength, finding, plan, suggested package, exercises.
- **Later visits:** pain, what was done, next visit. "Same as last time" fills it in.
- Finishing the session uses one credit.

**13. Settings**
- Branches, services, prices, staff, rosters, cancellation notice, fees, reminder timing, bot answers.

### Client pages (no login, private link)

**14. Short form, about 8 questions:** where it hurts (body picture), how long, pain 0 to 10, what makes it worse, past surgery or conditions, warning signs, goal, consent.

**15. My plan:** sessions left, next visit, exercises, pain line, and a share card in STAIRS colours.

### WhatsApp

**16. New person**
1. They write anything, at any hour. The bot answers the question and asks the 4 qualifying questions.
2. "Book a visit" opens the form: branch → service → day and time → name → confirm.
3. Confirmation with a map pin, and the short form link.

**17. Existing client**
- "Hi Arjun. You have 4 physio sessions left, valid until 14 March." Buttons: Book, Change or cancel, Talk to us.
- Inside 24 hours, the fee shows **before** they confirm, with other times offered.

**18. Messages we send:** confirmation, day-before reminder, 2 sessions left, package expiring, missed you, and the owner's 8pm summary.

---

## 5. How the rules work

**Credits.** Every change is a new line and nothing is overwritten, so any balance can be explained.

| Event | Credit | Fee |
|---|---|---|
| Book | 1 held | |
| Session finished | 1 used | |
| Cancelled with enough notice | Released | |
| Cancelled late | Released (setting) | ₹600, or ₹1,200 for Somya Rout |
| No-show | Used (setting) | Setting |
| Waived by a manager | Released | None; reason and name recorded |

Their policy says "24 hours in advance (before 6pm)" and "depending on the package". Both are unclear, so they are settings. Ask STAIRS.

**The bot.** AI picks what the person means from a fixed list and the answers come from Settings. Code decides slots, prices, balances and fees. Names and phone numbers are not added to what the AI receives. Emergency words are checked before the AI.

**Forecast.** `staff needed = hours needed ÷ (hours per person × target fullness)`. Suggestions go in this order: move staff between branches, then run ads where it is empty, then hire.

---

## 6. Main tables

`branch`, `staff`, `staff_branch`, `roster`, `leave`, `service`, `price` · `client`, `lead`, `conversation`, `message` · `appointment`, `slot_hold` · `package_type`, `package_type_item`, `client_package`, `credit_entry`, `payment`, `fee` · `intake`, `session_note`, `exercise`, `client_exercise` · `campaign`, `ad_day` · `setting`, `audit_event`

`client` and `lead` hold both the phone number and Meta's user ID, because Meta is introducing users without a visible number. `lead` keeps the ad ID and click ID, so real ads can connect later without changing the design.

---

## 7. Sample data

- Their real 5 branches, services and public prices. **All people are invented, staff included**, and no real staff member gets made-up performance figures. Somya Rout appears only in the ₹1,200 fee rule.
- **Simplified 19 December 2026, at the owner's request, so it is easy to explain:** a small core team of 15 (Koramangala 3 physios, 1 coach and 1 massage therapist; Indiranagar 2 and 1; Ulsoor 2 and 1; New BEL Road 2; Whitefield 2), where their site lists about 43.
- 60 days of history: about 580 clients, about 60 visits on a normal day across the five branches, and about half as many lost enquiries per client won as a real ad brings. Leads and Marketing offer 14 or 7, 30 and 60 days.
- The story must come out of the data, not be typed on screen: Koramangala about 89% full, Whitefield about 58%, one ad clearly good, one clearly poor.
- One command resets everything and sets the demo date, so "today" is busy whenever the meeting is.

---

## 8. Build order

| Step | What | Done when |
|---|---|---|
| 1 | Project, look, sign-in, roles, menu | Each role sees only its menu on phone and desktop. ₹ displays correctly in every font |
| 2 | Branches, staff, services, rosters, sample data | One command fills and resets everything |
| 3 | Calendar and booking | Two people cannot take the same slot, tested at the same moment |
| 4 | Packages: builder, selling, wallet, rules | Fit2Run 3 months totals ₹45,000 and creates 5 balances; every row in the credit table is tested |
| 5 | WhatsApp: book, change, cancel, bot | A real phone books at night and the calendar updates by itself |
| 6 | Check-in, short form, session note, My plan | Form to finished session works on a phone |
| 7 | Leads, marketing, team and capacity | Every figure matches a direct count from the database |
| 8 | Home, evening summary, full rehearsal | The 7 scenes run twice without a fault, with a backup video recorded |

If time runs short, cut in this order: share card, My plan, Settings screens, ads table details. **Never cut** packages, live WhatsApp or the owner's Home.

---

## 9. Two things to get right on demo day

**A separate WhatsApp number.** Clinic Mx already uses a test number. If both systems listen to it, both will answer. STAIRS needs its own Meta app and test number, under the **verified** Branmart business, because Meta refused to send booking forms from an unverified one.

**Two phones.**
- **Owner's phone:** a new lead, booking live. Their number must be on the test list first (5 numbers at most).
- **Your phone:** set up as Arjun, an existing client with a visit in 3 hours, to show the fee rule.

The ad click is simulated with a QR code that opens WhatsApp. Say so. The real ad connects once we have their ad account.

---

## 10. What I need from you

1. **Approval of this plan**, or your changes.
2. Your OK to create the hosted Supabase project and the Vercel project, when the demo is ready to go online.
3. **The Meta app and test number** (step 5). You sign in; I give you the steps.
4. **The demo date**, and the owner's WhatsApp number shortly before it.

Steps 1 to 4 can start on this computer without items 2 to 4.

## 11. Not in the demo

AI diagnosis, workout logging, inventory, payroll, video calls, Strava or Garmin, corporate accounts, class attendance, KiviHealth import, real payments, a live ad account. Good answers if asked: "That comes next."

## 12. Hosting test on AWS Amplify (for the record)

We are **not** using Amplify. The demo runs on Vercel + Supabase. This test is kept because its findings are still true if STAIRS ever asks about AWS.

Run on 18 December 2026 on the new Amplify, in Sydney, then deleted.

| Check | Result |
|---|---|
| Next.js 16.5.3 builds and goes live | Pass, about 40 seconds |
| Answers a webhook at once, then works in the background | **Pass**, twice, and 30 of 30 when sent together |
| Streams a reply piece by piece | Pass |
| Stored secret reaches the app | Pass |
| A 45-second request | **Fails at 25 seconds**, although AWS's docs say 60 |

**Rule for the build:** no request may take longer than about 20 seconds. Longer work is split into small jobs.

### Why we did not choose it

- Amplify's own database is new (30 November 2026): no scheduled jobs, it sleeps after 5 idle minutes, and our double-booking protection was not proven on it.
- Clinic Mx already runs on Vercel + Supabase, so the reused code works unchanged.
- Measured from this PC: **21 ms to Mumbai, 246 ms to Sydney** for each trip. Both Vercel and Supabase offer Mumbai.
