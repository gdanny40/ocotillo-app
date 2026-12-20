import { useState, type FormEvent } from 'react'
import { addToTeam, createTeam, listApprovedDancers, listTeams, removeFromTeam, setCaptain, type TeamRow } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { useSession } from '../../lib/session'
import { LoadState } from '../../components/State'

export function OwnerTeams() {
  const { session } = useSession()
  const teams = useLoad(listTeams)
  const dancers = useLoad(listApprovedDancers)
  const [name, setName] = useState('')
  const [style, setStyle] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState<Record<string, string>>({})

  async function run(fn: () => Promise<void>) {
    setErr(null)
    try { await fn(); await teams.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  function create(e: FormEvent) {
    e.preventDefault()
    void run(async () => { await createTeam(name, style); setName(''); setStyle('') })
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
        <p />
        <button className="btn">Create team</button>
      </form>

      <LoadState loading={teams.loading} error={teams.error} empty={!!teams.data && teams.data.length === 0} emptyText="No teams yet. Create your first one above." />
      {teams.data?.map((t) => {
        const members = t.team_memberships.filter((m) => m.dancers).map((m) => ({ ...m.dancers!, captain: m.is_captain }))
        const available = (dancers.data ?? []).filter((d) => !onTeam(t).has(d.id))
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
          </div>
        )
      })}
    </>
  )
}
