-- Ocotillo: members, parents, dancers, teams.
-- Principle: the client never assigns roles or approves itself. Every table has RLS on.

create type public.app_role as enum ('owner', 'coach', 'dancer', 'parent');
create type public.member_status as enum ('pending', 'approved', 'rejected');
create type public.account_type as enum ('dancer', 'parent');

-- A login. One per auth user.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  phone text,
  account_type public.account_type not null,
  status public.member_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Roles live apart from profiles so no profile update can ever grant one.
create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- A person who dances. May have their own login (user_id) or be managed by a parent only.
create table public.dancers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  birthdate date,
  status public.member_status not null default 'pending',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Parent <-> dancer. Many-to-many so a second parent can be added later.
create table public.guardian_links (
  guardian_id uuid not null references public.profiles (id) on delete cascade,
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (guardian_id, dancer_id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  style text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_memberships (
  team_id uuid not null references public.teams (id) on delete cascade,
  dancer_id uuid not null references public.dancers (id) on delete cascade,
  added_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (team_id, dancer_id)
);

-- ---------- helpers (security definer so policies don't recurse) ----------
create or replace function public.has_role(r public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid() and role = r)
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role('owner')
$$;

-- Dancers the current user may see: themselves, their kids, or anyone if owner.
create or replace function public.can_see_dancer(d uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner()
      or exists (select 1 from dancers where id = d and user_id = auth.uid())
      or exists (select 1 from guardian_links where dancer_id = d and guardian_id = auth.uid())
$$;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.dancers enable row level security;
alter table public.guardian_links enable row level security;
alter table public.teams enable row level security;
alter table public.team_memberships enable row level security;

-- profiles: read self or owner. Self may edit only name/phone (column grants below).
create policy profiles_read on public.profiles for select using (id = auth.uid() or public.is_owner());
create policy profiles_self_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_owner_update on public.profiles for update using (public.is_owner()) with check (public.is_owner());
-- no insert policy: profiles are created only by submit_signup().

revoke update on public.profiles from authenticated;
grant update (full_name, phone, updated_at) on public.profiles to authenticated;
-- owner status changes go through approve/reject functions below.

-- user_roles: read own or owner. Writes only via owner functions.
create policy roles_read on public.user_roles for select using (user_id = auth.uid() or public.is_owner());

-- dancers / guardian links: visible to self, linked parent, owner. Writes via functions.
create policy dancers_read on public.dancers for select using (public.can_see_dancer(id));
create policy guardians_read on public.guardian_links for select using (guardian_id = auth.uid() or public.is_owner());

-- teams: owner sees all; others see teams that one of their visible dancers is on.
create policy teams_read on public.teams for select using (
  public.is_owner() or exists (
    select 1 from public.team_memberships m where m.team_id = teams.id and public.can_see_dancer(m.dancer_id)
  )
);
create policy teams_owner_write on public.teams for all using (public.is_owner()) with check (public.is_owner());

create policy memberships_read on public.team_memberships for select using (public.can_see_dancer(dancer_id));
create policy memberships_owner_write on public.team_memberships for all using (public.is_owner()) with check (public.is_owner());

-- ---------- functions ----------
-- Called once after email sign-in. Creates a pending profile and dancer record(s).
create or replace function public.submit_signup(
  p_account_type public.account_type,
  p_full_name text,
  p_phone text,
  p_dancers jsonb default '[]'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  d jsonb;
  new_id uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from profiles where id = uid) then raise exception 'already signed up'; end if;
  if jsonb_array_length(coalesce(p_dancers, '[]'::jsonb)) > 6 then raise exception 'too many dancers'; end if;

  insert into profiles (id, email, full_name, phone, account_type)
  values (uid, (select email from auth.users where id = uid), trim(p_full_name), nullif(trim(p_phone), ''), p_account_type);

  if p_account_type = 'dancer' then
    insert into dancers (user_id, full_name, created_by) values (uid, trim(p_full_name), uid);
  else
    if jsonb_array_length(coalesce(p_dancers, '[]'::jsonb)) = 0 then raise exception 'add at least one dancer'; end if;
    for d in select * from jsonb_array_elements(p_dancers) loop
      insert into dancers (full_name, birthdate, created_by)
      values (trim(d->>'full_name'), nullif(d->>'birthdate', '')::date, uid)
      returning id into new_id;
      insert into guardian_links (guardian_id, dancer_id) values (uid, new_id);
    end loop;
  end if;
end $$;

-- Owner approves a signup: profile + its dancers become approved, role granted from account type.
create or replace function public.approve_member(p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t public.account_type;
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update profiles set status = 'approved', updated_at = now() where id = p_profile returning account_type into t;
  if t is null then raise exception 'no such member'; end if;
  insert into user_roles (user_id, role, granted_by)
  values (p_profile, (case when t = 'parent' then 'parent' else 'dancer' end)::public.app_role, auth.uid())
  on conflict do nothing;
  update dancers set status = 'approved', updated_at = now()
  where user_id = p_profile or id in (select dancer_id from guardian_links where guardian_id = p_profile);
end $$;

create or replace function public.reject_member(p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  update profiles set status = 'rejected', updated_at = now() where id = p_profile;
  update dancers set status = 'rejected', updated_at = now()
  where user_id = p_profile or id in (select dancer_id from guardian_links where guardian_id = p_profile);
end $$;

revoke execute on function public.submit_signup, public.approve_member, public.reject_member from public, anon;
grant execute on function public.submit_signup, public.approve_member, public.reject_member to authenticated;
