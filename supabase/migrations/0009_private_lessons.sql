-- Private lessons: members request one in the app, or Danny (or a coach) books one for a dancer.
-- Scheduled privates show on that dancer's calendar.
-- Paste this whole file into the Supabase SQL Editor and press Run. Safe to run once.

create table if not exists public.private_lessons (
  id uuid primary key default gen_random_uuid(),
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  instructor text not null default 'either' check (instructor in ('danny', 'mayra', 'either')),
  status text not null default 'requested' check (status in ('requested', 'scheduled', 'done', 'cancelled')),
  starts_at timestamptz,
  duration_min int not null default 60 check (duration_min between 15 and 240),
  focus text check (focus is null or length(focus) <= 500),
  availability text check (availability is null or length(availability) <= 500),
  share_with text check (share_with is null or length(share_with) <= 120),
  requested_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'scheduled' or starts_at is not null)
);

create index if not exists private_lessons_dancer_idx on public.private_lessons (dancer_id);
create index if not exists private_lessons_start_idx on public.private_lessons (starts_at);

alter table public.private_lessons enable row level security;

-- The dancer, their parent, Danny and coaches can see it. Writes go through the functions below.
create policy privates_read on public.private_lessons for select
  using (public.is_staff() or public.can_see_dancer(dancer_id));

grant select on public.private_lessons to authenticated;
revoke all on public.private_lessons from anon;

-- Member asks for a private for themselves or their child.
create or replace function public.request_private(
  p_dancer uuid, p_instructor text, p_availability text, p_focus text default null, p_share_with text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.can_see_dancer(p_dancer) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_availability, ''))) = 0 then raise exception 'add the days and times that work for you'; end if;
  insert into private_lessons (dancer_id, instructor, availability, focus, share_with, requested_by)
  values (p_dancer, coalesce(p_instructor, 'either'), trim(p_availability), nullif(trim(p_focus), ''), nullif(trim(p_share_with), ''), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- Danny (or a coach) books a private straight onto a dancer's calendar.
create or replace function public.book_private(
  p_dancer uuid, p_starts_at timestamptz, p_duration int, p_instructor text, p_focus text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_starts_at is null then raise exception 'pick a date and time'; end if;
  insert into private_lessons (dancer_id, instructor, status, starts_at, duration_min, focus, requested_by)
  values (p_dancer, coalesce(p_instructor, 'danny'), 'scheduled', p_starts_at, coalesce(p_duration, 60), nullif(trim(p_focus), ''), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- Approve a request (or move a booked private) by giving it a time.
create or replace function public.schedule_private(p_id uuid, p_starts_at timestamptz, p_instructor text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_starts_at is null then raise exception 'pick a date and time'; end if;
  update private_lessons
     set starts_at = p_starts_at, status = 'scheduled', instructor = coalesce(p_instructor, instructor), updated_at = now()
   where id = p_id;
end $$;

create or replace function public.set_private_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  select dancer_id into d from private_lessons where id = p_id;
  if d is null then raise exception 'not found'; end if;
  if p_status not in ('done', 'cancelled') then raise exception 'bad status'; end if;
  -- Members may cancel their own request before it's scheduled; everything else is staff only.
  if not (public.is_staff()
          or (p_status = 'cancelled' and public.can_see_dancer(d)
              and exists (select 1 from private_lessons where id = p_id and status = 'requested'))) then
    raise exception 'forbidden';
  end if;
  update private_lessons set status = p_status, updated_at = now() where id = p_id;
end $$;

revoke execute on function public.request_private(uuid, text, text, text, text),
  public.book_private(uuid, timestamptz, int, text, text),
  public.schedule_private(uuid, timestamptz, text),
  public.set_private_status(uuid, text) from public, anon;
grant execute on function public.request_private(uuid, text, text, text, text),
  public.book_private(uuid, timestamptz, int, text, text),
  public.schedule_private(uuid, timestamptz, text),
  public.set_private_status(uuid, text) to authenticated;
