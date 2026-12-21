import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { AccountError } from '../components/AccountError'
import { submitSignup } from '../lib/api'
import { useSession } from '../lib/session'
import type { AccountType, DancerInput, MemberType } from '../lib/types'

/** Step 2: who is signing up. Parents add their dancer(s); dancers sign up themselves. */
export function SignupDetails() {
  const { session, profile, refresh, loadError, loading } = useSession()
  const nav = useNavigate()
  const [type, setType] = useState<AccountType | null>(null)
  const [memberType, setMemberType] = useState<MemberType | null>(null)
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dancers, setDancers] = useState<DancerInput[]>([{ full_name: '', birthdate: null }])
  const [birthdate, setBirthdate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Google sign-ins come with a name; start with it so they only have to check it.
  const googleName = (session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name) as string | undefined
  useEffect(() => {
    if (googleName) setFullName((n) => n || googleName)
  }, [googleName])

  if (loading) return null
  if (loadError) return <AccountError message={loadError} />
  if (!session) return <Navigate to="/join" replace />
  if (profile) return <Navigate to="/app" replace />

  const setDancer = (i: number, patch: Partial<DancerInput>) =>
    setDancers((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!type) return
    if (!memberType) { setError('Pick team member or private student.'); return }
    if (type === 'dancer' && !isAdult(birthdate)) {
      setError('You need to be 18 or older to have your own login. Under 18? A parent signs up and adds you.')
      return
    }
    setBusy(true); setError(null)
    try {
      await submitSignup({
        accountType: type,
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        dancers: type === 'parent' ? dancers.filter((d) => d.full_name.trim()) : [],
        birthdate: type === 'dancer' ? birthdate : null,
        memberType
      })
      await refresh()
      nav('/pending', { replace: true })
    } catch (e) {
      // Show the server's reason (e.g. "add your birthday") so a problem can be fixed, not just retried.
      const why = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : ''
      setError(`Something went wrong saving your signup${why ? `: ${why}` : ''}. Please try again.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Header showAvatar={false} />
      <main className="screen">
        <p className="eyebrow">Almost there</p>
        <h1 className="title">Tell us who’s joining</h1>
        <form onSubmit={submit}>
          <div className="card">
            <div className="choice" role="group" aria-label="I am signing up as">
              <button type="button" aria-pressed={type === 'dancer'} onClick={() => setType('dancer')}>I’m a dancer</button>
              <button type="button" aria-pressed={type === 'parent'} onClick={() => setType('parent')}>I’m a parent</button>
            </div>
          </div>

          {type && (
            <div className="card">
              <h3>{type === 'parent' ? 'Is your dancer joining a team?' : 'Are you joining a team?'}</h3>
              <div className="choice" role="group" aria-label="Team member or private student">
                <button type="button" aria-pressed={memberType === 'team'} onClick={() => { setMemberType('team'); setError(null) }}>
                  Team member<span className="choice-sub">Company team practices</span>
                </button>
                <button type="button" aria-pressed={memberType === 'private'} onClick={() => { setMemberType('private'); setError(null) }}>
                  Private student<span className="choice-sub">One-on-one lessons</span>
                </button>
              </div>
              <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Not sure? Pick either. Danny confirms it when he approves you.</p>
            </div>
          )}

          {type && (
            <div className="card">
              <h3>{type === 'parent' ? 'About you' : 'Your details'}</h3>
              <label htmlFor="name">Full name</label>
              <input id="name" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              <label htmlFor="phone">Phone (optional)</label>
              <input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              {type === 'dancer' && (
                <>
                  <label htmlFor="bday">Birthday</label>
                  <input id="bday" type="date" required autoComplete="bday" value={birthdate} onChange={(e) => setBirthdate(e.target.value)} />
                  <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>You need to be 18+ for your own login. Under 18? A parent signs up and adds you.</p>
                </>
              )}
            </div>
          )}

          {type === 'parent' && (
            <div className="card">
              <h3>Your dancer{dancers.length > 1 ? 's' : ''}</h3>
              {dancers.map((d, i) => (
                <div key={i}>
                  <label htmlFor={`d${i}`}>Dancer’s full name</label>
                  <input id={`d${i}`} required={i === 0} value={d.full_name} onChange={(e) => setDancer(i, { full_name: e.target.value })} />
                  <label htmlFor={`b${i}`}>Birthday</label>
                  <input id={`b${i}`} type="date" required={i === 0 || !!d.full_name.trim()} value={d.birthdate ?? ''} onChange={(e) => setDancer(i, { birthdate: e.target.value || null })} />
                </div>
              ))}
              <p />
              <button type="button" className="btn ghost" onClick={() => setDancers((d) => [...d, { full_name: '', birthdate: null }])}>+ Add another dancer</button>
            </div>
          )}

          {type && <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Submit signup'}</button>}
          {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
        </form>
      </main>
    </>
  )
}

function isAdult(date: string) {
  if (!date) return false
  const [y, m, d] = date.split('-').map(Number)
  const now = new Date()
  return new Date(y + 18, m - 1, d) <= now
}
