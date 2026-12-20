-- New Supabase projects can be created with "automatically expose new tables" turned off.
-- Then tables get no privileges for signed-in users and every read fails, even with
-- RLS policies in place. Grant the minimum; RLS still decides which rows each person sees.

grant usage on schema public to authenticated;

grant select on public.profiles, public.user_roles, public.dancers,
  public.guardian_links, public.teams, public.team_memberships to authenticated;

grant update (full_name, phone, updated_at) on public.profiles to authenticated;

-- Owner-only by RLS policy.
grant insert, update, delete on public.teams, public.team_memberships to authenticated;

-- Policies call these as the signed-in user.
grant execute on function public.has_role(public.app_role), public.is_owner(),
  public.can_see_dancer(uuid) to authenticated;

-- Nothing for anonymous visitors.
revoke all on public.profiles, public.user_roles, public.dancers,
  public.guardian_links, public.teams, public.team_memberships from anon;
