import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { checkinLink, dayRoster, displayCode, getLocation, setStudioLocation, type DisplayCode, type RosterRow } from '../../lib/points'
import { useSession } from '../../lib/session'
import { fmtTime } from '../../lib/news'

/** Keeps the screen awake while the check-in code is showing (where the browser allows it). */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const get = () => nav.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    void get()
    const onVis = () => { if (document.visibilityState === 'visible') void get() }
    document.addEventListener('visibilitychange', onVis)
    return () => { document.removeEventListener('visibilitychange', onVis); void lock?.release() }
  }, [])
}

function Arrivals({ day }: { day: string }) {
  const [rows, setRows] = useState<RosterRow[]>([])
  useEffect(() => {
    let alive = true
    const load = () => dayRoster(day).then((r) => { if (alive) setRows(r) }).catch(() => {})
    void load()
    const t = setInterval(load, 15000)
    return () => { alive = false; clearInterval(t) }
  }, [day])
  const sessions = [...new Map(rows.map((r) => [r.session_id, r])).values()]
  if (sessions.length === 0) return <p className="muted">No classes on the schedule today.</p>
  return (
    <>
      {sessions.map((s) => {
        const people = rows.filter((r) => r.session_id === s.session_id && r.dancer_id)
        const inRoom = people.filter((p) => p.status === 'on_time' || p.status === 'late')
        return (
          <div key={s.session_id} className="arrivals">
            <p className="eyebrow" style={{ margin: '8px 0 4px' }}>
              {fmtTime(s.start_time)} · {s.title}{s.team_name ? ` · ${s.team_name}` : ''} · {inRoom.length}{s.team_name ? ` of ${people.length}` : ''} in
              {s.cancelled && ' · cancelled'}
            </p>
            <div className="chips">
              {people.map((p) => (
                <span key={p.dancer_id} className={`chip ${p.status ?? 'waiting'}${p.review === 'needs_review' ? ' review' : ''}`}>
                  {p.full_name}{p.status === 'late' ? ' · late' : ''}{p.review === 'needs_review' ? ' · check' : ''}
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </>
  )
}

export function CheckinScreen() {
  const { primaryRole } = useSession()
  const [d, setD] = useState<DisplayCode | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [left, setLeft] = useState(30)
  const [err, setErr] = useState<string | null>(null)
  const [locBusy, setLocBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useWakeLock()

  // Fetch the current code, then again right after it rolls over.
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const next = await displayCode()
        if (!alive) return
        setErr(null)
        setD(next)
        setLeft(next.seconds_left)
        setQr(await QRCode.toDataURL(checkinLink(next.code), { margin: 1, width: 560, errorCorrectionLevel: 'M', color: { dark: '#100f10', light: '#ffffff' } }))
        timer = setTimeout(load, next.seconds_left * 1000 + 400)
      } catch (e) {
        if (!alive) return
        setErr(e instanceof Error ? e.message : 'Couldn’t load the code.')
        timer = setTimeout(load, 5000)
      }
    }
    void load()
    return () => { alive = false; clearTimeout(timer) }
  }, [refresh])

  useEffect(() => {
    const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000)
    return () => clearInterval(t)
  }, [])

  async function markStudio() {
    setLocBusy(true); setErr(null)
    const pos = await getLocation()
    if (!pos) { setErr('Location is blocked on this device. Allow location for this site, then try again.'); setLocBusy(false); return }
    try { await setStudioLocation(pos); setRefresh((n) => n + 1) } catch (e) { setErr(e instanceof Error ? e.message : 'That didn’t work.') }
    setLocBusy(false)
  }

  return (
    <div className="checkin-screen">
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="eyebrow" style={{ margin: 0 }}>Scan to check in</p>
        <h1 className="title" style={{ margin: '4px 0 10px' }}>Welcome to class</h1>
        {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
        {qr && d ? (
          <>
            <img className="qr" src={qr} alt={`Check-in code ${d.code}`} />
            <p className="big-code" aria-live="polite">{d.code.slice(0, 3)} {d.code.slice(3)}</p>
            <div className="countdown" aria-hidden="true"><span style={{ width: `${(left / 30) * 100}%` }} /></div>
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Open the Ocotillo app, tap Check in, and scan. The code changes every 30 seconds, so a photo of it won’t work later.</p>
          </>
        ) : !err && <p className="muted">Loading code…</p>}
      </div>

      {d && !d.location_set && (
        <div className="card">
          <h3>Set the studio location</h3>
          <p className="muted">Do this once, from inside the studio. Check-ins from far away will then wait for your OK before they earn points.</p>
          {primaryRole === 'owner'
            ? <button className="btn block" disabled={locBusy} onClick={markStudio}>{locBusy ? 'Saving…' : 'I’m at the studio: save this spot'}</button>
            : <p className="muted">Ask Danny to open this screen at the studio and save the location.</p>}
        </div>
      )}

      {d && (
        <div className="card">
          <h3>Who’s here today</h3>
          <Arrivals day={d.studio_today} />
          <Link to="/app/attendance" className="link" style={{ paddingLeft: 0 }}>Open attendance to fix a mark</Link>
        </div>
      )}
      {d?.location_set && primaryRole === 'owner' && (
        <button className="link" onClick={markStudio} disabled={locBusy}>Studio moved? Save this spot as the studio again</button>
      )}
    </div>
  )
}
