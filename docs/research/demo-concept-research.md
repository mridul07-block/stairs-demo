# STAIRS demo: what to build and why

Researched 18 December 2026. Builds on [stairs-business-analysis.md](stairs-business-analysis.md) and [kivihealth-analysis.md](kivihealth-analysis.md).

Facts carry a source. Anything marked **(assumption)** or **(sample)** is ours and must be checked with STAIRS or replaced by their real numbers.

---

## 1. The recommendation

Do not pitch "clinic software with more features". Pitch one loop that KiviHealth cannot show, because its public material has no sign of ads, packages or staffing:

> **An ad brings a chat. The chat becomes a booking. The booking becomes a package. The package fills the team's hours. Empty hours tell us where to run the next ad.**

Your three ideas are the parts of that loop. Joined together they are much stronger than as separate tabs.

| Your idea | Verdict | Main change |
|---|---|---|
| WhatsApp booking for leads and clients | **Build, live in the demo** | Existing clients matter as much as leads: they reschedule and check sessions left |
| Resource manager | **Build** | Make it about capacity and care quality. No layoff predictions and no single "best employee" score |
| Performance marketing tab | **Build** | Follow each rupee to a paid package, not just to a lead |
| 24/7 WhatsApp bot | **Build, with limits** | It answers, qualifies and books. It never gives medical advice |
| Plans and packages | **Build first. This is the core** | One wallet holding several services, with their real rules inside it |
| Roles | **Build** | Six roles; the marketing role sees no health data |
| Short check-in from Clinimax | **Build a short version** | About 8 questions, not the full Clinimax journey |

---

## 2. Settle this first: Clinimax belongs to a competitor's project

`D:\Developments\Climic MX` was built for **Movementology Clinics**, with centres in HSR Layout, **Koramangala and Whitefield**. STAIRS has branches in Koramangala and Whitefield. They compete for the same patients.

- The project's own requirements list **ownership of the knowledge base as undecided** (open decision 24, "Contract"). The docs I searched do not settle who owns the code.
- **Decided 18 December 2026:** you confirmed the code can be reused. The content limits below still apply.
- **Never reuse, whatever the contract says:** the 354-row clinical knowledge base, the MovementOS flow, their SOPs, consent texts, prices, branding or data. Do not show Clinic Mx in the STAIRS meeting.
- **Safe either way:** the general know-how, such as how to run a WhatsApp booking form.
- Keep STAIRS in its own repository, database and WhatsApp account.

### What Clinic Mx already proves we can do

| Already working there | Use for STAIRS |
|---|---|
| WhatsApp booking and reschedule forms with live slots | Same pattern, plus branch, service and package balance |
| Typed-message assistant, emergency words, instant replies | Same pattern, plus lead qualification |
| QR and tablet check-in, health form, consent | Cut down to about 8 questions |
| Rosters, leave, booked-hours figure per centre | Starting point for the capacity screen |
| Packages of one type with a fixed session count | Needs redesign: STAIRS mixes services in one package |
| Demo-data script | Same approach, with STAIRS-style sample data |

**Not there, so new work:** leads, ads, multi-service packages, group classes, staffing forecast, online payment.

---

## 3. The problems worth solving

| # | Problem | Evidence |
|---|---|---|
| 1 | **Nobody answers outside office hours** | Bookings and cancellations are taken 8am to 5pm, Monday to Saturday, by phone then WhatsApp |
| 2 | **Package rules depend on people remembering** | 100% advance, session counts, expiry, 24-hour notice, ₹600 or ₹1,200 fee are all written as policy, with no self-service |
| 3 | **Bundles are hard to run by hand** | Fit2Run all-inclusive mixes five services, each with its own count |
| 4 | **Owners cannot see across 5 branches** | 39 clinical staff; the published teams run from 16 people at Koramangala to 4 at Whitefield |
| 5 | **Ad money cannot be traced to revenue** | (assumption) Confirm what they spend and see today |
| 6 | **Clients quietly stop coming** | (assumption) Very common with prepaid packages. Ask for their number |

### Pricing problems on their own website

These are public and strong openers, if raised politely:

- **The 6-month all-inclusive plan costs more than buying 3 months twice.** ₹91,600 against 2 × ₹45,000 = ₹90,000. The cause is nutrition: ₹38,000 for 6 months against 2 × ₹18,000.
- **No reward for committing longer.** The running plan is ₹1,400 a month at 3, 6 and 12 months. Online training costs the same for 72 sessions as for two packs of 36.
- **The Hybrid package lines do not add up.** The final prices shown total ₹37,000; the page says ₹36,800. The likely cause is a running plan line showing ₹1,600 instead of ₹1,400.

A package builder that checks totals and compares plans would catch all three.

