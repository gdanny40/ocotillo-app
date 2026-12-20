import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useLoad } from '../lib/useLoad'
import { fmtEventDates, fmtTime, listAnnouncements, listEvents } from '../lib/news'
import { AnnouncementCard } from './News'
import { nextEvent } from './Schedule'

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
