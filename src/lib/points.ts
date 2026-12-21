import { supabase } from './supabase'

function db() {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  return supabase
}

// ---------- Types ----------
export type AttendanceStatus = 'on_time' | 'late' | 'absent' | 'excused'
export type DanceRole = 'lead' | 'follow' | 'both'
export type AwardCategory = 'homework_early' | 'homework' | 'quiz' | 'bonus' | 'penalty'

export interface StudioSettings {
  timezone: string
  studio_lat: number | null
  studio_lng: number | null
  radius_m: number
  late_after_min: number
  opens_before_min: number
  season_start: string
  show_leaderboard: boolean
  pts_on_time: number
  pts_late: number
  pts_absent: number
  pts_excused: number
}

export interface CheckInResult {
  error?: string
  already?: boolean
  status?: 'on_time' | 'late'
  minutes_late?: number
  review?: 'ok' | 'needs_review'
  session?: string
  start_time?: string
  dancer?: string
}

export interface DisplayCode {
  code: string
  seconds_left: number
  location_set: boolean
  timezone: string
  studio_today: string
}

export interface RosterRow {
  session_id: string
  title: string
  start_time: string
  end_time: string | null
  team_name: string | null
  cancelled: boolean
  dancer_id: string | null
  full_name: string | null
  status: AttendanceStatus | null
  checked_in_at: string | null
  review: 'ok' | 'needs_review' | null
  review_reason: string | null
  distance_m: number | null
  attendance_id: string | null
}

export interface LeaderRow {
  dancer_id: string
  full_name: string
  /** Only adults with their own login can have one. */
  avatar_path: string | null
  /** Optional emoji Danny puts next to the name. */
  flair: string | null
  dance_role: DanceRole | null
  team_names: string | null
  points: number
  rank: number
  /** Everyone on the board, including rows a member isn't shown. */
  total: number
  on_time: number | null
  late: number | null
  absent: number | null
  excused: number | null
  review: number | null
  bonus: number | null
  is_mine: boolean
}

export interface HistoryRow {
  on_date: string
  kind: 'class' | 'award'
  label: string
  status: string
  review: string
  points: number
  ref_id: string | null
}

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  on_time: 'On time', late: 'Late', absent: 'Absent', excused: 'Excused'
}

export const AWARD_LABEL: Record<AwardCategory, string> = {
  homework_early: 'Homework in early', homework: 'Homework on time', quiz: 'Quiz', bonus: 'Bonus', penalty: 'Deduction'
}

/** Suggested points per award type. Staff can change the number before saving. */
export const AWARD_DEFAULT: Record<AwardCategory, number> = {
  homework_early: 5, homework: 2, quiz: 5, bonus: 5, penalty: -5
}

// ---------- Check-in ----------
/** Reads a 6-digit code from a scanned QR (a check-in link) or typed text. */
export function parseCode(text: string): string | null {
  const t = text.trim()
  try {
    const u = new URL(t)
    const c = u.searchParams.get('c')
    if (c && /^\d{6}$/.test(c)) return c
  } catch { /* not a link */ }
  const digits = t.replace(/\D/g, '')
  return digits.length === 6 ? digits : null
}

export function checkinLink(code: string) {
  return `${location.origin}/app/checkin?c=${code}`
}

/** Best-effort phone location. Null if the member says no or it takes too long. */
export function getLocation(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null)
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
  })
}

export async function checkIn(code: string, dancerId: string | null, pos: GeolocationPosition | null) {
  const { data, error } = await db().rpc('check_in', {
    p_code: code,
    p_dancer: dancerId,
    p_lat: pos?.coords.latitude ?? null,
    p_lng: pos?.coords.longitude ?? null,
    p_accuracy: pos?.coords.accuracy ?? null
  })
  if (error) throw error
  return data as CheckInResult
}

export async function displayCode() {
  const { data, error } = await db().rpc('checkin_display')
  if (error) throw error
  return data as DisplayCode
}

export async function setStudioLocation(pos: GeolocationPosition) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const { error } = await db().rpc('set_studio_location', {
    p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_timezone: tz
  })
  if (error) throw error
}

// ---------- Staff: attendance ----------
export async function dayRoster(date: string) {
  const { data, error } = await db().rpc('day_roster', { p_date: date })
  if (error) throw error
  return (data ?? []) as RosterRow[]
}

export async function setAttendance(dancerId: string, sessionId: string, date: string, status: AttendanceStatus | null) {
  const { error } = await db().rpc('set_attendance', { p_dancer: dancerId, p_session: sessionId, p_date: date, p_status: status })
  if (error) throw error
}

