import { createContext, useContext, useMemo, useState, type FormEvent } from 'react'
import { listApprovedDancers, listTeams, myTeamIds, type DancerLite } from '../lib/api'
import { Flyer } from './News'
import { RichText } from '../components/RichText'
import {
  dayKey, deleteEvent, deleteWeekly, eventOnDay, fmtEventDates, fmtTime, fmtTimeRange, KIND_LABEL, listEvents, listWeekly,
  calendarFeedUrls, countdownLabel, daysUntil, googleEventUrl, listEventAudience, myCalendarToken, saveEvent, saveWeekly, sessionsOnDay, WEEKDAYS, type AudienceRow,
  type CalEvent, type EventInput, type EventKind, type WeeklySession
} from '../lib/news'
import { useLoad } from '../lib/useLoad'
import { useSession } from '../lib/session'
import { LoadState } from '../components/State'
import { isConfigured } from '../lib/supabase'
import { listAttendanceMarks, localDay, type AttendanceMark } from '../lib/points'

// Check-ins shown on the calendar: key `${sessionId}|${YYYY-MM-DD}`.
const MarksCtx = createContext<{ marks: Map<string, AttendanceMark[]>; staff: boolean }>({ marks: new Map(), staff: false })
// The viewer's own teams, highlighted on the calendar. null = don't highlight (Danny sees everything plain).
const MineCtx = createContext<Set<string> | null>(null)
function useIsOther() {
  const mine = useContext(MineCtx)
  return (s: WeeklySession) => !!mine && !!s.team_id && !mine.has(s.team_id)
}

function MarkPill({ s, date }: { s: WeeklySession; date: Date }) {
  const { marks, staff } = useContext(MarksCtx)
  const m = marks.get(`${s.id}|${dayKey(date)}`) ?? []
  const here = m.filter((x) => x.status === 'on_time' || x.status === 'late')
  if (m.length === 0) return null
  if (staff) return <span className="pill ok" style={{ marginLeft: 6 }}>{here.length} checked in</span>
  const late = m.some((x) => x.status === 'late')
  const label = here.length ? (late ? 'Checked in late' : '✓ Checked in') : m[0].status === 'excused' ? 'Excused' : 'Absent'
  return <span className={`pill ${here.length && !late ? 'ok' : 'pending'}`} style={{ marginLeft: 6 }}>{label}</span>
}

type View = 'week' | 'month' | 'events'

function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x }
function today() { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) }

// ---------- Shared item rows ----------
function SessionRow({ s, date }: { s: WeeklySession; date: Date }) {
  const mine = useContext(MineCtx)
  const other = useIsOther()(s)
  const own = !!mine && !!s.team_id && mine.has(s.team_id)
  return (
    <div className={`cal-item session${other ? ' other' : ''}${own ? ' mine' : ''}`}>
      <span className="cal-time">{fmtTimeRange(s.start_time, s.end_time)}</span>
      <span><strong>{s.title}</strong>{s.tentative && <span className="pill pending" style={{ marginLeft: 6 }}>Tentative</span>}{s.teams?.name && s.teams.name !== s.title ? ` · ${s.teams.name}` : ''}{s.location ? <span className="muted"> · {s.location}</span> : null}{own && <span className="pill captain" style={{ marginLeft: 6 }}>Your team</span>}<MarkPill s={s} date={date} /></span>
    </div>
  )
}

function EventRow({ e }: { e: CalEvent }) {
  return (
    <div className="cal-item event">
      <span className="cal-time">{e.start_time ? fmtTime(e.start_time) : KIND_LABEL[e.kind]}</span>
      <span>
        <strong>{e.title}</strong>
        {e.status === 'considering' && <span className="pill pending" style={{ marginLeft: 6 }}>Considering</span>}
        {e.location ? <span className="muted"> · {e.location}</span> : null}
      </span>
    </div>
  )
}

