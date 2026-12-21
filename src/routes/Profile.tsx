import { useRef, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { removeAvatar, uploadAvatar } from '../lib/photos'
import { useSession } from '../lib/session'
import { isConfigured } from '../lib/supabase'
import { MyPointsCards } from './Leaders'
import { Link } from 'react-router-dom'
import { useOnboarding } from '../lib/onboarding'
import { errText } from '../lib/image'

export function Profile() {
  const { profile, roles, signOut, refresh, session, isPrivate } = useSession()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  if (!profile) return null

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !session) return
    setBusy(true); setError(null)
    try { await uploadAvatar(session.user.id, file); await refresh(); setVersion((v) => v + 1) }
    catch (err) { setError(errText(err, 'Upload failed. Try again.')) }
    finally { setBusy(false) }
  }

  async function onRemove() {
    if (!session || !profile?.avatar_path) return
    setBusy(true); setError(null)
    try { await removeAvatar(session.user.id, profile.avatar_path); await refresh(); setVersion((v) => v + 1) }
    catch (err) { setError(errText(err, 'Couldn’t remove the photo.')) }
    finally { setBusy(false) }
  }

  return (
    <>
      <p className="eyebrow">Profile</p>
      <div className="card" style={{ textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 12px' }}>
          <Avatar path={profile.avatar_path} name={profile.full_name} size={112} version={version} />
        </div>
        <h1 className="title" style={{ marginBottom: 4 }}>{profile.full_name}</h1>
        <p className="muted" style={{ margin: 0 }}>{profile.email}</p>
        {profile.phone && <p className="muted" style={{ margin: '4px 0 0' }}>{profile.phone}</p>}
        <p className="eyebrow" style={{ marginTop: 10 }}>{roles.join(' · ')}</p>
        <input ref={input} type="file" accept="image/*" hidden onChange={onPick} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
          <button className="btn" disabled={busy || !isConfigured} onClick={() => input.current?.click()}>
            {busy ? 'Saving…' : profile.avatar_path ? 'Change photo' : 'Add photo'}
          </button>
          {profile.avatar_path && <button className="btn ghost" disabled={busy} onClick={onRemove}>Remove</button>}
        </div>
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Only you and Danny can see your photo for now.</p>
        {error && <p role="alert" style={{ color: 'var(--bloom)' }}>{error}</p>}
      </div>
      {isConfigured && !isPrivate && <MyPointsCards />}
      <Agreements />
      <button className="btn ghost block" onClick={signOut}>Sign out</button>
    </>
  )
}

function Agreements() {
  const { required, isDone, signed, loading } = useOnboarding()
  if (loading || required.length === 0) return null
  const items = [
    { key: 'welcome' as const, label: 'Welcome, mission & values', to: '/welcome' },
    { key: 'team' as const, label: 'Team agreement (dues & attendance)', to: '/agreement' }
  ].filter((i) => required.includes(i.key))
  return (
    <div className="card">
      <p className="eyebrow" style={{ marginTop: 0 }}>Agreements</p>
      {items.map((i) => {
        const rec = signed.find((s) => s.agreement === i.key)
        const done = isDone(i.key)
        return (
          <Link key={i.key} to={i.to} className="row" style={{ textDecoration: 'none' }}>
            <span>{i.label}{done && rec ? <span className="muted" style={{ display: 'block', fontSize: 12 }}>{new Date(rec.signed_at).toLocaleDateString()}</span> : null}</span>
            <span className={`pill ${done ? 'ok' : 'pending'}`}>{done ? 'Done' : 'To do'}</span>
          </Link>
        )
      })}
    </div>
  )
}
