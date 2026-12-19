import { useSession } from '../lib/session'

export function Profile() {
  const { profile, roles, signOut } = useSession()
  if (!profile) return null
  return (
    <>
      <p className="eyebrow">Profile</p>
      <h1 className="title">{profile.full_name}</h1>
      <div className="card">
        <p style={{ margin: 0 }}>{profile.email}</p>
        {profile.phone && <p className="muted">{profile.phone}</p>}
        <p className="muted">{roles.join(', ')}</p>
      </div>
      <button className="btn ghost block" onClick={signOut}>Sign out</button>
    </>
  )
}
