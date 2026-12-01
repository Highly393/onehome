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

**Not end-to-end encrypted.** Chat and library content can be read by the database operator. Adding E2E encryption would need per-device keys and key backup, and the database could no longer enforce who sees what, so it hasn't been done. The privacy policy says this plainly.

## Roles

| Role | Can do |
| --- | --- |
| owner | everything, including transfer ownership and delete household |
| admin | manage members (except other admins), invitations, all content |
| adult | create and edit shared content |
| teen | create content, assign tasks only to self |
| child | view, complete own tasks; cannot edit other fields |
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
