import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { AccountError } from '../components/AccountError'
import { submitSignup } from '../lib/api'
import { useSession } from '../lib/session'
import type { AccountType, DancerInput } from '../lib/types'

/** Step 2: who is signing up. Parents add their dancer(s); dancers sign up themselves. */
export function SignupDetails() {
  const { session, profile, refresh, loadError, loading } = useSession()
  const nav = useNavigate()
  const [type, setType] = useState<AccountType | null>(null)
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dancers, setDancers] = useState<DancerInput[]>([{ full_name: '', birthdate: null }])
  const [ageOk, setAgeOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) return null
  if (loadError) return <AccountError message={loadError} />
  if (!session) return <Navigate to="/join" replace />
  if (profile) return <Navigate to="/app" replace />

  const setDancer = (i: number, patch: Partial<DancerInput>) =>
    setDancers((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!type) return
    setBusy(true); setError(null)
    try {
      await submitSignup({
        accountType: type,
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        dancers: type === 'parent' ? dancers.filter((d) => d.full_name.trim()) : []
      })
      await refresh()
      nav('/pending', { replace: true })
    } catch {
      setError('Something went wrong saving your signup. Please try again.')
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
              <h3>{type === 'parent' ? 'About you' : 'Your details'}</h3>
              <label htmlFor="name">Full name</label>
              <input id="name" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              <label htmlFor="phone">Phone (optional)</label>
              <input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              {type === 'dancer' && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 500 }}>
                  <input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} required />
                  I’m 13 or older. (Younger dancers: a parent signs up for you.)
                </label>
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
                  <label htmlFor={`b${i}`}>Date of birth</label>
                  <input id={`b${i}`} type="date" value={d.birthdate ?? ''} onChange={(e) => setDancer(i, { birthdate: e.target.value || null })} />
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
