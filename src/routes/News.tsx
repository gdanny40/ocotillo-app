import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { listTeams } from '../lib/api'
import {
  createAnnouncement, deleteAnnouncement, flyerUrl, fmtEventDates, listAnnouncements, listEvents, setPinned,
  type Announcement
} from '../lib/news'
import { useLoad } from '../lib/useLoad'
import { useSession } from '../lib/session'
import { LoadState } from '../components/State'
import { RichText } from '../components/RichText'

export function Flyer({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => { let live = true; void flyerUrl(path).then((u) => { if (live) setUrl(u) }); return () => { live = false } }, [path])
  if (!url) return <div className="flyer flyer-loading" aria-hidden="true" />
  return (
    <a href={url} target="_blank" rel="noreferrer" className="flyer" aria-label={`Open flyer: ${alt}`}>
      <img src={url} alt={`Flyer: ${alt}`} loading="lazy" />
    </a>
  )
}

function postedAgo(iso: string) {
  const d = new Date(iso)
  const days = Math.floor((Date.now() - d.getTime()) / 86400000)
  if (days < 1) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function AnnouncementCard({ a, owner, onChange }: { a: Announcement; owner?: boolean; onChange?: (fn: () => Promise<void>) => void }) {
  return (
    <article className="card post">
      <p className="eyebrow" style={{ margin: '0 0 6px' }}>
        {a.pinned && <span className="pill captain" style={{ marginLeft: 0, marginRight: 6 }}>Pinned</span>}
        {postedAgo(a.created_at)}{a.teams?.name ? ` · ${a.teams.name}` : ''}
      </p>
      <h3>{a.title}</h3>
      {a.body && <RichText text={a.body} />}
      {a.flyer_path && <Flyer path={a.flyer_path} alt={a.title} />}
      {a.events && (
        <Link className="event-chip" to="/app/schedule">
          <strong>{a.events.title}</strong>
          <span>{fmtEventDates(a.events)}{a.events.location ? ` · ${a.events.location}` : ''}</span>
        </Link>
      )}
      {owner && onChange && (
        <div style={{ marginTop: 8 }}>
          <button className="link" onClick={() => onChange(() => setPinned(a.id, !a.pinned))}>{a.pinned ? 'Unpin' : 'Pin to top'}</button>
          <button className="link" onClick={() => { if (confirmDelete(a.title)) onChange(() => deleteAnnouncement(a)) }}>Delete</button>
        </div>
      )}
    </article>
  )
}

// A plain confirm keeps an accidental tap from deleting a post (and its flyer) for good.
function confirmDelete(title: string) {
  return window.confirm(`Delete “${title}”? This can’t be undone.`)
}

function Composer({ onPosted }: { onPosted: () => Promise<void> }) {
  const events = useLoad(listEvents)
  const teams = useLoad(listTeams)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [flyer, setFlyer] = useState<File | null>(null)
  const [eventId, setEventId] = useState('')
  const [teamId, setTeamId] = useState('')
  const [pinned, setPin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr(null)
    try {
      await createAnnouncement({ title, body, flyer, eventId: eventId || null, teamId: teamId || null, pinned })
      setTitle(''); setBody(''); setFlyer(null); setEventId(''); setTeamId(''); setPin(false); setOpen(false)
      if (fileRef.current) fileRef.current.value = ''
      await onPosted()
    } catch (e) { setErr(e instanceof Error ? e.message : 'Couldn’t post that.') }
    finally { setBusy(false) }
  }

  if (!open) return <button className="btn block" onClick={() => setOpen(true)}>New announcement</button>

  return (
    <form className="card" onSubmit={submit}>
      <h3>New announcement</h3>
      <label htmlFor="an-title">Headline</label>
      <input id="an-title" required maxLength={140} placeholder="Friday social at the studio" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label htmlFor="an-body">Message (optional)</label>
      <textarea id="an-body" rows={4} maxLength={4000} placeholder="Details, times, what to bring…" value={body} onChange={(e) => setBody(e.target.value)} />
      <label htmlFor="an-flyer">Flyer image (optional)</label>
      <input id="an-flyer" ref={fileRef} type="file" accept="image/*" onChange={(e) => setFlyer(e.target.files?.[0] ?? null)} />
      <label htmlFor="an-event">Link to a calendar event (optional)</label>
      <select id="an-event" value={eventId} onChange={(e) => setEventId(e.target.value)}>
        <option value="">None</option>
        {events.data?.map((ev) => <option key={ev.id} value={ev.id}>{ev.title} · {fmtEventDates(ev)}</option>)}
      </select>
      <label htmlFor="an-team">Who sees it</label>
      <select id="an-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
        <option value="">Everyone in Ocotillo</option>
        {teams.data?.map((t) => <option key={t.id} value={t.id}>Only {t.name}</option>)}
      </select>
      <label className="check"><input type="checkbox" checked={pinned} onChange={(e) => setPin(e.target.checked)} /> Pin to the top of News</label>
      {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn" disabled={busy}>{busy ? 'Posting…' : 'Post'}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

export function News() {
  const { primaryRole } = useSession()
  const owner = primaryRole === 'owner'
  const feed = useLoad(() => listAnnouncements())
  const [err, setErr] = useState<string | null>(null)

  async function change(fn: () => Promise<void>) {
    setErr(null)
    try { await fn(); await feed.reload() } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
  }

  return (
    <>
      <p className="eyebrow">Ocotillo</p>
      <h1 className="title">News</h1>
      {owner && <Composer onPosted={feed.reload} />}
      {err && <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{err}</div>}
      <LoadState loading={feed.loading} error={feed.error} empty={!!feed.data && feed.data.length === 0}
        emptyText={owner ? 'Nothing posted yet. Your first announcement will show up here for everyone.' : 'No announcements yet. Check back soon.'} />
      {feed.data?.map((a) => <AnnouncementCard key={a.id} a={a} owner={owner} onChange={(fn) => void change(fn)} />)}
    </>
  )
}
