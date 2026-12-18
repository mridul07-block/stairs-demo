# The demo online

The demo is on the internet since 18 December 2026, so it can be opened on any phone or laptop.
Two free accounts are used: **Supabase** holds the data and the sign-in, **Vercel** runs the site.
Both are in Mumbai.

## Where everything is

| Thing            | Where                                                                 |
| ---------------- | --------------------------------------------------------------------- |
| The site         | `https://stairs-demo.vercel.app`                                      |
| Its health check | `https://stairs-demo.vercel.app/api/health` answers `"database":"ok"` |
| The six logins   | `.secrets/demo-logins-hosted.md` on this PC (never committed)         |
| The code         | Private GitHub repository `mridul07-block/stairs-demo`                |
| The site's host  | Vercel project `stairs-demo`, Hobby account, region `bom1`            |
| The database     | Supabase project `stairs-demo`, organisation "Web Projects", Mumbai   |
| Hosted settings  | `.env.hosted` on this PC (never committed), and the same in Vercel    |

Pushing a commit to `main` on GitHub puts it online by itself, about a minute later.

## Before a meeting

```
pnpm hosted:reset
```

This rebuilds the sample clinic around today, so "today" is busy and nothing looks stale. It takes
under a minute and leaves the logins alone. Then open the site once and sign in: the first page
after a quiet spell takes a few seconds, the ones after it under a second.

A free Supabase project is paused after a week without use. If the site says the database fails,
open the Supabase dashboard and press **Restore**; nothing is lost.

## Commands for the online copy

| Command                                 | What it does                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm hosted:reset`                     | Rebuild the sample clinic online, around today                                |
| `pnpm hosted:users`                     | Make the branches and logins online (add `--new-passwords` for new passwords) |
| `pnpm hosted:env`                       | Send every setting in `.env.hosted` to Vercel. Values are never shown         |
| `pnpm hosted:env --from-clipboard NAME` | Save what you just copied as the setting `NAME`, then send it                 |
| `pnpm hosted:whatsapp <step>`           | The WhatsApp set-up steps against the online copy (see `whatsapp.md`)         |

A changed setting reaches the site with the next deploy: push a commit, or run
`vercel deploy --prod`.

## What is switched on, and why

- **Nobody can sign themselves up.** Supabase → Authentication → Sign In / Providers → "Allow new
  users to sign up" is off. Only the logins we create get in.
- **The Data API is off.** The app never uses it; only our own server talks to the database.
- **Site URL** in Supabase → Authentication → URL Configuration is the site's address.
- **The timer.** The database wakes the app every 5 minutes (`stairs-tick`, see Part 5 of
  `whatsapp.md`). It sends the timed messages and, because `DEMO_PLAY_DAY=true`, keeps the sample
  day moving.
- **`DEMO_PLAY_DAY=true`** is for the demo only. Nobody sits at the front desk of a sample clinic,
  so the app plays that part: as the clock passes a visit it is checked in, started and finished.
  A real clinic leaves this setting out.
- **The assistant's second opinion** needs `GEMINI_API_KEY`. Until it is set, the assistant works
  from its word rules alone. To set it: get a free key at `aistudio.google.com/apikey` (Google asks
  you to accept its terms first), press the key's **Copy** button, then run
  `pnpm hosted:env --from-clipboard GEMINI_API_KEY` and deploy.

## How it was set up (to do it again from nothing)

1. **Supabase, in the browser, signed in:** New project, name `stairs-demo`, a generated database
   password, region **South Asia (Mumbai)**, Free plan, Data API off. From the project note the
   project URL, the **publishable** key, the **secret** key and the **Transaction pooler**
   connection string (port `6543`).
2. **`.env.hosted` on this PC**, beside `.env.local`:

   ```
   DATABASE_URL=<transaction pooler string, port 6543, with the password>
   SUPABASE_URL=<project URL>
   SUPABASE_ANON_KEY=<publishable key>
   SUPABASE_SERVICE_ROLE_KEY=<secret key>
   JOBS_SECRET=<48 random letters and numbers>
   LINK_SECRET=<48 other random letters and numbers>
   APP_URL=https://stairs-demo.vercel.app
   DEMO_PLAY_DAY=true
   ```

   These are secrets. They live in this file and in Vercel's settings, never in a chat or email.

3. **Tables and rules.** With the same string but port `5432` (the session pooler):

   ```
   pnpm exec supabase db push --db-url "<session pooler string>"
   ```

4. **Logins and sample data:** `pnpm hosted:users`, then `pnpm hosted:reset`. Both refuse to run
   if the database address is this PC's, so the online copy and this PC can never be mixed up.
5. **Vercel, from this PC:** `vercel link` (Hobby account, project `stairs-demo`),
   `vercel git connect` for the GitHub repository, `pnpm hosted:env`, `vercel deploy --prod`.
6. **Supabase, in the browser:** sign-ups off and the Site URL, as listed above.
7. **The timer:** Part 5 of [whatsapp.md](whatsapp.md).

## Check it

- `/api/health` answers `"database":"ok"` and the short code of the latest commit.
- Sign in as the owner. Home shows today's figures.
- Open the same address on a phone.
- **Leads → WhatsApp test phone:** book a visit as a new person; it appears on the calendar.

## If something goes wrong

| What you see                            | Likely cause                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Health check says the database fails    | The Supabase project is paused (press Restore), or `DATABASE_URL` in Vercel is not the port 6543 string |
| Sign-in says wrong password             | The password is from this PC's list, not `.secrets/demo-logins-hosted.md`                               |
| Sign-in works, then every page is empty | The sample data was not filled: run `pnpm hosted:reset`                                                 |
| Client link opens "not found"           | `LINK_SECRET` in Vercel differs from the one used to make the link                                      |
| Links in messages point at 127.0.0.1    | `APP_URL` is not set in Vercel                                                                          |
| A screen never finishes loading         | See the note below                                                                                      |

**A fault already paid for.** On the first day online, Home and Team never finished loading. The
shared connection pooler lends a real database connection for one question at a time, and the
database library was sending a second question before the first was answered; the second answer
was lost. `src/db/client.ts` now sends questions one at a time (`oneAtATime`), with a test that
fails if that is ever undone. If a screen hangs again after a library upgrade, look there first.
