import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useOnboarding } from '../lib/onboarding'
import { INSTRUCTOR_LABEL, listMissedClasses, listPrivates } from '../lib/api'
import { fmtWhen } from './BookPrivate'
import { useLoad } from '../lib/useLoad'
import { MissedClassCard } from '../components/MissedClassCard'
import { countdownLabel, daysUntil, fmtEventDates, fmtTime, listAnnouncements, listEvents } from '../lib/news'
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
          <span style={{ flex: 1 }}>{mine.length > 1 ? `${r.full_name}: ` : ''}<strong>{r.points} pts</strong> · #{r.rank} of {r.total}</span>
        </div>
      ))}
    </Link>
  )
}

const linkCard = { display: 'block', textDecoration: 'none' } as const

function Highlights() {
  const news = useLoad(() => listAnnouncements(1))
  const events = useLoad(listEvents)
  const latest = news.data?.[0]
  const next = events.data ? nextEvent(events.data) : null
  // Big competitions get a countdown card (soonest first, at most two).
  const countdowns = (events.data ?? []).filter((e) => e.countdown && daysUntil(e) !== null)
    .sort((a, b) => daysUntil(a)! - daysUntil(b)!).slice(0, 2)
  return (
    <>
      {countdowns.map((e) => {
        const n = daysUntil(e)!
        return (
          <Link key={e.id} to="/app/schedule" className="card countdown-card" style={linkCard} aria-label={`${e.title}: ${countdownLabel(n)}`}>
            <div className="big">{n > 1 ? n : countdownLabel(n)}</div>
            {n > 1 && <p className="eyebrow" style={{ margin: '4px 0 0', color: 'var(--gold-soft)' }}>days to go</p>}
            <h3>{e.title}</h3>
            <p style={{ margin: 0, color: 'var(--gold-soft)', fontSize: 13 }}>{fmtEventDates(e)}{e.location ? ` · ${e.location}` : ''}</p>
          </Link>
        )
      })}
      {next && !countdowns.some((c) => c.id === next.id) && (
        <Link to="/app/schedule" className="card" style={linkCard}>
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

function StaffButtons() {
  return (
    <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
      <Link to="/app/checkin-screen" className="btn" style={{ flex: 1 }}>Check-in screen</Link>
      <Link to="/app/attendance" className="btn ghost" style={{ flex: 1 }}>Attendance</Link>
    </div>
  )
}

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
  const lessons = useLoad(() => listPrivates({ open: true }))
  const waiting = (open.data?.filter((m) => m.private_status === 'requested').length ?? 0)
    + (lessons.data?.filter((p) => p.status === 'requested').length ?? 0)
  return (
    <>
      <StaffButtons />
      <Highlights />
      <Link to="/app/signups" className="card" style={linkCard}>
        <h3>Signups to review</h3>
        <p className="muted">Approve new members and place dancers on teams. Agreement status shows on each member.</p>
      </Link>
      <Link to="/app/privates" className="card" style={linkCard}>
        {waiting > 0 && <span className="pill pending" style={{ float: 'right' }}>{waiting} to schedule</span>}
        <h3>Privates</h3>
        <p className="muted">Book a private for a dancer, approve requests and make-ups.</p>
      </Link>
      <Link to="/app/teams" className="card" style={linkCard}>
        <h3>Teams</h3>
        <p className="muted">Create teams and manage rosters.</p>
      </Link>
    </>
  )
}

function MemberHome() {
  const { primaryRole, isPrivate } = useSession()
  const { remaining, required, loading } = useOnboarding()
  const missed = useLoad(() => listMissedClasses({ open: true }))
  const lessons = useLoad(() => listPrivates({ open: true }))
  const now = new Date().toISOString()
  const nextPrivate = (lessons.data ?? []).find((p) => p.status === 'scheduled' && p.starts_at && p.starts_at >= now)
  const requested = (lessons.data ?? []).filter((p) => p.status === 'requested').length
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
          <h3>{isPrivate ? 'Finish joining' : 'Finish joining the team'}</h3>
          <p className="muted" style={{ marginBottom: 0 }}>
            {remaining[0] !== 'welcome'
              ? 'Last step: read and sign the team agreement (dues and attendance).'
              : remaining.includes('team') ? 'Read our welcome, mission and values, then sign the team agreement.'
              : 'Read our welcome, mission and values.'}
          </p>
        </Link>
      )}

      {isPrivate ? null : primaryRole === 'coach' ? <StaffButtons /> : (
        <>
          <Link to="/app/checkin" className="btn block" style={{ margin: '12px 0 0' }}>Check in at the studio</Link>
          <MyPoints />
        </>
      )}

      {pendingPrivates.map((m) => <MissedClassCard key={m.id} item={m} showDancer={many} onChange={missed.reload} />)}

      {nextPrivate?.starts_at && (
        <Link to="/app/private" className="card" style={linkCard}>
          <p className="eyebrow" style={{ margin: '0 0 6px' }}>Your next private</p>
          <h3>{fmtWhen(nextPrivate.starts_at)}</h3>
          <p className="muted" style={{ margin: 0 }}>With {INSTRUCTOR_LABEL[nextPrivate.instructor]} · {nextPrivate.duration_min} min{nextPrivate.dancers && primaryRole === 'parent' ? ` · ${nextPrivate.dancers.full_name}` : ''}</p>
        </Link>
      )}

      {isPrivate && (
        <Link to="/app/private" className="card" style={linkCard}>
          {requested > 0 && <span className="pill pending" style={{ float: 'right' }}>{requested} waiting for approval</span>}
          <h3>Book a private</h3>
          <p className="muted" style={{ marginBottom: 0 }}>One-on-one with Danny or Mayra. Booked lessons show on your calendar.</p>
        </Link>
      )}

      <Highlights />

      {!isPrivate && (<>
      <Link to="/app/missed" className="card" style={linkCard}>
        <h3>I’ll miss a class</h3>
        <p className="muted" style={{ marginBottom: 0 }}>Report an absence and set up your make-up private.</p>
      </Link>
      {primaryRole !== 'coach' && (
        <Link to="/app/private" className="card" style={linkCard}>
          <h3>Book a private</h3>
          <p className="muted" style={{ marginBottom: 0 }}>One-on-one with Danny or Mayra.</p>
        </Link>
      )}
      <Link to="/app/teams" className="card" style={linkCard}>
        <h3>{primaryRole === 'parent' ? 'Your dancers’ teams' : 'Your teams'}</h3>
        <p className="muted">Team placements from Danny show up in Teams.</p>
      </Link>
      </>)}
    </>
  )
}