function DayList({ date, sessions, events }: { date: Date; sessions: WeeklySession[]; events: CalEvent[] }) {
  const key = dayKey(date)
  const s = sessionsOnDay(sessions, date)
  const ev = events.filter((e) => eventOnDay(e, key))
  return (
    <>
      {ev.map((e) => <EventRow key={e.id} e={e} />)}
      {s.map((x) => <SessionRow key={x.id} s={x} date={date} />)}
    </>
  )
}

function hasItems(date: Date, sessions: WeeklySession[], events: CalEvent[]) {
  const key = dayKey(date)
  return sessionsOnDay(sessions, date).length > 0 || events.some((e) => eventOnDay(e, key))
}

// ---------- Week ----------
function WeekView({ sessions, events }: { sessions: WeeklySession[]; events: CalEvent[] }) {
  const start = today()
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d, i) => ({ d, i })).filter(({ d }) => hasItems(d, sessions, events))
  if (days.length === 0) return <p className="muted" style={{ margin: '14px 2px' }}>No classes or events in the next 7 days.</p>
  return (
    <>
      {days.map(({ d, i }) => (
        <div className="card day" key={dayKey(d)}>
          <p className="eyebrow" style={{ margin: '0 0 6px' }}>
            {i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : WEEKDAYS[d.getDay()]} · {d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </p>
          <DayList date={d} sessions={sessions} events={events} />
        </div>
      ))}
    </>
  )
}

// ---------- Month ----------
function MonthView({ sessions, events }: { sessions: WeeklySession[]; events: CalEvent[] }) {
  const isOther = useIsOther()
  const mineSet = useContext(MineCtx)
  const t = today()
  const [month, setMonth] = useState(new Date(t.getFullYear(), t.getMonth(), 1))
  const [picked, setPicked] = useState<Date>(t)
  const first = month.getDay()
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: (Date | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: daysIn }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))
  ]
  while (cells.length % 7) cells.push(null)

  function go(n: number) {
    const m = new Date(month.getFullYear(), month.getMonth() + n, 1)
    setMonth(m)
    setPicked(m.getMonth() === t.getMonth() && m.getFullYear() === t.getFullYear() ? t : m)
  }

  const monthEvents = events.filter((e) => {
    if (!e.starts_on) return false
    const lo = dayKey(month), hi = dayKey(new Date(month.getFullYear(), month.getMonth(), daysIn))
    return e.starts_on <= hi && (e.ends_on ?? e.starts_on) >= lo
  })

  return (
    <>
      <div className="card">
        <div className="cal-head">
          <button className="link" onClick={() => go(-1)} aria-label="Previous month">‹ Prev</button>
          <h3 style={{ margin: 0 }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
          <button className="link" onClick={() => go(1)} aria-label="Next month">Next ›</button>
        </div>
        <div className="cal-grid" role="grid" aria-label="Month calendar">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => <div key={i} className="cal-dow" aria-hidden="true">{w}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={i} />
            const key = dayKey(d)
            const hasEvent = monthEvents.some((e) => eventOnDay(e, key))
            const daySessions = sessionsOnDay(sessions, d)
            const hasSession = daySessions.length > 0
            const hasOwn = daySessions.some((x) => !isOther(x))
            const hasOther = daySessions.some((x) => isOther(x))
            const isToday = key === dayKey(t)
            const isPicked = key === dayKey(picked)
            return (
              <button key={i} role="gridcell" aria-selected={isPicked}
                className={`cal-day${isToday ? ' today' : ''}${isPicked ? ' picked' : ''}${hasEvent ? ' has-event' : ''}`}
                onClick={() => setPicked(d)}
                aria-label={`${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${hasEvent ? ', has an event' : ''}${hasSession ? ', has class or practice' : ''}`}>
                <span>{d.getDate()}</span>
                <span className="dots" aria-hidden="true">
                  {hasEvent && <i className="dot ev" />}
                  {hasOwn && <i className="dot ss" />}
                  {hasOther && <i className="dot ot" />}
                </span>
              </button>
            )
          })}
        </div>
        <p className="muted cal-legend"><i className="dot ev" /> Event <i className="dot ss" style={{ marginLeft: 12 }} /> {mineSet ? 'Your classes' : 'Class / practice'}{mineSet && <><i className="dot ot" style={{ marginLeft: 12 }} /> Other teams</>}</p>
      </div>
      {hasItems(picked, sessions, events) && (
        <div className="card day">
          <p className="eyebrow" style={{ margin: '0 0 6px' }}>{picked.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <DayList date={picked} sessions={sessions} events={events} />
        </div>
      )}
      {monthEvents.length > 0 && (
        <div className="card">
          <p className="eyebrow" style={{ margin: '0 0 6px' }}>Events this month</p>
          {monthEvents.map((e) => <EventSummary key={e.id} e={e} />)}
        </div>
      )}
    </>
  )
}

