import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  approveCheckin, AWARD_DEFAULT, excuseClass, AWARD_LABEL, awardPoints, dayRoster, leaderboard, localDay, setAttendance, setClassCancelled,
  STATUS_LABEL, type AttendanceStatus, type AwardCategory, type RosterRow
} from '../../lib/points'
import { fmtTime, parseDay } from '../../lib/news'
import { useLoad } from '../../lib/useLoad'
import { LoadState } from '../../components/State'

function shift(day: string, n: number) { const d = parseDay(day); d.setDate(d.getDate() + n); return localDay(d) }

function AwardForm({ onDone }: { onDone: () => void }) {
  const board = useLoad(() => leaderboard(null))
  const [dancer, setDancer] = useState('')
  const [cat, setCat] = useState<AwardCategory>('homework_early')
  const [pts, setPts] = useState(AWARD_DEFAULT.homework_early)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(null)
    try {
      await awardPoints({ dancerId: dancer, points: pts, category: cat, note, on: localDay() })
      const who = board.data?.find((b) => b.dancer_id === dancer)?.full_name
      setMsg(`${pts > 0 ? '+' : ''}${pts} for ${who}.`); setNote(''); onDone()
    } catch (err) { setMsg(err instanceof Error ? err.message : 'That didn’t work.') }
  }

  return (
    <form className="card" onSubmit={save}>
      <h3>Give points</h3>
      <p className="muted" style={{ marginTop: 0 }}>Homework turned in early, a quiz, or a bonus for going above and beyond.</p>
      <label htmlFor="aw-d">Dancer</label>
      <select id="aw-d" required value={dancer} onChange={(e) => setDancer(e.target.value)}>
        <option value="">Choose a dancer…</option>
        {(board.data ?? []).slice().sort((a, b) => a.full_name.localeCompare(b.full_name)).map((b) => <option key={b.dancer_id} value={b.dancer_id}>{b.full_name}</option>)}
      </select>
      <div className="two">
        <div>
          <label htmlFor="aw-c">For</label>
          <select id="aw-c" value={cat} onChange={(e) => { const c = e.target.value as AwardCategory; setCat(c); setPts(AWARD_DEFAULT[c]) }}>
            {(Object.keys(AWARD_LABEL) as AwardCategory[]).map((c) => <option key={c} value={c}>{AWARD_LABEL[c]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="aw-p">Points</label>
          <input id="aw-p" type="number" min={-100} max={100} required value={pts} onChange={(e) => setPts(Number(e.target.value))} />
        </div>
      </div>
      <label htmlFor="aw-n">Note (optional, the dancer sees it)</label>
      <input id="aw-n" maxLength={200} placeholder="Week 3 shines video, 2 days early" value={note} onChange={(e) => setNote(e.target.value)} />
      <p />
      <button className="btn block" disabled={!dancer || !pts}>Give points</button>
      {msg && <p style={{ marginBottom: 0 }} role="status">{msg}</p>}
    </form>
  )
}

export function Attendance() {
  const [day, setDay] = useState(localDay())
  const roster = useLoad(() => dayRoster(day), [day])
  const [err, setErr] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setErr(null)
    try { await fn(); await roster.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  const rows = roster.data ?? []
  const sessions = [...new Map(rows.map((r) => [r.session_id, r])).values()]
  const isToday = day === localDay()
  const pending = rows.filter((r) => r.review === 'needs_review').length

  return (
    <>
      <p className="eyebrow">Studio</p>
      <h1 className="title">Attendance</h1>
      <Link to="/app/checkin-screen" className="btn block" style={{ marginBottom: 8 }}>Open check-in screen</Link>

      <div className="card">
        <div className="cal-head" style={{ marginBottom: 0 }}>
          <button className="link" onClick={() => setDay(shift(day, -1))}>‹ Prev</button>
          <h3 style={{ margin: 0 }}>{isToday ? 'Today' : parseDay(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</h3>
          <button className="link" onClick={() => setDay(shift(day, 1))}>Next ›</button>
        </div>
        {pending > 0 && <p style={{ margin: '8px 0 0', fontSize: 13 }}><strong>{pending} check-in{pending === 1 ? '' : 's'} to confirm.</strong> These came from far away or with location off, so they earn no points until you approve.</p>}
      </div>
      {err && <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{err}</div>}

      <LoadState loading={roster.loading} error={roster.error} empty={!!roster.data && sessions.length === 0} emptyText="No classes on the weekly schedule this day. Add classes and practices in Schedule." />
      {sessions.map((s) => (
        <SessionCard key={s.session_id} s={s} day={day} people={rows.filter((r) => r.session_id === s.session_id && r.dancer_id)} run={run} />
      ))}

      <AwardForm onDone={() => {}} />
      <p className="muted" style={{ fontSize: 12 }}>
        Team practice: a team member with no check-in counts as absent once class ends. Mark them excused if they told you ahead of time.
        Open classes only count people who checked in.
      </p>
    </>
  )
}

function SessionCard({ s, day, people, run }: { s: RosterRow; day: string; people: RosterRow[]; run: (fn: () => Promise<void>) => Promise<void> }) {
  const counts = people.reduce<Record<string, number>>((acc, p) => { const k = p.status ?? 'none'; acc[k] = (acc[k] ?? 0) + 1; return acc }, {})
  return (
    <div className="card" style={s.cancelled ? { opacity: 0.7 } : undefined}>
      <p className="eyebrow" style={{ margin: '0 0 4px' }}>{fmtTime(s.start_time)}{s.team_name ? ` · ${s.team_name}` : ' · Open class'}</p>
      <h3>{s.title}</h3>
      {s.cancelled ? (
        <p className="muted">Cancelled this day. Nobody is marked absent. <button className="link" onClick={() => run(() => setClassCancelled(s.session_id, day, false))}>Undo</button></p>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
            {counts.on_time ?? 0} on time · {counts.late ?? 0} late · {counts.excused ?? 0} excused · {(counts.absent ?? 0) + (s.team_name ? counts.none ?? 0 : 0)} {s.team_name ? 'not here' : 'absent'}
          </p>
          {people.length === 0 && <p className="muted">Nobody has checked in.</p>}
          {people.map((p) => (
            <div key={p.dancer_id} className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              <span style={{ flex: '1 1 140px' }}>
                {p.full_name}
                {p.checked_in_at && <span className="muted" style={{ fontSize: 12 }}> · {new Date(p.checked_in_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>}
                {p.review === 'needs_review' && <><br /><span className="pill pending">Check: {p.review_reason}</span></>}
              </span>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {p.review === 'needs_review' && p.attendance_id && (
                  <button className="link" onClick={() => run(() => approveCheckin(p.attendance_id!))}>Approve</button>
                )}
                <select aria-label={`Attendance for ${p.full_name}`} value={p.status ?? ''} style={{ minHeight: 38, width: 120, flex: 'none' }}
                  onChange={(e) => run(() => setAttendance(p.dancer_id!, s.session_id, day, (e.target.value || null) as AttendanceStatus | null))}>
                  <option value="">{s.team_name ? 'Not here' : '—'}</option>
                  {(Object.keys(STATUS_LABEL) as AttendanceStatus[]).map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
                </select>
              </span>
            </div>
          ))}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
            {s.team_name && (counts.none ?? 0) > 0 && (
              <button className="link" style={{ paddingLeft: 0 }} onClick={() => run(async () => { await excuseClass(s.session_id, day) })}>
                Excuse everyone not here ({counts.none})
              </button>
            )}
            <button className="link" style={{ paddingLeft: 0 }} onClick={() => run(() => setClassCancelled(s.session_id, day, true))}>No class this day (holiday or cancelled)</button>
          </div>
        </>
      )}
    </div>
  )
}
