import { useState, type FormEvent } from 'react'
import { addToTeam, createTeam, listApprovedDancers, listTeams, removeFromTeam, setCaptain, updateTeam, type TeamRow } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { useSession } from '../../lib/session'
import { LoadState } from '../../components/State'
import {
  addWeeks, dayKey, deleteWeekly, fmtTimeRange, isOneOff, listWeekly, parseDay, saveWeekly, setDateSkipped, setWeeklyTeam, shortDay,
  updateWeekly, WEEKDAYS, type WeeklySession
} from '../../lib/news'

type Slot = { weekday: number; start: string; end: string }
const newSlot = (): Slot => ({ weekday: 2, start: '18:00', end: '19:00' })

function SlotFields({ slot, onChange, idPrefix }: { slot: Slot; onChange: (s: Slot) => void; idPrefix: string }) {
  return (
    <div className="slot">
      <select aria-label="Day" id={`${idPrefix}-day`} value={slot.weekday} onChange={(e) => onChange({ ...slot, weekday: Number(e.target.value) })}>
        {WEEKDAYS.map((d, i) => <option key={d} value={i}>Every {d}</option>)}
      </select>
      <input aria-label="From" type="time" required value={slot.start} onChange={(e) => onChange({ ...slot, start: e.target.value })} />
      <input aria-label="To" type="time" value={slot.end} onChange={(e) => onChange({ ...slot, end: e.target.value })} />
    </div>
  )
}

function addSlot(teamId: string, teamName: string, slot: Slot, location: string | null) {
  if (slot.end && slot.end <= slot.start) throw new Error('The end time has to be after the start time.')
  return saveWeekly({
    title: teamName, weekday: slot.weekday, start_time: slot.start, end_time: slot.end || null,
    location: location?.trim() || null, team_id: teamId, active_from: null, active_until: null
  })
}

function todayKey() { return dayKey(new Date()) }

/** Next date on or after `from` that falls on `weekday`. */
function nextOn(weekday: number, from = todayKey()) {
  const d = parseDay(from)
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1)
  return dayKey(d)
}

function weeksBetween(a: string, b: string) { return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / (7 * 86400000)) + 1 }

type NewTime = { kind: 'weekly' | 'once'; weekday: number; date: string; start: string; end: string; from: string; weeks: string; tentative: boolean }
const blankTime = (): NewTime => ({ kind: 'weekly', weekday: 2, date: '', start: '18:00', end: '19:00', from: '', weeks: '', tentative: false })

