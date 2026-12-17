# KiviHealth: Deep Analysis (the software STAIRS uses today)

Researched 18 Dec 2026 from KiviHealth's own site (home, /doctors, pricing, about, FAQ, case studies, full Terms), the App Store and Play Store listings and reviews, press coverage of the acquisitions, and review/comparison sites.
**Limit:** I did not log in to KiviHealth or see STAIRS' actual account. Anything about how STAIRS uses it is inferred and marked **(inferred)**.

Companion file: [stairs-business-analysis.md](stairs-business-analysis.md)

---

## 1. TL;DR

- **KiviHealth is a generic doctor's clinic system**, built around the **prescription pad, OPD queue, billing and SMS**. It serves GPs, dentists, dermatologists and small hospitals (OPD/IPD). Physiotherapy is one of "50+ specialities", not its focus.
- **STAIRS is not a doctor's clinic.** It is physio **plus** strength and conditioning gym **plus** running club **plus** packaged programs across 5 branches. KiviHealth covers maybe **30–40%** of what STAIRS runs: records, appointments, invoices, reminders. The rest is done **by hand or outside it**: WhatsApp, phone, and a separately built Fit2Run signup and payment flow on their website.
- **It is cheap and "good enough" for basic admin** (₹12,000 + GST a year), backed by Reliance, with offline mode and mobile apps. The problems are **fit, flexibility and the experience**, not the basics.
- **Our opening:** a **physio-and-performance operating system** built around how STAIRS actually earns money: session packages, programs, cancellation rules, multi-branch staff, exercise plans, progress tracking, group classes and runners. All in a STAIRS-branded client experience.

---

## 2. Who KiviHealth is

