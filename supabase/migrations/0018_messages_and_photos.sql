-- Messages + profile photos on the leaderboard.
-- Paste this whole file into the Supabase SQL Editor and press Run. Run it once.
--
-- Who can message whom
--   * One-to-one chats always have a staff member (Danny or a coach) on one side.
--     Members can start a chat with staff; staff can start one with any approved member.
--     Member-to-member chats are not allowed (the database refuses them).
--   * Kids under 18 have no login, so they never chat with staff alone. Their parent's
--     account does the messaging, and staff see "Parent of <name>" next to the parent.
--   * Team posts: Danny can post to a whole team. Everyone on the team (and their parents)
--     can read them. Replies go to Danny one-to-one.
--
-- Profile photos
--   * Any approved member can now see other members' photos (leaderboard, messages).
--     Kids still have no photo, only initials.
--
-- Reminder: this project's Data API does not auto-grant, so every table has explicit GRANTs.

-- ---------- photos: approved members can see each other's photos ----------
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (
    (storage.foldername(name))[1] = auth.uid()::text or public.is_owner() or public.is_member()
  ));

-- Leaderboard now also returns each dancer's photo (adults with their own login only).
-- The return type changes, so the old function has to be dropped first.
drop function if exists public.leaderboard(uuid);
create function public.leaderboard(p_team uuid default null)
returns table (
  dancer_id uuid, full_name text, dance_role text, team_names text, points int, rank int, total int,
  on_time int, late int, absent int, excused int, review int, bonus int, is_mine boolean, avatar_path text
) language plpgsql stable security definer set search_path = public as $$
declare
  staff boolean := public.is_staff();
  s studio_settings;
begin
  select * into s from studio_settings where id;
  if not staff and not (public.is_member() and s.show_leaderboard) then
    raise exception 'The leaderboard isn''t open yet.';
  end if;
  return query
  with visible as (
    select d.id, d.full_name, d.dance_role, d.user_id, public.can_see_dancer(d.id) as mine
    from dancers d
    where d.status = 'approved'
      and (p_team is null or exists (select 1 from team_memberships m where m.dancer_id = d.id and m.team_id = p_team))
      and (staff or exists (
        select 1 from team_memberships m
        join team_memberships mine on mine.team_id = m.team_id and public.can_see_dancer(mine.dancer_id)
        where m.dancer_id = d.id))
  ),
  led as (
    select l.dancer_id, l.status, l.review, public._points(l.status, l.review) as pts
    from public._attendance_ledger(s.season_start, public._studio_now()::date) l
  ),
  agg as (
    select v.id, v.full_name, v.dance_role, v.mine, v.user_id,
      coalesce((select sum(pts) from led where led.dancer_id = v.id), 0)::int as att_pts,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'on_time' and led.review = 'ok')::int as n_on,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'late' and led.review = 'ok')::int as n_late,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'absent')::int as n_abs,
      (select count(*) from led where led.dancer_id = v.id and led.status = 'excused')::int as n_exc,
      (select count(*) from led where led.dancer_id = v.id and led.review <> 'ok')::int as n_rev,
      coalesce((select sum(pa.points) from point_awards pa where pa.dancer_id = v.id and pa.awarded_on >= s.season_start), 0)::int as bonus_pts,
      (select string_agg(t.name, ', ' order by t.name) from team_memberships m join teams t on t.id = m.team_id where m.dancer_id = v.id) as tnames
    from visible v
  )
  , ranked as (
    select a.*, (a.att_pts + a.bonus_pts) as pts,
      (rank() over (order by a.att_pts + a.bonus_pts desc))::int as rnk,
      (count(*) over ())::int as n_total
    from agg a
  )
  select r.id, r.full_name, r.dance_role, r.tnames, r.pts, r.rnk, r.n_total,
    case when staff or r.mine then r.n_on end,
    case when staff or r.mine then r.n_late end,
    case when staff or r.mine then r.n_abs end,
    case when staff or r.mine then r.n_exc end,
    case when staff or r.mine then r.n_rev end,
    case when staff or r.mine then r.bonus_pts end,
    r.mine,
    (select p.avatar_path from profiles p where p.id = r.user_id)
  from ranked r
  where staff or r.mine or r.rnk <= 5
  order by 5 desc, r.full_name;