// ---------- Events list ----------
function EventSummary({ e, owner, audience, onEdit, onDelete }: { e: CalEvent; owner?: boolean; audience?: AudienceRow[]; onEdit?: () => void; onDelete?: () => void }) {
  const who = (audience ?? []).map((a) => a.teams?.name ?? a.dancers?.full_name).filter(Boolean)
  return (
    <div className="ev-sum">
      <div className="ev-date">{fmtEventDates(e)}{e.start_time ? ` · ${fmtTime(e.start_time)}` : ''}</div>
      {e.countdown && daysUntil(e) !== null && <div className="countdown">{countdownLabel(daysUntil(e)!)}</div>}
      <div>
        <strong>{e.title}</strong>
        {e.status === 'considering' && <span className="pill pending" style={{ marginLeft: 6 }}>Considering</span>}
      </div>
      {owner && <div className="muted" style={{ fontSize: 12 }}>For: {who.length ? who.join(', ') : 'Everyone'}</div>}
      {e.location && <div className="muted">{e.location}</div>}
      {e.details && <RichText text={e.details} />}
      {e.link_url && <a href={e.link_url} target="_blank" rel="noreferrer" className="link" style={{ paddingLeft: 0 }}>Event website</a>}
      {e.starts_on && (
        <a href={googleEventUrl(e)!} target="_blank" rel="noreferrer" className="link" style={{ paddingLeft: e.link_url ? 6 : 0 }}>Add to Google Calendar</a>
      )}
      {e.flyer_path && <Flyer path={e.flyer_path} alt={e.title} />}
      {owner && (
        <div>
          <button className="link" style={{ paddingLeft: 0 }} onClick={onEdit}>Edit</button>
          <button className="link" onClick={onDelete}>Delete</button>
        </div>
      )}
    </div>
  )
}

function EventsView({ events, owner, audience, onEdit, onDelete }: { events: CalEvent[]; owner: boolean; audience: AudienceRow[]; onEdit: (e: CalEvent) => void; onDelete: (e: CalEvent) => void }) {
  const tk = dayKey(today())
  const upcoming = events.filter((e) => e.starts_on && (e.ends_on ?? e.starts_on) >= tk)
  const tba = events.filter((e) => !e.starts_on)
  const past = events.filter((e) => e.starts_on && (e.ends_on ?? e.starts_on) < tk).reverse()
  const block = (label: string, list: CalEvent[]) => list.length > 0 && (
    <div className="card">
      <p className="eyebrow" style={{ margin: '0 0 6px' }}>{label}</p>
      {list.map((e) => <EventSummary key={e.id} e={e} owner={owner} audience={audience.filter((a) => a.event_id === e.id)} onEdit={() => onEdit(e)} onDelete={() => onDelete(e)} />)}
    </div>
  )
  return (
    <>
      {block('Coming up', upcoming)}
      {block('Dates to be announced', tba)}
      {owner && block('Past', past)}
      {upcoming.length + tba.length === 0 && <div className="card muted">No upcoming events yet.</div>}
    </>
  )
}

