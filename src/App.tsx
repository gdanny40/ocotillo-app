import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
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

function TeamsRoute() {
  const { primaryRole } = useSession()
  return primaryRole === 'owner' ? <OwnerTeams /> : <MyDancers eyebrow="Company" title="Teams" />
}

/** UI gate only; the database functions check the role again. */
function StaffOnly({ children }: { children: ReactNode }) {
  const { primaryRole } = useSession()
  return primaryRole === 'owner' || primaryRole === 'coach' ? <>{children}</> : <Navigate to="/app/checkin" replace />
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/join" element={<Join />} />
      <Route path="/join/details" element={<SignupDetails />} />
      <Route path="/pending" element={<Pending />} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="signups" element={<Signups />} />
        <Route path="teams" element={<TeamsRoute />} />
        <Route path="dancers" element={<MyDancers />} />
        <Route path="news" element={<News />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="profile" element={<Profile />} />
        <Route path="checkin" element={<CheckIn />} />
        <Route path="leaders" element={<Leaders />} />
        <Route path="checkin-screen" element={<StaffOnly><CheckinScreen /></StaffOnly>} />
        <Route path="attendance" element={<StaffOnly><Attendance /></StaffOnly>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
