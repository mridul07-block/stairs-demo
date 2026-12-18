# Putting the demo online

The demo runs on this PC today. This guide puts it on the internet so it can be opened on any
phone or laptop. Two free accounts are used: **Supabase** holds the data and the sign-in, **Vercel**
runs the site. Both are set to Mumbai.

About 40 minutes. Parts marked **you** need your sign-in; the rest is commands.

## Part 1. The database (Supabase)

1. **You:** open `supabase.com/dashboard`, sign in, press **New project**.
   - Name: `stairs-demo`
   - Database password: let it generate one, and keep it somewhere safe
   - Region: **South Asia (Mumbai)**
   - Plan: Free
2. **You:** when it is ready, open **Project Settings** and note:
   - **Data API → Project URL**
   - **API keys →** the `anon` key and the `service_role` key
   - **Database → Connection string → Transaction pooler** (the one with port `6543`)
   - the **project ref** (the short code in the address bar)
3. **You:** **Authentication → Sign In / Providers → Email:** turn **off** "Allow new users to sign
   up". Only the logins we create can get in.

4. **You:** **Project Settings → Data API:** turn the Data API **off**. The app never uses it; only
   our own server talks to the database.

These are secrets. They go in `.env.hosted` on this PC (never committed) and in Vercel's settings.
Never in a chat or an email.

## Part 2. Fill the database (on this PC)

Make a file `.env.hosted` beside `.env.local`, with the hosted values:

```
DATABASE_URL=<transaction pooler string, with the password>
SUPABASE_URL=<project URL>
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
JOBS_SECRET=<40 random letters and numbers>
LINK_SECRET=<40 other random letters and numbers>
APP_URL=<the site's address, known after Part 3>
DEMO_PLAY_DAY=true
```

`DEMO_PLAY_DAY=true` is for the demo only. Nobody sits at the front desk of a sample clinic, so
the app plays that part: as the clock passes a visit it is checked in, started and finished, and
the owner's Home keeps looking like a clinic at work. It runs each time the timer wakes the app
(Part 5 of `whatsapp.md`, which is worth doing even before WhatsApp is connected). A real clinic
leaves this line out.

Then:

```
pnpm exec supabase link --project-ref <project ref>
pnpm exec supabase db push
```

The second command creates every table and rule. It asks for the database password.

```
node --env-file=.env.hosted --conditions=react-server --import tsx scripts/demo-users.ts --target hosted
node --env-file=.env.hosted --conditions=react-server --import tsx scripts/demo-reset.ts --target hosted
```

The first makes the five branches and the six logins; their passwords are written to
`.secrets/demo-logins-hosted.md` on this PC. The second fills in the sample clients, visits, packages,
leads and ads around today's date.

Both commands refuse to run if `--target` and the database address disagree, so the online demo
and this PC can never be mixed up.

## Part 3. The site (Vercel)

1. **You:** open `vercel.com`, sign in to the Hobby account, **Add New → Project**.
2. Either import the GitHub repository (if a private backup was made), or from this PC run
   `pnpm dlx vercel` and follow the questions. The project already says Mumbai (`bom1`).
3. **You:** in the project's **Settings → Environment Variables**, add every line of `.env.hosted`
   for **Production**. Add the WhatsApp ones later, from `whatsapp.md`.
4. Deploy. Vercel shows the address, for example `https://stairs-demo.vercel.app`.
5. Put that address in `APP_URL` (in `.env.hosted` and in Vercel) and deploy once more, so links
   sent to clients point to the right place.
6. **You:** in Supabase, **Authentication → URL Configuration → Site URL:** the same address.

## Part 4. Check it

- `https://<the site>/api/health` should answer `"database":"ok"`.
- Sign in as the owner (from `.secrets/demo-logins-hosted.md`). Home shows today's figures.
- Open the same address on a phone.
- Use **Leads → WhatsApp test phone** to book a visit as a new person; it should appear on the
  calendar.

## Part 5. The timer, and real WhatsApp

Both are in [whatsapp.md](whatsapp.md): the timer in Part 5 there (it is needed even without real
WhatsApp, for the test phone's reminders to go out on their own), real WhatsApp in the rest.

## On the morning of a meeting

```
node --env-file=.env.hosted --conditions=react-server --import tsx scripts/demo-reset.ts --target hosted
```

This rebuilds the sample data around today, so "today" is busy and nothing looks stale. It leaves
the logins alone. Then open the site once: the free database sleeps when nobody has used it for a
while, and the first page after a sleep is slow.

A free Supabase project is paused after a week without use. Open the dashboard and press
**Restore** if that happens; nothing is lost.

## If something goes wrong

| What you see                         | Likely cause                                                       |
| ------------------------------------ | ------------------------------------------------------------------ |
| Health check says the database fails | `DATABASE_URL` in Vercel is not the port 6543 pooler string        |
| Sign-in says wrong password          | The logins were made on this PC's database, not the hosted one     |
| Sign-in works, then every page is empty | The sample data was not filled: run the reset in Part 2          |
| Client link opens "not found"        | `LINK_SECRET` in Vercel differs from the one used to make the link |
| Links in messages point at 127.0.0.1 | `APP_URL` is not set in Vercel                                     |
