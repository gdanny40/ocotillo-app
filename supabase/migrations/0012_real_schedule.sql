-- Real schedule tools: one-off dates, tentative practices, seasons that end.
--  * weekly_sessions.tentative: shown as "Tentative" in the app and calendar apps, and a tentative
--    practice never marks anyone absent. (Check-ins still count if it does happen.)
--  * A one-off practice is a weekly slot whose season starts and ends on the same date.
--  * A skipped date is a row in class_cancellations (already used by Attendance).
-- Then loads Danny's teams and dates for Dec 2026 / Jan 2027 (all times Mountain) and the
-- Albuquerque weekender details.
-- Needs 0007 and 0011. Safe to run twice.

alter table public.weekly_sessions add column if not exists tentative boolean not null default false;

create or replace function public._attendance_ledger(p_from date, p_to date)
returns table (dancer_id uuid, session_id uuid, class_date date, status text, review text, attendance_id uuid)
language sql stable security definer set search_path = public as $$
  with cfg as (select timezone as tz from studio_settings where id),
  occ as (
    select s.id as session_id, d::date as class_date, s.team_id
    from weekly_sessions s
    cross join generate_series(p_from, p_to, interval '1 day') d
    where extract(dow from d) = s.weekday
      and (s.active_from is null or d::date >= s.active_from)
      and (s.active_until is null or d::date <= s.active_until)
      and s.team_id is not null
      and not s.tentative            -- maybe-practices never count as absences
      -- a practice added mid-season doesn't count for dates before it existed
      and d::date >= (s.created_at at time zone (select tz from cfg))::date
      and (d::date + s.start_time + coalesce(s.end_time - s.start_time, interval '90 minutes')) <= public._studio_now()
  ),
  expected as (
    select o.session_id, o.class_date, m.dancer_id
    from occ o
    join team_memberships m on m.team_id = o.team_id
    join dancers dn on dn.id = m.dancer_id and dn.status = 'approved'
    where (m.created_at at time zone (select tz from cfg))::date <= o.class_date
  ),
  actual as (
    select a.* from attendance a where a.class_date between p_from and p_to
  )
  select coalesce(a.dancer_id, e.dancer_id), coalesce(a.session_id, e.session_id), coalesce(a.class_date, e.class_date),
         coalesce(a.status, 'absent'), coalesce(a.review, 'ok'), a.id
  from expected e
  full join actual a on a.dancer_id = e.dancer_id and a.session_id = e.session_id and a.class_date = e.class_date
  where not exists (
    select 1 from class_cancellations c
    where c.session_id = coalesce(a.session_id, e.session_id) and c.class_date = coalesce(a.class_date, e.class_date)
  )
$$;

revoke execute on function public._attendance_ledger(date, date) from public, anon, authenticated;

create or replace function public.calendar_feed(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if p_token is null or length(p_token) < 20 then return null; end if;
  select c.user_id into uid from calendar_tokens c
    join profiles p on p.id = c.user_id and p.status = 'approved'
   where c.token = p_token;
  if uid is null then return null; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);

  return jsonb_build_object(
    'timezone', (select timezone from studio_settings limit 1),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id, 'title', w.title, 'tentative', w.tentative, 'weekday', w.weekday,
        'start_time', w.start_time, 'end_time', w.end_time, 'location', w.location,
        'active_from', w.active_from, 'active_until', w.active_until, 'created_at', w.created_at,
        'cancelled', coalesce((select jsonb_agg(c.class_date) from class_cancellations c where c.session_id = w.id), '[]'::jsonb)))
      from weekly_sessions w where public.can_see_team_item(w.team_id)), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'title', e.title, 'status', e.status, 'starts_on', e.starts_on, 'ends_on', e.ends_on,
        'start_time', e.start_time, 'location', e.location, 'details', e.details, 'link_url', e.link_url))
      from events e where e.starts_on is not null and public.can_see_event(e.id)), '[]'::jsonb)
  );
end $$;

-- ---------- Danny's schedule (2026-12-20) ----------
do $$
declare
  comp uuid; bach uuid; partner uuid; shine uuid;
  sun uuid; tue uuid; loc text;
