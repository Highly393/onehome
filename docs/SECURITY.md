# Security model

## Principles

- Every table has Row Level Security enabled. The client only ever holds the publishable key.
- Membership and role checks live in a `private` schema (SECURITY DEFINER, empty `search_path`), not exposed through the Data API.
- Privileged changes go through RPCs that validate the caller: `create_household`, `create_invitation`, `accept_invitation`, `update_member`, `remove_member`, `transfer_ownership`, `start_direct_conversation`, `household_conversation`. Clients cannot insert memberships or change roles directly.
- Column-level grants: table-level UPDATE is revoked and only user-editable columns are granted, so server-managed columns (creator, completed_by, household_id, timestamps) cannot be forged.
- Invite codes: 12 characters from an unambiguous alphabet, stored only as SHA-256 hashes, single use, 7-day expiry, optional email binding, max 20 active per household.
- No public profiles or household directory. Profiles are visible only to yourself and people you share a household with.
- Minimal personal data: no birthdate, phone or address is collected. Children's accounts hold only a display name.
- Sessions are stored in SecureStore (chunked), never AsyncStorage.
- Rate limits enforced in the database, per person: 60 messages a minute; 60 reactions, votes or pins a minute; 200 tasks, events, lists, list items, library items or reminders a minute; 20 announcements an hour; 300 uploaded files an hour and 2 GB in total; 30 invitations an hour; 20 invite-code lookups per 10 minutes on top of the 31^12 code space. These limits stop abuse and runaway clients, and the error is shown to the person as "You are doing that too quickly".
- Account deletion and data export are self-service (`delete_account`, `export_my_data`). An owner of a household with other members must transfer ownership first, so a family can't lose its data by accident.
- Row-level security looks up the caller's households once per query (migration 6) instead of once per row. The access rules are the same, and it's about 25 times faster on large households.
- No AI provider is wired up. The assistant screen says so; nothing is sent to external AI services.

## Encryption

| Where | How |
| --- | --- |
| In transit | TLS for every API, auth and realtime connection (Supabase) |
| At rest, server | AES-256 disk encryption by the hosting provider; invite codes stored only as SHA-256 hashes; passwords hashed by Supabase Auth (bcrypt) |
| At rest, device | Session tokens in iOS Keychain / Android Keystore via SecureStore (chunked); no household data cached to disk; scheduled reminder notifications removed on sign-out and account deletion |
| App access | Optional biometric / passcode app lock (expo-local-authentication), relocks after 30 s in the background; content hidden in the app switcher |

## Who can read content

Phones encrypt what families write before sending it (XChaCha20-Poly1305 with a family key), so the database stores only ciphertext. The family key is kept here only wrapped to each member's public key, or locked with the family's secret words (scrypt). A phone with no copy of the key makes a new key version and wraps it for every member, so nobody waits for another phone before writing. Typing the words opens what was saved under earlier versions.

What the server can still read: names of people and households, emails, membership and roles, dates and times, who something is assigned to, done flags, fixed choices, file sizes and crash reports.

Limits worth knowing:

- Someone with the database can try guessing a family's secret words offline. scrypt and the three-word minimum make that slow, not impossible for weak words.
- Phones share the family key automatically with members the database lists, so whoever controls the database could add a fake member and receive it. The app and web code are also published by the same people.
- Items and files saved between 23 December 2026 and this release stay readable until a family phone encrypts them; files (photos, documents) stay readable.
- Lose every phone and forget the words, and the content is gone.

