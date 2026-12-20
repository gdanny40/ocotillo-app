import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

let cached: Promise<boolean> | null = null

/**
 * Whether Google is switched on in Supabase (Authentication > Sign In / Providers > Google).
 * Asking Supabase means the button only appears once Google is set up, with no redeploy.
 */
function loadGoogleEnabled(): Promise<boolean> {
  if (!url || !anonKey) return Promise.resolve(false)
  cached ??= fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } })
    .then((r) => (r.ok ? r.json() : {}))
    .then((s: { external?: Record<string, boolean> }) => s.external?.google === true)
    .catch(() => {
      cached = null
      return false
    })
  return cached
}

export function useGoogleEnabled(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let live = true
    void loadGoogleEnabled().then((v) => { if (live) setOn(v) })
    return () => { live = false }
  }, [])
  return on
}

/** Leaves the page for Google, which sends the person back to /app. /app routes them to details, pending or home. */
export async function signInWithGoogle() {
  if (!supabase) return { error: null }
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/app`, queryParams: { prompt: 'select_account' } }
  })
}
