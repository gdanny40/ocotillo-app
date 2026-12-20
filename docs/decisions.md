# Decisions

## 2026-12-19
- **Login by email code, not SMS.** No per-text cost. Supabase email OTP (6-digit code). Texting can be added later.
- **Open signup, owner approves.** Anyone with the join link signs up; they stay `pending` until Danny approves.
  Replaces the handoff's invite-only flow. Danny then places dancers on teams.
- **Parents are a role.** `parent` joins `owner`, `coach`, `dancer`. A parent account is linked to one or more
  dancer records through `guardian_links`. One parent per dancer for now; the table is many-to-many so a
  second parent can be added without a migration.
- **Dancer records are separate from logins.** A child can exist with no login (parent manages them).
  Dancers must be 18+ to have their own login; anyone under 18 is added by a parent.
- **Roles are never set by the client.** `user_roles` has no client write policy; roles are granted only by
  `approve_member()`, which checks the caller is owner. Profiles can only edit name and phone.
- **PWA, not app store**, for the first release. Service worker caches the static shell only, never member data.
- **Release order:** signups -> team placement -> schedule + team views -> Square payments (sandbox first).

## 2026-12-20
- **Profile photos are for logins only**, so dancers under 18 (added by a parent, no login) never have a photo;
  they show a generic initials avatar. Photos visible to the member and owner. Showing teammates' photos
  comes with the team roster view.