end $$;
revoke execute on function public.leaderboard(uuid) from public, anon;
grant execute on function public.leaderboard(uuid) to authenticated;

-- ---------- tables ----------
-- A chat. 'direct' = two people (user_a < user_b, at least one of them staff).
-- 'team' = Danny's posts to one team.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'team')),
  user_a uuid references public.profiles (id) on delete cascade,
  user_b uuid references public.profiles (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (
    (kind = 'direct' and user_a is not null and user_b is not null and user_a < user_b and team_id is null)
    or (kind = 'team' and team_id is not null and user_a is null and user_b is null)
  )
);
create unique index conversations_direct_pair on public.conversations (user_a, user_b) where kind = 'direct';
create unique index conversations_team on public.conversations (team_id) where kind = 'team';

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages (conversation_id, created_at);

-- When each person last opened each chat. Drives the unread badges.
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

-- ---------- access ----------
create or replace function public.can_read_conversation(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations x
    where x.id = c and public.is_member() and (
      (x.kind = 'direct' and auth.uid() in (x.user_a, x.user_b))
      or (x.kind = 'team' and (public.is_staff() or public.can_see_team_item(x.team_id)))
    )
  )
$$;

create or replace function public.can_post_conversation(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations x
    where x.id = c and public.is_member() and (
      (x.kind = 'direct' and auth.uid() in (x.user_a, x.user_b))
      or (x.kind = 'team' and public.is_owner())
    )
  )
$$;
revoke execute on function public.can_read_conversation(uuid), public.can_post_conversation(uuid) from public, anon;
grant execute on function public.can_read_conversation(uuid), public.can_post_conversation(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_reads enable row level security;

create policy conversations_read on public.conversations for select using (public.can_read_conversation(id));
create policy messages_read on public.messages for select using (public.can_read_conversation(conversation_id));
create policy messages_send on public.messages for insert
  with check (sender_id = auth.uid() and public.can_post_conversation(conversation_id));
create policy reads_own on public.conversation_reads for all
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_read_conversation(conversation_id));

grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, update on public.conversation_reads to authenticated;
revoke all on public.conversations, public.messages, public.conversation_reads from anon;

-- Keep the chat list sorted by newest message.
create or replace function public._touch_conversation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set last_message_at = new.created_at where id = new.conversation_id;
  insert into conversation_reads (conversation_id, user_id, last_read_at)
  values (new.conversation_id, new.sender_id, new.created_at)
  on conflict (conversation_id, user_id) do update set last_read_at = greatest(conversation_reads.last_read_at, excluded.last_read_at);
  return new;
end $$;
create trigger messages_touch after insert on public.messages
  for each row execute function public._touch_conversation();

