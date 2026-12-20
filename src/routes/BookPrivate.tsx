import { useState } from 'react'
import { INSTRUCTOR_LABEL, listMyDancers, listPrivates, requestPrivate, setPrivateStatus, type Instructor, type PrivateLesson } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { LoadState } from '../components/State'
import { PRIVATES } from '../content/onboarding'

export function fmtWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

const STATUS: Record<PrivateLesson['status'], { label: string; cls: string }> = {
  requested: { label: 'Waiting for approval', cls: 'pending' },
  scheduled: { label: 'Booked', cls: 'ok' },
  done: { label: 'Done', cls: 'ok' },
  cancelled: { label: 'Cancelled', cls: '' }
}

export function BookPrivate() {
  const dancers = useLoad(listMyDancers)
  const privates = useLoad(() => listPrivates())
  const [dancerId, setDancerId] = useState('')
  const [who, setWho] = useState<Instructor>('either')
  const [availability, setAvailability] = useState('')
  const [focus, setFocus] = useState('')
  const [share, setShare] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const list = dancers.data ?? []
  const many = list.length > 1
  const chosen = dancerId || (list.length === 1 ? list[0].id : '')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setSent(false)
    try {
      await requestPrivate(chosen, who, availability, focus, share)
      setAvailability(''); setFocus(''); setShare(''); setSent(true)
      await privates.reload()
    } catch (err) { setError(err instanceof Error ? err.message : 'That didn’t send.') }
    finally { setBusy(false) }
  }

  async function cancel(p: PrivateLesson) {
    if (!window.confirm('Cancel this private request?')) return
    try { await setPrivateStatus(p.id, 'cancelled'); await privates.reload() }
    catch (err) { setError(err instanceof Error ? err.message : 'Couldn’t cancel.') }
  }

  const shown = (privates.data ?? []).filter((p) => p.status !== 'cancelled')
    .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0))

  return (
    <>
      <p className="eyebrow">Privates</p>
      <h1 className="title">Book a private</h1>
      <p className="muted" style={{ lineHeight: 1.6 }}>
        One-on-one with Danny or Mayra: {PRIVATES.single} per lesson, or {PRIVATES.package} for a package of {PRIVATES.packageCount}.
        Send a request and it shows on your calendar once it’s approved.
      </p>

      <form className="card" onSubmit={submit}>
        {many && (
          <>
            <label htmlFor="pv-dancer" style={{ marginTop: 0 }}>Dancer</label>
            <select id="pv-dancer" value={chosen} onChange={(e) => setDancerId(e.target.value)} required>
              <option value="" disabled>Choose a dancer</option>
              {list.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </select>
          </>
        )}
        <label htmlFor="pv-who" style={many ? undefined : { marginTop: 0 }}>With</label>
        <select id="pv-who" value={who} onChange={(e) => setWho(e.target.value as Instructor)}>
          <option value="either">Danny or Mayra</option>
          <option value="danny">Danny</option>
          <option value="mayra">Mayra</option>
        </select>
        <label htmlFor="pv-av">When works for you?</label>
        <input id="pv-av" required maxLength={500} value={availability} onChange={(e) => setAvailability(e.target.value)} placeholder="e.g. Tue or Thu after 6pm, Sat morning" />
        <label htmlFor="pv-focus">What do you want to work on? (optional)</label>
        <input id="pv-focus" maxLength={500} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Spins, styling, the new choreo…" />
        <label htmlFor="pv-share">Share it with a teammate? (optional)</label>
        <input id="pv-share" maxLength={120} value={share} onChange={(e) => setShare(e.target.value)} placeholder="Teammate’s name" />
        {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
        {sent && <p style={{ color: '#3f5a2a' }}>Request sent. You’ll see it on your calendar once it’s approved.</p>}
        <button className="btn block" style={{ marginTop: 14 }} disabled={busy || !chosen || !availability.trim()}>{busy ? 'Sending…' : 'Request private'}</button>
      </form>

      <p className="eyebrow" style={{ marginTop: 20 }}>Your privates</p>
      <LoadState loading={privates.loading} error={privates.error} empty={shown.length === 0 && !!privates.data} emptyText="No privates yet." />
      {shown.map((p) => (
        <div className="card" key={p.id}>
          <span className={`pill ${STATUS[p.status].cls}`} style={{ float: 'right' }}>{STATUS[p.status].label}</span>
          <h3 style={{ marginBottom: 2 }}>{p.starts_at ? fmtWhen(p.starts_at) : 'Private request'}</h3>
          <p className="muted" style={{ margin: 0 }}>
            With {INSTRUCTOR_LABEL[p.instructor]}{many && p.dancers ? ` · ${p.dancers.full_name}` : ''}{p.starts_at ? ` · ${p.duration_min} min` : ''}
          </p>
          {p.focus && <p style={{ margin: '6px 0 0' }}>{p.focus}</p>}
          {p.status === 'requested' && (
            <>
              <p className="muted" style={{ margin: '6px 0 0' }}>You said: {p.availability}{p.share_with ? ` · sharing with ${p.share_with}` : ''}</p>
              <button className="link" style={{ paddingLeft: 0 }} onClick={() => cancel(p)}>Cancel request</button>
            </>
          )}
        </div>
      ))}
    </>
  )
}
