import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { TEAM_AGREEMENT } from '../../content/onboarding'
import { useOnboarding } from '../../lib/onboarding'
import { listMyDancers, setDancerBirthdate } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { useSession } from '../../lib/session'
import { OnboardingFrame, homePath } from './OnboardingFrame'

export function TeamAgreement() {
  const { isPrivate, profile } = useSession()
  // Private students have no team agreement (no dues or attendance rules).
  if (isPrivate) return <Navigate to={homePath(profile?.status)} replace />
  return <OnboardingFrame><AgreementBody /></OnboardingFrame>
}

function AgreementBody() {
  const { profile } = useSession()
  const { isDone, required, signed, sign, loading } = useOnboarding()
  const navigate = useNavigate()
  const [checked, setChecked] = useState<boolean[]>(TEAM_AGREEMENT.points.map(() => false))
  const [name, setName] = useState('')
  const dancers = useLoad(listMyDancers)
  const missingBday = (dancers.data ?? []).filter((d) => !d.birthdate)
  const [bdays, setBdays] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const done = isDone('team')
  const record = signed.find((s) => s.agreement === 'team')
  const parent = profile?.account_type === 'parent'
  const ready = checked.every(Boolean) && name.trim().length > 1 && missingBday.every((d) => bdays[d.id])

  async function onSign() {
    setBusy(true); setError(null)
    try {
      for (const d of missingBday) await setDancerBirthdate(d.id, bdays[d.id])
      await sign('team', name); navigate(homePath(profile?.status)) }
    catch (e) { setError(e instanceof Error ? e.message : 'That didn’t save. Try again.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <p className="eyebrow">Step {required.length} of {required.length} · Team agreement</p>
      <h1 className="title">Dues & expectations</h1>
      {!isDone('welcome') && !loading && (
        <div className="card"><Link to="/welcome">Read the welcome first →</Link></div>
      )}
      <p className="muted" style={{ lineHeight: 1.6 }}>{TEAM_AGREEMENT.intro}{parent ? ' You’re signing for yourself and your dancer(s).' : ''}</p>

      {TEAM_AGREEMENT.points.map((p, i) => (
        <label key={p.title} className="card agree">
          <input
            type="checkbox"
            checked={done || checked[i]}
            disabled={done}
            onChange={(e) => setChecked((c) => c.map((v, j) => (j === i ? e.target.checked : v)))}
          />
          <span><strong>{p.title}</strong><span className="muted">{p.text}</span></span>
        </label>
      ))}

      {done && record ? (
        <div className="card">
          <span className="pill ok">Signed</span>
          <p style={{ marginBottom: 0 }}>Signed by {record.signed_name} on {new Date(record.signed_at).toLocaleDateString()}.</p>
        </div>
      ) : (
        <div className="card">
          {missingBday.map((d, i) => (
            <div key={d.id}>
              <label htmlFor={`bd-${d.id}`} style={i === 0 ? { marginTop: 0 } : undefined}>{d.user_id === profile?.id ? 'Your birthday' : `${d.full_name.split(' ')[0]}’s birthday`}</label>
              <input id={`bd-${d.id}`} type="date" value={bdays[d.id] ?? ''} onChange={(e) => setBdays((b) => ({ ...b, [d.id]: e.target.value }))} />
            </div>
          ))}
          <label htmlFor="sig" style={missingBday.length ? undefined : { marginTop: 0 }}>Type your full name to sign</label>
          <input id="sig" value={name} onChange={(e) => setName(e.target.value)} placeholder={profile?.full_name} autoComplete="name" />
          {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
          <button className="btn block" style={{ marginTop: 14 }} disabled={!ready || busy} onClick={onSign}>
            {busy ? 'Saving…' : 'I agree · Sign'}
          </button>
          {!ready && <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Check every box{missingBday.length ? ', add the birthday' : ''} and type your name to sign.</p>}
        </div>
      )}
    </>
  )
}
