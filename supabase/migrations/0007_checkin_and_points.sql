-- QR check-in, attendance and the points leaderboard.
-- Paste this whole file into the Supabase SQL Editor and press Run. Run it once.
--
-- How check-in works
--   * A screen at the studio (Danny's or a coach's phone/tablet, signed in) shows a QR code
--     plus the same 6-digit code. The code changes every 30 seconds and is made from a secret
--     that never leaves the database, so a photo or screenshot of it stops working within a minute.
--   * Members scan it (or type the 6 digits) in the app. check_in() finds the class that is open
--     right now for that dancer and records "on time" or "late".
--   * If the studio location is set, the phone's location is checked too. A check-in from far away,
--     or with location turned off, is saved as "needs review": it earns no points until Danny or a
--     coach approves it.
--   * Team practices that a team member didn't check in to count as absent once the class is over,
--     unless a staff member marked them excused or cancelled that class date.
--
-- Points (Danny can change the numbers in studio_settings)
--   on time +10, late +4, absent (no notice) -5, excused 0, plus staff-awarded points for
--   homework turned in early, quizzes and bonuses. Points count from the season start date.
--
-- Reminder: this project's Data API does not auto-grant, so every table has explicit GRANTs.

create extension if not exists pgcrypto with schema extensions;

-- ---------- helpers ----------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role('owner') or public.has_role('coach')
$$;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- Lead / follow, so Danny can balance partners when picking performers.
alter table public.dancers add column if not exists dance_role text
  check (dance_role is null or dance_role in ('lead', 'follow', 'both'));

-- ---------- settings (one row) ----------
create table public.studio_settings (
  id boolean primary key default true check (id),
  timezone text not null default 'America/Denver',
  studio_lat double precision,
  studio_lng double precision,
  radius_m int not null default 250 check (radius_m between 50 and 5000),
  late_after_min int not null default 5 check (late_after_min between 0 and 60),
  opens_before_min int not null default 60 check (opens_before_min between 5 and 240),
  season_start date not null default current_date,
  show_leaderboard boolean not null default true,
  pts_on_time int not null default 10,
  pts_late int not null default 4,
  pts_absent int not null default -5,
  pts_excused int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.studio_settings (id) values (true) on conflict do nothing;

-- The code secret. No policies and no grants: only the functions below can read it.
create table public.checkin_secret (
  id boolean primary key default true check (id),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into public.checkin_secret (id) values (true) on conflict do nothing;

-- Failed code attempts, for rate limiting. Functions only.
create table public.checkin_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index checkin_attempts_idx on public.checkin_attempts (user_id, at);

-- ---------- attendance ----------
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  session_id uuid not null references public.weekly_sessions (id) on delete cascade,
  class_date date not null,
  status text not null check (status in ('on_time', 'late', 'absent', 'excused')),
  checked_in_at timestamptz,
  source text not null check (source in ('scan', 'staff')),
  review text not null default 'ok' check (review in ('ok', 'needs_review')),
  review_reason text,
  distance_m int,
  recorded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dancer_id, session_id, class_date)
);
create index attendance_date_idx on public.attendance (class_date);

-- A class date that didn't happen (holiday, studio closed). Nobody is marked absent for it.
create table public.class_cancellations (
  session_id uuid not null references public.weekly_sessions (id) on delete cascade,
  class_date date not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (session_id, class_date)
);

