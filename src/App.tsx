import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Home } from './routes/Home'
import { Join } from './routes/Join'
import { Landing } from './routes/Landing'
import { Pending } from './routes/Pending'
import { Placeholder } from './routes/Placeholder'
import { Profile } from './routes/Profile'
import { SignupDetails } from './routes/SignupDetails'
import { MyDancers } from './routes/MyDancers'
import { Signups } from './routes/owner/Signups'
import { OwnerTeams } from './routes/owner/Teams'
import { useSession } from './lib/session'
import { Welcome } from './routes/onboarding/Welcome'
import { TeamAgreement } from './routes/onboarding/TeamAgreement'
import { MissedClass } from './routes/MissedClass'
import { OwnerPrivates } from './routes/owner/Privates'

function TeamsRoute() {
  const { primaryRole } = useSession()
  return primaryRole === 'owner' ? <OwnerTeams /> : <MyDancers eyebrow="Company" title="Teams" />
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
        <Route path="teams" element={<TeamsRoute />} />
        <Route path="dancers" element={<MyDancers />} />
        <Route path="schedule" element={<Placeholder eyebrow="Calendar" title="Schedule" note="Class and practice schedule arrives in the next release." />} />
        <Route path="missed" element={<MissedClass />} />
        <Route path="privates" element={<OwnerPrivates />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  )
}
