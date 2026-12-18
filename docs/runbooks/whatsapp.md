# Connecting real WhatsApp

Until this is done, the app uses its built-in test phone (Leads → WhatsApp test phone). Everything
works there: the assistant, the booking form, reminders, the owner's evening summary. This guide
swaps the test phone for a real WhatsApp number.

It takes about an hour. Meta's review of the five timed messages can take a few hours more.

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
2. Use case: **Other**. Type: **Business**. Name it `STAIRS demo`. Pick the **Branmart** business.
3. On the app's page, find **WhatsApp** and press **Set up**.
4. Meta gives the app a **test number**. On **WhatsApp → API Setup**, note two things:
   - **Phone number ID**
   - **WhatsApp Business Account ID**
5. On the same page, under **To**, add each test phone. Each phone gets a code on WhatsApp to
   confirm. Only these phones can talk to a test number.
6. **App settings → Basic → App secret → Show.** Note it.
7. Make a token that does not expire: **Business settings → Users → System users → Add**, role
   Admin. **Add assets** → the app, full control. **Generate token** → pick the app, expiry
   **Never**, and tick `whatsapp_business_messaging` and `whatsapp_business_management`. Note it.

These values are secrets. Put them only in `.env.local` on this PC and in the host's settings.
Never in a chat, an email or a file that is shared.

## Part 2. Put the values in

In `.env.local`, and the same in Vercel under **Settings → Environment Variables**:

| Name                           | Value                                                      |
| ------------------------------ | ---------------------------------------------------------- |
| `WHATSAPP_PHONE_NUMBER_ID`     | from step 4                                                |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | from step 4                                                |
| `WHATSAPP_ACCESS_TOKEN`        | from step 7                                                |
| `WHATSAPP_APP_SECRET`          | from step 6                                                |
| `WHATSAPP_VERIFY_TOKEN`        | any 30 random letters and numbers that you make up         |
| `WHATSAPP_PUBLIC_NUMBER`       | the test number, digits only, starting with the country    |
| `WHATSAPP_OWNER_NUMBER`        | the owner's number, digits only, starting with 91          |
| `WHATSAPP_FLOWS_DRAFT`         | `true`                                                     |
| `APP_URL`                      | the site's address, for example `https://stairs-demo.vercel.app` |

## Part 3. Run the set-up commands (on this PC)

```
pnpm whatsapp:setup key
```

Makes the key that the forms are locked with and gives Meta the public half. Then copy the contents
of `.secrets/whatsapp-flow-private.pem` into `WHATSAPP_FLOW_PRIVATE_KEY`, in `.env.local` and in
Vercel. In `.env.local` it must be on one line, with `\n` where each line ended. Vercel accepts it
pasted as it is.

```
pnpm whatsapp:setup flows --url https://<the site>
```

Uploads the two forms (book a visit; change or cancel). It prints two IDs the first time. Put them
in `WHATSAPP_BOOKING_FLOW_ID` and `WHATSAPP_CHANGE_FLOW_ID`, here and in Vercel, then redeploy.

```
pnpm whatsapp:setup templates --target hosted
```

Sends the five timed messages to Meta for approval: visit reminder, sessions low, package ending,
missed you, and the owner's evening summary.

```
pnpm whatsapp:setup check
```

Shows the number, the two forms and the five messages with their status. Run it again later until
the five messages say `APPROVED`.

## Part 4. Point Meta at the site (you, in the browser)

1. **WhatsApp → Configuration → Webhook → Edit.**
   - Callback URL: `https://<the site>/api/whatsapp/webhook`
   - Verify token: the same words as `WHATSAPP_VERIFY_TOKEN`
   - Press **Verify and save**. The site must already be online with the values from Part 2.
2. Under **Webhook fields**, subscribe to **messages**.
3. Open each form in **WhatsApp Manager → Account tools → Flows**. Each should say the endpoint is
   healthy. If it does not, the private key in Vercel is wrong or the site was not redeployed.

## Part 5. The timer

Reminders and the evening summary need the app to be woken every 5 minutes. Vercel's free plan
only allows once a day, so the database does the waking. Do this part even if WhatsApp is not
connected yet: the same timer keeps the sample day moving (`DEMO_PLAY_DAY=true`, see
`going-online.md`). In the Supabase dashboard, open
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
