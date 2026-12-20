import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { Avatar } from './Avatar'

export function Header({ showAvatar = true }: { showAvatar?: boolean }) {
  const { profile } = useSession()
  return (
    <header className="hdr">
      <Link to="/app" className="brand" aria-label="Ocotillo Dance Company home">
        <img className="bloom" src="/brand/single-flower.svg" alt="" />
        <img className="word" src="/brand/wordmark-gold.svg" alt="Ocotillo Dance Company" />
      </Link>
      {showAvatar && profile && (
        <Link to="/app/profile" className="avatar-link" aria-label="Your profile"><Avatar path={profile.avatar_path} name={profile.full_name} /></Link>
      )}
    </header>
  )
}
