import { useEffect, useState } from 'react'
import { useSession } from '../lib/session'
import { Avatar } from './Avatar'

const SHOW_MS = 3600
const FADE_MS = 500
const KEY = 'ocotillo-welcomed'

/**
 * Greets a member right after they sign in: the real desert cover photo (mountains + ocotillo),
 * the wordmark, their photo (initials if none) and "Welcome, Name!".
 * Shown once per sign-in, keyed by Supabase's last_sign_in_at, so reopening the app
 * or refreshing a token doesn't replay it. Tap anywhere to skip.
 */
export function WelcomeSplash() {
  const { session, profile, primaryRole } = useSession()
  // Dev preview (no Supabase) has no session; let it see the splash once.
  const signInId = session ? `${session.user.id}:${session.user.last_sign_in_at ?? ''}` : profile?.id === 'preview' ? 'preview' : null
  const [phase, setPhase] = useState<'hidden' | 'in' | 'out'>('hidden')

  useEffect(() => {
    // Approved members only; pending signups land on /pending without a greeting.
    if (!signInId || !profile || profile.status !== 'approved' || !primaryRole) return
    if (localStorage.getItem(KEY) === signInId) return
    localStorage.setItem(KEY, signInId)
    setPhase('in')
  }, [signInId, profile, primaryRole])

  useEffect(() => {
    if (phase === 'in') {
      const t = setTimeout(() => setPhase('out'), SHOW_MS)
      return () => clearTimeout(t)
    }
    if (phase === 'out') {
      const t = setTimeout(() => setPhase('hidden'), FADE_MS)
      return () => clearTimeout(t)
    }
  }, [phase])

  if (phase === 'hidden' || !profile) return null
  const first = profile.full_name.trim().split(/\s+/)[0] ?? ''

  return (
    <div
      className={`splash${phase === 'out' ? ' leaving' : ''}`}
      role="dialog"
      aria-label={`Welcome${first ? `, ${first}` : ''}`}
      onClick={() => setPhase('out')}
    >
      <picture>
        <source srcSet="/brand/desert-splash.webp" type="image/webp" />
        <img className="splash-photo-bg" src="/brand/desert-splash.jpg" alt="" />
      </picture>
      <div className="splash-shade" />
      <div className="splash-copy">
        <p className="eyebrow splash-eyebrow">Welcome to</p>
        <img className="splash-word" src="/brand/wordmark-gold.svg" alt="Ocotillo Dance Company" />
        <div className="splash-photo"><Avatar path={profile.avatar_path} name={profile.full_name} size={112} /></div>
        <h1 className="splash-name">Welcome{first ? `, ${first}` : ''}!</h1>
      </div>
      <p className="splash-skip">Tap to continue</p>
    </div>
  )
}
