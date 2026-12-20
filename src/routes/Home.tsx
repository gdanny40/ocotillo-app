import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useOnboarding } from '../lib/onboarding'
import { listMissedClasses } from '../lib/api'
import { useLoad } from '../lib/useLoad'
import { MissedClassCard } from '../components/MissedClassCard'

const linkCard = { display: 'block', textDecoration: 'none' } as const

export function Home() {
  const { profile, primaryRole } = useSession()
  const first = profile?.full_name.split(' ')[0] ?? ''
  return (
    <>
      <p className="eyebrow">Welcome back</p>
      <h1 className="title">Hi, {first}</h1>
      {primaryRole === 'owner' ? <OwnerHome /> : <MemberHome />}
    </>
  )
}

function OwnerHome() {
  const open = useLoad(() => listMissedClasses({ open: true }))
  const waiting = open.data?.filter((m) => m.private_status === 'requested').length ?? 0
  return (
    <>
      <Link to="/app/signups" className="card" style={linkCard}>
        <h3>Signups to review</h3>
        <p className="muted">Approve new members and place dancers on teams. Agreement status shows on each member.</p>
      </Link>
      <Link to="/app/privates" className="card" style={linkCard}>
        {waiting > 0 && <span className="pill pending" style={{ float: 'right' }}>{waiting} to schedule</span>}
        <h3>Make-up privates</h3>
        <p className="muted">Missed classes and private requests.</p>
      </Link>
      <Link to="/app/teams" className="card" style={linkCard}>
        <h3>Teams</h3>
        <p className="muted">Create teams and manage rosters.</p>
      </Link>
    </>
  )
}

function MemberHome() {
  const { primaryRole } = useSession()
  const { remaining, required, loading } = useOnboarding()
  const missed = useLoad(() => listMissedClasses({ open: true }))
  const navigate = useNavigate()
  const pendingPrivates = (missed.data ?? []).filter((m) => m.private_status !== 'done')
  const many = new Set(pendingPrivates.map((m) => m.dancer_id)).size > 1

  // First visit after approval: open the welcome once per browser session.
  useEffect(() => {
    if (loading || !remaining.includes('welcome') || sessionStorage.getItem('welcome-shown')) return
    sessionStorage.setItem('welcome-shown', '1')
    navigate('/welcome')
  }, [loading, remaining, navigate])

  const done = required.length - remaining.length
  return (
    <>
      {!loading && remaining.length > 0 && (
        <Link to={remaining[0] === 'welcome' ? '/welcome' : '/agreement'} className="card notice" style={linkCard}>
          <span className="pill pending" style={{ float: 'right' }}>{done} of {required.length} done</span>
          <h3>Finish joining the team</h3>
          <p className="muted" style={{ marginBottom: 0 }}>
            {remaining[0] === 'welcome'
              ? 'Read our welcome, mission and values, then sign the team agreement.'
              : 'Last step: read and sign the team agreement (dues and attendance).'}
          </p>
        </Link>
      )}

      {pendingPrivates.map((m) => <MissedClassCard key={m.id} item={m} showDancer={many} onChange={missed.reload} />)}

      <Link to="/app/missed" className="card" style={linkCard}>
        <h3>I’ll miss a class</h3>
        <p className="muted" style={{ marginBottom: 0 }}>Report an absence and set up your make-up private.</p>
      </Link>
      <div className="card">
        <h3>{primaryRole === 'parent' ? 'Your dancers’ teams' : 'Your teams'}</h3>
        <p className="muted">Team placements from Danny show up in Teams.</p>
      </div>
      <div className="card">
        <h3>Schedule</h3>
        <p className="muted">Class and practice schedule is coming in the next release.</p>
      </div>
    </>
  )
}
