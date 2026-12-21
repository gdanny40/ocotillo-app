// POST /api/welcome { profileId } with the owner's Supabase session token as "Authorization: Bearer <jwt>".
// Sends the branded "you're approved" email through Resend. Only the owner can trigger it, and only
// for a member who is already approved: both are checked in Supabase with the caller's own token,
// so row-level security applies. No service-role key is used.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'POST only' }); return }
  const url = process.env.VITE_SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY
  const resendKey = process.env.RESEND_API_KEY
  const from = process.env.WELCOME_FROM || 'Ocotillo Dance Company <hello@ocotillodanceco.com>'
  const appUrl = (process.env.APP_URL || `https://${req.headers.host}`).replace(/\/$/, '')
  if (!url || !anon || !resendKey) { res.status(500).json({ error: 'Welcome email is not configured (RESEND_API_KEY missing).' }); return }

  const jwt = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {})
  const profileId = String(body.profileId ?? '')
  if (!jwt || !/^[0-9a-f-]{36}$/i.test(profileId)) { res.status(400).json({ error: 'Bad request' }); return }

  const sb = (path, init = {}) => fetch(`${url}${path}`, {
    ...init,
    headers: { apikey: anon, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }
  })

  const ownerRes = await sb('/rest/v1/rpc/is_owner', { method: 'POST', body: '{}' })
  if (!ownerRes.ok || (await ownerRes.json()) !== true) { res.status(403).json({ error: 'Only the director can send this.' }); return }

  const pRes = await sb(`/rest/v1/profiles?id=eq.${profileId}&select=email,full_name,status`)
  const [member] = pRes.ok ? await pRes.json() : []
  if (!member) { res.status(404).json({ error: 'Member not found' }); return }
  if (member.status !== 'approved') { res.status(409).json({ error: 'Member is not approved yet.' }); return }

  const first = esc(String(member.full_name).trim().split(/\s+/)[0])
  const portal = `${appUrl}/join?mode=signin`
  const html = `<!doctype html><html><body style="margin:0;background:#E7DFD1;font-family:Montserrat,Arial,sans-serif;color:#1d1a1b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E7DFD1;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#F9F5ED;border:1px solid #D2C4B3;border-radius:14px;overflow:hidden">
<tr><td style="background:#100F10;padding:22px 24px;border-bottom:3px solid #641B25" align="center">
<img src="${appUrl}/brand/wordmark-gold-email.png" width="220" alt="Ocotillo Dance Company" style="display:block;width:220px;max-width:100%;height:auto">
</td></tr>
<tr><td style="height:2px;background:#C6A15B;line-height:2px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:28px 26px 8px">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#641B25;font-weight:bold">Membership approved</p>
<h1 style="margin:0 0 14px;font-family:'Cormorant Garamond',Georgia,serif;font-weight:500;font-size:32px;line-height:1.1">Welcome to Ocotillo, ${first}.</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.6">Your membership has been approved. You now have full access to the member portal: your teams, schedule, events and announcements, all in one place.</p>
<p style="margin:0 0 22px;font-size:15px;line-height:1.6">Sign in with this email address. We'll send you a 6-digit code, no password needed.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#641B25;border:1px solid #C6A15B;border-radius:99px">
<a href="${portal}" style="display:inline-block;padding:14px 28px;color:#E7DFD1;text-decoration:none;font-size:13px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">Open the member portal</a>
</td></tr></table>
<p style="margin:22px 0 0;font-size:13px;line-height:1.6;color:#766c64">Tip: on your phone, open the portal in Safari or Chrome and choose <b>Add to Home Screen</b> to keep Ocotillo one tap away.</p>
</td></tr>
<tr><td style="padding:22px 26px 26px">
<p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-style:italic;font-size:18px;color:#641B25">Rooted in rhythm. Made to bloom.</p>
<p style="margin:6px 0 0;font-size:13px;color:#766c64">Danny Garcia · Founder &amp; Artistic Director</p>
</td></tr></table>
<p style="font-size:11px;color:#766c64;margin:14px 0 0">Ocotillo Dance Company · El Paso, Texas</p>
</td></tr></table></body></html>`
  const text = `Welcome to Ocotillo, ${member.full_name.split(' ')[0]}.\n\nYour membership has been approved. Open the member portal: ${portal}\nSign in with this email; we'll send you a 6-digit code.\n\nRooted in rhythm. Made to bloom.\nDanny Garcia, Founder & Artistic Director`

  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `welcome-${profileId}` },
    body: JSON.stringify({ from, to: [member.email], subject: 'You’re in: welcome to Ocotillo Dance Company', html, text })
  })
  if (!sent.ok) { res.status(502).json({ error: `Email service error (${sent.status})` }); return }
  res.status(200).json({ ok: true })
}
