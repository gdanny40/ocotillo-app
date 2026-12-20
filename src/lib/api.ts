import { supabase } from './supabase'
import type { AccountType, DancerInput } from './types'

/**
 * Creates the signed-in user's profile (status pending) and their dancer record(s)
 * in one server-side transaction. Roles are NOT set here: Danny grants them on approval.
 */
export async function submitSignup(input: {
  accountType: AccountType
  fullName: string
  phone: string | null
  dancers: DancerInput[]
}) {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  const { error } = await supabase.rpc('submit_signup', {
    p_account_type: input.accountType,
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_dancers: input.dancers
  })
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
  created_at: string
  user_roles: { role: 'owner' | 'coach' | 'dancer' | 'parent' }[]
  guardian_links: { dancers: { id: string; full_name: string; birthdate: string | null } | null }[]
}

function db() {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  return supabase
}

export async function listSignups(status: 'pending' | 'approved' | 'rejected') {
  const { data, error } = await db()
    .from('profiles')
    .select('id,email,full_name,phone,account_type,status,avatar_path,created_at,user_roles!user_roles_user_id_fkey(role),guardian_links(dancers(id,full_name,birthdate))')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending' })
  if (error) throw error
  return (data ?? []) as unknown as SignupRow[]
}

export async function approveMember(profileId: string) {
  const { error } = await db().rpc('approve_member', { p_profile: profileId })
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
  team_memberships: { is_captain: boolean; dancers: DancerLite | null }[]
}

export async function listTeams() {
  const { data, error } = await db()
    .from('teams')
    .select('id,name,style,team_memberships(is_captain,dancers(id,full_name))')
    .order('name')
  if (error) throw error
  return (data ?? []) as unknown as TeamRow[]
}

export async function createTeam(name: string, style: string | null) {
  const { error } = await db().from('teams').insert({ name: name.trim(), style: style?.trim() || null })
  if (error) throw error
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
  full_name: string
  birthdate: string | null
  status: 'pending' | 'approved' | 'rejected'
  team_memberships: { is_captain: boolean; teams: { id: string; name: string } | null }[]
}

/** RLS returns only the dancers this login may see (self, own kids). */
export async function listMyDancers() {
  const { data, error } = await db()
    .from('dancers')
    .select('id,full_name,birthdate,status,team_memberships(is_captain,teams(id,name))')
    .order('full_name')
  if (error) throw error
  return (data ?? []) as unknown as MyDancer[]
}
