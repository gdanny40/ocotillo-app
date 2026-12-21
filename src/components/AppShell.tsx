import { Navigate, Outlet } from 'react-router-dom'
import { useSession } from '../lib/session'
import { Header } from './Header'
import { TabBar } from './TabBar'
import { AccountError } from './AccountError'

/** Gate for everything under /app. UI gating only: the database enforces access with RLS. */
export function AppShell() {
  const { loading, session, profile, primaryRole, isPrivate, loadError } = useSession()
  if (loading) return <div className="hero"><p>Loading…</p></div>

  if (loadError) return <AccountError message={loadError} />
  const previewing = !session && profile?.id === 'preview'
  if (!session && !previewing) return <Navigate to="/join" replace />
  if (!profile) return <Navigate to="/join/details" replace />
  if (profile.status !== 'approved' || !primaryRole) return <Navigate to="/pending" replace />

  return (
    <>
      <Header />
      <main className="screen"><Outlet /></main>
      <TabBar role={primaryRole} isPrivate={isPrivate} />
    </>
  )
}