---

## 4. Module by module

### 4.1 WhatsApp booking

**How it works:** a WhatsApp Flow (a form inside the chat) asks our server for live slots. Meta publishes a sample for exactly this.

**New person:** branch → service → day → time → name → confirm.
**Existing client:** recognised by number → "You have 7 physio sessions left, valid until 14 March" → day → time → confirm.

Worth including:
- Rescheduling inside the chat. Inside 24 hours it shows the fee **before** they confirm.
- A waitlist: when someone cancels, the next person is offered the slot.
- A hold on the slot while they choose, so two people cannot book it.
- "Talk to a person" always visible. Meta's policy requires a clear route to a human.

**Number:** use **one new central number** for the bot, the ads and the website. Leave the branch numbers with staff. Meta does allow an existing WhatsApp Business app number to run on both, but only through an approved partner, and broadcast lists stop working. I could not confirm availability in India.

### 4.2 The 24/7 assistant

| It does | It never does |
|---|---|
| Answers on branches, timings, services, prices | Diagnose, or suggest treatment or exercises |
| Asks 4 qualifying questions | Ask for detailed medical history in chat |
| Books, reschedules, shows package balance | Promise results or invent a discount |
| Hands over to staff with a summary | Keep going when someone describes an emergency |

**Qualifying questions:** what do you need help with, how long has it been going on, which branch, how soon do you want to come.

**Design rule:** AI understands the message. Fixed code decides slots, prices, fees and balances.

**Follow-up for people who do not book:** two or three polite messages, then stop. They need to have opted in.

**Is it allowed?** Meta bans companies whose main product is a general AI assistant. A clinic's own booking bot is not that. Meta's terms do not say so in those exact words, and they keep the final say. Chat data also may not be used to train general AI models, so the AI supplier must offer no training and no retention.

### 4.3 What WhatsApp costs now

The rules changed on **1 October 2026**. Older guides, including assumptions in our Clinic Mx docs, are out of date.