/** Marks every team member who didn't check in to this class date as excused. Returns how many. */
export async function excuseClass(sessionId: string, date: string) {
  const { data, error } = await db().rpc('excuse_class', { p_session: sessionId, p_date: date })
  if (error) throw error
  return (data ?? 0) as number
}

export async function approveCheckin(attendanceId: string) {
  const { error } = await db().rpc('approve_checkin', { p_attendance: attendanceId })
  if (error) throw error
}

export async function setClassCancelled(sessionId: string, date: string, cancelled: boolean) {
  const { error } = await db().rpc('set_class_cancelled', { p_session: sessionId, p_date: date, p_cancelled: cancelled })
  if (error) throw error
}

export async function awardPoints(input: { dancerId: string; points: number; category: AwardCategory; note: string | null; on: string }) {
  const { error } = await db().from('point_awards').insert({
    dancer_id: input.dancerId, points: input.points, category: input.category, note: input.note?.trim() || null, awarded_on: input.on
  })
  if (error) throw error
}

export async function deleteAward(id: string) {
  const { error } = await db().from('point_awards').delete().eq('id', id)
  if (error) throw error
}

/** Emoji choices for name flair (owner only). */
export const FLAIRS = ['🏳️‍🌈', '🔥', '⭐', '👑', '💃', '🕺', '🌵', '🌸', '🎉', '🏆', '💪', '🎂']

export async function setFlair(dancerId: string, flair: string | null) {
  const { error } = await db().rpc('set_dancer_flair', { p_dancer: dancerId, p_flair: flair })
  if (error) throw error
}

export async function setDanceRole(dancerId: string, role: DanceRole | null) {
  const { error } = await db().rpc('set_dance_role', { p_dancer: dancerId, p_role: role })
  if (error) throw error
}

// ---------- Leaderboard ----------
export async function leaderboard(teamId: string | null = null) {
  const { data, error } = await db().rpc('leaderboard', { p_team: teamId })
  if (error) throw error
  return (data ?? []) as LeaderRow[]
}

export async function pointsHistory(dancerId: string) {
  const { data, error } = await db().rpc('points_history', { p_dancer: dancerId })
  if (error) throw error
  return (data ?? []) as HistoryRow[]
}

export async function getSettings() {
  const { data, error } = await db().from('studio_settings').select('*').maybeSingle()
  if (error) throw error
  return data as StudioSettings | null
}

export async function saveSettings(patch: Partial<Omit<StudioSettings, 'studio_lat' | 'studio_lng'>>) {
  const { error } = await db().from('studio_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', true)
  if (error) throw error
}

// ---------- Levels: stars first, then trophies that get better ----------
export type LevelKind = 'star' | 'trophy'
export interface Level { min: number; name: string; kind: LevelKind; count: number; metal?: 'bronze' | 'silver' | 'gold' | 'bloom' }

export const LEVELS: Level[] = [
  { min: -Infinity, name: 'Rising', kind: 'star', count: 1 },
  { min: 50, name: 'Two stars', kind: 'star', count: 2 },
  { min: 100, name: 'Three stars', kind: 'star', count: 3 },
  { min: 175, name: 'Bronze trophy', kind: 'trophy', count: 1, metal: 'bronze' },
  { min: 275, name: 'Silver trophy', kind: 'trophy', count: 1, metal: 'silver' },
  { min: 400, name: 'Gold trophy', kind: 'trophy', count: 1, metal: 'gold' },
  { min: 550, name: 'Golden Ocotillo', kind: 'trophy', count: 1, metal: 'bloom' }
]

export function levelFor(points: number) {
  let i = 0
  while (i + 1 < LEVELS.length && points >= LEVELS[i + 1].min) i++
  const next = LEVELS[i + 1] ?? null
  return { level: LEVELS[i], next, toNext: next ? next.min - points : 0 }
}

/** Classes on time in a row, newest first. Excused classes don't break the streak. */
export function onTimeStreak(history: HistoryRow[]) {
  let n = 0
  for (const h of history) {
    if (h.kind !== 'class' || h.status === 'excused') continue
    if (h.status === 'on_time' && h.review === 'ok') n++
    else break
  }
  return n
}

export function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface AttendanceMark { session_id: string; class_date: string; status: AttendanceStatus; dancer_id: string }

/** Check-ins visible to this login (own / own kids; staff see everyone), for the Schedule calendar. */
export async function listAttendanceMarks(from: string, to: string) {
  const { data, error } = await db()
    .from('attendance')
    .select('session_id,class_date,status,dancer_id')
    .gte('class_date', from).lte('class_date', to)
    .limit(5000)
  if (error) throw error
  return (data ?? []) as AttendanceMark[]
}
