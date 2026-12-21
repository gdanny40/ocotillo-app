import { NavLink } from 'react-router-dom'
import type { Role } from '../lib/types'
import { Icon } from './Icon'

type Tab = { to: string; label: string; icon: string }

// First-release tab sets. The handoff's fuller sets (Homework, Leaders, Money, etc.)
// arrive with their features.
export const TABS: Record<Role, Tab[]> = {
  owner: [
    { to: '/app', label: 'Home', icon: 'home' },
    { to: '/app/signups', label: 'Signups', icon: 'inbox' },
    { to: '/app/teams', label: 'Teams', icon: 'users' },
    { to: '/app/news', label: 'News', icon: 'megaphone' },
    { to: '/app/schedule', label: 'Schedule', icon: 'calendar' },
    { to: '/app/leaders', label: 'Leaders', icon: 'trophy' }
  ],
  coach: [
    { to: '/app', label: 'Home', icon: 'home' },
    { to: '/app/teams', label: 'Teams', icon: 'users' },
    { to: '/app/news', label: 'News', icon: 'megaphone' },
    { to: '/app/schedule', label: 'Schedule', icon: 'calendar' },
    { to: '/app/leaders', label: 'Leaders', icon: 'trophy' }
  ],
  parent: [
    { to: '/app', label: 'Home', icon: 'home' },
    { to: '/app/dancers', label: 'My dancers', icon: 'heart' },
    { to: '/app/news', label: 'News', icon: 'megaphone' },
    { to: '/app/schedule', label: 'Schedule', icon: 'calendar' },
    { to: '/app/leaders', label: 'Leaders', icon: 'trophy' }
  ],
  dancer: [
    { to: '/app', label: 'Home', icon: 'home' },
    { to: '/app/news', label: 'News', icon: 'megaphone' },
    { to: '/app/schedule', label: 'Schedule', icon: 'calendar' },
    { to: '/app/teams', label: 'Teams', icon: 'users' },
    { to: '/app/leaders', label: 'Leaders', icon: 'trophy' }
  ]
}

/** Private students (and their parents): privates, calendar and news. No teams, check-in or leaderboard. */
export const PRIVATE_TABS: Tab[] = [
  { to: '/app', label: 'Home', icon: 'home' },
  { to: '/app/private', label: 'Privates', icon: 'user' },
  { to: '/app/schedule', label: 'Schedule', icon: 'calendar' },
  { to: '/app/news', label: 'News', icon: 'megaphone' }
]

export function TabBar({ role, isPrivate = false }: { role: Role; isPrivate?: boolean }) {
  return (
    <nav className="tabs" aria-label="Main">
      {(isPrivate ? PRIVATE_TABS : TABS[role]).map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/app'} className={({ isActive }) => (isActive ? 'active' : '')}>
          <Icon name={t.icon} />
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
