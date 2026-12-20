-- Onboarding agreements and missed-class make-up privates.
-- Paste this whole file into the Supabase SQL Editor and press Run. Safe to run once.

-- ---------- Agreements ----------
-- One row each time a member reads/signs an agreement version.
-- 'welcome' = read the welcome, mission, vision and values.
-- 'team'    = signed the team agreement (dues, attendance, make-up privates).
-- When the wording changes, the app bumps the version and members are asked to sign again.
create table if not exists public.member_agreements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  agreement text not null check (agreement in ('welcome', 'team')),
  version int not null check (version > 0),
  signed_name text check (signed_name is null or length(trim(signed_name)) between 1 and 120),
  signed_at timestamptz not null default now(),
  primary key (user_id, agreement, version)
);

alter table public.member_agreements enable row level security;

create policy agreements_read on public.member_agreements for select
  using (user_id = auth.uid() or public.is_owner());
-- Members sign for themselves only. No update or delete: a signature is a record.
create policy agreements_self_insert on public.member_agreements for insert
  with check (user_id = auth.uid());

grant select, insert on public.member_agreements to authenticated;
revoke all on public.member_agreements from anon;

-- ---------- Missed classes -> make-up privates ----------
-- needs_private: absence reported, member still has to request a private
-- requested:     member sent the days/times that work for them
-- scheduled:     Danny set the private's date and time
-- done:          private happened
create table if not exists public.missed_classes (
  id uuid primary key default gen_random_uuid(),
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  reported_by uuid not null references public.profiles (id) on delete cascade,
  class_date date not null,
  reason text check (reason is null or length(reason) <= 500),
  private_status text not null default 'needs_private'
    check (private_status in ('needs_private', 'requested', 'scheduled', 'done')),
  availability text check (availability is null or length(availability) <= 500),
  instructor text check (instructor is null or instructor in ('danny', 'mayra', 'either')),
  private_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists missed_classes_dancer_idx on public.missed_classes (dancer_id);

alter table public.missed_classes enable row level security;

-- Visible to the dancer, their parent, and the owner. All writes go through the functions below.
create policy missed_read on public.missed_classes for select using (public.can_see_dancer(dancer_id));

grant select on public.missed_classes to authenticated;
revoke all on public.missed_classes from anon;

create or replace function public.report_missed_class(p_dancer uuid, p_date date, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.can_see_dancer(p_dancer) then raise exception 'forbidden'; end if;
  if p_date is null then raise exception 'pick the class date'; end if;
  insert into missed_classes (dancer_id, reported_by, class_date, reason)
  values (p_dancer, auth.uid(), p_date, nullif(trim(p_reason), ''))
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.request_makeup_private(p_missed uuid, p_availability text, p_instructor text default 'either')
returns void language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  select dancer_id into d from missed_classes where id = p_missed;
  if d is null or not public.can_see_dancer(d) then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_availability, ''))) = 0 then raise exception 'add the days and times that work for you'; end if;
  update missed_classes
     set availability = trim(p_availability), instructor = coalesce(p_instructor, 'either'), private_status = 'requested', updated_at = now()
   where id = p_missed and private_status in ('needs_private', 'requested');
end $$;

create or replace function public.schedule_makeup_private(p_missed uuid, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update missed_classes set private_at = p_at, private_status = 'scheduled', updated_at = now() where id = p_missed;
end $$;

create or replace function public.complete_makeup_private(p_missed uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update missed_classes set private_status = 'done', updated_at = now() where id = p_missed;
end $$;

revoke execute on function public.report_missed_class(uuid, date, text),
  public.request_makeup_private(uuid, text, text),
  public.schedule_makeup_private(uuid, timestamptz),
  public.complete_makeup_private(uuid) from public, anon;
grant execute on function public.report_missed_class(uuid, date, text),
  public.request_makeup_private(uuid, text, text),
  public.schedule_makeup_private(uuid, timestamptz),
  public.complete_makeup_private(uuid) to authenticated;
