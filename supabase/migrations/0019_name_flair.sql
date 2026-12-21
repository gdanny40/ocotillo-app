-- Name flair: an optional emoji or two that Danny can put next to a dancer's name
-- (shown on the leaderboard and their score card). Owner sets it; the dancer can't.
-- Paste this whole file into the Supabase SQL Editor and press Run. Needs 0018. Safe to run twice.

alter table public.dancers add column if not exists flair text;
do $$ begin
  alter table public.dancers add constraint dancers_flair_check check (flair is null or char_length(flair) between 1 and 8);
exception when duplicate_object then null; end $$;

create or replace function public.set_dancer_flair(p_dancer uuid, p_flair text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update dancers set flair = nullif(trim(p_flair), ''), updated_at = now() where id = p_dancer;
end $$;
revoke execute on function public.set_dancer_flair(uuid, text) from public, anon;
grant execute on function public.set_dancer_flair(uuid, text) to authenticated;

drop function if exists public.leaderboard(uuid);
create or replace function public.leaderboard(p_team uuid default null)
returns table (
  dancer_id uuid, full_name text, avatar_path text, flair text, dance_role text, team_names text, points int, rank int, total int,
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
    select d.id, d.full_name, d.flair, d.dance_role, public.can_see_dancer(d.id) as mine,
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
    select v.id, v.full_name, v.avatar, v.flair, v.dance_role, v.mine,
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
  select r.id, r.full_name, r.avatar, r.flair, r.dance_role, r.tnames, r.pts, r.rnk, r.n_total,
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
  order by 7 desc, r.full_name;
end $$;
revoke execute on function public.leaderboard(uuid) from public, anon;
grant execute on function public.leaderboard(uuid) to authenticated;

-- Irvin said yes to the rainbow flag (Danny, 2026-12-20). Only set if he has no flair yet.
update public.dancers set flair = '🏳️‍🌈', updated_at = now()
where flair is null and full_name ilike 'irvin%torres%';

-- Quick check, shown under the Run button:
--   photo_sharing_on = 1 means 0018 ran (members can see each other's photos)
--   members_with_photos = how many people have uploaded a photo in Profile
select
  (select count(*) from pg_policies where policyname = 'avatars_read' and qual like '%is_member%') as photo_sharing_on,
  (select count(*) from public.profiles where avatar_path is not null) as members_with_photos,
  (select string_agg(full_name || ' ' || flair, ', ') from public.dancers where flair is not null) as flair_set;