// ---------- Subscribe in Google / Apple Calendar ----------
function CalendarSync() {
  const [urls, setUrls] = useState<ReturnType<typeof calendarFeedUrls> | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function load(reset = false) {
    setBusy(true); setMsg(null)
    try { setUrls(calendarFeedUrls(await myCalendarToken(reset))); if (reset) setMsg('New link made. The old one no longer works, so add the new one to your calendar again.') }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Couldn’t get your calendar link.') }
    finally { setBusy(false) }
  }

  async function copy() {
    if (!urls) return
    try { await navigator.clipboard.writeText(urls.https); setMsg('Link copied.') } catch { setMsg(urls.https) }
  }

  return (
    <div className="card">
      <h3>Add to your calendar</h3>
      <p className="muted" style={{ margin: '0 0 10px' }}>Your classes and events show up in Google or Apple Calendar and update on their own when the schedule changes. Times are studio time (Mountain).</p>
      {!urls ? (
        <button className="btn" disabled={busy} onClick={() => void load()}>{busy ? 'One sec…' : 'Set it up'}</button>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn" href={urls.google} target="_blank" rel="noreferrer">Google Calendar</a>
            <a className="btn ghost" href={urls.webcal}>Apple / iPhone</a>
          </div>
          <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>
            This link is private to you; don’t share it. Google can take a few hours to show changes.
          </p>
          <div>
            <button className="link" style={{ paddingLeft: 0 }} onClick={() => void copy()}>Copy link (Outlook, other apps)</button>
            <button className="link" disabled={busy} onClick={() => { if (window.confirm('Make a new link? The old one stops working.')) void load(true) }}>Reset link</button>
          </div>
        </>
      )}
      {msg && <p className="muted" role="status" style={{ fontSize: 13, margin: '8px 0 0', wordBreak: 'break-all' }}>{msg}</p>}
    </div>
  )
}

// ---------- Owner forms ----------
const blankEvent: EventInput = {
  title: '', kind: 'event', status: 'going', starts_on: null, ends_on: null, start_time: null,
  location: null, details: null, link_url: null, team_id: null, flyer_path: null, countdown: false
}

