import { useState } from 'react'
import { listMissedClasses, listMyDancers, reportMissedClass } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { LoadState } from '../components/State'
import { MissedClassCard } from '../components/MissedClassCard'

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function MissedClass() {
  const dancers = useLoad(listMyDancers)
  const missed = useLoad(() => listMissedClasses())
  const [dancerId, setDancerId] = useState('')
  const [date, setDate] = useState(today())
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const list = dancers.data ?? []
  const chosen = dancerId || (list.length === 1 ? list[0].id : '')
  const many = list.length > 1

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setSent(false)
    try { await reportMissedClass(chosen, date, reason); setReason(''); setSent(true); await missed.reload() }
    catch (err) { setError(err instanceof Error ? err.message : 'That didn’t save.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <p className="eyebrow">Attendance</p>
      <h1 className="title">I’ll miss a class</h1>
      <p className="muted" style={{ lineHeight: 1.6 }}>Let us know, then request a paid make-up private with Danny or Mayra ($75, or $350 for 5). It stays on your home screen until the private is booked.</p>

      <form className="card" onSubmit={submit}>
        {many && (
          <>
            <label htmlFor="dancer" style={{ marginTop: 0 }}>Dancer</label>
            <select id="dancer" value={chosen} onChange={(e) => setDancerId(e.target.value)} required>
              <option value="" disabled>Choose a dancer</option>
              {list.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
            </select>
          </>
        )}
        <label htmlFor="date" style={many ? undefined : { marginTop: 0 }}>Class date</label>
        <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <label htmlFor="reason">Reason (optional)</label>
        <input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Work, travel, sick…" />
        {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
        {sent && <p style={{ color: '#3f5a2a' }}>Got it. Now set up your make-up private below.</p>}
        <button className="btn block" style={{ marginTop: 14 }} disabled={busy || !chosen || !date}>{busy ? 'Saving…' : 'Report missed class'}</button>
      </form>

      <p className="eyebrow" style={{ marginTop: 20 }}>Your missed classes</p>
      <LoadState loading={missed.loading} error={missed.error} empty={!!missed.data && missed.data.length === 0} emptyText="No missed classes. Love to see it." />
      {missed.data?.map((m) => <MissedClassCard key={m.id} item={m} showDancer={many} onChange={missed.reload} />)}
    </>
  )
}
