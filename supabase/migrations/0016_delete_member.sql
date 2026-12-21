-- Owner can fully delete a member (e.g. test accounts): their login, profile, and every row
-- tied to them. The owner can never delete themselves or another owner.

-- Owner may remove a member's profile photo before deleting the member.
create policy avatars_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_owner());

create or replace function public.delete_member(p_profile uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  if p_profile = auth.uid() then raise exception 'you cannot delete your own account'; end if;
  if exists (select 1 from public.user_roles where user_id = p_profile and role = 'owner') then
    raise exception 'owners cannot be deleted here';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile) then
    raise exception 'no such member';
  end if;

  -- Loose "who did this" references: keep the record, drop the name.
  update public.user_roles set granted_by = null where granted_by = p_profile;
  update public.team_memberships set added_by = null where added_by = p_profile;

  -- Their own dancer record, and kids no other parent is linked to. Cascades to team
  -- memberships, attendance, points, missed-class reports and event audiences.
  delete from public.dancers d
  where d.user_id = p_profile
     or (d.id in (select dancer_id from public.guardian_links where guardian_id = p_profile)
         and not exists (select 1 from public.guardian_links g
                         where g.dancer_id = d.id and g.guardian_id <> p_profile));

  -- Any dancer they created that stays (kept by another parent) is re-owned by the owner.
  update public.dancers set created_by = auth.uid() where created_by = p_profile;

  -- Removing the login cascades to profiles and everything keyed on the profile.
  delete from auth.users where id = p_profile;
end $$;

revoke execute on function public.delete_member(uuid) from public, anon;
grant execute on function public.delete_member(uuid) to authenticated;
