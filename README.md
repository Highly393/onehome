# OneHome

A private family organiser for iOS and Android: shared calendar, tasks, shopping lists, reminders, announcements and household management with role-based permissions.

Built with Expo SDK 58, React Native, TypeScript and Expo Router, backed by Supabase (Postgres, Auth, Row Level Security, Realtime).

## Setup

```bash
npm install
cp .env.example .env   # fill in your Supabase URL and publishable (anon) key
npx expo start
```

Only the public publishable/anon key belongs in `.env`. Never put a service-role key in the app. `.env` is gitignored.

Some native modules (SecureStore, notifications, date picker) need a development build rather than Expo Go:

```bash
npx eas-cli@latest build --profile development --platform android   # or ios
```

Shipping an iPhone build to testers: see [docs/TESTFLIGHT.md](docs/TESTFLIGHT.md).

## Local Supabase

Requires Docker.

```bash
npx supabase start          # local stack on 127.0.0.1:54321
npx supabase db reset       # applies supabase/migrations
npm run test:db             # pgTAP RLS tests
npm run db:types            # regenerate src/lib/database.types.ts
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run check` | typecheck, lint and unit tests |
| `npm test` | Jest unit and component tests |
| `npm run test:db` | pgTAP database and RLS tests (local stack) |
| `npm run test:integration` | multi-account journeys against the local Supabase API |
| `npm run test:stress` | load and concurrency test, local stack only ([results](docs/STRESS_TEST.md)) |

## Hosted Supabase configuration

In the Supabase dashboard, under Authentication > URL configuration, add `onehome://**` to the redirect URLs so password reset and email confirmation links open the app.

## Try it on a phone (free)

Every push to `main` publishes an update to the `main` channel with the GitHub Actions workflow in `.github/workflows/publish-update.yml` (needs an `EXPO_TOKEN` repository secret), once every check has passed. The installed preview APK picks it up on its next restart or two. Install **Expo Go** from the App Store or Play Store, sign in with the Expo account, and open the OneHome update from the project page on expo.dev.

## Builds

`eas.json` defines `development`, `preview` (internal APK) and `production` profiles. EAS free tier is sufficient for occasional builds. Nothing is published automatically.

## Docs

- [PROJECT_STATUS.md](PROJECT_STATUS.md): what is done, partial and untested
- [docs/SECURITY.md](docs/SECURITY.md): security model, who can read what, and review checklist
- [docs/OPERATIONS.md](docs/OPERATIONS.md): releases, backups, alerts, test database and email setup
- [docs/PRIVACY.md](docs/PRIVACY.md): privacy policy
- [docs/TERMS.md](docs/TERMS.md): terms of use
- [docs/STRESS_TEST.md](docs/STRESS_TEST.md): stress test method and results
