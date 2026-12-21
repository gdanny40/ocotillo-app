import { supabase } from './supabase'
import { decodeImage, looksLikeImage } from './image'

function db() {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  return supabase
}

// ---------- Types ----------
export type EventKind = 'event' | 'social' | 'competition' | 'show' | 'workshop'
export type EventStatus = 'going' | 'considering'

export interface CalEvent {
  id: string
  title: string
  kind: EventKind
  status: EventStatus
  starts_on: string | null // YYYY-MM-DD, null = date TBA
  ends_on: string | null
  start_time: string | null // HH:MM:SS
  location: string | null
  details: string | null
  link_url: string | null
  team_id: string | null // legacy, always null now: audience lives in event_audience
  flyer_path: string | null
  /** Wide banner art across the top of the event (a file in public/, e.g. /events/vegas-banner.jpg). */
  banner_path: string | null
  /** Show "X days to go" (big competitions). */
  countdown: boolean
  teams?: { name: string } | null
}

/** Who an event is for. Empty list = everyone. Owner-only to read. */
export interface AudienceRow {
  event_id: string
  team_id: string | null
  dancer_id: string | null
  teams?: { name: string } | null
  dancers?: { full_name: string } | null
}

export interface WeeklySession {
  id: string
  title: string
  weekday: number // 0 = Sunday
  start_time: string
  end_time: string | null
  location: string | null
  team_id: string | null
  active_from: string | null
  active_until: string | null
  tentative: boolean
  /** Dates with no class (holiday, moved, cancelled). */
  class_cancellations?: { class_date: string }[]
  teams?: { name: string } | null
}

/** A one-off practice: its season starts and ends the same day. */
export const isOneOff = (s: Pick<WeeklySession, 'active_from' | 'active_until'>) => !!s.active_from && s.active_from === s.active_until

export interface Announcement {
  id: string
  title: string
  body: string | null
  flyer_path: string | null
  event_id: string | null
  team_id: string | null
  pinned: boolean
  created_at: string
  events?: Pick<CalEvent, 'id' | 'title' | 'starts_on' | 'ends_on' | 'location'> | null
  teams?: { name: string } | null
}

export const KIND_LABEL: Record<EventKind, string> = {
  event: 'Event', social: 'Social', competition: 'Competition', show: 'Show', workshop: 'Workshop'
}

// ---------- Announcements ----------
export async function listAnnouncements(limit = 50) {
  const { data, error } = await db()
    .from('announcements')
    .select('id,title,body,flyer_path,event_id,team_id,pinned,created_at,events(id,title,starts_on,ends_on,location),teams(name)')
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as unknown as Announcement[]
}

export async function createAnnouncement(input: {
  title: string; body: string | null; flyer: File | null; eventId: string | null; teamId: string | null; pinned: boolean
}) {
  const flyer_path = input.flyer ? await uploadFlyer(input.flyer) : null
  const { error } = await db().from('announcements').insert({
    title: input.title.trim(), body: input.body?.trim() || null, flyer_path,
    event_id: input.eventId, team_id: input.teamId, pinned: input.pinned
  })
  if (error) {
    if (flyer_path) await db().storage.from('flyers').remove([flyer_path])
    throw error
  }
}

export async function setPinned(id: string, pinned: boolean) {
  const { error } = await db().from('announcements').update({ pinned, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export async function deleteAnnouncement(a: Pick<Announcement, 'id' | 'flyer_path'>) {
  const { error } = await db().from('announcements').delete().eq('id', a.id)
  if (error) throw error
  if (a.flyer_path) {
    await db().storage.from('flyers').remove([a.flyer_path])
    flyerCache.delete(a.flyer_path)
  }
}

// ---------- Flyers ----------
const MAX_EDGE = 1600

/** Shrinks a flyer to at most 1600px on its long edge as JPEG. Re-encoding drops EXIF (incl. GPS). */
async function toFlyerJpeg(file: File): Promise<Blob> {
  if (!looksLikeImage(file)) throw new Error('Please choose an image (JPG, PNG or HEIC). For a PDF flyer, take a screenshot first.')
  const bmp = await decodeImage(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // transparent PNGs would turn black in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bmp.source, 0, 0, canvas.width, canvas.height)
  bmp.close()
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85))
  if (!blob) throw new Error('Couldn’t process that image. Try another one.')
  return blob
}

export async function uploadFlyer(file: File) {
  const blob = await toFlyerJpeg(file)
  const path = `${crypto.randomUUID()}.jpg`
  const { error } = await db().storage.from('flyers').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' })
  if (error) throw error
  return path
}

const flyerCache = new Map<string, { url: string; exp: number }>()

/** Paths starting with "/" are images shipped with the app (public/events/...), not uploads. */
export function isStaticImage(path: string) { return path.startsWith('/') && !path.startsWith('//') }

async function removeUploaded(path: string) {
  if (isStaticImage(path)) return
  await db().storage.from('flyers').remove([path])
  flyerCache.delete(path)
}

export async function flyerUrl(path: string): Promise<string | null> {
  if (isStaticImage(path)) return path
  if (!supabase) return null
  const hit = flyerCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from('flyers').createSignedUrl(path, 3600)
  if (error || !data) return null
  flyerCache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 })
  return data.signedUrl
}

