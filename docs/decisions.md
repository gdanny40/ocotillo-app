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

## 2026-12-20 (check-in and points)
- **Check-in uses a rotating code, not a printed QR.** A signed-in staff screen at the studio shows a QR and the same
  6-digit code; it changes every 30 seconds and is made from a secret only the database can read, so a photo of it
  stops working within a minute. Wrong codes are rate limited (8 per 10 minutes).
- **Location is a second check, and it flags rather than blocks.** If the studio location is set, a check-in from
  farther than the radius (or with location off) is saved as "needs review" and earns no points until staff approve it.
  Only the distance is stored, never coordinates.
- **Absent is computed, not typed.** A team member with no check-in for a finished team practice counts as absent.
  Staff can mark excused, change any mark, or cancel a class date (holidays). Open classes only count check-ins.
- **Points live in the database** (`studio_settings`): on time +10, late +4, absent -5, excused 0, plus staff awards
  for homework in early, quizzes and bonuses (`point_awards`). The season start date resets the board.
- **Levels:** 1-3 stars, then bronze, silver, gold trophy, then Golden Ocotillo (0 / 50 / 100 / 175 / 275 / 400 / 550).
- **Leaderboard visibility (Danny, for retention):** members see only the top 5 on their teams plus their own row
  (and their kids'), with full counts only for themselves; their own score card is also on Profile. Staff see everything, set each dancer as lead/follow, and can rank leads and follows separately.
- **Onboarding = two records per login.** `welcome` (read welcome, mission, vision, values, inclusion) and
  `team` (signed team agreement, typed name). Stored in `member_agreements` with a version; bumping the
  version in `src/content/onboarding.ts` asks everyone to sign again. Danny signs nothing; coaches read the welcome only.
  Available while pending too. Shown as a dashboard card, not a hard gate.
- **Dues: 3-month (90-day) team commitment, due on the 1st** (changed from 4 on 2026-12-20; agreement v2; owe all 3 months even if they stop; amount TBD before Jan launch;
  grace period 5 days then $25 late fee, set in `DUES`). Card on file + auto-draft comes with Square; the agreement
  is an acknowledgement only for now.
- **Missed class -> make-up private.** Member reports the absence; it stays pending on Home until they request
  a private (Danny, Mayra or either, with availability) and the owner approves it with a time.
- **Make-up privates are paid:** $75 single, $350 for 5. Can be shared with a teammate who missed the same class.
- **Birthdays:** adult dancers give theirs at signup (also enforces 18+ server-side); existing members are asked on the team agreement.
- **Timing (Danny):** check-in opens 15 minutes before class; a scan more than 2 minutes after start is late (Danny chose a 2-minute buffer). Both
  editable under Leaders > Rules. Recommended display: a tablet or laptop at the door, not Danny's phone.
- **Private lessons** (`private_lessons`, migration 0009): members request one (Danny / Mayra / either, availability,
  focus, optional teammate); Danny or a coach approves with a time, or books one straight onto a dancer's calendar.
  Scheduled privates and scheduled make-ups both show on the Schedule calendar. $75 single, $350 for 5.
- 2026-12-21: Members are a **team member** or a **private student** (profiles.member_type, migration 0017). Asked at signup, Danny sets/overrides it on Signups. Private students get Home / Privates / Schedule / News only: no team agreement, check-in, leaderboard, teams or missed-class flow, and their calendar hides team practices.
- **Leaderboard photos (Danny, 2026-12-20):** rows show profile photos. Approved members can now see each other's
  photos (avatars bucket read policy, migration 0018). Under-18 dancers have no login, so always initials.
- **Private students are off the leaderboard** (`profiles.member_type = 'private'`, own login or the parent's).
- **Points start 2026-12-21:** the first schedule load marked everyone absent for the Dec 20 practice, before
  check-in was used. Attendance now has "Excuse everyone not here" per class for the same situation later.
