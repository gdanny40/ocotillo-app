-- Leaderboard polish (Danny, 2026-12-20):
--   1. Profile photos on leaderboard rows. Approved members can now see each other's photos
--      (until now only the person and Danny could). Under-18 dancers never have a photo.
--   2. Private students (profiles.member_type = 'private') are left off the leaderboard.
--      The column is added here too, exactly as 0017 adds it, so the two run in either order.
--   3. Staff can excuse everyone who didn't check in to one class with one tap.
--   4. Points start Dec 21, 2026, so nobody carries a "missed" from Dec 20, before check-in was in use.
-- Paste this whole file into the Supabase SQL Editor and press Run. Safe to run twice. Needs 0007 and 0012.

-- ---------- 1. photos ----------
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (
    (storage.foldername(name))[1] = auth.uid()::text or public.is_owner() or public.is_staff() or public.is_member()));

-- ---------- 2. private students ----------
alter table public.profiles add column if not exists member_type text not null default 'team';

-- A dancer is a private student when their own login, or the parent who added them, is one.
create or replace function public._dancer_is_private(d uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from dancers dn
    join profiles p on p.id = dn.user_id or p.id in (select g.guardian_id from guardian_links g where g.dancer_id = dn.id)
    where dn.id = d and p.member_type = 'private'
  )
$$;
revoke execute on function public._dancer_is_private(uuid) from public, anon, authenticated;

drop function if exists public.leaderboard(uuid);
create or replace function public.leaderboard(p_team uuid default null)
returns table (
  dancer_id uuid, full_name text, avatar_path text, dance_role text, team_names text, points int, rank int, total int,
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
    select d.id, d.full_name, d.dance_role, public.can_see_dancer(d.id) as mine,
      -- adults with their own login only; dancers added by a parent (under 18) never have a photo
      (select p.avatar_path from profiles p where p.id = d.user_id) as avatar
    from dancers d
    where d.status = 'approved'
      and not public._dancer_is_private(d.id)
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
    select v.id, v.full_name, v.avatar, v.dance_role, v.mine,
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
  select r.id, r.full_name, r.avatar, r.dance_role, r.tnames, r.pts, r.rnk, r.n_total,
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
  order by 6 desc, r.full_name;
end $$;
revoke execute on function public.leaderboard(uuid) from public, anon;
grant execute on function public.leaderboard(uuid) to authenticated;

-- ---------- 3. excuse a whole class ----------
-- Marks every team member with no check-in for that class date as excused.
create or replace function public.excuse_class(p_session uuid, p_date date)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  insert into attendance (dancer_id, session_id, class_date, status, source, review, recorded_by)
  select m.dancer_id, p_session, p_date, 'excused', 'staff', 'ok', auth.uid()
  from weekly_sessions s
  join team_memberships m on m.team_id = s.team_id
  join dancers d on d.id = m.dancer_id and d.status = 'approved'
  where s.id = p_session
  on conflict (dancer_id, session_id, class_date) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.excuse_class(uuid, date) from public, anon;
grant execute on function public.excuse_class(uuid, date) to authenticated;

-- ---------- 4. fresh start ----------
update public.studio_settings set season_start = date '2026-12-21', updated_at = now()
where id and season_start < date '2026-12-21';