// ---------- Events ----------
const EVENT_COLS = 'id,title,kind,status,starts_on,ends_on,start_time,location,details,link_url,team_id,flyer_path,banner_path,countdown,teams(name)'

/** All events the user can see. Undated (TBA) events come last. */
export async function listEvents() {
  const { data, error } = await db()
    .from('events')
    .select(EVENT_COLS)
    .order('starts_on', { ascending: true, nullsFirst: false })
    .order('start_time', { ascending: true, nullsFirst: true })
  if (error) throw error
  return (data ?? []) as unknown as CalEvent[]
}

export type EventInput = Omit<CalEvent, 'id' | 'teams'>

export async function listEventAudience() {
  const { data, error } = await db().from('event_audience').select('event_id,team_id,dancer_id,teams(name),dancers(full_name)')
  if (error) throw error
  return (data ?? []) as unknown as AudienceRow[]
}

/**
 * Saves an event, its flyer and who it's for (empty lists = everyone).
 * flyer: a new File to upload, null to remove the current one, undefined to keep it.
 */
export async function saveEvent(input: EventInput, id: string | undefined, opts: {
  flyer?: File | null; teamIds: string[]; dancerIds: string[]
}) {
  let flyer_path = input.flyer_path
  const oldFlyer = input.flyer_path
  if (opts.flyer) flyer_path = await uploadFlyer(opts.flyer)
  else if (opts.flyer === null) flyer_path = null
  // banner_path is set by migrations (app art), never from this form.
  const { banner_path: _banner, ...rest } = input
  const row = {
    ...rest,
    title: input.title.trim(),
    location: input.location?.trim() || null,
    details: input.details?.trim() || null,
    link_url: input.link_url?.trim() || null,
    ends_on: input.starts_on && input.ends_on && input.ends_on !== input.starts_on ? input.ends_on : null,
    team_id: null,
    flyer_path,
    updated_at: new Date().toISOString()
  }
  let eventId = id
  if (id) {
    const { error } = await db().from('events').update(row).eq('id', id)
    if (error) throw error
  } else {
    const { data, error } = await db().from('events').insert(row).select('id').single()
    if (error) throw error
    eventId = data.id as string
  }
  if (oldFlyer && oldFlyer !== flyer_path) await removeUploaded(oldFlyer)
  const { error: de } = await db().from('event_audience').delete().eq('event_id', eventId!)
  if (de) throw de
  const rows = [
    ...opts.teamIds.map((t) => ({ event_id: eventId, team_id: t, dancer_id: null })),
    ...opts.dancerIds.map((d) => ({ event_id: eventId, team_id: null, dancer_id: d }))
  ]
  if (rows.length) {
    const { error } = await db().from('event_audience').insert(rows)
    if (error) throw error
  }
}

export async function deleteEvent(e: Pick<CalEvent, 'id' | 'flyer_path'>) {
  const { error } = await db().from('events').delete().eq('id', e.id)
  if (error) throw error
  if (e.flyer_path) await removeUploaded(e.flyer_path)
}

// ---------- Weekly schedule ----------
export async function listWeekly() {
  const { data, error } = await db()
    .from('weekly_sessions')
    .select('id,title,weekday,start_time,end_time,location,team_id,active_from,active_until,tentative,class_cancellations(class_date),teams(name)')
    .order('weekday')
    .order('start_time')
  if (error) throw error
  return (data ?? []) as unknown as WeeklySession[]
}

export type WeeklyInput = Omit<WeeklySession, 'id' | 'teams' | 'class_cancellations' | 'tentative'> & { tentative?: boolean }

export async function saveWeekly(input: WeeklyInput) {
  const { error } = await db().from('weekly_sessions').insert({
    ...input, title: input.title.trim(), location: input.location?.trim() || null
  })
  if (error) throw error
}

