import { useState } from 'react'
import { INSTRUCTOR_LABEL, requestMakeupPrivate, type Instructor, type MissedClass } from '../lib/api'

const STATUS: Record<MissedClass['private_status'], { label: string; cls: string }> = {
  needs_private: { label: 'Book your make-up private', cls: 'pending' },
  requested: { label: 'Waiting for approval', cls: 'pending' },
  scheduled: { label: 'Private scheduled', cls: 'ok' },
  done: { label: 'Made up', cls: 'ok' }
}

export function fmtDate(d: string) {
  // class_date is a plain date: show it without shifting time zones.
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** One missed class, with the "request a make-up private" step inline. */
export function MissedClassCard({ item, showDancer, onChange }: { item: MissedClass; showDancer: boolean; onChange: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(item.availability ?? '')
  const [who, setWho] = useState<Instructor>(item.instructor ?? 'either')
  const [share, setShare] = useState(item.share_with ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const s = STATUS[item.private_status]

  async function submit() {
    setBusy(true); setError(null)
    try { await requestMakeupPrivate(item.id, text, who, share); setOpen(false); onChange() }
    catch (e) { setError(e instanceof Error ? e.message : 'That didn’t save.') }
    finally { setBusy(false) }
  }

  return (
    <div className="card">
      <span className={`pill ${s.cls}`} style={{ float: 'right' }}>{s.label}</span>
      <h3 style={{ marginBottom: 2 }}>Missed {fmtDate(item.class_date)}</h3>
      {showDancer && item.dancers && <p className="muted" style={{ margin: 0 }}>{item.dancers.full_name}</p>}
      {item.reason && <p className="muted" style={{ margin: '4px 0 0' }}>{item.reason}</p>}
      {item.private_status === 'scheduled' && item.private_at && (
        <p style={{ marginBottom: 0 }}><strong>Private:</strong> {new Date(item.private_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
      )}
      {item.private_status === 'requested' && item.availability && (
        <p className="muted" style={{ marginBottom: 0 }}>You asked for {INSTRUCTOR_LABEL[item.instructor ?? 'either']}{item.share_with ? `, shared with ${item.share_with}` : ''}: {item.availability}</p>
      )}
      {(item.private_status === 'needs_private' || item.private_status === 'requested') && !open && (
        <button className={`btn ${item.private_status === 'needs_private' ? '' : 'ghost'}`} style={{ marginTop: 10 }} onClick={() => setOpen(true)}>
          {item.private_status === 'needs_private' ? 'Set up my private' : 'Change times'}
        </button>
      )}
      {open && (
        <div style={{ marginTop: 10 }}>
          <label htmlFor={`who-${item.id}`} style={{ marginTop: 0 }}>Private with</label>
          <select id={`who-${item.id}`} value={who} onChange={(e) => setWho(e.target.value as Instructor)}>
            <option value="either">Danny or Mayra</option>
            <option value="danny">Danny</option>
            <option value="mayra">Mayra</option>
          </select>
          <label htmlFor={`av-${item.id}`}>When can you do a make-up private?</label>
          <input id={`av-${item.id}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Tue or Thu after 6pm, Sat morning" maxLength={500} />
          <label htmlFor={`sh-${item.id}`}>Share it with a teammate who missed too? (optional)</label>
          <input id={`sh-${item.id}`} value={share} onChange={(e) => setShare(e.target.value)} placeholder="Teammate’s name" maxLength={120} />
          <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Privates are $75, or $350 for a package of 5.</p>
          {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="btn" disabled={busy || !text.trim()} onClick={submit}>{busy ? 'Sending…' : 'Send request'}</button>
            <button className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