function SlotRow({ s, team, run }: { s: WeeklySession; team: TeamRow; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [skip, setSkip] = useState('')
  const [skipping, setSkipping] = useState(false)
  const once = isOneOff(s)
  const today = todayKey()
  const skipped = (s.class_cancellations ?? []).map((c) => c.class_date).filter((d) => d >= today).sort()
  const when = once
    ? `${shortDay(s.active_from!)} only`
    : `Every ${WEEKDAYS[s.weekday]}`
  const season = !once && (s.active_from || s.active_until)
    ? `${s.active_from ? shortDay(s.active_from) : 'Now'} – ${s.active_until ? shortDay(s.active_until) : 'ongoing'}${s.active_from && s.active_until ? ` · ${weeksBetween(s.active_from, s.active_until)} weeks` : ''}`
    : null
  return (
    <div className="slot-row">
      <div>
        <strong>{when}</strong> · {fmtTimeRange(s.start_time, s.end_time)}
        {s.tentative && <span className="pill pending" style={{ marginLeft: 6 }}>Tentative</span>}
        {s.location && <span className="muted"> · {s.location}</span>}
      </div>
      {season && <div className="muted" style={{ fontSize: 13 }}>{season}</div>}
      {skipped.length > 0 && (
        <div className="muted" style={{ fontSize: 13 }}>
          No class: {skipped.map((d, i) => (
            <span key={d}>{i > 0 && ', '}{shortDay(d)} <button className="link" style={{ padding: '0 2px' }} aria-label={`Put ${shortDay(d)} back`} onClick={() => void run(() => setDateSkipped(s.id, d, false))}>undo</button></span>
          ))}
        </div>
      )}
      <div className="slot-actions">
        {!once && s.active_until && (
          <button className="link" onClick={() => void run(() => updateWeekly(s.id, { active_until: addWeeks(s.active_until!, 4) }))}>+4 weeks</button>
        )}
        <button className="link" onClick={() => void run(() => updateWeekly(s.id, { tentative: !s.tentative }))}>{s.tentative ? 'Confirm it' : 'Mark tentative'}</button>
        {!once && <button className="link" onClick={() => setSkipping(!skipping)}>Skip a date</button>}
        <button className="link" onClick={() => { if (window.confirm(`Remove ${when.toLowerCase()} ${fmtTimeRange(s.start_time, s.end_time)} from ${team.name}?`)) void run(() => deleteWeekly(s.id)) }}>Remove</button>
      </div>
      {skipping && (
        <form className="skip-form" onSubmit={(e) => { e.preventDefault(); if (skip) void run(async () => { await setDateSkipped(s.id, skip, true); setSkip(''); setSkipping(false) }) }}>
          <select aria-label="Date to skip" value={skip} onChange={(e) => setSkip(e.target.value)}>
            <option value="">Pick a date…</option>
            {Array.from({ length: 12 }, (_, k) => addWeeks(nextOn(s.weekday, s.active_from && s.active_from > today ? s.active_from : today), k))
              .filter((d) => (!s.active_until || d <= s.active_until) && !skipped.includes(d))
              .map((d) => <option key={d} value={d}>{shortDay(d)}</option>)}
          </select>
          <button className="btn ghost" disabled={!skip}>Skip</button>
        </form>
      )}
    </div>
  )
}

/** The team's practice times. Everyone on the team sees these on their Schedule. */
function TeamTimes({ team, slots, unassigned, run }: {
  team: TeamRow; slots: WeeklySession[]; unassigned: WeeklySession[]; run: (fn: () => Promise<void>) => Promise<void>
}) {
  const [adding, setAdding] = useState<NewTime | null>(null)
  const [where, setWhere] = useState(slots.find((x) => x.location)?.location ?? '')
  const [attach, setAttach] = useState('')
  const today = todayKey()
  const current = slots.filter((x) => !x.active_until || x.active_until >= today)
    .sort((a, b) => Number(isOneOff(a)) - Number(isOneOff(b)) || (a.active_from ?? '').localeCompare(b.active_from ?? '') || a.weekday - b.weekday)
  const past = slots.length - current.length

  function save(n: NewTime) {
    return run(async () => {
      if (n.end && n.end <= n.start) throw new Error('The end time has to be after the start time.')
      let weekday = n.weekday, from: string | null = null, until: string | null = null
      if (n.kind === 'once') {
        if (!n.date) throw new Error('Pick the date.')
        weekday = parseDay(n.date).getDay(); from = until = n.date
      } else {
        const weeks = n.weeks ? Number(n.weeks) : 0
        if (n.from && parseDay(n.from).getDay() !== weekday) throw new Error(`The first date has to be a ${WEEKDAYS[weekday]}.`)
        from = n.from || (weeks ? nextOn(weekday) : null)
        until = weeks && from ? addWeeks(from, weeks - 1) : null
      }
      await saveWeekly({
        title: team.name, weekday, start_time: n.start, end_time: n.end || null, location: where.trim() || null,
        team_id: team.id, active_from: from, active_until: until, tentative: n.tentative
      })
      setAdding(null)
    })
  }

  return (
    <div style={{ marginTop: 12 }}>
      <p className="eyebrow" style={{ margin: '0 0 4px' }}>Practice times</p>
      {current.length === 0 && !adding && <p className="muted" style={{ margin: '4px 0', fontSize: 13 }}>No set times yet. Add one and it shows on every team member’s schedule.</p>}
      {current.map((s) => <SlotRow key={s.id} s={s} team={team} run={run} />)}
      {past > 0 && <p className="muted" style={{ fontSize: 12, margin: '4px 0' }}>{past} past date{past === 1 ? '' : 's'} hidden.</p>}
      {adding ? (
        <form className="add-time" onSubmit={(e) => { e.preventDefault(); void save(adding) }}>
          <div className="seg" role="radiogroup" aria-label="Repeats">
            <button type="button" role="radio" aria-checked={adding.kind === 'weekly'} aria-selected={adding.kind === 'weekly'} onClick={() => setAdding({ ...adding, kind: 'weekly' })}>Every week</button>
            <button type="button" role="radio" aria-checked={adding.kind === 'once'} aria-selected={adding.kind === 'once'} onClick={() => setAdding({ ...adding, kind: 'once' })}>One date</button>
          </div>
          {adding.kind === 'weekly' ? (
            <SlotFields slot={adding} onChange={(x) => setAdding({ ...adding, ...x })} idPrefix={`slot-${team.id}`} />
          ) : (
            <div className="slot">
              <input aria-label="Date" type="date" required min={today} value={adding.date} onChange={(e) => setAdding({ ...adding, date: e.target.value })} style={{ gridColumn: '1 / -1' }} />
              <input aria-label="From" type="time" required value={adding.start} onChange={(e) => setAdding({ ...adding, start: e.target.value })} />
              <input aria-label="To" type="time" value={adding.end} onChange={(e) => setAdding({ ...adding, end: e.target.value })} />
            </div>
          )}
          {adding.kind === 'weekly' && (
            <div className="two">
              <div>
                <label htmlFor={`from-${team.id}`}>First date (optional)</label>
                <input id={`from-${team.id}`} type="date" value={adding.from} onChange={(e) => setAdding({ ...adding, from: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`weeks-${team.id}`}>How many weeks</label>
                <select id={`weeks-${team.id}`} value={adding.weeks} onChange={(e) => setAdding({ ...adding, weeks: e.target.value })}>
                  <option value="">Ongoing</option>
                  {[4, 5, 6, 8, 12].map((n) => <option key={n} value={n}>{n} weeks</option>)}
                </select>
              </div>
            </div>
          )}
          <input aria-label="Where (optional)" placeholder="Where (optional)" value={where} onChange={(e) => setWhere(e.target.value)} style={{ marginTop: 6 }} />
          <label className="check"><input type="checkbox" checked={adding.tentative} onChange={(e) => setAdding({ ...adding, tentative: e.target.checked })} /> Tentative (shows as “Tentative”, nobody marked absent)</label>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button className="btn">Save</button>
            <button type="button" className="btn ghost" onClick={() => setAdding(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="link" style={{ paddingLeft: 0 }} onClick={() => setAdding(blankTime())}>+ Add a practice time</button>
      )}
      {unassigned.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <select aria-label={`Move an existing class onto ${team.name}`} value={attach} onChange={(e) => setAttach(e.target.value)}>
            <option value="">Move an existing class onto this team…</option>
            {unassigned.map((s) => <option key={s.id} value={s.id}>{WEEKDAYS[s.weekday].slice(0, 3)} {fmtTimeRange(s.start_time, s.end_time)} · {s.title}</option>)}
          </select>
          <button className="btn ghost" disabled={!attach} onClick={() => void run(async () => { await setWeeklyTeam(attach, team.id); setAttach('') })}>Move</button>
        </div>
      )}
    </div>
  )
}

export function OwnerTeams() {
  const { session } = useSession()
  const teams = useLoad(listTeams)
  const dancers = useLoad(listApprovedDancers)
  const weekly = useLoad(listWeekly)
  const [name, setName] = useState('')
  const [style, setStyle] = useState('')
  const [slots, setSlots] = useState<Slot[]>([])
  const [where, setWhere] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})

  async function run(fn: () => Promise<void>) {
    setErr(null)
    try { await fn(); await Promise.all([teams.reload(), weekly.reload()]) } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  function create(e: FormEvent) {
    e.preventDefault()
    void run(async () => {
      for (const sl of slots) if (sl.end && sl.end <= sl.start) throw new Error('Each end time has to be after its start time.')
      const id = await createTeam(name, style)
      for (const sl of slots) await addSlot(id, name.trim(), sl, where)
      setName(''); setStyle(''); setSlots([]); setWhere('')
    })
  }

  const onTeam = (t: TeamRow) => new Set(t.team_memberships.map((m) => m.dancers?.id))

  return (
    <>
      <p className="eyebrow">Company</p>
      <h1 className="title">Teams</h1>
      {err && <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{err}</div>}
      <form className="card" onSubmit={create}>
        <h3>New team</h3>
        <label htmlFor="tn">Team name</label>
        <input id="tn" required placeholder="Ocotillo Salsa Team" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="ts">Style (optional)</label>
        <input id="ts" placeholder="Salsa On2" value={style} onChange={(e) => setStyle(e.target.value)} />
        <label>Weekly class times</label>
        <p className="muted" style={{ margin: '0 0 6px', fontSize: 13 }}>Set it once. Everyone you add to the team sees these on their schedule every week.</p>
        {slots.map((sl, i) => (
          <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <SlotFields slot={sl} idPrefix={`new-${i}`} onChange={(n) => setSlots(slots.map((x, j) => (j === i ? n : x)))} />
            <button type="button" className="link" aria-label="Remove this time" onClick={() => setSlots(slots.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <button type="button" className="link" style={{ paddingLeft: 0 }} onClick={() => setSlots([...slots, newSlot()])}>+ Add a weekly time</button>
        {slots.length > 0 && (
          <>
            <label htmlFor="tw">Where (optional)</label>
            <input id="tw" placeholder="Ocotillo Dance Company" value={where} onChange={(e) => setWhere(e.target.value)} />
          </>
        )}
        <p />
        <button className="btn">Create team</button>
      </form>

      <LoadState loading={teams.loading} error={teams.error} empty={!!teams.data && teams.data.length === 0} emptyText="No teams yet. Create your first one above." />
      {teams.data?.map((t) => {
        const members = t.team_memberships.filter((m) => m.dancers).map((m) => ({ ...m.dancers!, captain: m.is_captain }))
        const available = (dancers.data ?? []).filter((d) => !onTeam(t).has(d.id))
        const teamSlots = (weekly.data ?? []).filter((w) => w.team_id === t.id)
        const unassigned = (weekly.data ?? []).filter((w) => !w.team_id)
        return (
          <div className="card" key={t.id}>
            <h3>{t.name}{t.coming_soon && <span className="pill pending" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Coming soon</span>}</h3>
            {t.style && <p className="muted" style={{ marginTop: 0 }}>{t.style}</p>}
            {t.coming_soon && (
              <>
                {t.teaser && <p style={{ margin: '0 0 6px' }}>{t.teaser}</p>}
                <p className="muted" style={{ fontSize: 13, margin: 0 }}>Members see this as a teaser card on their Teams page.</p>
              </>
            )}
            <button className="link" style={{ paddingLeft: 0 }} onClick={() => run(() => updateTeam(t.id, { coming_soon: !t.coming_soon }))}>
              {t.coming_soon ? 'Launch this team (remove “coming soon”)' : 'Show as “coming soon”'}
            </button>
            <p className="eyebrow" style={{ marginTop: 10 }}>{members.length} dancer{members.length === 1 ? '' : 's'}</p>
            {members.map((m) => (
              <div key={m.id} className="row">
                <span>{m.full_name} {m.captain && <span className="pill captain">★ Captain</span>}</span>
                <span>
                  <button className="link" onClick={() => run(() => setCaptain(t.id, m.id, !m.captain))} aria-label={`${m.captain ? 'Remove captain from' : 'Make captain:'} ${m.full_name}`}>{m.captain ? 'Unmark captain' : 'Make captain'}</button>
                  <button className="link" onClick={() => run(() => removeFromTeam(t.id, m.id))} aria-label={`Remove ${m.full_name} from ${t.name}`}>Remove</button>
                </span>
              </div>
            ))}
            {available.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <select aria-label={`Add dancer to ${t.name}`} value={pick[t.id] ?? ''} onChange={(e) => setPick({ ...pick, [t.id]: e.target.value })}>
                  <option value="">Add an approved dancer…</option>
                  {available.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                </select>
                <button className="btn" disabled={!pick[t.id] || !session} onClick={() => run(async () => { await addToTeam(t.id, pick[t.id], session!.user.id); setPick({ ...pick, [t.id]: '' }) })}>Add</button>
              </div>
            )}
            <TeamTimes key={`${t.id}-${teamSlots.length}`} team={t} slots={teamSlots} unassigned={unassigned} run={run} />
          </div>
        )
      })}
    </>
  )
}