/** Move a time slot onto a team (or back to everyone). Keeps its check-in history. */
export async function setWeeklyTeam(id: string, teamId: string | null) {
  const { error } = await db().from('weekly_sessions').update({ team_id: teamId, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

export async function updateWeekly(id: string, patch: Partial<Pick<WeeklySession, 'active_from' | 'active_until' | 'tentative'>>) {
  const { error } = await db().from('weekly_sessions').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** Skip (or un-skip) one date of a practice. Uses the same list as Attendance, so nobody is marked absent. */
export async function setDateSkipped(sessionId: string, date: string, skipped: boolean) {
  const { error } = await db().rpc('set_class_cancelled', { p_session: sessionId, p_date: date, p_cancelled: skipped })
  if (error) throw error
}

/** The date `weeks` weeks after `date` (YYYY-MM-DD). */
export function addWeeks(date: string, weeks: number) {
  const d = parseDay(date); d.setDate(d.getDate() + 7 * weeks); return dayKey(d)
}

/** "Jan 4" style label for a YYYY-MM-DD date. */
export function shortDay(date: string) {
  return parseDay(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export async function deleteWeekly(id: string) {
  const { error } = await db().from('weekly_sessions').delete().eq('id', id)
  if (error) throw error
}

// ---------- Date helpers (all local, no time zones: dates are calendar dates) ----------
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function parseDay(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fmtTime(t: string | null) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  const hh = h % 12 || 12
  return m ? `${hh}:${String(m).padStart(2, '0')} ${ap}` : `${hh} ${ap}`
}

export function fmtTimeRange(a: string, b: string | null) {
  return b ? `${fmtTime(a)} – ${fmtTime(b)}` : fmtTime(a)
}

export function fmtEventDates(e: Pick<CalEvent, 'starts_on' | 'ends_on'>) {
  if (!e.starts_on) return 'Date TBA'
  const s = parseDay(e.starts_on)
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
  if (!e.ends_on) return s.toLocaleDateString(undefined, { ...opts, year: s.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })
  const en = parseDay(e.ends_on)
  const sameMonth = s.getMonth() === en.getMonth() && s.getFullYear() === en.getFullYear()
  const year = en.getFullYear() !== new Date().getFullYear() ? `, ${en.getFullYear()}` : ''
  const left = s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const right = sameMonth ? String(en.getDate()) : en.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${left}–${right}${year}`
}

/** Does this event cover the given calendar day? */
export function eventOnDay(e: CalEvent, key: string) {
  if (!e.starts_on) return false
  return key >= e.starts_on && key <= (e.ends_on ?? e.starts_on)
}

/** Weekly sessions that happen on this date (weekday match, inside its season window). */
export function sessionsOnDay(list: WeeklySession[], d: Date) {
  const key = dayKey(d)
  return list.filter((s) => s.weekday === d.getDay()
    && (!s.active_from || key >= s.active_from)
    && (!s.active_until || key <= s.active_until)
    && !(s.class_cancellations ?? []).some((c) => c.class_date === key))
}

/** Whole days from today until the event starts (0 = today), or null if it has started/has no date. */
export function daysUntil(e: Pick<CalEvent, 'starts_on'>) {
  if (!e.starts_on) return null
  const t = new Date(); const today = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  const n = Math.round((parseDay(e.starts_on).getTime() - today.getTime()) / 86400000)
  return n >= 0 ? n : null
}

export function countdownLabel(n: number) {
  return n === 0 ? 'Today!' : n === 1 ? 'Tomorrow!' : `${n} days to go`
}

// ---------- Calendar apps ----------
/** Studio time zone for one-off "add to Google" links (the subscribe feed reads it from studio_settings). */
export const STUDIO_TZ = 'America/Denver'

export async function myCalendarToken(reset = false) {
  const { data, error } = await db().rpc(reset ? 'reset_calendar_token' : 'my_calendar_token')
  if (error) throw error
  return data as string
}

export function calendarFeedUrls(token: string) {
  const https = `${location.origin}/api/calendar?t=${token}`
  const webcal = https.replace(/^https?:/, 'webcal:')
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`
  }
}

/** One-tap "add this event to Google Calendar" link. */
export function googleEventUrl(e: Pick<CalEvent, 'title' | 'starts_on' | 'ends_on' | 'start_time' | 'location' | 'details' | 'link_url'>) {
  if (!e.starts_on) return null
  const d = (s: string) => s.replace(/-/g, '')
  const next = (s: string) => { const x = parseDay(s); x.setDate(x.getDate() + 1); return dayKey(x) }
  let dates: string
  if (e.start_time && !e.ends_on) {
    const [h, m] = e.start_time.split(':').map(Number)
    const end = Math.min(h * 60 + m + 120, 23 * 60 + 59)
    const t = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}${String(mins % 60).padStart(2, '0')}00`
    dates = `${d(e.starts_on)}T${t(h * 60 + m)}/${d(e.starts_on)}T${t(end)}`
  } else {
    dates = `${d(e.starts_on)}/${d(next(e.ends_on ?? e.starts_on))}`
  }
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates, ctz: STUDIO_TZ })
  if (e.location) p.set('location', e.location)
  const details = [e.details, e.link_url].filter(Boolean).join('\n\n')
  if (details) p.set('details', details)
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}
