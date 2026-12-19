import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'

export function Header({ showAvatar = true }: { showAvatar?: boolean }) {
  const { profile } = useSession()
  const initials = (profile?.full_name ?? '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <header className="hdr">
      <Link to="/app" className="brand" aria-label="Ocotillo Dance Company home">
        <img className="bloom" src="/brand/single-flower.svg" alt="" />
        <img className="word" src="/brand/wordmark-gold.svg" alt="Ocotillo Dance Company" />
      </Link>
      {showAvatar && profile && (
        <Link to="/app/profile" className="avatar" aria-label="Your profile">{initials}</Link>
      )}
    </header>
  )
}
