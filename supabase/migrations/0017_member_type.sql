-- Team members vs private students.
-- At signup people say which they are; Danny can set or change it on Signups.
-- Private students get the private-lessons portal (book privates, calendar, news)
-- without the team agreement, check-in or leaderboard.
-- Paste this whole file into the Supabase SQL Editor and press Run. Safe to run more than once.

alter table public.profiles
  add column if not exists member_type text not null default 'team';

do $$ begin
  alter table public.profiles add constraint profiles_member_type_check check (member_type in ('team', 'private'));
exception when duplicate_object then null; end $$;

-- Clients still can't update this column directly (profiles only grants update on name/phone).
-- The member picks it once while their signup is pending; after that only Danny changes it.
create or replace function public.set_member_type(p_profile uuid, p_type text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('team', 'private') then raise exception 'pick team member or private student'; end if;
  if not (public.is_owner()
          or (p_profile = auth.uid() and exists (select 1 from profiles where id = p_profile and status = 'pending'))) then
    raise exception 'forbidden';
  end if;
  update profiles set member_type = p_type, updated_at = now() where id = p_profile;
end $$;

revoke execute on function public.set_member_type(uuid, text) from public, anon;
grant execute on function public.set_member_type(uuid, text) to authenticated;
