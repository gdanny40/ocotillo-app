import { supabase } from './supabase'
import type { AccountType, DancerInput, MemberType } from './types'

/**
 * Creates the signed-in user's profile (status pending) and their dancer record(s)
 * in one server-side transaction. Roles are NOT set here: Danny grants them on approval.
 */
export async function submitSignup(input: {
  accountType: AccountType
  fullName: string
  phone: string | null
  dancers: DancerInput[]
  birthdate?: string | null
  memberType: MemberType
}) {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  const { error } = await supabase.rpc('submit_signup', {
    p_account_type: input.accountType,
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_dancers: input.dancers,
    p_birthdate: input.birthdate ?? null
  })
  if (error) throw error
  // Team is the default, so only a private student needs the extra call. If it fails the
  // signup is still saved, and Danny can set the type when he approves.
  if (input.memberType !== 'team') {
    const uid = (await supabase.auth.getUser()).data.user?.id
    if (uid) await setMemberType(uid, input.memberType).catch(() => undefined)
  }
}

/** Owner: any member. Member: only themselves, while their signup is pending. */
export async function setMemberType(profileId: string, type: MemberType) {
  const { error } = await db().rpc('set_member_type', { p_profile: profileId, p_type: type })
  if (error) throw error
}

// ---------- Owner: signups ----------
export interface SignupRow {
  id: string
  email: string
  full_name: string
  phone: string | null
  account_type: 'dancer' | 'parent'
  status: 'pending' | 'approved' | 'rejected'
  avatar_path: string | null
  /** Missing until migration 0017 has run; treat as 'team'. */
  member_type?: MemberType
  created_at: string
  user_roles: { role: 'owner' | 'coach' | 'dancer' | 'parent' }[]
  guardian_links: { dancers: { id: string; full_name: string; birthdate: string | null } | null }[]
  member_agreements: { agreement: 'welcome' | 'team'; version: number }[]
  /** The member's own dancer record (adult dancers only). One-to-one, but PostgREST may return an array. */
  self: { birthdate: string | null } | { birthdate: string | null }[] | null
}

function db() {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  return supabase
}

export async function listSignups(status: 'pending' | 'approved' | 'rejected') {
  const { data, error } = await db()
    .from('profiles')
    .select('*,user_roles!user_roles_user_id_fkey(role),guardian_links(dancers(id,full_name,birthdate)),member_agreements(agreement,version),self:dancers!dancers_user_id_fkey(birthdate)')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending' })
  if (error) throw error
  return (data ?? []) as unknown as SignupRow[]
}

export async function approveMember(profileId: string) {
  const { error } = await db().rpc('approve_member', { p_profile: profileId })
  if (error) throw error
}

/** Asks the server to email the member their branded welcome. Returns an error message, or null if sent. */
export async function sendWelcomeEmail(profileId: string): Promise<string | null> {
  const { data } = await db().auth.getSession()
  const token = data.session?.access_token
  if (!token) return 'Not signed in.'
  try {
    const r = await fetch('/api/welcome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId })
    })
    if (r.ok) return null
    const j = await r.json().catch(() => ({}))
    return j.error ?? `Error ${r.status}`
  } catch {
    return 'Couldn’t reach the email service.'
  }
}

/** Permanently deletes a member (not the owner). Removes their photo first, then everything else. */
export async function deleteMember(profileId: string, avatarPath: string | null) {
  if (avatarPath) await db().storage.from('avatars').remove([avatarPath])
  const { error } = await db().rpc('delete_member', { p_profile: profileId })
  if (error) throw error
}

export async function setMemberRole(profileId: string, role: 'dancer' | 'parent' | 'coach') {
  const { error } = await db().rpc('set_member_role', { p_profile: profileId, p_role: role })
  if (error) throw error
}

export async function rejectMember(profileId: string) {
  const { error } = await db().rpc('reject_member', { p_profile: profileId })
  if (error) throw error
}

// ---------- Teams ----------
export interface DancerLite { id: string; full_name: string }
export interface TeamRow {
  id: string
  name: string
  style: string | null
  coming_soon: boolean
  teaser: string | null
  team_memberships: { is_captain: boolean; dancers: DancerLite | null }[]
}

export async function listTeams() {
  const { data, error } = await db()
    .from('teams')
    .select('id,name,style,coming_soon,teaser,team_memberships(is_captain,dancers(id,full_name))')
    .order('name')
  if (error) throw error
  return (data ?? []) as unknown as TeamRow[]
}

