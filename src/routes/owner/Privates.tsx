import { useState } from 'react'
import {
  INSTRUCTOR_LABEL, bookPrivate, completeMakeupPrivate, listApprovedDancers, listMissedClasses, listPrivates,
  scheduleMakeupPrivate, schedulePrivate, setPrivateStatus, type Instructor, type MissedClass, type PrivateLesson
} from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { LoadState } from '../../components/State'
import { fmtDate } from '../../components/MissedClassCard'
import { fmtWhen } from '../BookPrivate'

const MISSED_LABEL: Record<MissedClass['private_status'], string> = {
  needs_private: 'Hasn’t requested yet', requested: 'Wants a make-up', scheduled: 'Scheduled', done: 'Done'
}

export function OwnerPrivates() {
  const lessons = useLoad(() => listPrivates({ open: true }))
  const missed = useLoad(() => listMissedClasses({ open: true }))
  const [booking, setBooking] = useState(false)
  const requests = (lessons.data ?? []).filter((p) => p.status === 'requested')
  const upcoming = (lessons.data ?? []).filter((p) => p.status === 'scheduled')

  return (
    <>
      <p className="eyebrow">Owner</p>
      <h1 className="title">Privates</h1>
      {booking
        ? <BookForm onDone={(saved) => { setBooking(false); if (saved) void lessons.reload() }} />
        : <button className="btn block" style={{ margin: '6px 0 12px' }} onClick={() => setBooking(true)}>Book a private for a dancer</button>}

      <LoadState loading={lessons.loading} error={lessons.error} empty={false} emptyText="" />
      {requests.length > 0 && <p className="eyebrow" style={{ marginTop: 16 }}>Requests</p>}
      {requests.map((p) => <LessonRow key={p.id} p={p} onChange={lessons.reload} />)}

      <p className="eyebrow" style={{ marginTop: 16 }}>Make-ups for missed classes</p>
      <LoadState loading={missed.loading} error={missed.error} empty={!!missed.data && missed.data.length === 0} emptyText="Nothing open. Everyone’s caught up." />
      {missed.data?.slice().sort((a, b) => rank(a) - rank(b)).map((m) => <MissedRow key={m.id} item={m} onChange={missed.reload} />)}

      {upcoming.length > 0 && <p className="eyebrow" style={{ marginTop: 16 }}>Booked</p>}
      {upcoming.map((p) => <LessonRow key={p.id} p={p} onChange={lessons.reload} />)}
    </>
  )
}

function rank(m: MissedClass) { return { requested: 0, needs_private: 1, scheduled: 2, done: 3 }[m.private_status] }

function useAction(onChange: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null)
    try { await fn(); onChange() } catch (e) { setError(e instanceof Error ? e.message : 'That didn’t work.') } finally { setBusy(false) }
  }
  return { busy, error, run }
}