function EventForm({ initial, id, teams, dancers, audience, onDone }: {
  initial: EventInput; id?: string; teams: { id: string; name: string }[]; dancers: DancerLite[]; audience: AudienceRow[]; onDone: (saved: boolean) => void
}) {
  const [f, setF] = useState<EventInput>(initial)
  const [teamIds, setTeamIds] = useState<string[]>(audience.flatMap((a) => (a.team_id ? [a.team_id] : [])))
  const [dancerIds, setDancerIds] = useState<string[]>(audience.flatMap((a) => (a.dancer_id ? [a.dancer_id] : [])))
  const [everyone, setEveryone] = useState(audience.length === 0)
  const [flyer, setFlyer] = useState<File | null | undefined>(undefined)
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setF({ ...f, [k]: v })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    if (!everyone && teamIds.length + dancerIds.length === 0) { setBusy(false); setErr('Pick at least one team or dancer, or choose Everyone.'); return }
    try {
      await saveEvent(f, id, { flyer, teamIds: everyone ? [] : teamIds, dancerIds: everyone ? [] : dancerIds })
      onDone(true)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Couldn’t save.') }
    finally { setBusy(false) }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>{id ? 'Edit event' : 'New event'}</h3>
      <label htmlFor="ev-title">Name</label>
      <input id="ev-title" required maxLength={140} placeholder="Las Vegas Salsa Congress" value={f.title} onChange={(e) => set('title', e.target.value)} />
      <div className="two">
        <div>
          <label htmlFor="ev-kind">Type</label>
          <select id="ev-kind" value={f.kind} onChange={(e) => set('kind', e.target.value as EventKind)}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ev-status">Are we going?</label>
          <select id="ev-status" value={f.status} onChange={(e) => set('status', e.target.value as EventInput['status'])}>
            <option value="going">Yes, going</option>
            <option value="considering">Considering</option>
          </select>
        </div>
      </div>
      <div className="two">
        <div>
          <label htmlFor="ev-start">Start date</label>
          <input id="ev-start" type="date" value={f.starts_on ?? ''} onChange={(e) => set('starts_on', e.target.value || null)} />
        </div>
        <div>
          <label htmlFor="ev-end">End date (multi-day)</label>
          <input id="ev-end" type="date" min={f.starts_on ?? undefined} disabled={!f.starts_on} value={f.ends_on ?? ''} onChange={(e) => set('ends_on', e.target.value || null)} />
        </div>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>Leave the date blank if it’s not set yet. It shows as “Date TBA”.</p>
      <label htmlFor="ev-time">Start time (optional)</label>
      <input id="ev-time" type="time" value={f.start_time?.slice(0, 5) ?? ''} onChange={(e) => set('start_time', e.target.value || null)} />
      <label htmlFor="ev-loc">Where (optional)</label>
      <input id="ev-loc" maxLength={200} placeholder="Albuquerque, NM" value={f.location ?? ''} onChange={(e) => set('location', e.target.value)} />
      <label htmlFor="ev-details">Details (optional)</label>
      <textarea id="ev-details" rows={6} maxLength={4000} value={f.details ?? ''} onChange={(e) => set('details', e.target.value)} />
      <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>Tip: start a line with “## ” for a section people can tap open, and “- ” for a bullet.</p>
      <label htmlFor="ev-link">Website link (optional)</label>
      <input id="ev-link" type="url" placeholder="https://" value={f.link_url ?? ''} onChange={(e) => set('link_url', e.target.value)} />
      <label className="check"><input type="checkbox" checked={f.countdown} onChange={(e) => set('countdown', e.target.checked)} /> Show a countdown (“42 days to go”) on Home</label>
      <label htmlFor="ev-flyer">Flyer image (optional)</label>
      {f.flyer_path && flyer === undefined ? (
        <div className="row" style={{ borderTop: 0 }}>
          <span className="muted">Flyer attached</span>
          <button type="button" className="link" onClick={() => setFlyer(null)}>Remove flyer</button>
        </div>
      ) : (
        <input id="ev-flyer" type="file" accept="image/*" onChange={(e) => setFlyer(e.target.files?.[0] ?? (f.flyer_path ? null : undefined))} />
      )}
      <label>Who sees it</label>
      <div className="seg" role="radiogroup" aria-label="Who sees it">
        <button type="button" role="radio" aria-selected={everyone} aria-checked={everyone} onClick={() => setEveryone(true)}>Everyone</button>
        <button type="button" role="radio" aria-selected={!everyone} aria-checked={!everyone} onClick={() => setEveryone(false)}>Pick teams / dancers</button>
      </div>
      {!everyone && (
        <div className="pick-list">
          {teams.length > 0 && <p className="eyebrow" style={{ margin: '8px 0 2px' }}>Teams</p>}
          {teams.map((t) => (
            <label key={t.id} className="check"><input type="checkbox" checked={teamIds.includes(t.id)} onChange={() => setTeamIds(toggle(teamIds, t.id))} /> {t.name}</label>
          ))}
          {dancers.length > 0 && <p className="eyebrow" style={{ margin: '12px 0 2px' }}>Dancers</p>}
          {dancers.map((d) => (
            <label key={d.id} className="check"><input type="checkbox" checked={dancerIds.includes(d.id)} onChange={() => setDancerIds(toggle(dancerIds, d.id))} /> {d.full_name}</label>
          ))}
          <p className="muted" style={{ fontSize: 12, margin: '8px 0 0' }}>Parents see what their dancer sees. You always see everything.</p>
        </div>
      )}
      {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  )
}

function WeeklyForm({ teams, onDone }: { teams: { id: string; name: string }[]; onDone: (saved: boolean) => void }) {
  const [title, setTitle] = useState('')
  const [weekday, setWeekday] = useState(1)
  const [start, setStart] = useState('19:00')
  const [end, setEnd] = useState('20:30')
  const [location, setLocation] = useState('')
  const [teamId, setTeamId] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      await saveWeekly({ title, weekday, start_time: start, end_time: end || null, location: location || null, team_id: teamId || null, active_from: null, active_until: null })
      onDone(true)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Couldn’t save.') }
    finally { setBusy(false) }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Add to weekly schedule</h3>
      <label htmlFor="wk-title">What</label>
      <input id="wk-title" required maxLength={140} placeholder="Team practice" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label htmlFor="wk-day">Every</label>
      <select id="wk-day" value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
        {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
      </select>
      <div className="two">
        <div><label htmlFor="wk-start">From</label><input id="wk-start" type="time" required value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label htmlFor="wk-end">To</label><input id="wk-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      <label htmlFor="wk-loc">Where (optional)</label>
      <input id="wk-loc" maxLength={200} placeholder="Studio" value={location} onChange={(e) => setLocation(e.target.value)} />
      <label htmlFor="wk-team">For</label>
      <select id="wk-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
        <option value="">Everyone</option>
        {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Add'}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
      </div>
    </form>
  )
}

function WeeklyManager({ sessions: all, onChange }: { sessions: WeeklySession[]; onChange: (fn: () => Promise<void>) => void }) {
  // Team practice times are managed on the Teams tab; only company-wide classes are listed here.
  const sessions = all.filter((s) => !s.team_id)
  if (sessions.length === 0) return <p className="muted" style={{ fontSize: 13 }}>Team practice times are set on each team in the Teams tab.</p>
  return (
    <div className="card">
      <p className="eyebrow" style={{ margin: '0 0 6px' }}>Classes for everyone</p>
      {sessions.map((s) => (
        <div key={s.id} className="row">
          <span><strong>{WEEKDAYS[s.weekday].slice(0, 3)}</strong> {fmtTimeRange(s.start_time, s.end_time)} · {s.title}{s.teams?.name ? ` (${s.teams.name})` : ''}</span>
          <button className="link" onClick={() => { if (window.confirm(`Remove “${s.title}” from the weekly schedule?`)) onChange(() => deleteWeekly(s.id)) }}>Remove</button>
        </div>
      ))}
    </div>
  )
}

// ---------- Page ----------
export function Schedule() {
  const { primaryRole } = useSession()
  const owner = primaryRole === 'owner'
  const events = useLoad(listEvents)
  const weekly = useLoad(listWeekly)
  const myTeams = useLoad(async () => (owner ? [] : myTeamIds()), [owner])
  const [justMine, setJustMine] = useState(false)
  const teams = useLoad(async () => (owner ? listTeams() : []), [owner])
  const dancers = useLoad(async () => (owner ? listApprovedDancers() : []), [owner])
  const audience = useLoad(async () => (owner ? listEventAudience() : []), [owner])
  const staff = owner || primaryRole === 'coach'
  const marks = useLoad(async () => {
    const from = new Date(); from.setDate(from.getDate() - 70)
    const m = new Map<string, AttendanceMark[]>()
    for (const a of await listAttendanceMarks(localDay(from), localDay())) {
      const k = `${a.session_id}|${a.class_date}`
      m.set(k, [...(m.get(k) ?? []), a])
    }
    return m
  }).data
  const [view, setView] = useState<View>('week')
  const [editing, setEditing] = useState<null | { kind: 'event'; ev?: CalEvent } | { kind: 'weekly' }>(null)
  const [err, setErr] = useState<string | null>(null)
  const teamOpts = useMemo(() => (teams.data ?? []).map((t) => ({ id: t.id, name: t.name })), [teams.data])

  async function change(fn: () => Promise<void>) {
    setErr(null)
    try { await fn(); await Promise.all([events.reload(), weekly.reload(), audience.reload()]) } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  function done(saved: boolean) {
    setEditing(null)
    if (saved) void Promise.all([events.reload(), weekly.reload(), audience.reload()])
  }

  const loading = events.loading || weekly.loading
  const error = events.error ?? weekly.error
  const ev = events.data ?? []
  // Members see every team's classes; theirs are highlighted, and they can narrow to just theirs.
  const mineSet = !owner && (myTeams.data?.length ?? 0) > 0 ? new Set(myTeams.data!) : null
  const allSessions = weekly.data ?? []
  const ss = justMine && mineSet ? allSessions.filter((x) => !x.team_id || mineSet.has(x.team_id)) : allSessions

  return (
    <>
      <p className="eyebrow">Calendar</p>
      <h1 className="title">Schedule</h1>
      <div className="seg" role="tablist" aria-label="Schedule view">
        {(['week', 'month', 'events'] as View[]).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>
            {v === 'week' ? 'This week' : v === 'month' ? 'Month' : 'Events'}
          </button>
        ))}
      </div>

      {mineSet && view !== 'events' && (
        <div className="seg seg-sm" role="radiogroup" aria-label="Which classes">
          <button role="radio" aria-checked={!justMine} aria-selected={!justMine} onClick={() => setJustMine(false)}>All teams</button>
          <button role="radio" aria-checked={justMine} aria-selected={justMine} onClick={() => setJustMine(true)}>Just my team{mineSet.size > 1 ? 's' : ''}</button>
        </div>
      )}

      {owner && !editing && (
        <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => setEditing({ kind: 'event' })}>Add event</button>
          <button className="btn ghost" style={{ flex: 1 }} onClick={() => setEditing({ kind: 'weekly' })}>Add weekly class</button>
        </div>
      )}
      {editing?.kind === 'event' && (
        <EventForm key={editing.ev?.id ?? 'new'} id={editing.ev?.id} teams={teamOpts} dancers={dancers.data ?? []}
          audience={editing.ev ? (audience.data ?? []).filter((a) => a.event_id === editing.ev!.id) : []} onDone={done}
          initial={editing.ev ? (({ id: _id, teams: _t, ...rest }) => rest)(editing.ev) : blankEvent} />
      )}
      {editing?.kind === 'weekly' && <WeeklyForm teams={teamOpts} onDone={done} />}
      {err && <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{err}</div>}

      <LoadState loading={loading} error={error} empty={false} emptyText="" />
      {!loading && !error && (
        <MineCtx.Provider value={mineSet}>
        <MarksCtx.Provider value={{ marks: marks ?? new Map(), staff }}>
          {view === 'week' && <WeekView sessions={ss} events={ev} />}
          {view === 'month' && <MonthView sessions={ss} events={ev} />}
          {view === 'events' && (
            <EventsView events={ev} owner={owner} audience={audience.data ?? []}
              onEdit={(e) => { setEditing({ kind: 'event', ev: e }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
              onDelete={(e) => { if (window.confirm(`Delete “${e.title}”? This can’t be undone.`)) void change(() => deleteEvent(e)) }} />
          )}
          {owner && view === 'week' && <WeeklyManager sessions={ss} onChange={(fn) => void change(fn)} />}
          {!owner && ss.length === 0 && view === 'week' && (
            <p className="muted" style={{ fontSize: 13 }}>Class and practice times will appear here once Danny adds them.</p>
          )}
          {view !== 'month' && isConfigured && <CalendarSync />}
        </MarksCtx.Provider>
        </MineCtx.Provider>
      )}
    </>
  )
}

// Used by Home: the next dated event that hasn't ended yet.
export function nextEvent(events: CalEvent[]) {
  const tk = dayKey(today())
  return events.find((e) => e.starts_on && (e.ends_on ?? e.starts_on) >= tk) ?? null
}
