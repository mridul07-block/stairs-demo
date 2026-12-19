# The demo, scene by scene

One person, one story, about 12 minutes. This is the order to click in and what to say.

It was run end to end on 18 December 2026 on fresh sample data, and every step below worked as
written. The names of sample clients change each time the data is rebuilt, so the script names the
button or label to look for, not the person.

## Before the meeting

Use the online demo, <https://stairs-demo.vercel.app>. It needs nothing running on this PC.

1. **The evening before or the morning of the meeting, rebuild the sample clinic** so "today" is
   the meeting day: `pnpm hosted:reset` (about a minute). Everything clicked in earlier rehearsals is
   wiped.
2. **Sign in as the owner** (`owner@stairs.test`). All six logins share one password, written at the
   top of `.secrets/demo-logins-hosted.md`.
3. Leave the site open for a few minutes before you start. It plays the front desk's part by itself,
   so the day on screen keeps moving.
4. Top bar: pick **Koramangala**. If the room is large, zoom the browser (Ctrl +).
5. Open two browser tabs: **Calendar** in one, **Leads → WhatsApp test phone** in the other.
6. **Backup:** the same demo runs on this PC (`pnpm db:start`, `pnpm demo:reset --target local`,
   `pnpm dev`, then `http://127.0.0.1:3100`, same emails, password in `.secrets/demo-logins.md`).
   Docker Desktop must be running first.

Say this once, early: _"Branches, services and prices are yours, from your website. Every person
and every figure is sample data. It says so in the corner of every screen."_

## Scene 1. A lead at 10:40 pm (about 2 minutes)

_What they should feel: "We would have missed her."_

1. Tab 2, **WhatsApp test phone**. Under **Someone new**, press **Tapped the ad "Knee pain when you
   run?"**.
2. The message is already typed. Press the send button.
3. The assistant answers at once: it greets her by name, thanks her for her interest in the ad, says
   what it can do, and offers **Book a visit**. No questions first.
4. Tap **Book a visit**. **Physiotherapy** is already picked, because that is what the ad was for.
   Type a name (the story uses "Ananya Rao"; the name is required), **Continue**, pick a time,
   **Continue**, **Continue**. The last screen shows the price and the late-change rule before she
   agrees. **Confirm booking**.

The assistant confirms (✅ the visit, 📅 when, 📍 the branch, 💳 the price), sends a map pin, and sends
her the private link to the short health form.

Say: _"Nobody at the desk did anything. No symptom questions in the chat either: health answers
go in a private form, which is what Meta's rules ask for."_

**On real WhatsApp** (optional, and more impressive): the owner, or you, writes "Hi" to the test
number **+1 555 171 0876** from a phone on the allowed list (yours, +91 72476 12314, or the
VelyxLabs WhatsApp, +91 70028 86890). The same welcome and form arrive in WhatsApp. While Meta
still treats the form as a draft, the form's own message shows Meta's line "This is a test
message to try your flow"; the welcome before it is ours. Only 5 phones can be on the list.

## Scene 2. It is on the calendar (30 seconds)

_"That was real."_

1. Tab 1, **Calendar**. Do not reload. Within a few seconds the new visit appears by itself, marked
   **New on WhatsApp**.
2. Click it. The side panel shows the time, the physio and **₹1,500 to collect**.

## Scene 3. She arrives (about 2 minutes)

_"No paper."_

1. In the side panel press **Check in**.
2. Under **Form before the visit** press **Open form on tablet**. A new tab opens with the eight
   questions. Fill it in as her: tap the knee on the body picture, a duration, a pain number, what
   makes it worse, six times **No**, what she wants to get back to, tick the agreement, **Send my
   answers**.
3. Go back to the Calendar tab. The panel now says **Filled in. The physio can read it.** by
   itself.
4. Press **Open …'s page** at the bottom of the panel and scroll to **Care**: her answers and the
   body picture are there for the physio.

Say: _"The front desk sees that the form is in, never what it says. Marketing can never open
health answers at all."_

**Show QR** is the same form for the client's own phone: on the online demo, anyone can scan it
with their phone camera and fill it in there.

## Scene 4. She buys Fit2Run (about 2 minutes)

_"We cannot do this today."_

