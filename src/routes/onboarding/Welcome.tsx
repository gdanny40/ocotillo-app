import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DesertBloom } from '../../components/DesertBloom'
import { WELCOME } from '../../content/onboarding'
import { useOnboarding } from '../../lib/onboarding'
import { useSession } from '../../lib/session'
import { OnboardingFrame, homePath } from './OnboardingFrame'

export function Welcome() {
  return <OnboardingFrame><WelcomeBody /></OnboardingFrame>
}

function WelcomeBody() {
  const { profile } = useSession()
  const { isDone, required, sign, loading } = useOnboarding()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = profile?.full_name.split(' ')[0] ?? ''
  const read = isDone('welcome')
  const teamNext = required.includes('team') && !isDone('team')

  async function onContinue() {
    setBusy(true); setError(null)
    try {
      if (!read) await sign('welcome', null)
      navigate(teamNext ? '/agreement' : homePath(profile?.status))
    } catch (e) { setError(e instanceof Error ? e.message : 'That didn’t save. Try again.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <DesertBloom>
        <p className="eyebrow" style={{ color: 'var(--gold)' }}>Step 1 of {required.length || 1} · Welcome</p>
        <h1 className="title" style={{ color: 'var(--champagne)' }}>{WELCOME.greeting}{first ? `, ${first}` : ''}</h1>
      </DesertBloom>

      <div className="card">
        <p style={{ marginTop: 0, lineHeight: 1.6 }}>{WELCOME.note}</p>
        <p className="muted" style={{ fontStyle: 'italic', marginBottom: 0 }}>{WELCOME.signoff}</p>
      </div>

      <section className="card">
        <p className="eyebrow">The meaning of Ocotillo</p>
        <p style={{ lineHeight: 1.6, margin: 0 }}>{WELCOME.meaning}</p>
      </section>

      <section className="card statement">
        <p className="eyebrow">Our mission</p>
        <p className="lede">{WELCOME.mission}</p>
        <div className="gold-rule" />
        <p className="eyebrow">Our vision</p>
        <p className="lede">{WELCOME.vision}</p>
      </section>

      <section className="card">
        <p className="eyebrow">What we value</p>
        <dl className="values">
          {WELCOME.values.map((v) => (
            <div key={v.name}><dt>{v.name}</dt><dd>{v.text}</dd></div>
          ))}
        </dl>
      </section>

      <section className="card">
        <p className="eyebrow">Everyone belongs here</p>
        <p style={{ lineHeight: 1.6, margin: 0 }}>{WELCOME.inclusive}</p>
      </section>

      <p className="motto">{WELCOME.motto}</p>

      {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
      <button className="btn block" disabled={busy || loading} onClick={onContinue}>
        {busy ? 'Saving…' : read ? (teamNext ? 'Continue to team agreement' : 'Done') : 'I’ve read this · Continue'}
      </button>
    </>
  )
}
