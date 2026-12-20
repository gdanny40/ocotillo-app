-- Owner can change an approved member's role (dancer / parent / coach).
-- The owner role itself is never granted or removed here, so Danny can't lock himself out.
create or replace function public.set_member_role(p_profile uuid, p_role public.app_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  if p_role = 'owner' then raise exception 'owner role cannot be assigned here'; end if;
  if not exists (select 1 from profiles where id = p_profile and status = 'approved') then
    raise exception 'member is not approved';
  end if;
  delete from user_roles where user_id = p_profile and role <> 'owner';
  -- The owner keeps owner; other members get exactly the chosen role.
  if not exists (select 1 from user_roles where user_id = p_profile and role = 'owner') then
    insert into user_roles (user_id, role, granted_by) values (p_profile, p_role, auth.uid());
  end if;
end $$;

revoke execute on function public.set_member_role(uuid, public.app_role) from public, anon;
grant execute on function public.set_member_role(uuid, public.app_role) to authenticated;

-- Team captain is a badge on a team membership, never a permission.
alter table public.team_memberships add column if not exists is_captain boolean not null default false;
-- Table-level update is already granted to authenticated; RLS keeps writes owner-only.
