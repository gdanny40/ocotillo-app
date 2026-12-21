import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, Role } from './types'

interface SessionState {
  loading: boolean
  session: Session | null
  profile: Profile | null
  roles: Role[]
  /** The role whose tabs to show. Roles are read from the server, never chosen by the client. */
  primaryRole: Role | null
  /** Private students get the privates portal; staff are never private students. */
  isPrivate: boolean
  /** Set when the account couldn't be loaded. Never treat that as "no profile". */
  loadError: string | null
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<SessionState | null>(null)

const ROLE_ORDER: Role[] = ['owner', 'coach', 'parent', 'dancer']

// Dev-only preview so the UI can be reviewed before Supabase exists: /app?preview=owner
function devPreview(): { profile: Profile; roles: Role[] } | null {
  if (!import.meta.env.DEV || supabase) return null
  const p = new URLSearchParams(location.search).get('preview') ?? sessionStorage.getItem('preview')
  if (!p) return null
  sessionStorage.setItem('preview', p)
  const priv = p.startsWith('private')
  const role = (priv ? 'dancer' : ['owner', 'coach', 'dancer', 'parent', 'pending'].includes(p) ? p : 'dancer') as Role | 'pending'
  const pending = role === 'pending'
  return {
    profile: {
      id: 'preview', email: 'preview@example.com', full_name: 'Preview Member', phone: null,
      account_type: role === 'parent' ? 'parent' : 'dancer', status: pending ? 'pending' : 'approved', avatar_path: null,
      member_type: priv ? 'private' : 'team'
    },
    roles: pending ? [] : [role as Role]
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [roles, setRoles] = useState<Role[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  async function load(s: Session | null) {
    setSession(s)
    if (!supabase || !s) {
      const preview = devPreview()
      setProfile(preview?.profile ?? null)
      setRoles(preview?.roles ?? [])
      setLoading(false)
      return
    }
    setLoadError(null)
    const [{ data: p, error: pe }, { data: r, error: re }] = await Promise.all([
      // '*' so the app keeps working if a newer column's migration hasn't run yet.
      supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', s.user.id)
    ])
    if (pe || re) {
      setLoadError((pe ?? re)!.message)
      setLoading(false)
      return
    }
    setProfile((p as Profile) ?? null)
    setRoles(((r ?? []) as { role: Role }[]).map((x) => x.role))
    setLoading(false)
  }

  useEffect(() => {
    if (!supabase) { void load(null); return }
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { void load(s) })
    return () => sub.subscription.unsubscribe()
  }, [])

  const primaryRole = ROLE_ORDER.find((r) => roles.includes(r)) ?? null

  const isPrivate = profile?.member_type === 'private' && (primaryRole === 'dancer' || primaryRole === 'parent' || primaryRole === null)

  const value: SessionState = {
    loading, session, profile, roles, primaryRole, isPrivate, loadError,
    refresh: () => load(session),
    signOut: async () => {
      sessionStorage.removeItem('preview')
      if (supabase) await supabase.auth.signOut()
      await load(null)
    }
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside SessionProvider')
  return v
}
