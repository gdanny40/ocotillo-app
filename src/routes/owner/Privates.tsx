import { useState } from 'react'
import { INSTRUCTOR_LABEL, completeMakeupPrivate, listMissedClasses, scheduleMakeupPrivate, type MissedClass } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { LoadState } from '../../components/State'
import { fmtDate } from '../../components/MissedClassCard'

const LABEL: Record<MissedClass['private_status'], string> = {
  needs_private: 'Hasn’t requested yet', requested: 'Wants a private', scheduled: 'Scheduled', done: 'Done'
}

export function OwnerPrivates() {
  const { data, error, loading, reload } = useLoad(() => listMissedClasses({ open: true }))
  return (
    <>
      <p className="eyebrow">Owner</p>
      <h1 className="title">Make-up privates</h1>
      <p className="muted">Missed classes that still need a private. Requests with times come first.</p>
      <LoadState loading={loading} error={error} empty={!!data && data.length === 0} emptyText="Nothing open. Everyone’s caught up." />
      {data
        ?.slice()
        .sort((a, b) => rank(a) - rank(b))
        .map((m) => <Row key={m.id} item={m} onChange={reload} />)}
    </>
  )
}

function rank(m: MissedClass) { return { requested: 0, needs_private: 1, scheduled: 2, done: 3 }[m.private_status] }

function Row({ item, onChange }: { item: MissedClass; onChange: () => void }) {
  const [at, setAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null)
    try { await fn(); onChange() } catch (e) { setError(e instanceof Error ? e.message : 'That didn’t work.') } finally { setBusy(false) }
  }

  return (
    <div className="card">
      <span className={`pill ${item.private_status === 'scheduled' ? 'ok' : 'pending'}`} style={{ float: 'right' }}>{LABEL[item.private_status]}</span>
      <h3 style={{ marginBottom: 2 }}>{item.dancers?.full_name ?? 'Dancer'}</h3>
      <p className="muted" style={{ margin: 0 }}>Missed {fmtDate(item.class_date)}{item.reason ? ` · ${item.reason}` : ''}</p>
      {item.share_with && <p style={{ margin: '6px 0 0' }}><strong>Share with:</strong> {item.share_with}</p>}
      {item.availability && <p style={{ margin: '6px 0 0' }}><strong>Wants {INSTRUCTOR_LABEL[item.instructor ?? 'either']}:</strong> {item.availability}</p>}
      {item.private_at && <p style={{ margin: '6px 0 0' }}><strong>Private:</strong> {new Date(item.private_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ flex: '1 1 180px' }} aria-label="Private date and time" />
        <button className="btn" disabled={busy || !at} onClick={() => run(() => scheduleMakeupPrivate(item.id, new Date(at)))}>{item.private_at ? 'Reschedule' : 'Approve & schedule'}</button>
        {item.private_status === 'scheduled' && <button className="btn ghost" disabled={busy} onClick={() => run(() => completeMakeupPrivate(item.id))}>Mark done</button>}
      </div>
      {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
    </div>
  )
}
