-- News feed + calendar.
--   announcements   : posts from Danny (text, optional flyer image, optional link to an event)
--   events          : one-off dates (congresses, socials, shows). Dates may be TBA.
--   weekly_sessions : the repeating weekly schedule (classes, team practices)
--   storage 'flyers': private bucket, owner uploads, approved members read via signed URLs.
-- Owner (Danny) writes everything. Approved members read. Team-only items are visible
-- to that team (dancers on it, their parents) plus the owner.
-- Reminder: this project's Data API does not auto-grant, so every table has explicit GRANTs.

-- ---------- helpers ----------
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and status = 'approved')
$$;

-- True when the item is company-wide (no team) or the user can see a dancer on that team.
create or replace function public.can_see_team_item(t uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner()
      or (public.is_member() and (
            t is null
         or exists (select 1 from team_memberships m where m.team_id = t and public.can_see_dancer(m.dancer_id))
      ))
$$;

revoke execute on function public.is_member(), public.can_see_team_item(uuid) from public, anon;
grant execute on function public.is_member(), public.can_see_team_item(uuid) to authenticated;

-- ---------- tables ----------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  kind text not null default 'event' check (kind in ('event', 'social', 'competition', 'show', 'workshop')),
  -- 'going' = confirmed, 'considering' = we're leaning toward it
  status text not null default 'going' check (status in ('going', 'considering')),
  starts_on date,               -- null = date TBA
  ends_on date,                 -- null = single day
  start_time time,              -- local time, optional
  location text,
  details text check (length(details) <= 4000),
  link_url text check (link_url is null or link_url ~* '^https?://'),
  team_id uuid references public.teams (id) on delete cascade,  -- null = whole company
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or (starts_on is not null and ends_on >= starts_on))
);

create table public.weekly_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  weekday smallint not null check (weekday between 0 and 6),  -- 0 = Sunday
  start_time time not null,
  end_time time,
  location text,
  team_id uuid references public.teams (id) on delete cascade,  -- null = open to all members
  active_from date,             -- optional season start
  active_until date,            -- optional season end
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or end_time > start_time)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 140),
  body text check (length(body) <= 4000),
  flyer_path text,
  event_id uuid references public.events (id) on delete set null,
  team_id uuid references public.teams (id) on delete cascade,  -- null = whole company
  pinned boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index announcements_created_idx on public.announcements (pinned desc, created_at desc);
create index events_starts_idx on public.events (starts_on);

-- ---------- RLS ----------
alter table public.events enable row level security;
alter table public.weekly_sessions enable row level security;
alter table public.announcements enable row level security;

create policy events_read on public.events for select using (public.can_see_team_item(team_id));
create policy events_owner_write on public.events for all using (public.is_owner()) with check (public.is_owner());

create policy sessions_read on public.weekly_sessions for select using (public.can_see_team_item(team_id));
create policy sessions_owner_write on public.weekly_sessions for all using (public.is_owner()) with check (public.is_owner());

create policy announcements_read on public.announcements for select using (public.can_see_team_item(team_id));
create policy announcements_owner_write on public.announcements for all using (public.is_owner()) with check (public.is_owner());

grant select, insert, update, delete on public.events, public.weekly_sessions, public.announcements to authenticated;

-- ---------- flyer images ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flyers', 'flyers', false, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

create policy flyers_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'flyers' and public.is_owner());
create policy flyers_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'flyers' and public.is_owner()) with check (bucket_id = 'flyers' and public.is_owner());
create policy flyers_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'flyers' and public.is_owner());
create policy flyers_member_read on storage.objects for select to authenticated
  using (bucket_id = 'flyers' and (public.is_owner() or public.is_member()));

-- ---------- starter events (Danny can edit or delete these in the app) ----------
insert into public.events (title, kind, status, starts_on, ends_on, location, details)
values
  ('Albuquerque event', 'event', 'considering', date '2027-01-08', date '2027-01-09',
   'Albuquerque, NM', 'Placeholder from Danny: rename with the event''s real name and details.'),
  ('Las Vegas Salsa Congress', 'event', 'considering', null, null,
   'Las Vegas, NV', 'The big one we''re aiming for. Dates to be confirmed.');
