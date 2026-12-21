import { Fragment, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { listTeams } from '../lib/api'
import {
  AWARD_LABEL, deleteAward, FLAIRS, setFlair, getSettings, leaderboard, levelFor, LEVELS, onTimeStreak, pointsHistory, saveSettings, setDanceRole,
  STATUS_LABEL, type AttendanceStatus, type AwardCategory, type DanceRole, type LeaderRow, type StudioSettings
} from '../lib/points'
import { parseDay } from '../lib/news'
import { useLoad } from '../lib/useLoad'
import { useSession } from '../lib/session'
import { LoadState } from '../components/State'
import { LevelBadge, LevelIcon } from '../components/LevelBadge'
import { Avatar } from '../components/Avatar'

type Filter = 'all' | 'lead' | 'follow'
const ROLE_LABEL: Record<DanceRole, string> = { lead: 'Lead', follow: 'Follow', both: 'Both' }

function signed(n: number) { return n > 0 ? `+${n}` : String(n) }

function MyCard({ row, staff }: { row: LeaderRow; staff: boolean }) {
  const hist = useLoad(() => pointsHistory(row.dancer_id), [row.dancer_id])
  const [open, setOpen] = useState(false)
  const { level, next, toNext } = levelFor(row.points)
  const streak = hist.data ? onTimeStreak(hist.data) : 0
  const lo = Number.isFinite(level.min) ? level.min : 0
  const pct = next ? Math.max(4, Math.min(100, ((row.points - lo) / (next.min - lo)) * 100)) : 100

  return (
    <div className="card my-points">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Avatar path={row.avatar_path} name={row.full_name} size={56} />
        <div style={{ flex: 1 }}>
          <p className="eyebrow" style={{ margin: 0 }}>{row.full_name}{row.flair ? ` ${row.flair}` : ''} · #{row.rank} of {row.total}</p>
          <h3 style={{ margin: '2px 0' }}>{row.points} points</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{level.name}{next ? ` · ${toNext} to ${next.name}` : ' · top level!'}</p>
        </div>
        <LevelIcon level={level} size="lg" />
      </div>
      <div className="progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></div>
      <p style={{ margin: '10px 0 0', fontSize: 13 }}>
        {row.on_time ?? 0} on time · {row.late ?? 0} late · {row.absent ?? 0} missed{row.excused ? ` · ${row.excused} excused` : ''}{row.bonus ? ` · ${signed(row.bonus)} bonus` : ''}
        {streak >= 2 && <><br /><strong>{streak} classes on time in a row.</strong> Keep it going.</>}
        {!!row.review && <><br />{row.review} check-in{row.review === 1 ? '' : 's'} waiting for Danny to confirm.</>}
      </p>
      <button className="link" style={{ paddingLeft: 0 }} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide history' : 'See history'}</button>
      {open && (
        <div>
          {hist.loading && <p className="muted">Loading…</p>}
          {hist.data?.length === 0 && <p className="muted">Nothing yet this season.</p>}
          {hist.data?.map((h, i) => (
            <div key={i} className="row" style={{ fontSize: 13 }}>
              <span>
                <span className="muted">{parseDay(h.on_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span> · {h.label}
                {h.kind === 'class' && <> · {STATUS_LABEL[h.status as AttendanceStatus] ?? h.status}{h.review !== 'ok' ? ' (waiting for OK)' : ''}</>}
                {h.kind === 'award' && h.label !== h.status && <span className="muted"> · {AWARD_LABEL[h.status as AwardCategory] ?? h.status}</span>}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: h.points < 0 ? 'var(--bloom)' : undefined }}>{signed(h.points)}</strong>
                {staff && h.kind === 'award' && h.ref_id && (
                  <button className="link" onClick={async () => { await deleteAward(h.ref_id!); await hist.reload() }} aria-label="Remove these points">Remove</button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function HowPoints({ s }: { s: StudioSettings }) {
  return (
    <div className="card">
      <h3>How points work</h3>
      <div className="row"><span>Checked in on time</span><strong>{signed(s.pts_on_time)}</strong></div>
      <div className="row"><span>Checked in late ({s.late_after_min ? `more than ${s.late_after_min} min after start` : 'after class starts'})</span><strong>{signed(s.pts_late)}</strong></div>
      <div className="row"><span>Missed team practice without telling Danny</span><strong>{signed(s.pts_absent)}</strong></div>
      <div className="row"><span>Excused absence</span><strong>{signed(s.pts_excused)}</strong></div>
      <div className="row"><span>Homework in early, quizzes, bonuses</span><strong>extra</strong></div>
      <p className="muted" style={{ fontSize: 13 }}>
        Stars turn into trophies as you climb:{' '}
        {LEVELS.map((l, i) => <span key={l.name} style={{ whiteSpace: 'nowrap' }}><LevelIcon level={l} size="sm" /> {Number.isFinite(l.min) ? l.min : 0}{i < LEVELS.length - 1 ? ' · ' : ''}</span>)}
      </p>
      <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
        Check-in opens {s.opens_before_min} minutes before class. Points count from {parseDay(s.season_start).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.
        Attendance, timing and effort all count when Danny picks who performs and competes.
      </p>
    </div>
  )
}

function SettingsForm({ s, onSaved }: { s: StudioSettings; onSaved: () => void }) {
  const [f, setF] = useState(s)
  const [msg, setMsg] = useState<string | null>(null)
  const num = (k: keyof StudioSettings) => ({
    value: String(f[k] ?? ''), type: 'number',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) })
  })
  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(null)
    try {
      await saveSettings({
        pts_on_time: f.pts_on_time, pts_late: f.pts_late, pts_absent: f.pts_absent, pts_excused: f.pts_excused,
        late_after_min: f.late_after_min, opens_before_min: f.opens_before_min, season_start: f.season_start,
        show_leaderboard: f.show_leaderboard, radius_m: f.radius_m
      })
      setMsg('Saved.'); onSaved()
    } catch (err) { setMsg(err instanceof Error ? err.message : 'That didn’t work.') }
  }
  return (
    <form className="card" onSubmit={save}>
      <h3>Rules (only you see this)</h3>
      <div className="two">
        <div><label>On time<input {...num('pts_on_time')} /></label></div>
        <div><label>Late<input {...num('pts_late')} /></label></div>
        <div><label>Absent, no notice<input {...num('pts_absent')} /></label></div>
        <div><label>Excused<input {...num('pts_excused')} /></label></div>
        <div><label>Grace minutes before late<input {...num('late_after_min')} min={0} max={60} /></label></div>
        <div><label>Check-in opens (min before)<input {...num('opens_before_min')} min={5} max={240} /></label></div>
        <div><label>Studio radius (meters)<input {...num('radius_m')} min={50} max={5000} /></label></div>
        <div><label>Season starts<input type="date" value={f.season_start} onChange={(e) => setF({ ...f, season_start: e.target.value })} /></label></div>
      </div>
      <label className="check" style={{ marginTop: 14 }}>
        <input type="checkbox" checked={f.show_leaderboard} onChange={(e) => setF({ ...f, show_leaderboard: e.target.checked })} />
        Members can see the team leaderboard
      </label>
      <p className="muted" style={{ fontSize: 12 }}>New season? Set a new start date and everyone starts from zero. Old check-ins stay saved.</p>
      <button className="btn block">Save rules</button>
      {msg && <p role="status" style={{ marginBottom: 0 }}>{msg}</p>}
    </form>
  )
}

/** The signed-in member's own score cards (their kids' for a parent). Used on Leaders and Profile. */
export function MyPointsCards() {
  const board = useLoad(() => leaderboard(null))
  return <>{(board.data ?? []).filter((r) => r.is_mine).map((r) => <MyCard key={r.dancer_id} row={r} staff={false} />)}</>
}

export function Leaders() {
  const { primaryRole } = useSession()
  const staff = primaryRole === 'owner' || primaryRole === 'coach'
  const owner = primaryRole === 'owner'
  const [team, setTeam] = useState<string>('')
  const [filter, setFilter] = useState<Filter>('all')
  const board = useLoad(() => leaderboard(team || null), [team])
  const teams = useLoad(listTeams)
  const settings = useLoad(getSettings)
  const [err, setErr] = useState<string | null>(null)

  const rows = board.data ?? []
  const mine = rows.filter((r) => r.is_mine && !staff)
  const shown = rows.filter((r) => filter === 'all' || r.dance_role === filter || r.dance_role === 'both')

  async function flair(id: string, f: string) {
    setErr(null)
    try { await setFlair(id, f || null); await board.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  async function role(id: string, r: string) {
    setErr(null)
    try { await setDanceRole(id, (r || null) as DanceRole | null); await board.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  return (
    <>
      <p className="eyebrow">Company</p>
      <h1 className="title">Leaderboard</h1>
      {!staff && <Link to="/app/checkin" className="btn block" style={{ marginBottom: 4 }}>Check in at the studio</Link>}
      {staff && (
        <div style={{ display: 'flex', gap: 8, margin: '6px 0' }}>
          <Link to="/app/checkin-screen" className="btn" style={{ flex: 1 }}>Check-in screen</Link>
          <Link to="/app/attendance" className="btn ghost" style={{ flex: 1 }}>Attendance</Link>
        </div>
      )}

      {mine.map((r) => <MyCard key={r.dancer_id} row={r} staff={false} />)}

      <div className="card">
        {(teams.data ?? []).filter((t) => !t.coming_soon && (staff || t.team_memberships.length > 0)).length > 1 && (
          <select aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)} style={{ marginBottom: 8, width: '100%' }}>
            <option value="">{staff ? 'Whole company' : 'All my teams'}</option>
            {teams.data!.filter((t) => !t.coming_soon && (staff || t.team_memberships.length > 0)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <div className="seg" role="tablist" aria-label="Show">
          {(['all', 'lead', 'follow'] as Filter[]).map((k) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? 'Everyone' : k === 'lead' ? 'Leads' : 'Follows'}</button>
          ))}
        </div>
        {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
        <LoadState loading={board.loading} error={board.error} empty={!!board.data && shown.length === 0}
          emptyText={filter === 'all' ? 'No dancers yet. Place dancers on a team to start the leaderboard.' : `No ${filter}s marked yet.${staff ? ' Set lead or follow for each dancer in the Everyone view.' : ''}`} />
        {shown.map((r, i) => (
          <Fragment key={r.dancer_id}>
          {!staff && i > 0 && r.rank > 5 && shown[i - 1].rank <= 5 && <div className="lb-gap" aria-hidden="true">···</div>}
          <div className={`lb-row${r.is_mine && !staff ? ' me' : ''}`}>
            <span className="lb-rank">{filter === 'all' || !staff ? r.rank : i + 1}</span>
            <Avatar path={r.avatar_path} name={r.full_name} size={36} />
            <LevelBadge points={r.points} size="sm" />
            <span className="lb-name">
              {r.full_name}{r.flair && <span className="flair" aria-hidden="true"> {r.flair}</span>}
              {r.dance_role === 'both'
                ? <span className="pill captain" title="Leads and follows: shows in both rankings with one score">Both</span>
                : r.dance_role && <span className="muted" style={{ fontSize: 12 }}> · {ROLE_LABEL[r.dance_role]}</span>}
              {staff && (
                <span className="lb-sub">
                  {r.on_time} on time · {r.late} late · {r.absent} missed{r.excused ? ` · ${r.excused} excused` : ''}{r.bonus ? ` · ${signed(r.bonus)} bonus` : ''}{r.review ? ` · ${r.review} to confirm` : ''}
                </span>
              )}
              {staff && filter === 'all' && (
                <span className="lb-controls">
                  <select aria-label={`Lead or follow for ${r.full_name}`} value={r.dance_role ?? ''} onChange={(e) => role(r.dancer_id, e.target.value)} className="lb-role">
                    <option value="">Role?</option><option value="lead">Lead</option><option value="follow">Follow</option><option value="both">Both</option>
                  </select>
                  {owner && (
                    <select aria-label={`Name flair for ${r.full_name}`} value={r.flair ?? ''} onChange={(e) => flair(r.dancer_id, e.target.value)} className="lb-role">
                      <option value="">No flair</option>
                      {FLAIRS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  )}
                </span>
              )}
            </span>
            <strong className="lb-pts">{r.points}</strong>
          </div>
          </Fragment>
        ))}
        {!staff && rows.length > 0 && (
          <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>The board shows the top 5. Your own score is always shown to you, and only Danny sees everyone’s.</p>
        )}
        {staff && filter !== 'all' && shown.length > 0 && (
          <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Ranked within {filter}s, so you can pick the top leads and follows in pairs.
            {shown.some((r) => r.dance_role === 'both') && ' Dancers marked Both show in both lists with the same score, but can only fill one spot per routine.'}</p>
        )}
      </div>

      {staff && rows.length > 0 && (
        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>A dancer’s full history</summary>
          <StaffHistory rows={rows} />
        </details>
      )}

      {settings.data && <HowPoints s={settings.data} />}
      {primaryRole === 'owner' && settings.data && <SettingsForm s={settings.data} onSaved={() => { void settings.reload(); void board.reload() }} />}
    </>
  )
}

function StaffHistory({ rows }: { rows: LeaderRow[] }) {
  const [id, setId] = useState('')
  const row = rows.find((r) => r.dancer_id === id)
  return (
    <>
      <select aria-label="Dancer" value={id} onChange={(e) => setId(e.target.value)} style={{ marginTop: 10, width: '100%' }}>
        <option value="">Choose a dancer…</option>
        {rows.slice().sort((a, b) => a.full_name.localeCompare(b.full_name)).map((r) => <option key={r.dancer_id} value={r.dancer_id}>{r.full_name}</option>)}
      </select>
      {row && <MyCard row={row} staff />}
    </>
  )
}