-- Points for homework, quizzes and bonuses. Future homework/quiz features write here too.
create table public.point_awards (
  id uuid primary key default gen_random_uuid(),
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  points int not null check (points between -100 and 100 and points <> 0),
  category text not null check (category in ('homework_early', 'homework', 'quiz', 'bonus', 'penalty')),
  note text check (note is null or length(note) <= 200),
  awarded_on date not null default current_date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index point_awards_dancer_idx on public.point_awards (dancer_id, awarded_on);

-- ---------- RLS ----------
alter table public.studio_settings enable row level security;
alter table public.checkin_secret enable row level security;
alter table public.checkin_attempts enable row level security;
alter table public.attendance enable row level security;
alter table public.class_cancellations enable row level security;
alter table public.point_awards enable row level security;

create policy settings_read on public.studio_settings for select using (public.is_member() or public.is_staff());
create policy settings_owner_update on public.studio_settings for update using (public.is_owner()) with check (public.is_owner());

create policy attendance_read on public.attendance for select using (public.is_staff() or public.can_see_dancer(dancer_id));
-- attendance writes go through check_in() and the staff functions below.

create policy cancellations_read on public.class_cancellations for select using (public.is_member() or public.is_staff());

create policy awards_read on public.point_awards for select using (public.is_staff() or public.can_see_dancer(dancer_id));
create policy awards_staff_insert on public.point_awards for insert with check (public.is_staff());
create policy awards_staff_delete on public.point_awards for delete using (public.is_staff());

grant select on public.studio_settings, public.attendance, public.class_cancellations, public.point_awards to authenticated;
grant update (timezone, radius_m, late_after_min, opens_before_min, season_start, show_leaderboard,
  pts_on_time, pts_late, pts_absent, pts_excused, updated_at) on public.studio_settings to authenticated;
grant insert, delete on public.point_awards to authenticated;
revoke all on public.studio_settings, public.checkin_secret, public.checkin_attempts, public.attendance,
  public.class_cancellations, public.point_awards from anon;
revoke all on public.checkin_secret, public.checkin_attempts from authenticated;

-- ---------- internal: rotating code ----------
create or replace function public._checkin_bucket()
returns bigint language sql stable as $$ select floor(extract(epoch from clock_timestamp()) / 30)::bigint $$;

create or replace function public._checkin_code(p_bucket bigint)
returns text language sql stable security definer set search_path = public, extensions as $$
  select lpad(((('x' || substr(encode(extensions.hmac(convert_to(p_bucket::text, 'UTF8'), s.secret, 'sha256'), 'hex'), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0')
  from public.checkin_secret s where s.id
$$;

create or replace function public._studio_now()
returns timestamp language sql stable security definer set search_path = public as $$
  select clock_timestamp() at time zone (select timezone from studio_settings where id)
$$;

create or replace function public._points(p_status text, p_review text)
returns int language sql stable security definer set search_path = public as $$
  select case
    when p_status in ('on_time', 'late') and p_review <> 'ok' then 0
    when p_status = 'on_time' then s.pts_on_time
    when p_status = 'late' then s.pts_late
    when p_status = 'absent' then s.pts_absent
    else s.pts_excused end
  from studio_settings s where s.id
$$;

-- Every class occurrence that counts, from p_from to p_to (studio dates):
-- each check-in or staff mark, plus an "absent" for each finished team practice a team member missed.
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

revoke execute on function public._checkin_bucket(), public._checkin_code(bigint), public._studio_now(),
  public._points(text, text), public._attendance_ledger(date, date) from public, anon, authenticated;

-- ---------- staff: the check-in screen ----------
create or replace function public.checkin_display()
returns jsonb language plpgsql security definer set search_path = public as $$
declare b bigint := public._checkin_bucket(); s studio_settings;
begin
  if not public.is_staff() then raise exception 'Only Danny or a coach can open the check-in screen.'; end if;
  select * into s from studio_settings where id;
  return jsonb_build_object(
    'code', public._checkin_code(b),
    'seconds_left', 30 - (floor(extract(epoch from clock_timestamp()))::bigint % 30),
    'location_set', s.studio_lat is not null,
    'timezone', s.timezone,
    'studio_today', public._studio_now()::date
  );
end $$;

-- Owner: "this device is at the studio" -> saves location and the device's time zone.
create or replace function public.set_studio_location(p_lat double precision, p_lng double precision, p_timezone text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180 then raise exception 'bad location'; end if;
  perform now() at time zone p_timezone;  -- errors on an unknown time zone
  update studio_settings set studio_lat = p_lat, studio_lng = p_lng, timezone = p_timezone, updated_at = now() where id;
end $$;

-- ---------- members: check in ----------
create or replace function public.check_in(
  p_code text,
  p_dancer uuid default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy double precision default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b bigint := public._checkin_bucket();
  s studio_settings;
  v_dancer uuid;
  v_now timestamp;
  v_day date;
  v_time time;
  sess weekly_sessions;
  v_status text;
  v_late int;
  v_review text := 'ok';
  v_reason text;
  v_dist int;
begin
  if uid is null or not public.is_member() then raise exception 'Sign in with an approved account to check in.'; end if;
  select * into s from studio_settings where id;

  -- Code problems are returned, not raised, so the failed attempt is saved for the rate limit.
  if (select count(*) from checkin_attempts where user_id = uid and at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('error', 'Too many wrong codes. Wait a few minutes, then scan again.');
  end if;
  if p_code is null or trim(p_code) not in (public._checkin_code(b), public._checkin_code(b - 1)) then
    insert into checkin_attempts (user_id) values (uid);
    delete from checkin_attempts where at < now() - interval '1 day';
    return jsonb_build_object('error', 'That code has expired. Scan the code on the studio screen again.');
  end if;

  -- Which dancer: your own record, or one of your kids.
  if p_dancer is null then
    select id into v_dancer from dancers where user_id = uid and status = 'approved';
    if v_dancer is null then raise exception 'There is no dancer on this account to check in.'; end if;
  else
    if not exists (select 1 from dancers d where d.id = p_dancer and d.status = 'approved'
                   and (d.user_id = uid or exists (select 1 from guardian_links g where g.dancer_id = d.id and g.guardian_id = uid))) then
      raise exception 'You can only check in yourself or your own dancers.';
    end if;
    v_dancer := p_dancer;
  end if;

  v_now := public._studio_now();
  v_day := v_now::date;
  v_time := v_now::time;

  -- The earliest open class today this dancer can attend and hasn't checked in to yet.
  select ws.* into sess
  from weekly_sessions ws
  where ws.weekday = extract(dow from v_day)
    and (ws.active_from is null or v_day >= ws.active_from)
    and (ws.active_until is null or v_day <= ws.active_until)
    and (ws.team_id is null or exists (select 1 from team_memberships m where m.team_id = ws.team_id and m.dancer_id = v_dancer))
    and not exists (select 1 from class_cancellations c where c.session_id = ws.id and c.class_date = v_day)
    and v_now >= v_day + ws.start_time - make_interval(mins => s.opens_before_min)
    and v_now <= v_day + ws.start_time + coalesce(ws.end_time - ws.start_time, interval '90 minutes')
    and not exists (select 1 from attendance a where a.dancer_id = v_dancer and a.session_id = ws.id
                    and a.class_date = v_day and a.status in ('on_time', 'late'))
  order by ws.start_time
  limit 1;

  if sess.id is null then
    if exists (select 1 from attendance a where a.dancer_id = v_dancer and a.class_date = v_day and a.status in ('on_time', 'late')) then
      return jsonb_build_object('already', true);
    end if;
    raise exception 'No class is open for check-in right now. Check-in opens % minutes before class.', s.opens_before_min;
  end if;

  v_late := greatest(0, floor(extract(epoch from (v_now - (v_day + sess.start_time))) / 60)::int);
  v_status := case when v_late <= s.late_after_min then 'on_time' else 'late' end;

  -- Location check, only when the studio location is set.
  if s.studio_lat is not null then
    if p_lat is null or p_lng is null then
      v_review := 'needs_review'; v_reason := 'Location was off';
    else
      v_dist := round(2 * 6371000 * asin(sqrt(
        power(sin(radians(p_lat - s.studio_lat) / 2), 2) +
        cos(radians(s.studio_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.studio_lng) / 2), 2))));
      if v_dist - least(coalesce(p_accuracy, 0), 1000) > s.radius_m then
        v_review := 'needs_review'; v_reason := 'Phone was ' || v_dist || ' m from the studio';
      end if;
    end if;
  end if;

  insert into attendance (dancer_id, session_id, class_date, status, checked_in_at, source, review, review_reason, distance_m, recorded_by)
  values (v_dancer, sess.id, v_day, v_status, now(), 'scan', v_review, v_reason, v_dist, uid)
  on conflict (dancer_id, session_id, class_date) do update
    set status = excluded.status, checked_in_at = excluded.checked_in_at, source = 'scan', review = excluded.review,
        review_reason = excluded.review_reason, distance_m = excluded.distance_m, recorded_by = uid, updated_at = now();

  return jsonb_build_object(
    'status', v_status, 'minutes_late', v_late, 'review', v_review,
    'session', sess.title, 'start_time', sess.start_time,
    'dancer', (select full_name from dancers where id = v_dancer)
  );
end $$;

-- ---------- staff: roster, marks, review ----------
create or replace function public.day_roster(p_date date)
returns table (
  session_id uuid, title text, start_time time, end_time time, team_name text, cancelled boolean,
  dancer_id uuid, full_name text, status text, checked_in_at timestamptz, review text, review_reason text,
  distance_m int, attendance_id uuid
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return query
  with s as (
    select ws.* from weekly_sessions ws
    where ws.weekday = extract(dow from p_date)
      and (ws.active_from is null or p_date >= ws.active_from)
      and (ws.active_until is null or p_date <= ws.active_until)
  ),
  people as (
    select s.id as sid, m.dancer_id as did from s
    join team_memberships m on m.team_id = s.team_id
    join dancers d on d.id = m.dancer_id and d.status = 'approved'
    union
    select a.session_id, a.dancer_id from attendance a join s on s.id = a.session_id where a.class_date = p_date
  )
  select s.id, s.title, s.start_time, s.end_time, t.name,
         exists (select 1 from class_cancellations c where c.session_id = s.id and c.class_date = p_date),
         p.did, d.full_name, a.status, a.checked_in_at, a.review, a.review_reason, a.distance_m, a.id
  from s
  left join teams t on t.id = s.team_id
  left join people p on p.sid = s.id
  left join dancers d on d.id = p.did
  left join attendance a on a.session_id = s.id and a.dancer_id = p.did and a.class_date = p_date
  order by s.start_time, s.title, d.full_name;
end $$;

-- p_status null clears the mark (a team member with no mark counts as absent once class is over).
create or replace function public.set_attendance(p_dancer uuid, p_session uuid, p_date date, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_status is null then
    delete from attendance where dancer_id = p_dancer and session_id = p_session and class_date = p_date;
    return;
  end if;
  if p_status not in ('on_time', 'late', 'absent', 'excused') then raise exception 'bad status'; end if;
  insert into attendance (dancer_id, session_id, class_date, status, source, review, recorded_by)
  values (p_dancer, p_session, p_date, p_status, 'staff', 'ok', auth.uid())
  on conflict (dancer_id, session_id, class_date) do update
    set status = excluded.status, review = 'ok', review_reason = null, recorded_by = auth.uid(), updated_at = now(),
        source = case when attendance.status = excluded.status then attendance.source else 'staff' end;
end $$;

create or replace function public.approve_checkin(p_attendance uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  update attendance set review = 'ok', updated_at = now() where id = p_attendance;
end $$;

create or replace function public.set_class_cancelled(p_session uuid, p_date date, p_cancelled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_cancelled then
    insert into class_cancellations (session_id, class_date) values (p_session, p_date) on conflict do nothing;
  else
    delete from class_cancellations where session_id = p_session and class_date = p_date;
  end if;
end $$;

create or replace function public.set_dance_role(p_dancer uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_role is not null and p_role not in ('lead', 'follow', 'both') then raise exception 'bad role'; end if;
  update dancers set dance_role = p_role, updated_at = now() where id = p_dancer;
end $$;

-- ---------- leaderboard ----------
-- Staff see every approved dancer with full counts. Members see the top 5 on their own
-- teams (names, points, rank) plus themselves and their kids, with full counts only for those.
create or replace function public.leaderboard(p_team uuid default null)
returns table (
  dancer_id uuid, full_name text, dance_role text, team_names text, points int, rank int, total int,
  on_time int, late int, absent int, excused int, review int, bonus int, is_mine boolean
) language plpgsql stable security definer set search_path = public as $$
declare
  staff boolean := public.is_staff();
  s studio_settings;
begin
  select * into s from studio_settings where id;
  if not staff and not (public.is_member() and s.show_leaderboard) then
    raise exception 'The leaderboard isn''t open yet.';
  end if;
  return query
  with visible as (
    select d.id, d.full_name, d.dance_role, public.can_see_dancer(d.id) as mine
    from dancers d
    where d.status = 'approved'
      and (p_team is null or exists (select 1 from team_memberships m where m.dancer_id = d.id and m.team_id = p_team))
      and (staff or exists (
        select 1 from team_memberships m
        join team_memberships mine on mine.team_id = m.team_id and public.can_see_dancer(mine.dancer_id)
        where m.dancer_id = d.id))
  ),
  led as (
    select l.dancer_id, l.status, l.review, public._points(l.status, l.review) as pts
    from public._attendance_ledger(s.season_start, public._studio_now()::date) l
  ),
  agg as (
    select v.id, v.full_name, v.dance_role, v.mine,
      coalesce((select sum(pts) from led where led.dancer_id = v.id), 0)::int as att_pts,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'on_time' and led.review = 'ok')::int as n_on,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'late' and led.review = 'ok')::int as n_late,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'absent')::int as n_abs,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'excused')::int as n_exc,
      (select count(*) from led where led.dancer_id = v.id and led.review <> 'ok')::int as n_rev,
      coalesce((select sum(pa.points) from point_awards pa where pa.dancer_id = v.id and pa.awarded_on >= s.season_start), 0)::int as bonus_pts,
      (select string_agg(t.name, ', ' order by t.name) from team_memberships m join teams t on t.id = m.team_id where m.dancer_id = v.id) as tnames
    from visible v
  )
  , ranked as (
    select a.*, (a.att_pts + a.bonus_pts) as pts,
      (rank() over (order by a.att_pts + a.bonus_pts desc))::int as rnk,
      (count(*) over ())::int as n_total
    from agg a
  )
  select r.id, r.full_name, r.dance_role, r.tnames, r.pts, r.rnk, r.n_total,
    case when staff or r.mine then r.n_on end,
    case when staff or r.mine then r.n_late end,
    case when staff or r.mine then r.n_abs end,
    case when staff or r.mine then r.n_exc end,
    case when staff or r.mine then r.n_rev end,
    case when staff or r.mine then r.bonus_pts end,
    r.mine
  from ranked r
  -- Members see only the top 5 plus their own (and their kids') row, so nobody sees
  -- the bottom of the board. Staff see everyone.
  where staff or r.mine or r.rnk <= 5
  order by 5 desc, r.full_name;
end $$;

-- One dancer's season, newest first: every class and every award.
create or replace function public.points_history(p_dancer uuid)
returns table (on_date date, kind text, label text, status text, review text, points int, ref_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare s studio_settings;
begin
  if not (public.is_staff() or public.can_see_dancer(p_dancer)) then raise exception 'forbidden'; end if;
  select * into s from studio_settings where id;
  return query
  select l.class_date, 'class'::text, ws.title, l.status, l.review, public._points(l.status, l.review), l.attendance_id
  from public._attendance_ledger(s.season_start, public._studio_now()::date) l
  join weekly_sessions ws on ws.id = l.session_id
  where l.dancer_id = p_dancer
  union all
  select pa.awarded_on, 'award'::text, coalesce(pa.note, pa.category), pa.category, 'ok'::text, pa.points, pa.id
  from point_awards pa
  where pa.dancer_id = p_dancer and pa.awarded_on >= s.season_start
  order by 1 desc, 3;
end $$;

revoke execute on function public.checkin_display(), public.set_studio_location(double precision, double precision, text),
  public.check_in(text, uuid, double precision, double precision, double precision), public.day_roster(date),
  public.set_attendance(uuid, uuid, date, text), public.approve_checkin(uuid), public.set_class_cancelled(uuid, date, boolean),
  public.set_dance_role(uuid, text), public.leaderboard(uuid), public.points_history(uuid) from public, anon;
grant execute on function public.checkin_display(), public.set_studio_location(double precision, double precision, text),
  public.check_in(text, uuid, double precision, double precision, double precision), public.day_roster(date),
  public.set_attendance(uuid, uuid, date, text), public.approve_checkin(uuid), public.set_class_cancelled(uuid, date, boolean),
  public.set_dance_role(uuid, text), public.leaderboard(uuid), public.points_history(uuid) to authenticated;
