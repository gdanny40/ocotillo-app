import { useState, type FormEvent } from 'react'
import { addToTeam, createTeam, listApprovedDancers, listTeams, removeFromTeam, setCaptain, type TeamRow } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { useSession } from '../../lib/session'
import { LoadState } from '../../components/State'
import { deleteWeekly, fmtTimeRange, listWeekly, saveWeekly, setWeeklyTeam, WEEKDAYS, type WeeklySession } from '../../lib/news'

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

/** The team's weekly time slots. Everyone on the team sees these on their Schedule, every week. */
function TeamTimes({ team, slots, unassigned, run }: {
  team: TeamRow; slots: WeeklySession[]; unassigned: WeeklySession[]; run: (fn: () => Promise<void>) => Promise<void>
}) {
  const [adding, setAdding] = useState<Slot | null>(null)
  const [where, setWhere] = useState(slots[0]?.location ?? '')
  const [attach, setAttach] = useState('')
  return (
    <div style={{ marginTop: 12 }}>
      <p className="eyebrow" style={{ margin: '0 0 4px' }}>Weekly class times</p>
      {slots.length === 0 && !adding && <p className="muted" style={{ margin: '4px 0', fontSize: 13 }}>No set times yet. Add one and it shows on every team member’s schedule each week.</p>}
      {slots.map((s) => (
        <div key={s.id} className="row">
          <span><strong>{WEEKDAYS[s.weekday]}</strong> · {fmtTimeRange(s.start_time, s.end_time)}{s.location ? <span className="muted"> · {s.location}</span> : null}</span>
          <button className="link" onClick={() => { if (window.confirm(`Remove ${WEEKDAYS[s.weekday]} ${fmtTimeRange(s.start_time, s.end_time)} from ${team.name}?`)) void run(() => deleteWeekly(s.id)) }}>Remove</button>
        </div>
      ))}
      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await addSlot(team.id, team.name, adding, where); setAdding(null) }) }}>
          <SlotFields slot={adding} onChange={setAdding} idPrefix={`slot-${team.id}`} />
          <input aria-label="Where (optional)" placeholder="Where (optional)" value={where} onChange={(e) => setWhere(e.target.value)} style={{ marginTop: 6 }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button className="btn">Save time</button>
            <button type="button" className="btn ghost" onClick={() => setAdding(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button className="link" style={{ paddingLeft: 0 }} onClick={() => setAdding(newSlot())}>+ Add a weekly time</button>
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
            <h3>{t.name}</h3>
            {t.style && <p className="muted" style={{ marginTop: 0 }}>{t.style}</p>}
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