| Item | Rule |
|---|---|
| Replies within 24 hours | First 1,000 a month per number are free, then charged |
| Confirmations and reminders | Charged, even inside the 24-hour window |
| Chats from a click-to-WhatsApp ad | Free for **up to 7 days** once we reply within the window |
| India rates | About ₹0.115 for a reply or reminder and ₹0.86 for marketing, plus GST (third-party figures; check Meta's rate card) |

**Example (sample):** 3,000 appointments a month × 3 messages = 9,000 × ₹0.115 = about **₹1,035 a month** plus GST. Cost is not an obstacle.

### 4.4 Marketing tab

**The funnel:** spend → chats → qualified → booked → **showed up** → **paid** → package value.

| Data | Where it comes from |
|---|---|
| Spend, views, clicks by campaign and ad | Meta Marketing API (`ads_read` permission) |
| Which ad started a chat | Meta sends the ad's ID and a click ID with the first message |
| Qualified, booked, showed, paid | Our own system |

The owner sees four plain answers: what we spent, what came back, which ad works, what to do next. For example: "The knee pain ad brought 6 paying clients at ₹1,150 each. The massage ad brought none. Move its budget." (sample)

Points to design for:
- **Trust.** We run the ads and we report on them. Show Meta's spend figure untouched, and count results only from payments in the system.
- **All sources, not only ads:** Google, Instagram, doctor referrals, friends, walk-ins. Otherwise ads take credit for everything.
- **Sending results back to Meta** improves targeting, but Meta's WhatsApp route accepts only events that happen **in the chat**. A package paid at the counter stays in our dashboard.
- **Health limits.** Meta restricts some conversion events for health businesses. I could not confirm how this applies to an Indian clinic. Check Events Manager for their account, and never send a condition or body part to Meta.

### 4.5 Plans and packages (the core)

**Package = a wallet of credits.** Fit2Run all-inclusive for 3 months becomes 6 physio + 6 massage + 6 strength + 3 nutrition + the running plan, each with its own balance.

| Feature | Why |
|---|---|
| Package builder with total and plan comparison | Prevents the pricing problems above |
| Automatic use of a credit when a session is completed | No manual counting |
| Their rules built in: 24 hours, ₹600 / ₹1,200, late arrival, non-transferable | Same rule for everyone; fees stop being an argument at the desk |
| Waiver with a reason and a name | Kindness stays possible, but visible |
| Freeze with limits (injury, travel) | Common practice in gyms. STAIRS must decide its policy |
| Renewal message at 2 sessions left and 14 days before expiry | Easiest revenue they have |
| **Sessions owed** | Money already collected for work not yet done. Few owners know this number |
| UPI payment link, in WhatsApp later | Razorpay and Meta both document this for India |

**Tax needs their accountant.** Gyms moved to 5% GST in September 2025, while physiotherapy from a clinical establishment is generally exempt. STAIRS sells both in one bundle, so each line may need its own tax treatment.

### 4.6 Team and capacity

**Screen 1, branches:** hours available, hours booked, how full, next free slot, sessions missed.

**Screen 2, people:** hours available and booked, clients treated, show-up rate, share who book again, plans completed, pain improvement, notes written on time, client rating.

**Screen 3, forecast.** Simple arithmetic the owner can check:

```
Hours needed  = sessions booked + package sessions likely to be used + expected new clients × sessions each
Hours we have = roster − leave
Staff needed  = hours needed ÷ (hours per person × 80%)
```

Worked example (sample, 36 treatment hours per person per week):

| | Koramangala | Whitefield |
|---|---|---|
| Physios | 11 | 4 |
| Hours we have | 396 | 144 |
| Hours needed | 352 | 84 |
| How full | **89%** | **58%** |
| Physios needed at 80% | 12.2 | 2.9 |
| Result | Short by 1.2 | Spare 1.1 |

**What the software should say:** "Do not hire yet. Move one physio from Whitefield to Koramangala, or run ads for Whitefield." That is a better answer than hire or fire, and this demo moment is memorable.

**Targets:** industry blogs suggest 75 to 85% full. One planning guide suggests hiring after about six weeks above 85%. Treat both as starting settings, not standards.

**Why no layoff feature or single score**
- In a Texas survey of 3,446 physical therapy clinicians, 83.4% said productivity standards influenced their clinical decisions. Pushing volume can harm care.
- One number is unfair: a post-surgery case is slower than a sore back.
- Physios will see this screen. If it looks like surveillance, they will resist the whole system.
- The owner still gets the facts to decide. The software does not recommend dismissing anyone.

### 4.7 Short check-in and assessment

1. WhatsApp link before the visit, or QR at the desk. **About 8 questions:** where it hurts (tap a body picture), how long, pain 0 to 10, what makes it worse, past surgery or conditions, warning signs, goal, consent.
2. A warning sign alerts the physio before the session.
3. Physio fills **one screen**: pain, movement, strength, finding, plan, recommended package.
4. Exercises go to the client on WhatsApp.
5. Every few sessions: pain again, shown as a simple line.

STAIRS already requires consent and medical history, so this replaces paper and adds no new step. Detailed health answers go through the secure form, not the chat. Meta says health information must not go over WhatsApp where local rules forbid it, so get Indian legal advice before launch. India's main data protection duties are due in May 2027.

### 4.8 Roles

| Role | Sees | Does not see |
|---|---|---|
| Owner | Everything | |
| Branch manager | Their branch: calendar, team, packages | Other branches' money |
| Front desk | Today, bookings, payments, packages | Clinical notes, team figures |
| Physio | Own clients, notes, own figures | Other people's figures, revenue |
| Coach (strength, running, nutrition, massage) | Own clients and classes, safety notes | Full clinical notes |
| Marketing (us) | Campaigns, leads, funnel | Any health information |

---

## 5. Ideas I would add

**For the demo**
1. **Ads follow empty hours.** "Whitefield has 31 free physio hours next week. Suggest moving ₹3,000 of budget there." (sample) The strongest idea here, because it needs ads, bookings and rosters in one system.
2. **Money at risk.** The owner's first screen: packages about to expire, clients gone quiet, uncollected fees, unanswered leads. Each has an amount and a one-tap WhatsApp action.
3. **Evening summary on WhatsApp.** Every night at 8: today's sessions, money in, new leads, one thing to fix. The owner never has to log in.
4. **Quiet client alert.** Has credits, has not come for 14 days, nothing booked.
5. **Client progress card.** Pain 8 to 2 in 6 weeks, in STAIRS colours, easy to share. Only with consent.

**After they buy:** Fit2Run and group class attendance, corporate accounts, Google review requests (sent to everyone, not only happy clients), incentive calculation, KiviHealth data import.

**Leave out:** AI diagnosis, workout logging, inventory, payroll, video consultation, Strava or Garmin, a separate mobile app. They add work without helping the sale.

---

## 6. The demo

**One person, one story, about 12 minutes.** Branches, services and prices are real. People and results are sample data and labelled that way.

| # | Scene | What they feel |
|---|---|---|
| 1 | 10:40pm. Ananya, a runner with knee pain, taps an ad. The bot replies, qualifies and books her at Koramangala. **The owner does this on their own phone, live** | "We would have missed her" |
| 2 | The booking appears on the calendar on the big screen | "That was real" |
| 3 | She arrives, scans a QR, answers 8 questions. The physio already has the summary | "No paper" |
| 4 | The physio recommends Fit2Run all-inclusive. She pays, and her wallet fills with 5 services | "We cannot do this today" |
| 5 | She tries to cancel 3 hours before. WhatsApp shows the ₹600 rule and offers another slot | "No more arguments" |
| 6 | Owner's screen: money at risk, ad to paid package, Koramangala full, Whitefield empty, what to do | "I have never seen my business like this" |
| 7 | The evening summary arrives on the owner's phone | The close |

**Real or sample:** WhatsApp booking, calendar, wallet and cancellation rule should really work. Ads figures, team history and forecast run on sample data until their accounts are connected. Say so openly.

**Have ready**
- A recorded video of scene 1, in case the network fails.
- The owner's number added to the Meta test list beforehand. A test number can only message 5 registered numbers.
- A small calculator where they enter their own numbers. Example: 10 uncollected late cancellations per branch per week × 5 branches × 4 weeks × ₹600 = ₹1.2 lakh a month (sample).

---

## 7. Risks

| Risk | What to do |
|---|---|
| Conflict with Movementology | Code reuse confirmed. Keep their clinical content, branding and data out (section 2) |
| WhatsApp billing currency: Meta says eligible Indian accounts must move to INR **by 31 December 2026** or messages stop on 1 January 2027 | Check the WhatsApp accounts you already run, this week |
| Bot gives medical advice | Fixed list of topics, hand over to staff, test with awkward questions |
| Staff see it as surveillance | Show physios their own screen, set targets with them |
| STAIRS is mid-contract with KiviHealth | Auto-renews yearly with 60 days' notice. Offer to run beside it first |
| WhatsApp users without a visible phone number | Meta is moving to a business-specific user ID. Store that as the key |

---

## 8. Ask STAIRS before or during the demo

1. How many enquiries arrive after 5pm, and what happens to them?
2. How many late cancellations a week, and how many pay the fee?
3. How do you know how many sessions a client has left?
4. How many clients stop before finishing a package?
5. What do you spend on ads each month, and who runs them?
6. How many hours a week does a physio treat clients? How long is a session?
7. How do you decide when to hire?
8. How is GST handled on physio, gym and mixed packages?
9. Number of KiviHealth licences, cost and renewal date?

---

## Sources

**Meta (official):** [WhatsApp pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) · [Business messaging policy](https://whatsappbusiness.com/policy/) · [WhatsApp Business Platform terms](https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform) · [AI provider pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers) · [Appointments with WhatsApp Flows](https://developers.facebook.com/blog/post/2024/02/27/appointments-with-whatsapp-flows/) · [App and API on one number](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users) · [Conversions API for messaging](https://developers.facebook.com/docs/marketing-api/conversions-api/business-messaging) · [Insights API](https://developers.facebook.com/docs/marketing-api/insights) · [Payments in India](https://developers.facebook.com/documentation/business-messaging/whatsapp/payments/payments-in/overview)

**WhatsApp India rates (third-party):** [Nicom Technology](https://www.nicomtechnology.com/whatsapp-business-api-pricing-india/)

**Health ad limits (third-party, search summary only):** [Triple Whale](https://www.triplewhale.com/blog/meta-health-and-wellness-brands) · [wetracked.io](https://www.wetracked.io/post/meta-health-and-wellness-restrictions)

**Staffing (search summaries):** [Therapy staffing formula](https://aapc.com/codes/coding-newsletters/my-homecare-week-alert/therapy-calculate-your-therapy-employment-needs-112758-article) · [Physitrack planning guide](https://www.physitrack.com/insights/physical-therapy-business-plan) · [Physiotherapy KPIs](https://financialmodelslab.com/blogs/kpi-metrics/physiotherapy) · [Texas productivity survey poster](https://www.hsutx.edu/wp-content/uploads/2018/02/CSM-Poster-2.pdf)

**Tax and data law (search summaries):** [PIB GST factsheet](https://pib.gov.in/FactsheetDetails.aspx?Id=149285) · [GST on fitness services](https://www.taxaj.com/learn/gst-applicability-tax-rates-on-health-and-fitness-services/) · [DPDP Rules timeline](https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months)

**Package accounting (search summary):** [Prepaid sessions as money owed](https://beancount.io/blog/2026/08/16/personal-training-studio-bookkeeping-prepaid-sessions-deferred-revenue-guide)

**STAIRS prices and team:** [Fit2Run](https://www.stairsphysiotherapy.in/fit2run) · [Online training](https://www.stairsphysiotherapy.in/online-strength-training) · [Cancellation policy](https://www.stairsphysiotherapy.in/cancellation-policy) · [Team](https://www.stairsphysiotherapy.in/trainers)

**Our own project:** `D:\Developments\Climic MX\docs` (requirements, runbooks)
