-- 0015: Event art shipped with the app (no uploading needed).
-- A flyer_path / banner_path that starts with "/" is a file in the app's public/ folder.
-- Uploaded flyers (random names in the private "flyers" bucket) keep working as before.
-- Safe to run more than once. Only fills a flyer where none is set, so an uploaded flyer wins.

alter table public.events add column if not exists banner_path text
  check (banner_path is null or banner_path ~ '^/[A-Za-z0-9/_.-]+$');

-- Las Vegas Super Congress: wide art on top, full poster below.
update public.events
   set banner_path = '/events/vegas-super-congress-banner.jpg',
       flyer_path  = coalesce(flyer_path, '/events/vegas-super-congress-poster.jpg')
 where title = 'Las Vegas Super Congress: Beyond the Illusion';

-- ULDC: championship banner on top, and the congress poster (it lists ULDC Jun 30 - Jul 1).
update public.events
   set banner_path = '/events/uldc-banner.jpg',
       flyer_path  = coalesce(flyer_path, '/events/vegas-super-congress-poster.jpg')
 where title = 'ULDC: Ultimate Latin Dance Championship';

-- Albuquerque weekender flyer.
update public.events
   set flyer_path = coalesce(flyer_path, '/events/albuquerque-energy-rhythm-flyer.jpg')
 where title = 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender';

-- Albuquerque: show both workshop schedules open on the event page ("### " = section that starts open).
update public.events
   set details = regexp_replace(details, '(^|\n)## ((Saturday Jan 9|Sunday Jan 10) · Workshops)', '\1### \2', 'g'),
       updated_at = now()
 where title = 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender'
   and details ~ '(^|\n)## (Saturday Jan 9|Sunday Jan 10) · Workshops';
