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
- Rate limits enforced in the database, per person: 60 messages a minute; 200 tasks, events, list items, library items or reminders a minute; 20 announcements an hour; 30 invitations an hour; 20 invite-code lookups per 10 minutes on top of the 31^12 code space. These limits stop abuse and runaway clients, and the error is shown to the person as "You are doing that too quickly".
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

| End-to-end | Family content is encrypted on the phone before upload (below). The server, its operator and the project owner see only ciphertext |

## End-to-end encryption

Since migration 11, what families write is end-to-end encrypted. Primitives come from the audited, pure-JavaScript @noble libraries (`src/lib/e2ee/crypto.ts`), so they run the same in Expo Go, on Android and in tests.

| Piece | Design |
| --- | --- |
| Content cipher | XChaCha20-Poly1305, 32-byte key, random 24-byte nonce. The column name (`tasks.title`) is authenticated data, so ciphertext can't be moved to another column |
| Stored format | `oh1.<key version>.<base64>` in the same text columns as before |
| Personal key pair | X25519, made on the phone. Private key in Keychain/Keystore (SecureStore); public key in `user_keys` |
| Family key | Random 32 bytes per household and version. Each member gets a copy wrapped to their public key (ephemeral X25519 + HKDF-SHA256 + XChaCha20-Poly1305) in `household_keys`. Members only ever see their own copies |
| Personal data | Food profiles are sealed with a key derived from your private key (HKDF), so not even family can read them. The planner gets anonymous, family-sealed rules (`food_rule_shares`, whose contributor column isn't selectable) |
| Files | Chat photos, voice notes and documents are encrypted before upload and decrypted into the app's cache folder. Document names and types are sealed in the message metadata |
| Rewards | Reward names and bonus-point notes are sealed like other content (`rewards.title`, `point_entries.note`; a claim keeps a copy of the reward's ciphertext). Point amounts, who earned or spent them and when stay readable so balances can be checked on the server. Points only change through `review_chore`, `claim_reward`, `settle_claim` and `give_points`; nobody can write the ledger directly (migration 15) |
| Recovery | The app never asks for a phrase up front. A new phone with no saved backup makes a new key pair automatically and family phones re-share the family key; the personal (food profile) key starts over. Optionally, a family can set a safe phrase (3+ words, migration 16). It is sealed with the family key in `household_safe_phrases`, so every member can read it and the server can't. Each phone locks its owner's private key with it through scrypt (N=2^15, r=8, salt = user id) into `user_keys.backup` (first byte 2), readable only by its owner through `my_key_backup()`. Owners, admins and adults can set or change it; every phone re-locks its backup when it changes. Older 20-character recovery-key backups (first byte 1) still unlock until the family sets a phrase. "Start fresh" makes a new key pair; family phones re-share automatically |
| Sharing | `members_missing_key()` lists members without a copy; any phone holding the key wraps one for them. A waiting phone pings a broadcast channel (no data) so an online family phone shares at once |
| Removal | Leaving deletes your wrapped copies (foreign key cascade) and sets `households.key_rotation_needed`; the next family phone makes version n+1, so later content is unreadable to the person who left |
| Enforcement | `private.require_sealed()` triggers reject new or changed content that isn't in the `oh1.` format, so an outdated or buggy app can't write plaintext. Locations and food profiles must arrive sealed; their old readable columns are forced empty |
| Older data | Each phone re-encrypts the readable rows it is allowed to edit on first open (`lock-existing.ts`). Messages can only be re-encrypted by their sender |

Readable to the server, because routing, scheduling and access rules need it: names of people and households, membership and roles, dates and times, assignee, done flags, fixed enum categories, whether a message has an attachment (and its duration/size metadata), row ids, and who created what. Activity and notification text is generic ("added a task") and pushes never contain message text.

Limits worth knowing:

- Every member of a household, including helpers, holds the family key. Who sees what within a household (private chats, adults-only library items, helpers not seeing the map) is enforced by row-level security, not by separate keys.
- The server could swap whole ciphertexts between rows of the same column, or withhold rows; it can't read or forge content.
- The offline cache on the phone holds decrypted content (protected by the OS sandbox, device encryption and the optional app lock).
- A remembered phrase is much weaker than random bits. Guessing it needs the person's signed-in account (to fetch their backup) or database access, and each guess costs scrypt time and 32 MB of memory. Anyone who left the family still knows the old phrase, so changing it after someone leaves is worth doing.
- Web previews keep the private key in browser storage; the phone apps use the keychain/keystore.

## Crash reports and backups

- **Crash reports.** When the app hits an unexpected error it saves a short note (error text, code location, screen path, platform, app version) to the `crash_reports` table in our own database. No third-party service. Emails, long tokens and encrypted values are scrubbed before sending, and family content is never in a report because it only exists decrypted on the phone. People can file reports but nobody can read them through the app; they're read in the Supabase dashboard. They're rate limited, deleted after 30 days and deleted with the account. The people who run OneHome can get a push when one arrives, at most one an hour; it names the platform and never quotes the error (migration 19).
- **Backups.** Supabase's free plan has no restorable backups, so `scripts/backup-db.sh` saves the database and the uploaded (encrypted) files to a folder on the owner's own computer (`~/onehome-backups`, newest 8 kept). Nothing is uploaded anywhere. Run it weekly and before any migration. `scripts/restore-db.sh` restores into a new, empty project only, and the checks run a full backup, wipe and restore. See [OPERATIONS.md](OPERATIONS.md).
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

## Social sign-in

Apple uses the native sheet with a SHA-256 nonce that Supabase verifies, so a stolen Apple token can't be replayed. Google runs in the system auth browser (not a web view) with PKCE, so the code is useless without the verifier held on the phone. No provider secret is stored in the app; the Google client secret lives only in Supabase.

## Review checklist

- [x] RLS on every public table (pgTAP asserts)
- [x] Outsiders cannot read or write another household (pgTAP + integration)
- [x] No self-elevation of role (pgTAP + integration)
- [x] Anonymous access denied (integration)
- [x] Invite tokens hashed; `token_hash` not selectable by clients
- [x] No service-role key in the client bundle
- [x] `.env` gitignored
- [ ] Hosted auth: email confirmation on, redirect URLs restricted to `onehome://**`
- [x] Write rate limits (pgTAP + stress test)
- [x] Account deletion and data export (pgTAP + integration)
- [x] Isolation holds under load: 0 leaks across 31,725 requests (stress test)
- [ ] Run Supabase security advisors after each deploy
- [ ] Leaked-password protection (Supabase Auth setting)
