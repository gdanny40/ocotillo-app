-- Personal calendar subscription (Google / Apple / Outlook).
-- Each member gets a private, unguessable link. Their calendar app fetches it every few hours
-- through /api/calendar, which calls calendar_feed(token). The feed holds exactly what that
-- member sees in the app: their teams' weekly classes (minus cancelled dates) and their events.
-- Needs 0007 (studio_settings, class_cancellations) and 0010 (can_see_event). Safe to run twice.

create table if not exists public.calendar_tokens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);
-- No policies and no table grants: only the functions below touch it.
alter table public.calendar_tokens enable row level security;

-- The signed-in member's link token (made on first use).
create or replace function public.my_calendar_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if not public.is_member() then raise exception 'not an approved member'; end if;
  insert into calendar_tokens (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select token into t from calendar_tokens where user_id = auth.uid();
  return t;
end $$;

-- New link; the old one stops working (for a link that got shared by mistake).
create or replace function public.reset_calendar_token()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare t text;
begin
  if not public.is_member() then raise exception 'not an approved member'; end if;
  delete from calendar_tokens where user_id = auth.uid();
  insert into calendar_tokens (user_id) values (auth.uid()) returning token into t;
  return t;
end $$;

-- Called with the public anon key by /api/calendar. Returns null for an unknown token or a
-- member who is no longer approved. Runs the same visibility checks as the app by acting as
-- that member for the rest of this transaction only.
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
        'id', w.id, 'title', w.title, 'weekday', w.weekday,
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

revoke execute on function public.my_calendar_token(), public.reset_calendar_token(), public.calendar_feed(text) from public;
grant execute on function public.my_calendar_token(), public.reset_calendar_token() to authenticated;
grant execute on function public.calendar_feed(text) to anon, authenticated;
