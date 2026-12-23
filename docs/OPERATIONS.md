# Running OneHome

How releases, backups, alerts, the test database and email work, and what still needs setting up by hand.

## Releases

`main` publishes to people's phones, so `.github/workflows/publish-update.yml` first runs everything in `checks.yml`: type check, lint, unit tests, a web build, the database access tests, the multi-account journeys and a full backup-and-restore drill. If one fails, nothing is published. Pull requests run the same checks.

New files in `supabase/migrations` are **not** applied to the live database by a merge. Take a backup, then run `./scripts/supabase.sh db push --remote=rdzxjiodeevqrmqdiblr`.

## Test database

| | Live | Test |
| --- | --- | --- |
| Supabase project | `rdzxjiodeevqrmqdiblr` | `vudkzspjssebyhbugmgm` (`onehome-staging`) |
| Used by | phones, onehome-family.vercel.app | Vercel preview deployments (one per pull request) |

Preview deployments get `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from Vercel, set for Preview only. Without them the app uses the live project from `app.json`. To use the test database on your own computer, put the same two values in `.env.local`.

Apply new migrations here first: `./scripts/supabase.sh db push --remote=vudkzspjssebyhbugmgm`. Free projects pause after a week without use; resume it from the dashboard.

## Backups

`scripts/backup-db.sh` saves the database and every uploaded file to `~/onehome-backups` on your own computer and keeps the newest 8. `scripts/restore-db.sh` puts one into a new, empty Supabase project, and refuses a project that already has accounts. The steps are at the top of each file. `scripts/restore-drill.sh` proves the pair works and runs in the checks.

Backups made before 23 December 2026 have no uploaded files. With version 3 of the Supabase command line tool, the old script also copied the database on your own computer instead of the live one, so don't rely on those.

## Alerts

- **Something is down.** `.github/workflows/monitor.yml` checks the website, web app, sign-in and database twice an hour. A failed run emails the person who last changed the schedule, if Actions emails are on in [GitHub notification settings](https://github.com/settings/notifications).
- **The app crashed for someone.** People in `private.crash_alert_recipients` get a push on their phone, at most once an hour. Details are in the `crash_reports` table. To add someone, run in the SQL editor: `insert into private.crash_alert_recipients select id from auth.users where email = '...';`

## Email: needed before inviting new families

Until this is done, Supabase's built-in sender is in use. It is for trying things out: it sends 2 emails an hour and only to members of the Supabase organization, so other people who sign up with an email address never get their confirmation, and password resets don't arrive.

1. **Buy a domain.** Any registrar works. Buying it at [Vercel](https://vercel.com/domains) keeps it next to the website.
2. **Create a [Resend](https://resend.com/signup) account.** The free plan covers 3,000 emails a month and 100 a day.
3. **Add the domain** at [resend.com/domains](https://resend.com/domains) and copy the DNS records it shows (SPF and DKIM) to where you bought the domain. Add one more so nobody can pretend to be you: type `TXT`, name `_dmarc`, value `v=DMARC1; p=none;`. After a few weeks without problems, change `none` to `quarantine`.
4. **Create an API key** at [resend.com/api-keys](https://resend.com/api-keys) with sending access only.
5. **Give it to Supabase** at [Authentication > SMTP](https://supabase.com/dashboard/project/rdzxjiodeevqrmqdiblr/auth/smtp):

   | Field | Value |
   | --- | --- |
   | Sender email | `no-reply@` your domain |
   | Sender name | `OneHome` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the API key |

6. **Check the limit** at [Authentication > Rate limits](https://supabase.com/dashboard/project/rdzxjiodeevqrmqdiblr/auth/rate-limits). It becomes 30 emails an hour, which is enough to start with.
7. **Test it** with an address that has never used OneHome: sign up, open the link, then use "Forgot password".
8. **Set up a support address** such as `support@` your domain, then change `src/features/legal/contact.ts`, `docs/PRIVACY.md` and `docs/TERMS.md` to use it.

The API key belongs only in Supabase. Never put it in the app or the repository.
