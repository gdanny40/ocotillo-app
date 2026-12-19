import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'

export function Home() {
  const { profile, primaryRole } = useSession()
  const first = profile?.full_name.split(' ')[0] ?? ''
  return (
    <>
      <p className="eyebrow">Welcome back</p>
      <h1 className="title">Hi, {first}</h1>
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
        <>
          <div className="card">
            <h3>{primaryRole === 'parent' ? 'Your dancers’ teams' : 'Your teams'}</h3>
            <p className="muted">Team placements from Danny show up in Teams.</p>
          </div>
          <div className="card">
            <h3>Schedule</h3>
            <p className="muted">Class and practice schedule is coming in the next release.</p>
          </div>
        </>
      )}
    </>
  )
}
