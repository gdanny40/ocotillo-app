import { Header } from './Header'
import { useSession } from '../lib/session'

export function AccountError({ message }: { message: string }) {
  const { refresh, signOut } = useSession()
  return (
    <>
      <Header showAvatar={false} />
      <main className="screen">
        <p className="eyebrow">Connection problem</p>
        <h1 className="title">We couldn’t load your account</h1>
        <div className="card">
          <p style={{ marginTop: 0 }}>You’re signed in, but your account details didn’t load. Please try again in a moment.</p>
          <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Details: {message}</p>
        </div>
        <button className="btn block" onClick={() => void refresh()}>Try again</button>
        <p />
        <button className="btn ghost block" onClick={() => void signOut()}>Sign out</button>
      </main>
    </>
  )
}
