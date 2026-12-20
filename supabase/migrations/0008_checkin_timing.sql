-- Danny's check-in timing (2026-12-20): check-in opens 15 minutes before class,
-- and a scan more than 2 minutes after the start time is late. Both stay editable in the app (Leaders > Rules).
-- Paste this whole file into the Supabase SQL Editor and press Run, after 0007.

alter table public.studio_settings alter column opens_before_min set default 15;
alter table public.studio_settings alter column late_after_min set default 2;
update public.studio_settings set opens_before_min = 15, late_after_min = 2, updated_at = now() where id;

-- Same as 0007, except "late" is now exact to the second instead of rounded to whole minutes.
create or replace function public.check_in(
  p_code text,
  p_dancer uuid default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy double precision default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  b bigint := public._checkin_bucket();
  s studio_settings;
  v_dancer uuid;
  v_now timestamp;
  v_day date;
  v_time time;
  sess weekly_sessions;
  v_status text;
  v_late int;
  v_review text := 'ok';
  v_reason text;
  v_dist int;
begin
  if uid is null or not public.is_member() then raise exception 'Sign in with an approved account to check in.'; end if;
  select * into s from studio_settings where id;

  -- Code problems are returned, not raised, so the failed attempt is saved for the rate limit.
  if (select count(*) from checkin_attempts where user_id = uid and at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('error', 'Too many wrong codes. Wait a few minutes, then scan again.');
  end if;
  if p_code is null or trim(p_code) not in (public._checkin_code(b), public._checkin_code(b - 1)) then
    insert into checkin_attempts (user_id) values (uid);
    delete from checkin_attempts where at < now() - interval '1 day';
    return jsonb_build_object('error', 'That code has expired. Scan the code on the studio screen again.');
  end if;

  -- Which dancer: your own record, or one of your kids.
  if p_dancer is null then
    select id into v_dancer from dancers where user_id = uid and status = 'approved';
    if v_dancer is null then raise exception 'There is no dancer on this account to check in.'; end if;
  else
    if not exists (select 1 from dancers d where d.id = p_dancer and d.status = 'approved'
                   and (d.user_id = uid or exists (select 1 from guardian_links g where g.dancer_id = d.id and g.guardian_id = uid))) then
      raise exception 'You can only check in yourself or your own dancers.';
    end if;
    v_dancer := p_dancer;
  end if;

  v_now := public._studio_now();
  v_day := v_now::date;
  v_time := v_now::time;

  -- The earliest open class today this dancer can attend and hasn't checked in to yet.
  select ws.* into sess
  from weekly_sessions ws
  where ws.weekday = extract(dow from v_day)
    and (ws.active_from is null or v_day >= ws.active_from)
    and (ws.active_until is null or v_day <= ws.active_until)
    and (ws.team_id is null or exists (select 1 from team_memberships m where m.team_id = ws.team_id and m.dancer_id = v_dancer))
    and not exists (select 1 from class_cancellations c where c.session_id = ws.id and c.class_date = v_day)
    and v_now >= v_day + ws.start_time - make_interval(mins => s.opens_before_min)
    and v_now <= v_day + ws.start_time + coalesce(ws.end_time - ws.start_time, interval '90 minutes')
    and not exists (select 1 from attendance a where a.dancer_id = v_dancer and a.session_id = ws.id
                    and a.class_date = v_day and a.status in ('on_time', 'late'))
  order by ws.start_time
  limit 1;

  if sess.id is null then
    if exists (select 1 from attendance a where a.dancer_id = v_dancer and a.class_date = v_day and a.status in ('on_time', 'late')) then
      return jsonb_build_object('already', true);
    end if;
    raise exception 'No class is open for check-in right now. Check-in opens % minutes before class.', s.opens_before_min;
  end if;

  v_late := greatest(0, ceil(extract(epoch from (v_now - (v_day + sess.start_time))) / 60)::int);
  -- Strict: one second past start (plus any grace minutes) is late.
  v_status := case when v_now <= v_day + sess.start_time + make_interval(mins => s.late_after_min) then 'on_time' else 'late' end;

  -- Location check, only when the studio location is set.
  if s.studio_lat is not null then
    if p_lat is null or p_lng is null then
      v_review := 'needs_review'; v_reason := 'Location was off';
    else
      v_dist := round(2 * 6371000 * asin(sqrt(
        power(sin(radians(p_lat - s.studio_lat) / 2), 2) +
        cos(radians(s.studio_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - s.studio_lng) / 2), 2))));
      if v_dist - least(coalesce(p_accuracy, 0), 1000) > s.radius_m then
        v_review := 'needs_review'; v_reason := 'Phone was ' || v_dist || ' m from the studio';
      end if;
    end if;
  end if;

  insert into attendance (dancer_id, session_id, class_date, status, checked_in_at, source, review, review_reason, distance_m, recorded_by)
  values (v_dancer, sess.id, v_day, v_status, now(), 'scan', v_review, v_reason, v_dist, uid)
  on conflict (dancer_id, session_id, class_date) do update
    set status = excluded.status, checked_in_at = excluded.checked_in_at, source = 'scan', review = excluded.review,
        review_reason = excluded.review_reason, distance_m = excluded.distance_m, recorded_by = uid, updated_at = now();

  return jsonb_build_object(
    'status', v_status, 'minutes_late', v_late, 'review', v_review,
    'session', sess.title, 'start_time', sess.start_time,
    'dancer', (select full_name from dancers where id = v_dancer)
  );
end $$;