function BookForm({ onDone }: { onDone: (saved: boolean) => void }) {
  const dancers = useLoad(listApprovedDancers)
  const [dancerId, setDancerId] = useState('')
  const [at, setAt] = useState('')
  const [length, setLength] = useState(60)
  const [who, setWho] = useState<Instructor>('danny')
  const [focus, setFocus] = useState('')
  const { busy, error, run } = useAction(() => onDone(true))

  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); void run(() => bookPrivate(dancerId, new Date(at), length, who, focus)) }}>
      <h3>Book a private</h3>
      <label htmlFor="bk-dancer">Dancer</label>
      <select id="bk-dancer" required value={dancerId} onChange={(e) => setDancerId(e.target.value)}>
        <option value="" disabled>Choose a dancer</option>
        {(dancers.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
      </select>
      <label htmlFor="bk-at">When</label>
      <input id="bk-at" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} />
      <div className="two">
        <div>
          <label htmlFor="bk-len">Length</label>
          <select id="bk-len" value={length} onChange={(e) => setLength(Number(e.target.value))}>
            {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="bk-who">With</label>
          <select id="bk-who" value={who} onChange={(e) => setWho(e.target.value as Instructor)}>
            <option value="danny">Danny</option>
            <option value="mayra">Mayra</option>
          </select>
        </div>
      </div>
      <label htmlFor="bk-focus">Focus (optional)</label>
      <input id="bk-focus" maxLength={500} value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="What you’ll work on" />
      <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>It goes straight onto the dancer’s calendar.</p>
      {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn" disabled={busy || !dancerId || !at}>{busy ? 'Booking…' : 'Book it'}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  )
}

function LessonRow({ p, onChange }: { p: PrivateLesson; onChange: () => void }) {
  const [at, setAt] = useState('')
  const { busy, error, run } = useAction(onChange)
  return (
    <div className="card">
      <span className={`pill ${p.status === 'scheduled' ? 'ok' : 'pending'}`} style={{ float: 'right' }}>{p.status === 'scheduled' ? 'Booked' : 'Wants a private'}</span>
      <h3 style={{ marginBottom: 2 }}>{p.dancers?.full_name ?? 'Dancer'}</h3>
      <p className="muted" style={{ margin: 0 }}>With {INSTRUCTOR_LABEL[p.instructor]}{p.starts_at ? ` · ${fmtWhen(p.starts_at)} · ${p.duration_min} min` : ''}</p>
      {p.availability && p.status === 'requested' && <p style={{ margin: '6px 0 0' }}><strong>Available:</strong> {p.availability}</p>}
      {p.focus && <p style={{ margin: '6px 0 0' }}><strong>Focus:</strong> {p.focus}</p>}
      {p.share_with && <p style={{ margin: '6px 0 0' }}><strong>Share with:</strong> {p.share_with}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ flex: '1 1 180px' }} aria-label="Private date and time" />
        <button className="btn" disabled={busy || !at} onClick={() => run(() => schedulePrivate(p.id, new Date(at)))}>{p.status === 'scheduled' ? 'Move' : 'Approve & schedule'}</button>
      </div>
      <div>
        {p.status === 'scheduled' && <button className="link" style={{ paddingLeft: 0 }} disabled={busy} onClick={() => run(() => setPrivateStatus(p.id, 'done'))}>Mark done</button>}
        <button className="link" style={p.status === 'scheduled' ? undefined : { paddingLeft: 0 }} disabled={busy}
          onClick={() => { if (window.confirm('Cancel this private?')) void run(() => setPrivateStatus(p.id, 'cancelled')) }}>Cancel</button>
      </div>
      {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
    </div>
  )
}

function MissedRow({ item, onChange }: { item: MissedClass; onChange: () => void }) {
  const [at, setAt] = useState('')
  const { busy, error, run } = useAction(onChange)
  return (
    <div className="card">
      <span className={`pill ${item.private_status === 'scheduled' ? 'ok' : 'pending'}`} style={{ float: 'right' }}>{MISSED_LABEL[item.private_status]}</span>
      <h3 style={{ marginBottom: 2 }}>{item.dancers?.full_name ?? 'Dancer'}</h3>
      <p className="muted" style={{ margin: 0 }}>Missed {fmtDate(item.class_date)}{item.reason ? ` · ${item.reason}` : ''}</p>
      {item.share_with && <p style={{ margin: '6px 0 0' }}><strong>Share with:</strong> {item.share_with}</p>}
      {item.availability && <p style={{ margin: '6px 0 0' }}><strong>Wants {INSTRUCTOR_LABEL[item.instructor ?? 'either']}:</strong> {item.availability}</p>}
      {item.private_at && <p style={{ margin: '6px 0 0' }}><strong>Private:</strong> {fmtWhen(item.private_at)}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} style={{ flex: '1 1 180px' }} aria-label="Private date and time" />
        <button className="btn" disabled={busy || !at} onClick={() => run(() => scheduleMakeupPrivate(item.id, new Date(at)))}>{item.private_at ? 'Move' : 'Approve & schedule'}</button>
        {item.private_status === 'scheduled' && <button className="btn ghost" disabled={busy} onClick={() => run(() => completeMakeupPrivate(item.id))}>Mark done</button>}
      </div>
      {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
    </div>
  )
}
