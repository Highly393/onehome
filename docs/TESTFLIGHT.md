# Shipping OneHome to TestFlight

TestFlight lets people install OneHome on their iPhone before it is on the App Store.
The app config (`app.json`, `eas.json`) is ready; the steps below need your Apple account.

## 1. One-time setup (you)

1. **Join the Apple Developer Program** at <https://developer.apple.com/programs/enroll/> (US$99 a year).
   Approval can take from a few hours to a couple of days.
2. **Supabase: allow Sign in with Apple from the app.** In the Supabase dashboard go to
   Authentication → Sign In / Providers → Apple, turn it on, and add `app.onehome.family`
   to *Client IDs*. Native sign-in on the phone needs nothing else (no secret key).
3. **Supabase: allow the app's link back.** Under Authentication → URL Configuration,
   make sure `onehome://**` is in *Redirect URLs* (Google sign-in and email links use it).
   It is likely there already from the Android build.

## 2. Build and upload (one command)

From the repo folder on your computer:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

The first time, EAS asks you to sign in with your Apple ID and offers to do the rest for you.
Say yes to each: it registers the bundle ID `app.onehome.family`, creates the signing
certificate, provisioning profile and push notification key, and creates the app in
App Store Connect. The build number goes up by itself each time.

The build runs in Expo's cloud (about 15 to 30 minutes), then uploads to App Store Connect.
Apple then processes it for another 5 to 30 minutes. You get an email when it is ready.

Later updates: run the same command again. Small JavaScript-only fixes can also go out with
`npx eas-cli@latest update --channel production` without a new build.

## 3. Export compliance (asked once per build)

OneHome still carries its own code to open content that older versions encrypted (standard
algorithms: XChaCha20 and X25519), so `app.json` declares that it uses encryption. Once that
code is removed the declaration can change to exempt. App Store Connect
will show the build as **Missing Compliance** until you answer:

- *What type of encryption algorithms does your app implement?* →
  **Standard encryption algorithms instead of, or in addition to, using or accessing the
  encryption within Apple's operating system.**
- *Will your app be available on the App Store in France?* → France needs a separate
  encryption declaration. The simplest path is to leave France out of the App Store
  availability for now (TestFlight testers in France are fine to skip too).

US rules also expect a short yearly self-classification report to the Bureau of Industry
and Security (due 1 February) for mass-market apps that use standard encryption.
Check Apple's guide: <https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations>.

## 4. Add testers

In App Store Connect → your app → **TestFlight**.

**Internal testers** (fastest, no Apple review)
- Up to 100 people who are users on your App Store Connect team.
- Add them under Users and Access first (role *Customer Support* or *Marketing* is enough),
  then add them to an internal group in TestFlight. They get the build straight away.

**External testers** (anyone with an email, up to 10,000)
- TestFlight → External Testing → **+** to create a group (for example "Families").
- Add the build to the group. The first build of each version goes through a short
  **Beta App Review** (usually under a day).
- Fill in *Test Information*: a feedback email, a short "what to test" note, and a
  **demo account** (an email and password the reviewer can sign in with, already in a
  household with some sample data). Reviewers can't create a family from scratch easily.
- Invite people by email, or turn on a **public link** for the group and share that link
  anywhere. You can cap how many people can join through it.

**What testers do**
1. Install **TestFlight** from the App Store.
2. Open the email invite or the public link, tap *Accept* / *Install*.
3. Send feedback by taking a screenshot in the app, or from the TestFlight app.

Builds expire after 90 days, so upload a new one at least that often.
