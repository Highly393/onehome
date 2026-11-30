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
- No AI provider is wired up. The assistant screen says so; nothing is sent to external AI services.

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

## Review checklist

- [x] RLS on every public table (pgTAP asserts)
- [x] Outsiders cannot read or write another household (pgTAP + integration)
- [x] No self-elevation of role (pgTAP + integration)
- [x] Anonymous access denied (integration)
- [x] Invite tokens hashed; `token_hash` not selectable by clients
- [x] No service-role key in the client bundle
- [x] `.env` gitignored
- [ ] Hosted auth: email confirmation on, redirect URLs restricted to `onehome://**`
- [ ] Run Supabase security advisors after each deploy
- [ ] Leaked-password protection (Supabase Auth setting)
