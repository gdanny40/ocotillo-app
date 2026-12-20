import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useLoad } from '../lib/useLoad'
import { fmtEventDates, fmtTime, listAnnouncements, listEvents } from '../lib/news'
import { AnnouncementCard } from './News'
import { nextEvent } from './Schedule'
import { leaderboard } from '../lib/points'
import { LevelBadge } from '../components/LevelBadge'

function MyPoints() {
  const board = useLoad(() => leaderboard(null))
  const mine = (board.data ?? []).filter((r) => r.is_mine)
  if (mine.length === 0) return null
  return (
    <Link to="/app/leaders" className="card" style={{ display: 'block', textDecoration: 'none' }}>
      <p className="eyebrow" style={{ margin: '0 0 6px' }}>Leaderboard</p>
      {mine.map((r) => (
        <div key={r.dancer_id} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0' }}>
          <LevelBadge points={r.points} />
          <span style={{ flex: 1 }}>{mine.length > 1 ? `${r.full_name}: ` : ''}<strong>{r.points} pts</strong> · #{r.rank} of {board.data!.length}</span>
        </div>
      ))}
    </Link>
  )
}

function Highlights() {
  const news = useLoad(() => listAnnouncements(1))
  const events = useLoad(listEvents)
  const latest = news.data?.[0]
  const next = events.data ? nextEvent(events.data) : null
  return (
    <>
      {next && (
        <Link to="/app/schedule" className="card" style={{ display: 'block', textDecoration: 'none' }}>
          <p className="eyebrow" style={{ margin: '0 0 6px' }}>Next up</p>
          <h3>{next.title}</h3>
          <p className="muted" style={{ margin: 0 }}>
            {fmtEventDates(next)}{next.start_time ? ` · ${fmtTime(next.start_time)}` : ''}{next.location ? ` · ${next.location}` : ''}
            {next.status === 'considering' && <span className="pill pending" style={{ marginLeft: 6 }}>Considering</span>}
          </p>
        </Link>
      )}
      {latest && (
        <>
          <AnnouncementCard a={latest} />
          <Link to="/app/news" className="link" style={{ paddingLeft: 0 }}>All news</Link>
        </>
      )}
    </>
  )
}

export function Home() {
  const { profile, primaryRole } = useSession()
  const first = profile?.full_name.split(' ')[0] ?? ''
  return (
    <>
      <p className="eyebrow">Welcome back</p>
      <h1 className="title">Hi, {first}</h1>
      {primaryRole === 'owner' || primaryRole === 'coach' ? (
        <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
          <Link to="/app/checkin-screen" className="btn" style={{ flex: 1 }}>Check-in screen</Link>
          <Link to="/app/attendance" className="btn ghost" style={{ flex: 1 }}>Attendance</Link>
        </div>
      ) : (
        <>
          <Link to="/app/checkin" className="btn block" style={{ margin: '12px 0 0' }}>Check in at the studio</Link>
          <MyPoints />
        </>
      )}
      <Highlights />
      {primaryRole === 'owner' ? (
        <>
          <Link to="/app/signups" className="card" style={{ display: 'block', textDecoration: 'none' }}>
            <h3>Signups to review</h3>
            <p className="muted">Approve new members and place dancers on teams.</p>
          </Link>
          <Link to="/app/teams" className="card" style={{ display: 'block', textDecoration: 'none' }}>
            <h3>Teams</h3>
            <p className="muted">Create teams and manage rosters.</p>
          </Link>
        </>
      ) : (
        <Link to="/app/teams" className="card" style={{ display: 'block', textDecoration: 'none' }}>
          <h3>{primaryRole === 'parent' ? 'Your dancers’ teams' : 'Your teams'}</h3>
          <p className="muted">Team placements from Danny show up in Teams.</p>
        </Link>
      )}
    </>
  )
}
