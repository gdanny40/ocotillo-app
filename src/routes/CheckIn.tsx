import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listMyDancers } from '../lib/api'
import { checkIn, getLocation, parseCode, type CheckInResult } from '../lib/points'
import { useLoad } from '../lib/useLoad'
import { useSession } from '../lib/session'
import { QrScanner } from '../components/QrScanner'
import { fmtTime } from '../lib/news'

interface Outcome { name: string; result: CheckInResult | null; error: string | null }

function OutcomeCard({ o }: { o: Outcome }) {
  const r = o.result
  if (o.error || r?.error) {
    return <div className="card checkin-result bad" role="alert"><h3>Not checked in</h3><p style={{ margin: 0 }}>{o.name ? `${o.name}: ` : ''}{o.error ?? r?.error}</p></div>
  }
  if (r?.already) {
    return <div className="card checkin-result ok"><h3>Already checked in</h3><p className="muted" style={{ margin: 0 }}>{o.name ? `${o.name} is` : 'You’re'} already checked in for today’s class.</p></div>
  }
  const late = r?.status === 'late'
  return (
    <div className={`card checkin-result ${late ? 'late' : 'ok'}`}>
      <p className="eyebrow" style={{ margin: '0 0 4px' }}>{r?.session}{r?.start_time ? ` · ${fmtTime(r.start_time)}` : ''}</p>
      <h3>{late ? `Checked in, ${r?.minutes_late} min late` : 'You’re in. On time!'}</h3>
      <p className="muted" style={{ margin: 0 }}>
        {r?.dancer}{late ? ' is marked late. Being on time earns more points.' : ' is marked present and on time.'}
      </p>
      {r?.review === 'needs_review' && (
        <p style={{ margin: '8px 0 0', fontSize: 13 }}>
          Your phone’s location didn’t confirm you’re at the studio, so Danny or a coach will confirm this check-in before it earns points.
        </p>
      )}
    </div>
  )
}

export function CheckIn() {
  const { primaryRole } = useSession()
  const [params, setParams] = useSearchParams()
  const isParent = primaryRole === 'parent'
  const kids = useLoad(listMyDancers)
  const approvedKids = (kids.data ?? []).filter((d) => d.status === 'approved')

  const [picked, setPicked] = useState<string[]>([])
  const [code, setCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const autoRan = useRef(false)

  // Parents with one dancer: pick them automatically.
  useEffect(() => {
    if (isParent && approvedKids.length === 1 && picked.length === 0) setPicked([approvedKids[0].id])
  }, [isParent, approvedKids.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = useCallback(async (c: string) => {
    if (isParent && picked.length === 0) {
      setOutcomes([{ name: '', result: null, error: 'Choose which dancer you’re checking in first.' }])
      return
    }
    setBusy(true); setOutcomes([])
    const pos = await getLocation()
    const targets = isParent ? approvedKids.filter((k) => picked.includes(k.id)).map((k) => ({ id: k.id, name: k.full_name })) : [{ id: null, name: '' }]
    const out: Outcome[] = []
    for (const t of targets) {
      try { out.push({ name: t.name, result: await checkIn(c, t.id, pos), error: null }) }
      catch (e) { out.push({ name: t.name, result: null, error: e instanceof Error ? e.message : 'That didn’t work.' }) }
    }
    setOutcomes(out); setBusy(false); setCode('')
  }, [isParent, picked, approvedKids])

  // Opened from the studio QR with the phone camera: /app/checkin?c=123456
  useEffect(() => {
    const c = params.get('c')
    if (!c || autoRan.current || kids.loading) return
    if (isParent && picked.length === 0) { setCode(c); return }
    autoRan.current = true
    setParams({}, { replace: true })
    void submit(c)
  }, [params, kids.loading, isParent, picked.length, submit, setParams])

  const onScan = useCallback((text: string) => {
    setScanning(false)
    const c = parseCode(text)
    if (!c) { setOutcomes([{ name: '', result: null, error: 'That isn’t the Ocotillo check-in code. Scan the code on the studio screen.' }]); return }
    void submit(c)
  }, [submit])

  function typed(e: FormEvent) {
    e.preventDefault()
    const c = parseCode(code)
    if (c) void submit(c)
  }

  return (
    <>
      <p className="eyebrow">Studio</p>
      <h1 className="title">Check in</h1>
      <p className="muted" style={{ marginTop: 0 }}>When you walk into the studio, scan the code on the check-in screen. It marks you present, and on time if class hasn’t started yet.</p>

      {outcomes.map((o, i) => <OutcomeCard key={i} o={o} />)}

      {isParent && (
        <div className="card">
          <h3>Who’s here?</h3>
          {kids.loading && <p className="muted">Loading…</p>}
          {!kids.loading && approvedKids.length === 0 && <p className="muted">No approved dancers on your account yet.</p>}
          {approvedKids.map((k) => (
            <label key={k.id} className="check">
              <input type="checkbox" checked={picked.includes(k.id)}
                onChange={(e) => setPicked(e.target.checked ? [...picked, k.id] : picked.filter((x) => x !== k.id))} />
              {k.full_name}
            </label>
          ))}
          {code && picked.length === 0 && <p style={{ fontSize: 13 }}>Pick a dancer, then press Check in below.</p>}
        </div>
      )}

      <div className="card">
        {scanning ? <QrScanner onResult={onScan} onClose={() => setScanning(false)} /> : (
          <button className="btn block" disabled={busy} onClick={() => { setOutcomes([]); setScanning(true) }}>
            {busy ? 'Checking in…' : 'Scan studio code'}
          </button>
        )}
        <form onSubmit={typed}>
          <label htmlFor="code">Or type the 6-digit code on the screen</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="123456"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} style={{ letterSpacing: '.3em', fontWeight: 600 }} />
            <button className="btn" style={{ whiteSpace: 'nowrap', padding: '0 16px' }} disabled={busy || code.length !== 6}>Check in</button>
          </div>
        </form>
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>The app asks for your location once, to confirm you’re at the studio. Only your distance from the studio is saved, never where you are.</p>
      </div>
      <Link to="/app/leaders" className="link" style={{ paddingLeft: 0 }}>See your points</Link>
    </>
  )
}