1. On her page press **Sell a package**.
2. Choose **Fit2Run all-inclusive, 3 months**. The total, **₹45,000**, is added up from what is in
   it. Pick **UPI** and press **Sell for ₹45,000**.
3. **Sessions left** fills with five bars: physiotherapy, sports massage, strength, the running
   plan and the nutrition plan, with one end date.
4. Scroll to **Session history**: every session bought, booked and used is a line, and lines are
   never changed.

Say: _"One payment, five services, one wallet. Any count can be explained line by line."_

## Scene 5. A late change (about 2 minutes)

_"No more arguments."_

1. Tab 2, **WhatsApp test phone**. Under **A client**, press the first one, labelled **Visit today
   at …: changing it now shows the fee**.
2. Type `Hi` and send. The assistant greets them with sessions left and the next visit.
3. Tap **Change or cancel**, then **Change or cancel** again to open the form.
4. Keep **Move it to another time**, **Continue**, pick another time, **Continue**, **Continue**.
5. Stop on the last screen and read it out: **"This visit is less than 24 hours away, so a late
   fee of ₹600 applies."** The client sees the rule before agreeing, and is offered other times.
6. Press **Move my visit**.

Say: _"₹600, the 24 hours, and ₹1,200 for the senior consultant are settings you can change, not
something we have to reprogram."_ (Settings → Rules, if they ask.)

## Scene 6. The owner's screen (about 3 minutes)

_"I have never seen my business like this."_

Open **Home** and go top to bottom:

1. **How is today going?** All five branches. The numbers move while you talk.
2. **Needs your attention.** Money that may be lost: packages ending soon, packages gone quiet, fees
   not collected, leads waiting. Press **See the list** on one to show that every amount opens into
   names.
3. **How full is each branch this week?** Koramangala is full, Whitefield is not. Read the
   **Suggested move** and press **Show the working**.
4. **Which hours are full?** Mornings and evenings are packed, 12 to 2 is quiet: where an offer
   fills rooms without hiring.
5. If they ask about ads: **Marketing** shows ad to paid package, with the cost at each stage.

Say openly: _"Bookings, the wallet and the fee rule really work. The ads figures and the history
are sample data until your accounts are connected."_

## Scene 7. The evening summary (30 seconds)

At the bottom of Home, under **Tonight's WhatsApp summary**, press **Try it on the test phone**,
then **Evening summary**. One message: visits done, missed, money collected, new enquiries,
tomorrow's bookings.

Say: _"This reaches your phone at 8 pm every day. You do not have to open anything."_

## If something goes wrong

| What happens | What to do |
|---|---|
| The online site will not open | Use the backup on this PC (step 6 above), or check the internet |
| The page on this PC will not open | Start Docker Desktop, then `pnpm db:start` and `pnpm dev` |
| No client is labelled "changing it now shows the fee" | Rebuild the sample data (step 1 above). It picks a visit that is less than 24 hours away |
| You want a clean start between two meetings | `pnpm hosted:reset`. Everything you clicked is wiped and the story starts again |
| The projector cuts off the side of the screen | Every screen also fits a phone: make the browser window narrower |

A recorded video of scene 1 is worth having in your pocket once the real WhatsApp number is
connected, in case the network fails in the room.

## Do and do not

- **Do** say early that every person and figure is sample data; only branches, services and prices
  come from their website.
- **Do** let the owner hold the phone for scene 1 if real WhatsApp is ready; it is the moment they
  remember.
- **Do not** promise that ads figures, history or reminders are live: they need STAIRS' own Meta ad
  account, WhatsApp number and a payment method on it.
- **Do not** type real client names or numbers into the demo; it is a public website with sample
  data.
- **Do not** rebuild the sample data during the meeting: it takes a minute and signs nobody out, but
  everything on screen changes.

## The demo page (/demo): what to press and say

Only for you: none of this shows on the demo page itself, which the client sees too.

### 0. One system for all five STAIRS branches

Press:

- Press “Start the story” when you are ready.

Say:

- Ask: when someone messages you at 10 pm after seeing your ad, who answers?
- Ask: can a client buy one package with physio, massage and strength, and see what is left?
- Ask: when someone cancels an hour before, is the fee collected, or does it become an argument?
- Say: let me show you one client’s journey, from the ad to the payment, then your own screen.

