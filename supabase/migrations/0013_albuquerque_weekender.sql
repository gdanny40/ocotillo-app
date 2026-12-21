-- Albuquerque event: Energy & Rhythm's 5 Year Anniversary Afro-Latin Weekender, Fri Jan 8 - Sun Jan 10, 2027.
-- Full details from Danny (2026-12-20). Safe to run twice.

update events set
  title = 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender',
  kind = 'event', status = 'going',
  starts_on = '2027-01-08', ends_on = '2027-01-10', start_time = null,
  location = 'Lloyd Shaw Dance Center, 5506 Coal Ave SE, Albuquerque, NM 87108',
  details = $abq$Energy & Rhythm's 5-year anniversary weekend: workshops with 24x world champion Alien Ramirez (Afro-Cuban, Pachanga, Mambo, Bachata, Jazz Fusion), performances and three socials.

## Friday Jan 8 · Kick-off social
- 8 PM – midnight · DJ Gabriel Goza
- Theme: Denim Vibes
- Damacios Bar & Tapas, 722 Central Ave SW
- Not included in passes

## Saturday Jan 9 · Workshops
- 9–10 AM · Alien: Afro-Cuban (all levels)
- 10–11 AM · Alien: Pachanga (all levels)
- 11 AM–12 PM · Alien: Bachata (all levels)
- 12–1 PM · Lunch
- 1–2 PM · Ritmo y Tambor: Mambo shines (all levels)
- 2–3 PM · Energy & Rhythm: LA style salsa
- 3–5 PM · Alien: Bootcamp

## Saturday Jan 9 · Black & Gold social
- 8:30–9:30 PM · Salsa and bachata lesson with Alien Ramirez
- 9:30 PM – 2 AM · DJ Carlos
- Performances: Energy & Rhythm Ladies Team, Energy & Rhythm Men's Team, Alien Ramirez
- Lloyd Shaw Dance Center

## Saturday social tickets (lesson included)
- Early bird $10 until Dec 31
- General $15, Jan 1–8
- At the door $20
- College students $10 with student ID
- Full pass holders: included (bootcamp is not)

## Sunday Jan 10 · Workshops
- 9–10 AM · Heri: Cumbia (all levels)
- 10–11 AM · Alien: Ladies styling
- 11 AM–12 PM · Alien: Bachata (all levels)
- 12–1 PM · Lunch
- 1–2 PM · Energy & Rhythm: Casino rueda
- 2–4 PM · Alien: Bootcamp

## Sunday Jan 10 · Encore social
- 6–8 PM · DJ Carlos
- $5 at the door, open to everyone
- Lloyd Shaw Dance Center

## Tickets & refunds
- No refunds. Tickets are emailed right after payment.
- You can transfer your ticket to someone else until Mon Jan 4: ask Energy & Rhythm.$abq$,
  updated_at = now()
where title in ('Albuquerque event', 'Energy & Rhythm 5 Year Anniversary Afro-Latin Weekender');
