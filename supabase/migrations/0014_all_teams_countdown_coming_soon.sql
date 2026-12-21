-- 1. Every approved member can see every team's practice times and team names, so the Schedule
--    can show the whole studio with their own team highlighted. Rosters (who is on which team)
--    stay private: team_memberships is unchanged. Personal calendar feeds still only carry the
--    member's own teams (calendar_feed checks can_see_team_item itself).
-- 2. events.countdown: show "X days to go" for big competition events.
-- 3. teams.coming_soon: a teaser card with no practices (e.g. Bachata Ladies Team).
-- 4. Albuquerque: full pass price with code TRAVEL20.
-- Safe to run twice.

drop policy if exists sessions_read on public.weekly_sessions;
create policy sessions_read on public.weekly_sessions for select
  using (public.is_owner() or public.is_member());

drop policy if exists teams_read on public.teams;
create policy teams_read on public.teams for select
  using (public.is_owner() or public.is_member());

alter table public.events add column if not exists countdown boolean not null default false;

alter table public.teams add column if not exists coming_soon boolean not null default false;
alter table public.teams add column if not exists teaser text check (teaser is null or length(teaser) <= 300);

update public.events set countdown = true
 where title in ('ULDC: Ultimate Latin Dance Championship', 'Las Vegas Super Congress: Beyond the Illusion');

insert into public.teams (name, style, coming_soon, teaser)
values ('Bachata Ladies Team', 'Bachata ladies styling', true, 'In the works. Ask Danny if you want in.')
on conflict (name) do nothing;

update public.events
   set details = replace(details, '## Tickets & refunds',
         E'## Full pass\n- $125, or $100 with code TRAVEL20\n- Includes the Saturday social and lesson (not the bootcamp)\n\n## Tickets & refunds'),
       updated_at = now()
 where title = 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender'
   and details not like '%TRAVEL20%';
