# Connecting real WhatsApp

Until this is done, the app uses its built-in test phone (Leads → WhatsApp test phone). Everything
works there: the assistant, the booking form, reminders, the owner's evening summary. This guide
swaps the test phone for a real WhatsApp number.

It takes about an hour. Meta's review of the five timed messages can take a few hours more.

**Where it stands (18 December 2026).**

- Done: the Meta app `STAIRS demo` under Branmart, with Meta's test number. Its number and two
  IDs are in `.env.hosted`. A system user `stairs-demo` (Employee, the lowest role) has the app
  and the test WhatsApp account and nothing else. The site knows its check word and answers
  Meta's check correctly.
- Waiting for you, because Meta asks you to prove it is you: the **token** (Business settings →
  System users → stairs-demo → Generate token: app `STAIRS demo`, expiry Never,
  `whatsapp_business_messaging` and `whatsapp_business_management`) and the **app secret** (App
  settings → Basic → Show). For each, press its Copy button and run
  `pnpm hosted:env --from-clipboard WHATSAPP_ACCESS_TOKEN` (or `WHATSAPP_APP_SECRET`).
- For the token Meta also wants your account verified. You sent it your details on 18 December
  2026 and it said it would update the status "shortly". Until it does, Generate token answers
  "Account verification required"; try again once Meta confirms.
- Then: the phones (Part 1, step 5), Parts 3 and 4, and the owner's number.
- The test number sits in Branmart's shared "Test WhatsApp Business Account", which the Clinic Mx
  demo also uses. Before Part 3, check that the two demos do not share one phone number: the
  forms' key is set per number, and a second app on the same number would get the same messages.

## What is needed first

| Thing                                    | Who has it                |
| ---------------------------------------- | ------------------------- |
| A Meta business that is already verified | Branmart                  |
| The site online at an `https://` address | See `going-online.md`     |
| Up to 5 phones to test with              | You                       |
| The owner's WhatsApp number              | STAIRS, before the demo   |

Meta refuses booking forms from a business that is not verified, so the app must sit under
Branmart, not under a new business.

## Part 1. Make the Meta app (you, in the browser)

1. Open `developers.facebook.com`, sign in, and choose **My Apps → Create App**.
2. App name `STAIRS demo`. Use case: under **Business messaging**, tick **Connect with customers
   through WhatsApp**. Business portfolio: **Branmart** (it says "Business verification complete").
3. On the last page press **Create app**. Meta asks for your Facebook password: type it yourself.
4. Meta gives the app a **test number**. On **WhatsApp → API Setup**, note two things:
   - **Phone number ID**
   - **WhatsApp Business Account ID**
5. On the same page, under **To**, add each test phone. Each phone gets a code on WhatsApp to
   confirm. Only these phones can talk to a test number.
6. **App settings → Basic → App secret → Show.** Note it.
7. Make a token that does not expire: **Business settings → Users → System users → Add**, role
   Admin. **Add assets** → the app, full control. **Generate token** → pick the app, expiry
   **Never**, and tick `whatsapp_business_messaging` and `whatsapp_business_management`. Note it.

These values are secrets. Put them only in `.env.hosted` on this PC and in the host's settings.
Never in a chat, an email or a file that is shared.

## Part 2. Put the values in

In `.env.hosted` on this PC. Then `pnpm hosted:env` sends them to Vercel without showing them. For
a value that has a **Copy** button on Meta's page, `pnpm hosted:env --from-clipboard <NAME>` saves
and sends it in one go, so it is never typed or seen.

| Name                           | Value                                                      |
| ------------------------------ | ---------------------------------------------------------- |
| `WHATSAPP_PHONE_NUMBER_ID`     | from step 4                                                |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | from step 4                                                |
| `WHATSAPP_ACCESS_TOKEN`        | from step 7                                                |
| `WHATSAPP_APP_SECRET`          | from step 6                                                |
| `WHATSAPP_VERIFY_TOKEN`        | already made and sent on 18 December 2026; leave it        |
| `WHATSAPP_PUBLIC_NUMBER`       | the test number, digits only, starting with the country    |
| `WHATSAPP_OWNER_NUMBER`        | the owner's number, digits only, starting with 91          |
| `WHATSAPP_FLOWS_DRAFT`         | `true` (already set)                                       |
| `APP_URL`                      | `https://stairs-demo.vercel.app` (already set)             |

