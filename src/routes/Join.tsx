import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Header } from '../components/Header'
import { supabase, isConfigured } from '../lib/supabase'
import { useSession } from '../lib/session'
import { GoogleButton } from '../components/GoogleButton'

/** Step 1: Continue with Google (once it's switched on), or email + 6-digit code. Same flow for new members and returning ones. */
export function Join() {
  const [params] = useSearchParams()
  const signingIn = params.get('mode') === 'signin'
  const { session, profile } = useSession()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (session) return <Navigate to={profile ? '/app' : '/join/details'} replace />

  async function sendCode(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true); setError(null)
    // Same response whether or not the email exists, so the form can't be used to look up members.
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: `${location.origin}/app` } })
    setBusy(false)
    if (error) {
      const limited = error.status === 429 || /rate limit/i.test(error.message)
      setError(limited
        ? 'Too many sign-in emails were sent recently. Wait a few minutes and try again.'
        : `We couldn’t send the email. (${error.message})`)
    }
    else setSent(true)
  }

  async function verify(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true); setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setError('That code didn’t work or has expired. Request a new one.')
    else nav('/app', { replace: true })
  }

  return (
    <>
      <Header showAvatar={false} />
      <main className="screen">
        <p className="eyebrow">{signingIn ? 'Welcome back' : 'Join the company'}</p>
        <h1 className="title">{signingIn ? 'Sign in' : 'Create your account'}</h1>
        {!isConfigured && (
          <div className="card"><b>Preview mode.</b> <span className="muted">Sign-in turns on once the Supabase project is connected.</span></div>
        )}
        <div className="card">
          {!sent && <GoogleButton />}
          {!sent ? (
            <form onSubmit={sendCode}>
              <p className="muted" style={{ marginTop: 0 }}>We’ll email you a sign-in link or code. No password to remember.</p>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <p />
              <button className="btn block" disabled={busy || !isConfigured}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
            </form>
          ) : (
            <form onSubmit={verify}>
              <p className="muted" style={{ marginTop: 0 }}>Check {email}. Tap the link in the email, or enter the 6-digit code if your email shows one. It expires in a few minutes.</p>
              <label htmlFor="code">6-digit code</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} />
              <p />
              <button className="btn block" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
              <p />
              <button type="button" className="btn ghost block" onClick={() => { setSent(false); setCode('') }}>Use a different email</button>
            </form>
          )}
          {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
        </div>
      </main>
    </>
  )
}