-- ---------- functions ----------
-- "Parent of Ariel" for a parent account, else null.
create or replace function public._parent_of(p uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when count(*) > 0 then 'Parent of ' || string_agg(split_part(d.full_name, ' ', 1), ' & ' order by d.full_name) end
  from guardian_links g join dancers d on d.id = g.dancer_id
  where g.guardian_id = p
$$;

create or replace function public._role_label(p uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from user_roles where user_id = p and role = 'owner') then 'Director'
    when exists (select 1 from user_roles where user_id = p and role = 'coach') then 'Coach'
    else public._parent_of(p) end
$$;

-- Who you can start a chat with. Members: Danny and coaches. Staff: every approved member.
create or replace function public.message_contacts()
returns table (id uuid, full_name text, avatar_path text, label text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'forbidden'; end if;
  return query
  select p.id, p.full_name, p.avatar_path, public._role_label(p.id)
  from profiles p
  where p.status = 'approved' and p.id <> auth.uid()
    and (public.is_staff() or exists (select 1 from user_roles r where r.user_id = p.id and r.role in ('owner', 'coach')))
  order by (select min(case r.role when 'owner' then 0 when 'coach' then 1 else 2 end) from user_roles r where r.user_id = p.id), p.full_name;
end $$;

-- Get or create the one-to-one chat with p_other. Returns its id.
create or replace function public.start_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  a uuid := least(me, p_other);
  b uuid := greatest(me, p_other);
  cid uuid;
begin
  if not public.is_member() then raise exception 'forbidden'; end if;
  if p_other = me then raise exception 'You can''t message yourself.'; end if;
  if not exists (select 1 from profiles where id = p_other and status = 'approved') then
    raise exception 'That member isn''t active.';
  end if;
  if not public.is_staff() and not exists (select 1 from user_roles where user_id = p_other and role in ('owner', 'coach')) then
    raise exception 'Messages go to Danny or a coach.';
  end if;
  select id into cid from conversations where kind = 'direct' and user_a = a and user_b = b;
  if cid is null then
    insert into conversations (kind, user_a, user_b) values ('direct', a, b)
    on conflict do nothing returning id into cid;
    if cid is null then select id into cid from conversations where kind = 'direct' and user_a = a and user_b = b; end if;
  end if;
  return cid;
end $$;

-- Get or create a team's post channel (owner only).
create or replace function public.team_conversation(p_team uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_owner() then raise exception 'Only Danny can post to a team.'; end if;
  select id into cid from conversations where kind = 'team' and team_id = p_team;
  if cid is null then
    insert into conversations (kind, team_id) values ('team', p_team)
    on conflict do nothing returning id into cid;
    if cid is null then select id into cid from conversations where kind = 'team' and team_id = p_team; end if;
  end if;
  return cid;
end $$;

-- The signed-in person's chat list, newest first, with unread counts.
create or replace function public.my_conversations()
returns table (
  id uuid, kind text, title text, subtitle text, avatar_path text, other_id uuid, team_id uuid,
  last_body text, last_at timestamptz, last_from_me boolean, unread int, can_post boolean
) language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_member() then return; end if;
  return query
  select c.id, c.kind,
    case when c.kind = 'team' then t.name else o.full_name end,
    case when c.kind = 'team' then 'Team post from Danny' else public._role_label(o.id) end,
    case when c.kind = 'direct' then o.avatar_path end,
    o.id, c.team_id,
    lm.body, coalesce(lm.created_at, c.created_at), lm.sender_id = me,
    (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> me
       and m.created_at > coalesce((select r.last_read_at from conversation_reads r where r.conversation_id = c.id and r.user_id = me), '-infinity'))::int,
    public.can_post_conversation(c.id)
  from conversations c
  left join profiles o on c.kind = 'direct' and o.id = case when c.user_a = me then c.user_b else c.user_a end
  left join teams t on t.id = c.team_id
  left join lateral (select m.body, m.created_at, m.sender_id from messages m where m.conversation_id = c.id order by m.created_at desc limit 1) lm on true
  where public.can_read_conversation(c.id)
    -- Chats show up once someone has written in them.
    and lm.created_at is not null
  order by coalesce(lm.created_at, c.created_at) desc;
end $$;

-- Total unread, for the badge.
create or replace function public.unread_message_count()
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(x.unread), 0)::int from public.my_conversations() x
$$;

-- Messages in one chat, oldest first, with sender name and photo.
create or replace function public.conversation_messages(p_conversation uuid)
returns table (id uuid, sender_id uuid, sender_name text, sender_avatar text, body text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_read_conversation(p_conversation) then raise exception 'forbidden'; end if;
  return query
  select m.id, m.sender_id, p.full_name, p.avatar_path, m.body, m.created_at
  from messages m join profiles p on p.id = m.sender_id
  where m.conversation_id = p_conversation
  order by m.created_at
  limit 500;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_read_conversation(p_conversation) then raise exception 'forbidden'; end if;
  insert into conversation_reads (conversation_id, user_id, last_read_at) values (p_conversation, auth.uid(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
end $$;

revoke execute on function public._parent_of(uuid), public._role_label(uuid), public._touch_conversation() from public, anon, authenticated;
revoke execute on function public.message_contacts(), public.start_conversation(uuid), public.team_conversation(uuid),
  public.my_conversations(), public.unread_message_count(), public.conversation_messages(uuid), public.mark_conversation_read(uuid)
  from public, anon;
grant execute on function public.message_contacts(), public.start_conversation(uuid), public.team_conversation(uuid),
  public.my_conversations(), public.unread_message_count(), public.conversation_messages(uuid), public.mark_conversation_read(uuid)
  to authenticated;