After sending them, deploy once (`vercel deploy --prod`, or push a commit) so the site reads them.

## Part 3. Run the set-up commands (on this PC)

These use the values in `.env.hosted`. (`pnpm whatsapp:setup` is the same thing with the values
in `.env.local`, for trying against this PC.)

```
pnpm hosted:whatsapp key
```

Makes the key that the forms are locked with and gives Meta the public half. Then copy the contents
of `.secrets/whatsapp-flow-private.pem` into `WHATSAPP_FLOW_PRIVATE_KEY` in `.env.hosted`, on one
line, with `\n` where each line ended, and run `pnpm hosted:env WHATSAPP_FLOW_PRIVATE_KEY`.

```
pnpm hosted:whatsapp flows --url https://stairs-demo.vercel.app
```

Uploads the two forms (book a visit; change or cancel). It prints two IDs the first time. Put them
in `WHATSAPP_BOOKING_FLOW_ID` and `WHATSAPP_CHANGE_FLOW_ID` in `.env.hosted`, run `pnpm hosted:env`,
then redeploy.

```
pnpm hosted:whatsapp templates --target hosted
```

Sends the five timed messages to Meta for approval: visit reminder, sessions low, package ending,
missed you, and the owner's evening summary.

```
pnpm hosted:whatsapp check
```

Shows the number, the two forms and the five messages with their status. Run it again later until
the five messages say `APPROVED`.

## Part 4. Point Meta at the site (you, in the browser)

1. **WhatsApp → Configuration → Webhook → Edit.**
   - Callback URL: `https://stairs-demo.vercel.app/api/whatsapp/webhook`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN` in `.env.hosted`
   - Press **Verify and save**. The site must already be online with the values from Part 2.
2. Under **Webhook fields**, subscribe to **messages**.
3. Open each form in **WhatsApp Manager → Account tools → Flows**. Each should say the endpoint is
   healthy. If it does not, the private key in Vercel is wrong or the site was not redeployed.

## Part 5. The timer

Reminders and the evening summary need the app to be woken every 5 minutes. Vercel's free plan
only allows once a day, so the database does the waking. Do this part even if WhatsApp is not
connected yet: the same timer keeps the sample day moving (`DEMO_PLAY_DAY=true`, see
`going-online.md`).

**Done for the online demo on 18 December 2026**, and checked: the site answers the timer with
`200` every 5 minutes. To do it again on a new project, open the Supabase dashboard's
**SQL Editor** and run this once, with the real address and the real `JOBS_SECRET`:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<JOBS_SECRET>', 'jobs_secret');

select cron.schedule(
  'stairs-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://<the site>/api/jobs/tick',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'jobs_secret')
    )
  );
  $$
);
```

To stop it: `select cron.unschedule('stairs-tick');`

To see its last runs and what the site answered:
`select * from cron.job_run_details order by start_time desc limit 5;` and
`select created, status_code from net._http_response order by created desc limit 5;`

For a meeting, nobody has to wait for the timer: the test phone screen has **Send a timed message
now** and **Run the schedule now**.

## Part 6. Try it

1. From a registered phone, send `Hi` to the test number. The assistant should answer within a few
   seconds.
2. Choose **Book a visit**. The form opens inside WhatsApp. Book a time.
3. Open the calendar in the app. The visit is there, marked as booked on WhatsApp.
4. Send `(ref: KNEE)` as the first message from another phone to play a person who came from an
   ad. The lead shows the ad on the Leads screen, marked as simulated.

## If something goes wrong

| What you see                                   | Likely cause                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| Webhook will not verify                        | Verify token differs, or the site has not been redeployed           |
| Messages arrive but no reply                   | `WHATSAPP_APP_SECRET` is wrong (the app refuses unsigned messages)  |
| Form opens and shows an error at once          | Private key wrong, or the form's address does not match the site    |
| Error 139000 when uploading a form             | The app is not under a verified business                            |
| Reply refused with "re-engagement"             | More than 24 hours since the person wrote; only approved messages go |
| A phone gets nothing                           | It is not on the test number's list of phones                       |
| Reminder shows "not set up" in the message log | The five messages are not approved yet, or the token is missing     |

## Before real clients use it

- Publish the two forms (a published form cannot be edited; changes mean a new version) and set
  `WHATSAPP_FLOWS_DRAFT` to `false`.
- Move from the test number to STAIRS' own number.
- Check the account is billed in INR. Meta's price list for India changes on 1 January 2027.
