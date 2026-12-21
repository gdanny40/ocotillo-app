import { Navigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { AccountError } from '../components/AccountError'
import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useOnboarding } from '../lib/onboarding'

export function Pending() {
  const { profile, primaryRole, signOut, session, loadError } = useSession()
  if (loadError) return <AccountError message={loadError} />
  if (!session && profile?.id !== 'preview') return <Navigate to="/join" replace />
  if (profile?.status === 'approved' && primaryRole) return <Navigate to="/app" replace />
  const rejected = profile?.status === 'rejected'
  return <PendingBody rejected={rejected} signOut={signOut} />
}

function PendingBody({ rejected, signOut }: { rejected: boolean; signOut: () => Promise<void> }) {
  const { isPrivate } = useSession()
  const { remaining, loading } = useOnboarding()
  return (
    <>
      <Header showAvatar={false} />
      <main className="screen">
        <p className="eyebrow">{rejected ? 'Signup update' : 'Signup received'}</p>
        <h1 className="title">{rejected ? 'We couldn’t approve this signup' : 'You’re on the list'}</h1>
        <div className="card">
          <span className={`pill ${rejected ? '' : 'pending'}`}>{rejected ? 'Not approved' : 'Waiting for approval'}</span>
          <p>
            {rejected
              ? 'If you think this is a mistake, reach out to Ocotillo directly.'
              : isPrivate
                ? 'Danny reviews every signup. Once you’re approved you can request private lessons here and see them on your calendar.'
                : 'Danny reviews every signup and places dancers on their teams. Once you’re approved, your teams and schedule show up here.'}
          </p>
        </div>
        {!rejected && !loading && remaining.length > 0 && (
          <Link to={remaining[0] === 'welcome' ? '/welcome' : '/agreement'} className="card notice" style={{ display: 'block', textDecoration: 'none' }}>
            <h3>While you wait</h3>
            <p className="muted" style={{ marginBottom: 0 }}>
              {remaining[0] !== 'welcome' ? 'Sign the team agreement (dues and attendance).'
                : remaining.includes('team') ? 'Read our welcome, mission and values, then sign the team agreement.'
                : 'Read our welcome, mission and values.'}
            </p>
          </Link>
        )}
        <button className="btn ghost block" onClick={signOut}>Sign out</button>
      </main>
    </>
  )
}