begin
  -- Competition Team: rename the first team ("Ocotillo Dance Company"), keeping its dancers.
  select id into comp from teams where name = 'Competition Team';
  if comp is null then
    update teams set name = 'Competition Team', style = coalesce(style, 'Salsa On2'), updated_at = now()
     where name = 'Ocotillo Dance Company' returning id into comp;
  end if;
  if comp is null then
    insert into teams (name, style) values ('Competition Team', 'Salsa On2') returning id into comp;
  end if;

  insert into teams (name, style) values ('Bachata Performance Team', 'Bachata partner work') on conflict (name) do nothing;
  insert into teams (name, style) values ('Partnerwork Performance Team', 'Salsa On2, co-ed partner work') on conflict (name) do nothing;
  insert into teams (name, style) values ('Shine Performance Team', 'Footwork and styling') on conflict (name) do nothing;
  select id into bach from teams where name = 'Bachata Performance Team';
  select id into partner from teams where name = 'Partnerwork Performance Team';
  select id into shine from teams where name = 'Shine Performance Team';

  -- The Sunday and Tuesday competition practices Danny already entered: put them on the team.
  update weekly_sessions set team_id = comp, title = 'Competition Team', updated_at = now()
   where (team_id is null or team_id = comp) and active_until is null
     and ((weekday = 0 and start_time = '11:00') or (weekday = 2 and start_time = '18:00'));
  select location into loc from weekly_sessions where team_id = comp and location is not null limit 1;

  select id into sun from weekly_sessions where team_id = comp and weekday = 0 and start_time = '11:00' and active_until is null limit 1;
  if sun is null then
    insert into weekly_sessions (title, weekday, start_time, end_time, location, team_id)
    values ('Competition Team', 0, '11:00', '13:00', loc, comp) returning id into sun;
  end if;
  select id into tue from weekly_sessions where team_id = comp and weekday = 2 and start_time = '18:00' and active_until is null limit 1;
  if tue is null then
    insert into weekly_sessions (title, weekday, start_time, end_time, location, team_id)
    values ('Competition Team', 2, '18:00', '19:00', loc, comp) returning id into tue;
  end if;

  -- Skipped regular dates: Dec 22 (moved to 5-7), Dec 27 + Dec 29 (replaced by tentative ones), Jan 10 (Albuquerque).
  insert into class_cancellations (session_id, class_date) values
    (tue, '2026-12-22'), (sun, '2026-12-27'), (tue, '2026-12-29'), (sun, '2027-01-10')
  on conflict do nothing;

  -- One-off dates (season starts and ends the same day).
  insert into weekly_sessions (title, weekday, start_time, end_time, location, team_id, active_from, active_until, tentative)
  select v.* from (values
    ('Competition Team', 2, time '17:00', time '19:00', loc, comp, date '2026-12-22', date '2026-12-22', false),
    ('Competition Team', 6, time '12:00', time '14:00', loc, comp, date '2026-12-26', date '2026-12-26', true),
    ('Competition Team', 0, time '11:00', time '13:00', loc, comp, date '2026-12-27', date '2026-12-27', true),
    ('Competition Team', 2, time '18:00', time '19:00', loc, comp, date '2026-12-29', date '2026-12-29', true)
  ) as v(title, weekday, start_time, end_time, location, team_id, active_from, active_until, tentative)
  where not exists (select 1 from weekly_sessions w where w.team_id = v.team_id and w.active_from = v.active_from and w.start_time = v.start_time);

  -- January runs (4 sessions each; extend from the Teams screen).
  insert into weekly_sessions (title, weekday, start_time, end_time, location, team_id, active_from, active_until)
  select v.* from (values
    ('Bachata Performance Team', 1, time '18:00', time '19:00', loc, bach, date '2027-01-04', date '2027-01-25'),
    ('Partnerwork Performance Team', 4, time '18:00', time '20:00', loc, partner, date '2027-01-07', date '2027-01-28'),
    ('Shine Performance Team', 6, time '12:00', time '14:00', loc, shine, date '2027-01-16', date '2027-01-30')
  ) as v(title, weekday, start_time, end_time, location, team_id, active_from, active_until)
  where not exists (select 1 from weekly_sessions w where w.team_id = v.team_id and w.weekday = v.weekday and w.start_time = v.start_time);

  -- Albuquerque: Energy & Rhythm's weekender, Fri Jan 8 - Sun Jan 10 (details from Danny).
  update events set
    title = 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender',
    kind = 'event', status = 'going',
    starts_on = '2027-01-08', ends_on = '2027-01-10', start_time = null,
    location = 'Lloyd Shaw Dance Center, 5506 Coal Ave SE, Albuquerque, NM 87108',
    details = $abq$Energy & Rhythm's 5-year anniversary weekend: workshops with 24x world champion Alien Ramirez (Afro-Cuban, Pachanga, Mambo, Bachata, Jazz Fusion), performances and three socials.

## Friday Jan 8 · Kick-off social
- 8 PM – midnight · DJ Gabriel Goza
- Theme: Denim Vibes
- Damacios Bar & Tapas, 722 Central Ave SW
- Not included in passes

## Saturday Jan 9 · Workshops
- 9–10 AM · Alien: Afro-Cuban (all levels)
- 10–11 AM · Alien: Pachanga (all levels)
- 11 AM–12 PM · Alien: Bachata (all levels)
- 12–1 PM · Lunch
- 1–2 PM · Ritmo y Tambor: Mambo shines (all levels)
- 2–3 PM · Energy & Rhythm: LA style salsa
- 3–5 PM · Alien: Bootcamp

## Saturday Jan 9 · Black & Gold social
- 8:30–9:30 PM · Salsa and bachata lesson with Alien Ramirez
- 9:30 PM – 2 AM · DJ Carlos
- Performances: Energy & Rhythm Ladies Team, Energy & Rhythm Men's Team, Alien Ramirez
- Lloyd Shaw Dance Center

## Saturday social tickets (lesson included)
- Early bird $10 until Dec 31
- General $15, Jan 1–8
- At the door $20
- College students $10 with student ID
- Full pass holders: included (bootcamp is not)

## Sunday Jan 10 · Workshops
- 9–10 AM · Heri: Cumbia (all levels)
- 10–11 AM · Alien: Ladies styling
- 11 AM–12 PM · Alien: Bachata (all levels)
- 12–1 PM · Lunch
- 1–2 PM · Energy & Rhythm: Casino rueda
- 2–4 PM · Alien: Bootcamp

## Sunday Jan 10 · Encore social
- 6–8 PM · DJ Carlos
- $5 at the door, open to everyone
- Lloyd Shaw Dance Center

## Tickets & refunds
- No refunds. Tickets are emailed right after payment.
- You can transfer your ticket to someone else until Mon Jan 4: ask Energy & Rhythm.$abq$,
    updated_at = now()
  where title in ('Albuquerque event', 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender');
end $$;