### 1. A new client books at 10:40 pm, on her own

Press:

- On the phone, press send. The message from the ad is already typed.
- Press “Book a visit”. Physiotherapy is already picked, because that is what the ad was for.
- Type a name, Continue, pick a time, Continue, Continue, then “Confirm booking”.

Say:

- The assistant answers in seconds, names the ad she came from, and books her.
- The price and the late-change rule are shown before she confirms.
- No health questions in the chat: those go in a private form, as Meta’s rules ask.

### 2. Her visit is already on the calendar

Press:

- The visit is open on the right: marked “New on WhatsApp”, with the price to collect.

Say:

- The front desk sees every WhatsApp booking the moment it is made.

### 3. The day before, a reminder on WhatsApp

Press:

- Under the phone, press “Visit reminder”. The reminder for her visit arrives.

Say:

- Every client is reminded the day before, by itself. Fewer no-shows, less work at the desk.
- In real life it goes out on its own the day before; here we send it now so you can see it.

### 4. She fills in the health form on her phone

Press:

- On the phone, tap the 📝 form link. Tap the knee, pick a few answers, tick the agreement, send.
- On the calendar, press “Check in”. The panel now says “Filled in. The physio can read it.”
- Press “Open … page” and scroll to Care: her answers and the body picture.

Say:

- The front desk sees only that the form is in, never what it says.
- Marketing can never open health answers at all. Each role sees only its part.

### 5. She buys a package: one payment, five services

Press:

- Press “Sell a package”, choose “Fit2Run all-inclusive, 3 months”: ₹45,000, added up by itself.
- Choose UPI and sell. “Sessions left” shows five bars with one end date.
- Scroll to “Session history”: every session bought, booked and used is a line.

Say:

- If a client ever says “I had six sessions left”, you show them line by line.
- Lines are never changed, only added, so the count can always be explained.

### 6. WhatsApp keeps her coming back

Press:

- Under the phone, press each button: Few sessions left, Package ends soon, We miss you.

Say:

- Normally these go out on their own: the day before a visit, when two sessions are left, before a package ends, and when someone stops coming.
- Each one brings back money that would otherwise be forgotten.

### 7. A client changes a visit at the last minute

Press:

- On the phone (another client, with a visit today), type “Hi” and send.
- Press “Change or cancel”, open the form, keep “Move it to another time”, pick a time, Continue.
- Read the last screen aloud: a late fee of ₹600 applies. Then move the visit.

Say:

- The ₹600, the 24 hours, and ₹1,200 for the senior consultant are your settings. You change them yourself.

### 8. Questions answered, and a person when needed

Press:

- On the phone, type “What are your prices?” and send. Then “Where are your branches?”.
- Then type “I want to talk to someone”. The chat passes to the front desk and the assistant goes quiet.

Say:

- It never invents an answer: prices, branches and hours come from your settings.
- Words like “chest pain” get an emergency reply at once and alert your team.

### 9. The owner’s morning: the whole business on one screen

Press:

- Today across all five branches, moving while you talk.
- “Needs your attention”: packages ending, packages gone quiet, fees not collected, leads waiting. Press one “See the list”.
- Scroll: this month against last month, where the money comes from, which hours are full.

Say:

- Every amount opens into names, so someone can act on it today.

### 10. Which branch needs help

Press:

- Show how full each branch is, where there is room, and the “Next 4 weeks” sliders.

Say:

- The suggestions come in order: move staff, run ads, then hire.

### 11. Which ads bring paying clients

Press:

- Show the funnel and the cost per paying client for each ad.

Say:

- Today you see messages; here you see which ad actually brings money.

### 12. At 8 pm, the day arrives on the owner’s WhatsApp

Press:

- Under the phone, press “Evening summary”.

Say:

- Visits done, missed, money collected, new enquiries and tomorrow, in one message.

### 13. Every WhatsApp message, and when it goes

Press:

- Go down the list if they ask what else the assistant sends.

Say:

- All of these are sent by the system itself, at the right moment.

### 14. What changes for STAIRS

Press:

- Go through the five answers, then suggest the first step.

Say:

- Be honest: bookings, the wallet, the fee rule and the WhatsApp chat really work today.
- The ad figures and history become real once your accounts are connected.