- Food profiles are readable only by their owner through the app. The planner gets rules without names (`food_rule_shares`, whose contributor column isn't selectable).
- Approximate locations are rounded on the phone and again in the database (`guard_member_location`).
- Points only change through `review_chore`, `claim_reward`, `settle_claim` and `give_points`; nobody can write the ledger directly (migration 15).
- Reactions, poll votes and pins (`message_marks`) follow the chat's own access rules. The emoji or chosen option is encrypted like message text; who marked which message is visible to the server. Anyone in a chat can unpin.
- Activity and notification text is generic ("added a task") and pushes never contain message text.
- The offline cache on the phone holds readable content (protected by the OS sandbox, device encryption and the optional app lock).
- **Photos lose their hidden details before upload.** `src/lib/photo-metadata.ts` removes the place, camera and time from JPEG, PNG, WebP, HEIC and AVIF files on the phone, without changing the picture. A photo it can't read isn't sent. Photos uploaded before 30 December 2026 were not changed.
- **Leaving ends access to everything**, including deleting what the person added. Their open tasks go back to unassigned and their notifications for that household are removed.
- **Deleting a household removes its files.** The database keeps a list of them for the person who deleted it (`my_leftover_files`), and their app removes them from storage.

## Crash reports and backups

- **Crash reports.** When the app hits an unexpected error it saves a short note (error text, code location, screen path, platform, app version) to the `crash_reports` table in our own database. No third-party service. Emails, long tokens and older encrypted values are scrubbed before sending, and reports carry the error text only, never the content on screen. People can file reports but nobody can read them through the app; they're read in the Supabase dashboard. They're rate limited, deleted after 30 days and deleted with the account. The people who run OneHome can get a push when one arrives, at most one an hour; it names the platform and never quotes the error (migration 19).
- **Backups.** Supabase's free plan has no restorable backups, so `scripts/backup-db.sh` saves the database and the uploaded files to a folder on the owner's own computer (`~/onehome-backups`, newest 8 kept). Both hold readable family content, so keep that computer's disk encrypted. Nothing is uploaded anywhere. Run it weekly and before any migration. `scripts/restore-db.sh` restores into a new, empty project only, and the checks run a full backup, wipe and restore. See [OPERATIONS.md](OPERATIONS.md).
- **Dependencies.** `npm audit` reports 0 known vulnerabilities; two transitive packages (`glob`, `minimatch`) are pinned through `overrides` in package.json.

## Roles

| Role | Can do |
| --- | --- |
| owner | everything, including transfer ownership and delete household |
| admin | manage members (except other admins), invitations, all content |
| adult | create and edit shared content |
| teen | create content, assign tasks only to self |
| child | view, complete own tasks; cannot edit other fields |

Points: only owners, admins and adults can put points on tasks, approve finished chores, add rewards, hand rewards over and give bonus points. Nobody can approve their own chore or give themselves points. A child's finished chore only counts after an adult's OK, so ticking a recurring chore early can't mint points.
| helper | view, complete assigned tasks |

The UI mirrors these in `src/features/household/permissions.ts`, but the database is the source of truth.

## Device cache

React Query results are persisted to AsyncStorage so the app works offline and survives app updates. Sensitive queries (food profiles, invitations, signed attachment URLs, data exports) are excluded from disk. The cache is cleared on sign-out, on "Sign out of all devices" and on account deletion. Signed-in sessions stay in SecureStore (Keychain/Keystore), never in AsyncStorage.

Signing out also removes files the app opened, exported or cached, the image cache and delivered notifications (`src/lib/device-files.ts`). Android's cloud backup is off for the app, from the next store build. Full-screen photos and message previews close when the app goes to the background.

## Web app and website

`vercel.json` and `website/vercel.json` send a Content Security Policy: scripts only from the site itself, connections only to Supabase, the weather service and the news feeds, and no framing by other sites. A new outside service has to be added there first, or browsers will block it. `src/__tests__/web-headers.test.ts` checks that every address the app uses is on the list.

## Social sign-in

Google is the only social sign-in (Sign in with Apple was removed on 31 December 2026 until there is an Apple Developer account). Google runs in the system auth browser (not a web view) with PKCE, so the code is useless without the verifier held on the phone. Phones hash the challenge with SHA-256 through `src/lib/pkce-crypto.ts`. No provider secret is stored in the app; the Google client secret lives only in Supabase.

## Review checklist

- [x] RLS on every public table (pgTAP asserts)
- [x] Outsiders cannot read or write another household (pgTAP + integration)
- [x] No self-elevation of role (pgTAP + integration)
- [x] Anonymous access denied (integration), with no table grants for signed-out visitors (pgTAP)
- [x] Invite tokens hashed; `token_hash` not selectable by clients
- [x] No service-role key in the client bundle
- [x] `.env` gitignored
- [ ] Hosted auth: email confirmation on, redirect URLs restricted to `onehome://**`
- [x] Write rate limits (pgTAP + stress test)
- [x] Account deletion and data export (pgTAP + integration)
- [x] Isolation holds under load: 0 leaks across 31,725 requests (stress test)
- [ ] Run Supabase security advisors after each deploy
- [ ] Leaked-password protection (Supabase Auth setting)
