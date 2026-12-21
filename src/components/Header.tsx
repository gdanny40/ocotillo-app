import { Link } from 'react-router-dom'
import { useSession } from '../lib/session'
import { useUnreadCount } from '../lib/messages'
import { Avatar } from './Avatar'
import { Icon } from './Icon'

export function Header({ showAvatar = true }: { showAvatar?: boolean }) {
  const { profile } = useSession()
  const signedIn = showAvatar && !!profile && profile.status === 'approved'
  const unread = useUnreadCount(signedIn)
  return (
    <header className="hdr">
      <Link to="/app" className="brand" aria-label="Ocotillo Dance Company home">
        <img className="bloom" src="/brand/single-flower.svg" alt="" />
        <img className="word" src="/brand/wordmark-gold.svg" alt="Ocotillo Dance Company" />
      </Link>
      {showAvatar && profile && (
        <div className="hdr-actions">
          {signedIn && (
            <Link to="/app/messages" className="hdr-msg" aria-label={unread ? `Messages, ${unread} unread` : 'Messages'}>
              <Icon name="chat" />
              {unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}
            </Link>
          )}
          <Link to="/app/profile" className="avatar-link" aria-label="Your profile"><Avatar path={profile.avatar_path} name={profile.full_name} /></Link>
        </div>
      )}
    </header>
  )
}
