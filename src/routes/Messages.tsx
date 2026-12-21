import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listTeams } from '../lib/api'
import {
  conversationMessages, markRead, messageContacts, myConversations, sendMessage, shortWhen, startConversation, teamConversation,
  type ConversationRow
} from '../lib/messages'
import { useLoad } from '../lib/useLoad'
import { useSession } from '../lib/session'
import { LoadState } from '../components/State'
import { Avatar } from '../components/Avatar'
import { Icon } from '../components/Icon'

function errMsg(e: unknown) { return e instanceof Error ? e.message : 'That didn’t work.' }

/** Team posts show the bloom instead of a face. */
function ChatAvatar({ c, size = 46 }: { c: Pick<ConversationRow, 'kind' | 'avatar_path' | 'title'>; size?: number }) {
  if (c.kind === 'team') {
    return <span className="avatar team-avatar" style={{ width: size, height: size, flexBasis: size }} aria-hidden="true"><Icon name="users" /></span>
  }
  return <Avatar path={c.avatar_path} name={c.title} size={size} />
}

function NewMessage({ onClose }: { onClose: () => void }) {
  const { primaryRole } = useSession()
  const owner = primaryRole === 'owner'
  const nav = useNavigate()
  const contacts = useLoad(messageContacts)
  const teams = useLoad(() => (owner ? listTeams() : Promise.resolve([])), [owner])
  const [q, setQ] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const list = (contacts.data ?? []).filter((c) => !q || `${c.full_name} ${c.label ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  async function open(fn: () => Promise<string>) {
    setErr(null)
    try { nav(`/app/messages/${await fn()}`) } catch (e) { setErr(errMsg(e)) }
  }

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>New message</h3>
        <button className="link" onClick={onClose}>Cancel</button>
      </div>
      {owner && (teams.data ?? []).filter((t) => !t.coming_soon).length > 0 && (
        <>
          <p className="eyebrow" style={{ margin: '14px 0 2px' }}>Post to a whole team</p>
          {teams.data!.filter((t) => !t.coming_soon).map((t) => (
            <button key={t.id} className="chat-pick" onClick={() => open(() => teamConversation(t.id))}>
              <span className="avatar team-avatar" style={{ width: 38, height: 38, flexBasis: 38 }} aria-hidden="true"><Icon name="users" /></span>
              <span className="chat-pick-name">{t.name}<span className="lb-sub">Everyone on the team and their parents</span></span>
            </button>
          ))}
          <p className="eyebrow" style={{ margin: '14px 0 2px' }}>One person</p>
        </>
      )}
      {(contacts.data?.length ?? 0) > 6 && (
        <input type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search by name" style={{ margin: '8px 0' }} />
      )}
      <LoadState loading={contacts.loading} error={contacts.error} empty={!!contacts.data && list.length === 0}
        emptyText={q ? 'Nobody by that name.' : 'Nobody to message yet.'} />
      {list.map((c) => (
        <button key={c.id} className="chat-pick" onClick={() => open(() => startConversation(c.id))}>
          <Avatar path={c.avatar_path} name={c.full_name} />
          <span className="chat-pick-name">{c.full_name}{c.label && <span className="lb-sub">{c.label}</span>}</span>
        </button>
      ))}
      {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
    </div>
  )
}

export function Messages() {
  const { primaryRole } = useSession()
  const staff = primaryRole === 'owner' || primaryRole === 'coach'
  const chats = useLoad(myConversations)
  const [composing, setComposing] = useState(false)

  // Pick up new messages while the list is open.
  useEffect(() => {
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void chats.reload() }, 30_000)
    return () => clearInterval(t)
  }, [chats.reload])

  const rows = chats.data ?? []
  return (
    <>
      <p className="eyebrow">Company</p>
      <h1 className="title">Messages</h1>
      {!composing && <button className="btn block" onClick={() => setComposing(true)}>New message</button>}
      {composing && <NewMessage onClose={() => setComposing(false)} />}

      <LoadState loading={chats.loading && !chats.data} error={chats.error} empty={!!chats.data && rows.length === 0}
        emptyText={staff ? 'No messages yet. Start one with any member, or post to a team.' : 'No messages yet. Questions about class, privates or dues? Message Danny or a coach.'} />
      {rows.length > 0 && (
        <div className="card chat-list">
          {rows.map((c) => (
            <Link key={c.id} to={`/app/messages/${c.id}`} className={`chat-row${c.unread ? ' unread' : ''}`}>
              <ChatAvatar c={c} />
              <span className="chat-row-main">
                <span className="chat-row-top">
                  <strong>{c.title}</strong>
                  <span className="chat-when">{shortWhen(c.last_at)}</span>
                </span>
                {c.subtitle && <span className="lb-sub">{c.subtitle}</span>}
                <span className="chat-preview">{c.last_from_me ? 'You: ' : ''}{c.last_body}</span>
              </span>
              {c.unread > 0 && <span className="badge" aria-label={`${c.unread} unread`}>{c.unread}</span>}
            </Link>
          ))}
        </div>
      )}
      {!staff && (
        <p className="muted" style={{ fontSize: 12 }}>
          Messages go to Danny and the coaches.{primaryRole === 'parent' ? ' You message on your dancer’s behalf.' : ''} For an emergency, call or text Danny.
        </p>
      )}
    </>
  )
}

export function Conversation() {
  const { id = '' } = useParams()
  const { profile } = useSession()
  const nav = useNavigate()
  const chats = useLoad(myConversations)
  const msgs = useLoad(() => conversationMessages(id), [id])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const chat = chats.data?.find((c) => c.id === id)
  // A brand-new chat isn't in the list until it has a message; it's always one you can write in.
  const canPost = chat ? chat.can_post : true

  useEffect(() => { void markRead(id).catch(() => {}) }, [id, msgs.data?.length])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.data?.length])
  useEffect(() => {
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void msgs.reload() }, 15_000)
    return () => clearInterval(t)
  }, [msgs.reload])

  async function replyToDanny() {
    setErr(null)
    try {
      const danny = (await messageContacts()).find((c) => c.label === 'Director')
      if (!danny) throw new Error('Couldn’t find Danny’s account.')
      nav(`/app/messages/${await startConversation(danny.id)}`)
    } catch (e2) { setErr(errMsg(e2)) }
  }

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!profile || !text.trim()) return
    setBusy(true); setErr(null)
    try { await sendMessage(id, profile.id, text); setText(''); await msgs.reload(); if (!chat) void chats.reload() }
    catch (e2) { setErr(errMsg(e2)) }
    finally { setBusy(false) }
  }

  const list = msgs.data ?? []
  return (
    <>
      <Link to="/app/messages" className="link" style={{ paddingLeft: 0 }}>← All messages</Link>
      <div className="chat-head">
        {chat && <ChatAvatar c={chat} size={52} />}
        <div>
          <h1 className="title" style={{ margin: 0, fontSize: 26 }}>{chat?.title ?? 'New message'}</h1>
          {chat?.subtitle && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{chat.subtitle}</p>}
        </div>
      </div>

      <div className="card chat-thread">
        <LoadState loading={msgs.loading && !msgs.data} error={msgs.error} empty={!!msgs.data && list.length === 0}
          emptyText="No messages yet. Say hi." />
        {list.map((m, i) => {
          const mine = m.sender_id === profile?.id
          const prev = list[i - 1]
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString()
          const showFace = !mine && (!prev || prev.sender_id !== m.sender_id || newDay)
          return (
            <div key={m.id}>
              {newDay && <p className="chat-day">{new Date(m.created_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>}
              <div className={`bubble-row${mine ? ' mine' : ''}`}>
                {!mine && (showFace ? <Avatar path={m.sender_avatar} name={m.sender_name} size={30} /> : <span style={{ width: 30, flex: 'none' }} />)}
                <div className={`bubble${mine ? ' mine' : ''}`}>
                  {!mine && showFace && chat?.kind === 'team' && <span className="bubble-name">{m.sender_name}</span>}
                  <span className="post-body" style={{ margin: 0 }}>{m.body}</span>
                  <span className="bubble-time">{new Date(m.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                </div>
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>

      {canPost ? (
        <form className="chat-compose" onSubmit={send}>
          <textarea rows={2} value={text} maxLength={2000} placeholder={chat?.kind === 'team' ? `Post to ${chat.title}…` : 'Write a message…'}
            aria-label="Message" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(e) }} />
          <button className="btn" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
        </form>
      ) : (
        <p className="muted" style={{ fontSize: 13 }}>This is a team post from Danny. Questions?{' '}
          <button className="link" style={{ padding: 0 }} onClick={replyToDanny}>Message Danny directly</button></p>
      )}
      {err && <p role="alert" style={{ color: 'var(--bloom)' }}>{err}</p>}
    </>
  )
}
