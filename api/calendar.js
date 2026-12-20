// GET /api/calendar?t=<token> → the member's personal .ics feed (Google / Apple / Outlook subscribe to it).
// The token is checked in the database by calendar_feed(); an unknown token gets a 404.
import { buildIcs } from './_ics.js'

export default async function handler(req, res) {
  const token = String(req.query?.t ?? '').replace(/\.ics$/i, '')
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) { res.status(500).send('Calendar is not configured.'); return }
  if (!/^[a-f0-9]{20,64}$/.test(token)) { res.status(404).send('Not found'); return }

  const r = await fetch(`${url}/rest/v1/rpc/calendar_feed`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token })
  })
  if (!r.ok) { res.status(502).send('Calendar is unavailable right now.'); return }
  const feed = await r.json()
  if (!feed) { res.status(404).send('Not found'); return }

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Content-Disposition', 'inline; filename="ocotillo.ics"')
  res.setHeader('Cache-Control', 'private, max-age=900')
  res.setHeader('X-Robots-Tag', 'noindex')
  res.status(200).send(buildIcs(feed))
}
