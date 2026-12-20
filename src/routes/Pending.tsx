import { Navigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { AccountError } from '../components/AccountError'
import { useSession } from '../lib/session'

export function Pending() {
  const { profile, primaryRole, signOut, session, loadError } = useSession()
  if (loadError) return <AccountError message={loadError} />
  if (!session && profile?.id !== 'preview') return <Navigate to="/join" replace />
  if (profile?.status === 'approved' && primaryRole) return <Navigate to="/app" replace />
  const rejected = profile?.status === 'rejected'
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
              : 'Danny reviews every signup and places dancers on their teams. Once you’re approved, your teams and schedule show up here.'}
          </p>
        </div>
        <button className="btn ghost block" onClick={signOut}>Sign out</button>
      </main>
    </>
  )
}
