import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Home } from './routes/Home'
import { Join } from './routes/Join'
import { Landing } from './routes/Landing'
import { Pending } from './routes/Pending'
import { News } from './routes/News'
import { Schedule } from './routes/Schedule'
import { Profile } from './routes/Profile'
import { SignupDetails } from './routes/SignupDetails'
import { MyDancers } from './routes/MyDancers'
import { Signups } from './routes/owner/Signups'
import { OwnerTeams } from './routes/owner/Teams'
import { CheckIn } from './routes/CheckIn'
import { Leaders } from './routes/Leaders'
import { CheckinScreen } from './routes/owner/CheckinScreen'
import { Attendance } from './routes/owner/Attendance'
import { useSession } from './lib/session'
import { Welcome } from './routes/onboarding/Welcome'
import { TeamAgreement } from './routes/onboarding/TeamAgreement'
import { MissedClass } from './routes/MissedClass'
import { BookPrivate } from './routes/BookPrivate'
import { OwnerPrivates } from './routes/owner/Privates'
import { WelcomeSplash } from './components/WelcomeSplash'

function TeamsRoute() {
  const { primaryRole } = useSession()
  return primaryRole === 'owner' ? <OwnerTeams /> : <MyDancers eyebrow="Company" title="Teams" showComingSoon />
}

/** UI gate only; the database functions check the role again. */
function StaffOnly({ children }: { children: ReactNode }) {
  const { primaryRole } = useSession()
  return primaryRole === 'owner' || primaryRole === 'coach' ? <>{children}</> : <Navigate to="/app/checkin" replace />
}

/** Team-only screens (check-in, leaderboard, teams, missed class). Private students go home. */
function TeamOnly({ children }: { children: ReactNode }) {
  const { isPrivate } = useSession()
  return isPrivate ? <Navigate to="/app" replace /> : <>{children}</>
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

export function App() {
  return (
    <>
    <ScrollToTop />
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/join" element={<Join />} />
      <Route path="/join/details" element={<SignupDetails />} />
      <Route path="/pending" element={<Pending />} />
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/agreement" element={<TeamAgreement />} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="signups" element={<Signups />} />
        <Route path="teams" element={<TeamOnly><TeamsRoute /></TeamOnly>} />
        <Route path="dancers" element={<TeamOnly><MyDancers /></TeamOnly>} />
        <Route path="news" element={<News />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="missed" element={<TeamOnly><MissedClass /></TeamOnly>} />
        <Route path="privates" element={<OwnerPrivates />} />
        <Route path="private" element={<BookPrivate />} />
        <Route path="profile" element={<Profile />} />
        <Route path="checkin" element={<TeamOnly><CheckIn /></TeamOnly>} />
        <Route path="leaders" element={<TeamOnly><Leaders /></TeamOnly>} />
        <Route path="checkin-screen" element={<StaffOnly><CheckinScreen /></StaffOnly>} />
        <Route path="attendance" element={<StaffOnly><Attendance /></StaffOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    {/* Outside the routes so it stays up while a new member is sent on to /welcome. */}
    <WelcomeSplash />
    </>
  )
}