export async function updateTeam(id: string, patch: { coming_soon?: boolean; teaser?: string | null }) {
  const { error } = await db().from('teams').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** Teams the signed-in member (or their kids) are on. Rosters are private, so RLS returns only those. */
export async function myTeamIds() {
  const { data, error } = await db().from('team_memberships').select('team_id')
  if (error) throw error
  return [...new Set((data ?? []).map((r) => r.team_id as string))]
}

/** Teaser cards: teams announced but not started yet. */
export async function listComingSoon() {
  const { data, error } = await db().from('teams').select('id,name,style,teaser').eq('coming_soon', true).order('name')
  if (error) throw error
  return (data ?? []) as { id: string; name: string; style: string | null; teaser: string | null }[]
}

export async function createTeam(name: string, style: string | null) {
  const { data, error } = await db().from('teams').insert({ name: name.trim(), style: style?.trim() || null }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function listApprovedDancers() {
  const { data, error } = await db().from('dancers').select('id,full_name').eq('status', 'approved').order('full_name')
  if (error) throw error
  return (data ?? []) as DancerLite[]
}

export async function addToTeam(teamId: string, dancerId: string, ownerId: string) {
  const { error } = await db().from('team_memberships').insert({ team_id: teamId, dancer_id: dancerId, added_by: ownerId })
  if (error) throw error
}

export async function setCaptain(teamId: string, dancerId: string, isCaptain: boolean) {
  const { error } = await db().from('team_memberships').update({ is_captain: isCaptain }).eq('team_id', teamId).eq('dancer_id', dancerId)
  if (error) throw error
}

export async function removeFromTeam(teamId: string, dancerId: string) {
  const { error } = await db().from('team_memberships').delete().eq('team_id', teamId).eq('dancer_id', dancerId)
  if (error) throw error
}

// ---------- Parent / dancer ----------
export interface MyDancer {
  id: string
  user_id: string | null
  full_name: string
  birthdate: string | null
  status: 'pending' | 'approved' | 'rejected'
  team_memberships: { is_captain: boolean; teams: { id: string; name: string } | null }[]
}

/** RLS returns only the dancers this login may see (self, own kids). */
export async function listMyDancers() {
  const { data, error } = await db()
    .from('dancers')
    .select('id,user_id,full_name,birthdate,status,team_memberships(is_captain,teams(id,name))')
    .order('full_name')
  if (error) throw error
  return (data ?? []) as unknown as MyDancer[]
}

// ---------- Onboarding agreements ----------
export type AgreementKey = 'welcome' | 'team'
export interface SignedAgreement { agreement: AgreementKey; version: number; signed_name: string | null; signed_at: string }

export async function listMyAgreements(userId: string) {
  const { data, error } = await db()
    .from('member_agreements')
    .select('agreement,version,signed_name,signed_at')
    .eq('user_id', userId)
    .order('signed_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as SignedAgreement[]
}

export async function signAgreement(userId: string, agreement: AgreementKey, version: number, signedName: string | null) {
  const { error } = await db()
    .from('member_agreements')
    .insert({ user_id: userId, agreement, version, signed_name: signedName?.trim() || null })
  // Already signed this version (double tap, second device): treat as success.
  if (error && error.code !== '23505') throw error
}

// ---------- Missed classes / make-up privates ----------
export type Instructor = 'danny' | 'mayra' | 'either'
export const INSTRUCTOR_LABEL: Record<Instructor, string> = { danny: 'Danny', mayra: 'Mayra', either: 'Danny or Mayra' }
export type PrivateStatus = 'needs_private' | 'requested' | 'scheduled' | 'done'
export interface MissedClass {
  id: string
  dancer_id: string
  class_date: string
  reason: string | null
  private_status: PrivateStatus
  availability: string | null
  instructor: Instructor | null
  share_with: string | null
  private_at: string | null
  created_at: string
  dancers: { full_name: string } | null
}

const MISSED_COLS = 'id,dancer_id,class_date,reason,private_status,availability,instructor,share_with,private_at,created_at,dancers(full_name)'

/** RLS limits rows to the member's own dancers; the owner sees everyone's. */
export async function listMissedClasses(opts: { open?: boolean } = {}) {
  let q = db().from('missed_classes').select(MISSED_COLS).order('class_date', { ascending: false }).limit(50)
  if (opts.open) q = q.neq('private_status', 'done')
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as unknown as MissedClass[]
}

export async function reportMissedClass(dancerId: string, date: string, reason: string) {
  const { data, error } = await db().rpc('report_missed_class', { p_dancer: dancerId, p_date: date, p_reason: reason })
  if (error) throw error
  return data as string
}

export async function requestMakeupPrivate(missedId: string, availability: string, instructor: Instructor, shareWith: string) {
  const { error } = await db().rpc('request_makeup_private', { p_missed: missedId, p_availability: availability, p_instructor: instructor, p_share_with: shareWith })
  if (error) throw error
}

export async function scheduleMakeupPrivate(missedId: string, at: Date) {
  const { error } = await db().rpc('schedule_makeup_private', { p_missed: missedId, p_at: at.toISOString() })
  if (error) throw error
}

export async function completeMakeupPrivate(missedId: string) {
  const { error } = await db().rpc('complete_makeup_private', { p_missed: missedId })
  if (error) throw error
}

export async function setDancerBirthdate(dancerId: string, date: string) {
  const { error } = await db().rpc('set_dancer_birthdate', { p_dancer: dancerId, p_date: date })
  if (error) throw error
}

// ---------- Private lessons ----------
export type LessonStatus = 'requested' | 'scheduled' | 'done' | 'cancelled'
export interface PrivateLesson {
  id: string
  dancer_id: string
  instructor: Instructor
  status: LessonStatus
  starts_at: string | null
  duration_min: number
  focus: string | null
  availability: string | null
  share_with: string | null
  created_at: string
  dancers: { full_name: string } | null
}

const LESSON_COLS = 'id,dancer_id,instructor,status,starts_at,duration_min,focus,availability,share_with,created_at,dancers(full_name)'

/** RLS: members get their own dancers' privates; Danny and coaches get everyone's. */
export async function listPrivates(opts: { open?: boolean } = {}) {
  let q = db().from('private_lessons').select(LESSON_COLS).order('starts_at', { ascending: true, nullsFirst: true }).limit(200)
  if (opts.open) q = q.in('status', ['requested', 'scheduled'])
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as unknown as PrivateLesson[]
}

export async function requestPrivate(dancerId: string, instructor: Instructor, availability: string, focus: string, shareWith: string) {
  const { error } = await db().rpc('request_private', {
    p_dancer: dancerId, p_instructor: instructor, p_availability: availability, p_focus: focus, p_share_with: shareWith
  })
  if (error) throw error
}

export async function bookPrivate(dancerId: string, at: Date, durationMin: number, instructor: Instructor, focus: string) {
  const { error } = await db().rpc('book_private', {
    p_dancer: dancerId, p_starts_at: at.toISOString(), p_duration: durationMin, p_instructor: instructor, p_focus: focus
  })
  if (error) throw error
}

export async function schedulePrivate(id: string, at: Date) {
  const { error } = await db().rpc('schedule_private', { p_id: id, p_starts_at: at.toISOString() })
  if (error) throw error
}

export async function setPrivateStatus(id: string, status: 'done' | 'cancelled') {
  const { error } = await db().rpc('set_private_status', { p_id: id, p_status: status })
  if (error) throw error
}

/** Everything that puts a private on someone's calendar: booked privates and scheduled make-ups. */
export interface CalPrivate { id: string; starts_at: string; duration_min: number; instructor: Instructor; dancer: string; makeup: boolean }

export async function listCalendarPrivates(): Promise<CalPrivate[]> {
  const [lessons, makeups] = await Promise.all([
    db().from('private_lessons').select('id,starts_at,duration_min,instructor,dancers(full_name)').in('status', ['scheduled', 'done']).not('starts_at', 'is', null),
    db().from('missed_classes').select('id,private_at,instructor,dancers(full_name)').in('private_status', ['scheduled', 'done']).not('private_at', 'is', null)
  ])
  if (lessons.error) throw lessons.error
  if (makeups.error) throw makeups.error
  type L = { id: string; starts_at: string; duration_min: number; instructor: Instructor; dancers: { full_name: string } | null }
  type M = { id: string; private_at: string; instructor: Instructor | null; dancers: { full_name: string } | null }
  return [
    ...((lessons.data ?? []) as unknown as L[]).map((l) => ({ id: l.id, starts_at: l.starts_at, duration_min: l.duration_min, instructor: l.instructor, dancer: l.dancers?.full_name ?? '', makeup: false })),
    ...((makeups.data ?? []) as unknown as M[]).map((m) => ({ id: m.id, starts_at: m.private_at, duration_min: 60, instructor: m.instructor ?? 'either', dancer: m.dancers?.full_name ?? '', makeup: true }))
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}