| | |
|---|---|
| **Brand now** | "Jio KiviHealth, A Reliance Company", co-branded with "JioDoc" on the /doctors page |
| **Legal owner** | **Vitalic Health Ltd** (Netmeds' parent), registered at Lloyds Road, Royapettah, Chennai. iOS app is published by *Kivi Technologies Pvt Ltd*, Android by *Vitalic Health Ltd*. |
| **Origin** | Ahmedabad startup; its About page says it was backed by both the ISB and IIMA incubators. Earlier owned by Claris Lifesciences. |
| **2019** | **Netmeds acquired KiviHealth** (March 2019), with a ~$10M (₹70 cr) commitment to grow it. At the time: ~3,100 hospitals/clinics and ~2M patient records. |
| **2020** | **Reliance Retail acquired Netmeds/Vitalic** (₹620 cr). KiviHealth came with it into the Reliance/Jio health group (Netmeds, JioMart, MyJio, Jio HealthHub). |
| **Claims today** | 20,000+ doctors; 50+ specialities; "10 million+ patients looking for doctors online" |
| **Home market** | Its doctor directory and sitemap (~4,300 pages) are heavily **Gujarat and Rajasthan** (Ahmedabad, Surat, Rajkot, Vadodara, Jaipur…). Bangalore is barely present. |
| **Upkeep signals** | Marketing site copyright still says **2023**; page title has a typo ("KiviHealh"); public "physiotherapist" sample profile is full of **test data** (phone "1234567890", garbled branch names). Apps **are** still updated (Play: 16 Dec 2026; iOS v5.9.8, Nov 2026). **The product is maintained; marketing and positioning are neglected.** |

**What this means:** KiviHealth is a **side business inside a pharmacy and retail giant**. Its strategic value to Reliance is **prescriptions flowing to Netmeds/JioMart** and **patient records flowing into Jio HealthHub**. It is not a goal to be the best physio software.

---

## 3. What KiviHealth offers (full feature map)

From the marketing site, the Terms (which list the product modules), the pricing page, case studies and app listings.

### 3.1 Clinic operations
| Feature | Details | Source |
|---|---|---|
| Appointment calendar | Day/week/month calendar, colour-coded, "Today's schedule"; per doctor | Site screenshots, case study |
| Multi-doctor / multi-clinic | "Clinic login" for receptionist across doctors; doctor can see several clinics in the app | Orthodontist case study, app listing |
| OPD flow / queue | "Queueless practice", OPD patient-flow management | Site, Terms |
| IPD (in-patient) | Discharge summaries, rooms, IPD notes, IPD billing | Third-party listings, 2025 App Store review |
| Online booking | Public doctor profile page: choose clinic → In-clinic/Online → gender → date strip → **OTP** verify | Live profile page |
| Marketplace listing | Profile listed on **NetMeds, MyJio, JioMart**, Google/JustDial reviews | Site, Terms |
| Telemedicine | Chat, audio and video consults; patient consent screen in patient app | Site, Terms §12 |
| Offline mode | Works without internet, syncs to cloud | Pricing page, apps |

### 3.2 Clinical records
| Feature | Details |
|---|---|
| EHR / medical history | Template-driven: complaints, history and examination, diagnosis, tests, **medicines**, advice |
| Digital prescription | One-click Rx, custom prescription pad, sent as **PDF via WhatsApp/SMS/email** |
| Treatment plans | List of procedures with **estimated costs**, pre/post instructions, next-visit scheduling |
| Speciality charts | Graphs of patient health and exam values |
| Device integration | "Get real-time data from your medical device" (vague) |
| Patient timeline | Reports and prescriptions on patient's timeline; also stored on **Jio HealthHub** |
| Radiology report templates | For labs (case study) |

### 3.3 Money
| Feature | Details |
|---|---|
| Billing / invoices / receipts | With or without GST; print or email; **pending / received / due** per patient |
| "3C Register" | Form 3CD-style yearly accounts data ("manage bills without an accountant") |
| Online payments | "KiviPay", payment links via a 256-bit-secured gateway |
| MIS / daily reports | Practice growth reports |
| Inventory + vendor management | Stock, low-stock alerts, vendors |

### 3.4 Patient engagement
| Feature | Details |
|---|---|
| WhatsApp automation | Message to doctor **and** patient on booking and payment confirmation; Rx delivery |
| SMS/email campaigns | Tag patients (e.g. "Dermatitis") → send a targeted campaign; birthday and festival greetings |
| Voice reminder calls | Automated calls; regional language option |
| Follow-up reminders | Recall reminders |
| Reviews and ratings | Ask patients for reviews; shown on JustDial, Google and their app |
| "Camp software" | For medical camps |

### 3.5 Platform and support
- Web app + **KiviDoc** doctor app (Android/iOS) + patient app
- Hosted on **AWS**; "256-bit encryption"
- Dedicated account manager; support **Mon–Sat, 10am–7pm**, by tickets, excluding public holidays
- Training is a strength (reviews name trainers)

---

## 4. Pricing and contract terms

### 4.1 Price (public)
| Plan | Price |
|---|---|
| Trial | Free, 7 days |
| Standard, 1 year | **₹12,000 + GST** |
| 2 years | ₹17,000 + GST |
| 3 years | ₹25,000 + GST |
| 5 years | ₹38,000 + GST |
| 7 years | ₹60,000 + GST |
| 10 years | ₹75,000 + GST |
| Add-on SMS | **₹0.25 per SMS** |

Included: Patient CRM, EHR, medical history, financial management, SMS and email, inventory, vendor management, camp software, mobile apps, offline mode.

**Important for STAIRS:** the Terms say the licence covers **"management of one hospital… may not be used… for any other hospital or clinic"**. With 5 branches, STAIRS is likely on **several licences or a custom enterprise deal** (inferred). A rough guess is ₹60k–₹1.5L a year plus SMS/WhatsApp costs. **Ask them.**

### 4.2 Contract clauses that matter (from KiviHealth Terms)
| Clause | What it says | Why it matters |
|---|---|---|
| **Term and auto-renew** | 1 year, **auto-renews**; to exit, give **60 days' notice before** the renewal date | Find STAIRS' renewal date. The switch window is 60+ days before it. |
| **Data on exit** | On termination (except for non-payment), Vitalic **hands over the complete database in electronic format** | **Migration is contractually possible.** Good for us. |
| **Backups** | The **doctor must keep their own backup**; Vitalic only restores from the doctor's last backup | Risk transferred to the clinic |
| **Customisation** | Vitalic has **"no obligation to honour customization requests"** | STAIRS can't get packages, Fit2Run or cancellation rules built for them |
| **Data sharing with affiliates** | Prescriptions may be stored on **Jio HealthHub**; Vitalic "may share… the customer's EHR and… physical, physiological and mental health" data **with affiliates**. The doctor warrants patient consent for Vitalic to **map records to the patient's accounts on affiliate sites** | A real privacy and trust point for a premium clinic serving film people, politicians and executives |
| **Liability** | Software "as is"; no liability for data loss, outages, payment disputes | Standard but one-sided |
| **Vendor exit** | Vitalic can drop the product with **90 days' notice** | Platform risk |
| **Refunds** | Only within **48 hours** of purchase | Locked in once paid |
| **Disputes** | ICC arbitration, Mumbai | Costly for a small business |

---

## 5. What KiviHealth probably does for STAIRS today (inferred)

| Likely use | Confidence |
|---|---|
| Patient (client) register and medical history | High |
| Appointment calendar per physio/coach, per branch | High |
| Invoices / receipts (GST), dues tracking | High |
| WhatsApp/SMS booking confirmations and reminders | Medium-high |
| Treatment plan with costs, as a stand-in for "packages" | Medium |
| Basic MIS / revenue reports | Medium |
| Online payment links | Low-medium |
| Telemedicine (for online S&C?) | Low; online coaching is more likely run on Zoom/Meet |
| Inventory | Low (some retail/supplements possible) |

**Evidence that KiviHealth *doesn't* cover key flows:**
1. **Fit2Run signup and payment was custom-built on the STAIRS website** (`/fit2run/register`, a 2-step form → payment). If KiviHealth could sell programs, they'd have used it.
2. **Online S&C packages** are also sold through their own site ("Buy Now").
3. Their **cancellation policy** asks clients to **call or WhatsApp** a number between 8am and 5pm. There's no self-serve reschedule.
4. **8 admin staff for 5 branches.** Much of the work is done by people, not software.
5. The website's "Book a session" goes to **phone/contact form**, not a KiviHealth booking page.

---

## 6. Fit-gap analysis: STAIRS' needs vs KiviHealth

✅ = covered · 🟡 = partial / workaround · ❌ = not available (as far as public evidence shows)

| # | What STAIRS needs (from their business) | KiviHealth | Our opportunity |
|---|---|---|---|
| 1 | **Prepaid session packages**: 12/36/72 sessions, validity windows, renew when used up | 🟡 "Treatment plan" with costs + dues; no evidence of session counts or expiry | **Package wallet**: sessions used/left, expiry countdown, auto-renewal nudge, upgrade offers |
| 2 | **Program bundles** mixing services (Fit2Run all-inclusive = running + physio + massage + nutrition + S&C, 20% off) | ❌ | **Bundle builder** with per-service credits and bundle pricing |
| 3 | **Cancellation and no-show rules**: 24h window, ₹600 / ₹1,200 (founder) fee, late-arrival rule | ❌ | **Policy engine**: auto-charge or debit a session, practitioner-tier fees, waivers with an audit trail |
| 4 | **Self-serve booking/reschedule** by **service** (physio, massage, S&C) and branch | 🟡 Per-doctor profile booking with OTP, on KiviHealth/Jio pages, not STAIRS-branded | Branded booking on stairsphysiotherapy.in + WhatsApp booking bot; book by service, branch or preferred therapist |
| 5 | **5 branches**, staff floating between them | 🟡 One-clinic licence; multi-clinic shown only for doctors visiting clinics | **True multi-branch**: one client record, branch-wise calendars, staff rosters across branches, consolidated and per-branch P&L |
| 6 | **Physio assessment documentation**: pain scores, ROM, strength tests, special tests, body chart, outcome scores | 🟡 Generic EHR templates built around **medicines** and diagnoses | **Physio-native assessment**: body map, VAS/NPRS, ROM, MMT, outcome scores (ODI, LEFS, KOOS, NDI), re-assessment comparisons |
| 7 | **Exercise prescription / home exercise program (HEP)** | ❌ The "prescription" is a **medicine** Rx | **Exercise library with videos**, sets/reps/load, sent to client app or WhatsApp, adherence tracking |
| 8 | **S&C coaching**: programs, progressive loading, workout logs | ❌ | **Training blocks**: coach builds the program, client logs sets/weights, PR tracking |
| 9 | **Group classes**: online group S&C, Fit2Run runs at Kanteerava (Tue/Thu/Sat 6:30am), Hyrox simulations | ❌ | **Class scheduling**: capacity, waitlist, QR/attendance check-in, credits per class |
| 10 | **Runner data**: PBs, last long run, races planned, weekly mileage | ❌ | Runner profile; **Strava/Garmin import**; race calendar; injury-risk flags (load spikes) |
| 11 | **Intake + consent** (mandatory in their T&C) | 🟡 Medical history yes; e-consent only for teleconsult | **Digital intake + e-sign consent** before first visit; injury/health red-flag triage |
| 12 | **Lead management**: website forms, Instagram DMs, WhatsApp, corporate leads, free consultations | ❌ (patient CRM ≠ sales pipeline) | **Lead pipeline**: source → free consult → assessment → package sold; conversion by branch and source |
| 13 | **Corporate wellness** (WeWork, IBUS, RK World) | ❌ | **Corporate accounts**: employee eligibility, company-billed sessions, monthly utilisation report to HR |
| 14 | **Staff performance and incentives** (39 clinicians) | 🟡 MIS reports | **Utilisation, retention per therapist, revenue per hour, commission calculation** |
| 15 | **Client retention**: "clients are family", long-term programs | 🟡 SMS campaigns by tag, birthday greetings | **Smart retention**: "package ending", "hasn't booked in 14 days", re-assessment due, NPS → Google review |
| 16 | **Branded client app/portal** | 🟡 Generic KiviHealth/Jio patient app; data goes to Jio HealthHub | **STAIRS-branded portal/app**: sessions left, upcoming bookings, exercises, progress charts, invoices, pay/renew |
| 17 | **Payments**: 100% advance, online purchase of packages | 🟡 Payment links | UPI/cards/auto-pay; buy and renew packages in the app; GST invoice auto-generated |
| 18 | **Learning Academy**: internships, workshops, talks | ❌ | Event/workshop registration, ticketing, intern tracking |
| 19 | **Nutrition plans** (3 or 6 months, weekly follow-ups) | ❌ | Nutritionist module: plans, weekly check-ins, linked to the client record |
| 20 | **Privacy expectations** of a high-profile clientele | ⚠️ EHR may be shared with Reliance affiliates | **"Your data stays yours"**: no third-party sharing, DPDP-ready consent, role-based access, audit logs |
| 21 | **Hours**: runs from 6:30am, sessions till 6pm+ | 🟡 Vendor support 10am–7pm only | Self-serve flows that don't depend on vendor support |
| 22 | **Scale**: 10,000+ clients | ⚠️ Play reviews: bugs and slow search at ~12,000 patients, sync failures | Fast search (name, phone, any number), modern stack |

---

## 7. Where KiviHealth is weak (evidence-based)

### 7.1 Product fit
- **Built around doctors and medicines.** Its main objects are *doctor*, *prescription*, *OPD/IPD*, *drug list*. A physio-and-performance business runs on *client, package, session, program, coach, class, exercise*.
- **One-size-fits-all specialities.** The /doctors speciality picker shows GP, paediatrics, gynaecology, ENT, ortho, dermatology, dental and eye. **Physiotherapy isn't even a headline speciality**, and the speciality pages are a lead form with no content.
- **No customisation promise** (Terms). STAIRS' unique flows (Fit2Run, bundles, cancellation fees) won't be built for them.

### 7.2 Reliability and support (store reviews)
- **iOS: 3.2★ (57 ratings).** **Android: 4.3★ (~464 reviews), 10K+ downloads.** The most-helpful Android reviews are negative:
  - "Calls fail, updates fail, syncing data fails… not able to send prescription."
  - "Transferred 12,000 patients… found many bugs… can't search patient name even with secondary number… they increased the yearly plan."
  - "Issue not solved for 3 weeks… no one picks up the call."
- Positives: **training sessions** and some individual support staff get praise; one 2025 hospital user calls it "complete" for OPD/IPD/billing.

### 7.3 Trust and data
- EHR data can be **shared with Reliance affiliates** and mapped to patients' Jio accounts.
- A 2025 App Store review reports KiviHealth **published a clinic's profile without consent**, with wrong hours and the doctor's personal phone number.
- Messy test profiles on the live public site.

### 7.4 Experience
- Dated UI (screenshot style circa 2016–2020); the marketing site is frozen at 2023.
- Booking pages and patient app are **Jio/KiviHealth-branded, not STAIRS-branded**, which clashes with STAIRS' strong black-and-red athletic brand.
- The marketplace promise (NetMeds/JioMart visibility) **doesn't fit** a premium Bengaluru physio brand that grows by word of mouth, runners and corporates.

---

## 8. Where KiviHealth is strong (be fair in the pitch)

| Strength | Implication for us |
|---|---|
| **Very cheap** (₹12k/yr per clinic; multi-year discounts) | We must sell **ROI** (admin hours saved, no-show fees collected, renewals, retention), not compete on price |
| **Mature basics**: GST invoices, dues, Form 3C data, inventory | We must match these on day one (GST invoices, dues, daily cash report) |
| **Offline mode** | Bengaluru internet is fine, but offline tolerance on the front desk is a plus |
| **WhatsApp + SMS + voice reminders** already working | Our WhatsApp must be at least as good: confirmations, reminders, Rx/plan PDFs |
| **Training and account manager** | We need a clear onboarding and training plan |
| **Reliance backing**: it won't disappear overnight | Counter with ownership, responsiveness and fit |
| **Contract gives a full data export on exit** | Makes migration realistic |

---

## 9. Competitive landscape (for positioning)

| Option | Type | Notes |
|---|---|---|
| **KiviHealth** | Generic Indian clinic EMR | Current incumbent; doctor-centric |
| **Practo Ray / Clinicia / MocDoc / Drlogy** | Generic Indian clinic EMRs | Similar category to KiviHealth |
| **Physitrack** | Global physio EMR + exercise app | 18,000+ exercise library; Physitrack's own India pricing: ~₹899/mo solo, ₹1,999 (2–5 clinicians), ₹3,599 (6–10). **No gym, classes or packages depth** |
| **SmartPT, PhysioSoftware, PhysioCare PMS, Physiqcian** | Indian physio-specific tools | Physio EMR, HEP, packages; smaller players; vendor-biased reviews |
| **Cliniko / Jane** | Global allied-health practice management | Strong booking/notes; not India-tuned (GST, WhatsApp, UPI) |
| **Mindbody / Zenoti / gym CRMs** | Fitness/wellness | Classes, memberships, payments; **no clinical records** |

**The gap no one fills well:** **clinical physio + performance coaching + gym/classes + programs + India payments/WhatsApp, multi-branch, client-branded.** That is exactly STAIRS' business model.

---

## 10. What we can deliver beyond KiviHealth (opportunity list)

Grouped by the value to STAIRS. Prioritise in the demo by **money first, time second, experience third**.

### A. Make or save money
1. **Package and bundle engine** (credits, validity, renewals, upgrades)
2. **Cancellation/no-show policy automation** (collects fees they now chase by hand)
3. **Online buy/renew** for every service, not just Fit2Run
4. **Lead → consultation → package conversion pipeline** with source tracking (Instagram, website, referrals, corporate)
5. **Retention autopilot** ("2 sessions left", "package expiring", "missed 2 weeks", re-assessment due)
6. **Corporate wellness accounts** (B2B revenue they already earn from WeWork/IBUS-type partners)

### B. Save admin time (8 admins, 5 branches)
7. **Self-serve booking and rescheduling** on web and WhatsApp, by service, branch or therapist
8. **Multi-branch roster** and room/equipment capacity
9. **Digital intake and e-consent** before the first visit
10. **Auto GST invoices** and a daily branch cash/UPI reconciliation

### C. Better care and results (their brand promise: "data-driven methods")
11. **Physio assessment templates** + outcome scores + before/after reports
12. **Exercise prescription with video library** to the client's phone, with adherence tracking
13. **S&C program builder** + workout logging + PRs
14. **Runner module** (Fit2Run): PBs, plan, attendance at Kanteerava, Strava/Garmin import, race calendar
15. **Nutrition check-ins** linked to the same client record
16. **Progress dashboard** the client can see (motivating, and shareable on Instagram)

### D. Brand, trust and management
17. **STAIRS-branded client app/portal** (black + red, Bebas Neue)
18. **Owner dashboard**: revenue by branch/service/therapist, utilisation, package liabilities (unused prepaid sessions), renewals due, churn
19. **Privacy positioning**: data owned by STAIRS, no affiliate sharing, consent logs, role-based access, DPDP-ready (the DPDP Act 2023 and its 2025 Rules are being phased in. Confirm exact obligations and dates before making claims)
20. **Reviews engine**: post-session NPS → happy clients nudged to Google review (their review footprint is thin)

---

## 11. Switching and migration notes

- **Get the renewal date** of their KiviHealth contract. Notice is due **60 days before** it.
- The contract requires Vitalic to **hand over the complete database** on termination. Request an export early (patients, appointments, invoices, treatment plans, notes).
- Plan a **parallel run** (2–4 weeks) at one branch first, then roll out branch by branch.
- Keep **past invoices/receipts read-only** for tax records.
- Data-protection consent: re-collect client consent in the new system (good DPDP hygiene).

---

## 12. Questions to ask STAIRS in discovery

1. How many KiviHealth licences/branches do you pay for, what is the total yearly cost, and when does it renew?
2. Which KiviHealth features do you **actually** use daily? Which have you given up on?
3. How do you track **sessions left and package expiry** today? (Excel? KiviHealth treatment plan? Memory?)
4. How are **no-show/cancellation fees** collected now, and what % is actually recovered?
5. Where do **bookings** come from: phone, WhatsApp, walk-in, Instagram? Roughly how many a day per branch?
6. How do physios record **assessments and exercise programs** today? Paper, KiviHealth notes, WhatsApp videos?
7. How are **Fit2Run** and **online S&C** members managed after they pay on the website?
8. How do you calculate **therapist/coach incentives**?
9. What reports do the founders look at weekly? What do they wish they could see?
10. Any concerns about **client data** (high-profile clients) or the Reliance data-sharing clause?
11. What is the most annoying thing the front desk does every day?

---

## Sources

**KiviHealth (primary)**
- https://kivihealth.com/doctors (product homepage)
- https://kivihealth.com/pricing
- https://kivihealth.com/aboutus
- https://kivihealth.com/casestudy
- https://kivihealth.com/terms (full subscription agreement)
- https://kivihealth.com/faq
- https://kivihealth.com/physiotherapist-kivihealth (public sample physio profile / booking widget)
- https://kivihealth.com/sitemap.xml (directory footprint)

**App stores**
- https://apps.apple.com/in/app/kividoc-kivihealth-doctors/id1426232415 (3.2★, 57 ratings)
- https://play.google.com/store/apps/details?id=com.kivi.kividoctors (4.3★, ~464 reviews, 10K+)

**Ownership history**
- https://inc42.com/buzz/e-pharma-startup-netmeds-acquires-clinic-management-platform-kivihealth
- https://entrackr.com/2019/03/netmeds-acquire-kivihealth/
- https://yourstory.com/2019/03/netmeds-acquires-kivihealth-3rus7p0jpy
- https://business.medicaldialogues.in/netmeds-acquires-health-tech-startup-kivihealth-with-rs-70-crore-investment-commitment
- https://inc42.com/buzz/reliance-takes-on-amazon-pharmacy-with-83-mn-netmeds-acquisition

**Reviews / listings / market**
- https://www.techjockey.com/detail/kivihealth (4.1★ from 5 ratings)
- https://www.softwaresuggest.com/kivihealth (0 reviews)
- https://technologycounter.com/products/kivihealth (IPD features)
- https://www.cloudspress.com/?p=572216
- https://www.saascounter.com/products/kivihealth
- https://www.physitrack.com/insights/best-physiotherapy-clinic-management-software-india (vendor-written; competitor pricing)
- https://abdm.gov.in/home/partners (ABDM partner list. I couldn't confirm KiviHealth's ABDM status)
