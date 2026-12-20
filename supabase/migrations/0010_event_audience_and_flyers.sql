-- Events: pick who sees each one (any mix of teams and individual dancers), and attach a flyer.
-- Rule: an event with no audience rows is for everyone. Otherwise only the owner and the
-- listed teams/dancers see it (a dancer's parent sees what their dancer sees).
-- Safe to run more than once.

alter table public.events add column if not exists flyer_path text;

create table if not exists public.event_audience (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  dancer_id uuid references public.dancers (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((team_id is null) <> (dancer_id is null))
);
create unique index if not exists event_audience_team_uq on public.event_audience (event_id, team_id) where team_id is not null;
create unique index if not exists event_audience_dancer_uq on public.event_audience (event_id, dancer_id) where dancer_id is not null;

-- Move the old single-team setting into the new audience list, then stop using it.
insert into public.event_audience (event_id, team_id)
select id, team_id from public.events where team_id is not null
on conflict do nothing;
update public.events set team_id = null where team_id is not null;

create or replace function public.can_see_event(e uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner()
      or (public.is_member() and (
            not exists (select 1 from event_audience a where a.event_id = e)
         or exists (
              select 1 from event_audience a
              where a.event_id = e and (
                   (a.dancer_id is not null and public.can_see_dancer(a.dancer_id))
                or (a.team_id is not null and exists (
                      select 1 from team_memberships m where m.team_id = a.team_id and public.can_see_dancer(m.dancer_id)))
              ))
      ))
$$;
revoke execute on function public.can_see_event(uuid) from public, anon;
grant execute on function public.can_see_event(uuid) to authenticated;

drop policy if exists events_read on public.events;
create policy events_read on public.events for select using (public.can_see_event(id));

alter table public.event_audience enable row level security;
drop policy if exists event_audience_owner on public.event_audience;
create policy event_audience_owner on public.event_audience for all using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.event_audience to authenticated;

-- ---------- Las Vegas details from Danny (2026-12-20) ----------
do $$
begin
  update public.events
     set title = 'Las Vegas Super Congress: Beyond the Illusion',
         starts_on = date '2027-06-30', ends_on = date '2027-07-05',
         location = 'Westgate Resort & Casino, Las Vegas, NV',
         details = 'June 30 – July 1: ULDC competition. July 2 – 5: Super Congress.',
         link_url = 'https://www.mysalsacongress.com',
         updated_at = now()
   where title in ('Las Vegas Salsa Congress', 'Las Vegas Super Congress: Beyond the Illusion');
  if not found then
    insert into public.events (title, kind, status, starts_on, ends_on, location, details, link_url)
    values ('Las Vegas Super Congress: Beyond the Illusion', 'event', 'considering', date '2027-06-30', date '2027-07-05',
            'Westgate Resort & Casino, Las Vegas, NV',
            'June 30 – July 1: ULDC competition. July 2 – 5: Super Congress.', 'https://www.mysalsacongress.com');
  end if;

  if not exists (select 1 from public.events where title = 'ULDC: Ultimate Latin Dance Championship') then
    insert into public.events (title, kind, status, starts_on, ends_on, location, details, link_url)
    values ('ULDC: Ultimate Latin Dance Championship', 'competition', 'considering', date '2027-06-30', date '2027-07-01',
            'Westgate Resort & Casino, Las Vegas, NV',
            'The competition days at the Las Vegas Super Congress.', 'https://www.mysalsacongress.com');
  end if;
end $$;
