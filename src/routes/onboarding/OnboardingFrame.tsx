import { Navigate } from 'react-router-dom'
import { Header } from '../../components/Header'
import { AccountError } from '../../components/AccountError'
import { useSession } from '../../lib/session'

/** Onboarding works before and after approval, so it lives outside the /app gate. */
export function OnboardingFrame({ children }: { children: React.ReactNode }) {
  const { loading, session, profile, loadError } = useSession()
  if (loading) return <div className="hero"><p>Loading…</p></div>
  if (loadError) return <AccountError message={loadError} />
  if (!session && profile?.id !== 'preview') return <Navigate to="/join" replace />
  if (!profile) return <Navigate to="/join/details" replace />
  return (
    <>
      <Header showAvatar={profile.status === 'approved'} />
      <main className="screen onboarding">{children}</main>
    </>
  )
}

/** Where to go after onboarding: the app if approved, otherwise the waiting screen. */
export function homePath(status: string | undefined) {
  return status === 'approved' ? '/app' : '/pending'
}
