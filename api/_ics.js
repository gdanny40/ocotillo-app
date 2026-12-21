// Builds an iCalendar (.ics) file from calendar_feed() output. No dependencies.
// Files starting with "_" in /api are helpers, not endpoints.

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

// Minimal VTIMEZONE blocks for US zones (DST since 2007). Apps also know these by name.
const US_ZONES = {
  'America/New_York': ['-0500', '-0400', 'EST', 'EDT'],
  'America/Chicago': ['-0600', '-0500', 'CST', 'CDT'],
  'America/Denver': ['-0700', '-0600', 'MST', 'MDT'],
  'America/Los_Angeles': ['-0800', '-0700', 'PST', 'PDT'],
  'America/Phoenix': ['-0700', null, 'MST', null]
}

function vtimezone(tz) {
  const z = US_ZONES[tz]
  if (!z) return []
  const [std, dst, stdName, dstName] = z
  if (!dst) {
    return ['BEGIN:VTIMEZONE', `TZID:${tz}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000',
      `TZOFFSETFROM:${std}`, `TZOFFSETTO:${std}`, `TZNAME:${stdName}`, 'END:STANDARD', 'END:VTIMEZONE']
  }
  return ['BEGIN:VTIMEZONE', `TZID:${tz}`,
    'BEGIN:DAYLIGHT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    `TZOFFSETFROM:${std}`, `TZOFFSETTO:${dst}`, `TZNAME:${dstName}`, 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    `TZOFFSETFROM:${dst}`, `TZOFFSETTO:${std}`, `TZNAME:${stdName}`, 'END:STANDARD',
    'END:VTIMEZONE']
}

export function esc(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

// Lines longer than 75 bytes are folded with CRLF + space (RFC 5545 3.1).
function fold(line) {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const out = []
  let cur = ''
  let len = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch, 'utf8')
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0 }
    cur += ch; len += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

// Calendar-date helpers on plain YYYY-MM-DD strings (UTC math, no time zone drift).
function parseDate(s) { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
function fmtDate(d) { return d.toISOString().slice(0, 10).replace(/-/g, '') }
function addDays(d, n) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x }
function hhmmss(t) { const [h, m, s] = t.split(':'); return `${h.padStart(2, '0')}${m.padStart(2, '0')}${(s ?? '00').slice(0, 2).padStart(2, '0')}` }
function plusMinutes(t, mins) {
  const [h, m] = t.split(':').map(Number)
  const total = Math.min(h * 60 + m + mins, 23 * 60 + 59)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:00`
}
function stamp(now) { return now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') }

export function buildIcs(feed, { now = new Date(), host = 'ocotillodanceco.com', name = 'Ocotillo Dance Company' } = {}) {
  const tz = feed.timezone || 'America/Denver'
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ocotillo Dance Company//Member App//EN', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`, `X-WR-TIMEZONE:${tz}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H', ...vtimezone(tz)]
  const dtstamp = stamp(now)

  for (const s of feed.sessions ?? []) {
    // First class on or after the season start (or when the class was added).
    let first = parseDate(s.active_from ?? s.created_at)
    while (first.getUTCDay() !== s.weekday) first = addDays(first, 1)
    const start = hhmmss(s.start_time)
    const end = hhmmss(s.end_time ?? plusMinutes(s.start_time, 60))
    const once = s.active_from && s.active_from === s.active_until
    // UNTIL is in UTC: noon the next day covers the last class in any US time zone,
    // and is still days before the following week's class.
    let rule = once ? null : `RRULE:FREQ=WEEKLY;BYDAY=${DAYS[s.weekday]}`
    if (rule && s.active_until) rule += `;UNTIL=${fmtDate(addDays(parseDate(s.active_until), 1))}T120000Z`
    L.push('BEGIN:VEVENT', `UID:class-${s.id}@${host}`, `DTSTAMP:${dtstamp}`,
      `DTSTART;TZID=${tz}:${fmtDate(first)}T${start}`, `DTEND;TZID=${tz}:${fmtDate(first)}T${end}`,
      ...(rule ? [rule] : []), `SUMMARY:${esc((s.tentative ? '(Tentative) ' : '') + s.title)}`)
    if (s.tentative) L.push('STATUS:TENTATIVE')
    if (s.location) L.push(`LOCATION:${esc(s.location)}`)
    const ex = (s.cancelled ?? []).map((d) => `${fmtDate(parseDate(d))}T${start}`)
    if (ex.length) L.push(`EXDATE;TZID=${tz}:${ex.join(',')}`)
    L.push('END:VEVENT')
  }

  for (const e of feed.events ?? []) {
    const startDay = parseDate(e.starts_on)
    const lastDay = parseDate(e.ends_on ?? e.starts_on)
    const title = (e.status === 'considering' ? '(Considering) ' : '') + e.title
    L.push('BEGIN:VEVENT', `UID:event-${e.id}@${host}`, `DTSTAMP:${dtstamp}`)
    if (e.start_time && !e.ends_on) {
      L.push(`DTSTART;TZID=${tz}:${fmtDate(startDay)}T${hhmmss(e.start_time)}`,
        `DTEND;TZID=${tz}:${fmtDate(startDay)}T${hhmmss(plusMinutes(e.start_time, 120))}`)
    } else {
      // All-day (or multi-day): the end date is the day after the last day.
      L.push(`DTSTART;VALUE=DATE:${fmtDate(startDay)}`, `DTEND;VALUE=DATE:${fmtDate(addDays(lastDay, 1))}`)
    }
    L.push(`SUMMARY:${esc(title)}`)
    if (e.location) L.push(`LOCATION:${esc(e.location)}`)
    const desc = [e.details, e.link_url].filter(Boolean).join('\n\n')
    if (desc) L.push(`DESCRIPTION:${esc(desc)}`)
    if (e.link_url && /^https?:\/\//i.test(e.link_url)) L.push(`URL:${e.link_url}`)
    if (e.status === 'considering') L.push('STATUS:TENTATIVE')
    L.push('END:VEVENT')
  }

  L.push('END:VCALENDAR')
  return L.map(fold).join('\r\n') + '\r\n'
}
