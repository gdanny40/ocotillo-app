import { useCallback, useEffect, useState } from 'react'
import { supabase, isConfigured } from './supabase'

function db() {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  return supabase
}

export interface ConversationRow {
  id: string
  kind: 'direct' | 'team'
  title: string
  /** "Director", "Coach", "Parent of Ariel", or "Team post from Danny". */
  subtitle: string | null
  avatar_path: string | null
  other_id: string | null
  team_id: string | null
  last_body: string | null
  last_at: string
  last_from_me: boolean | null
  unread: number
  can_post: boolean
}

export interface MessageRow {
  id: string
  sender_id: string
  sender_name: string
  sender_avatar: string | null
  body: string
  created_at: string
}

export interface Contact {
  id: string
  full_name: string
  avatar_path: string | null
  label: string | null
}

export async function myConversations() {
  const { data, error } = await db().rpc('my_conversations')
  if (error) throw error
  return (data ?? []) as ConversationRow[]
}

export async function messageContacts() {
  const { data, error } = await db().rpc('message_contacts')
  if (error) throw error
  return (data ?? []) as Contact[]
}

export async function startConversation(otherId: string) {
  const { data, error } = await db().rpc('start_conversation', { p_other: otherId })
  if (error) throw error
  return data as string
}

export async function teamConversation(teamId: string) {
  const { data, error } = await db().rpc('team_conversation', { p_team: teamId })
  if (error) throw error
  return data as string
}

export async function conversationMessages(id: string) {
  const { data, error } = await db().rpc('conversation_messages', { p_conversation: id })
  if (error) throw error
  return (data ?? []) as MessageRow[]
}

export async function sendMessage(conversationId: string, senderId: string, body: string) {
  const text = body.trim()
  if (!text) return
  if (text.length > 2000) throw new Error('That message is too long (2,000 characters max).')
  const { error } = await db().from('messages').insert({ conversation_id: conversationId, sender_id: senderId, body: text })
  if (error) throw error
}

export async function markRead(id: string) {
  const { error } = await db().rpc('mark_conversation_read', { p_conversation: id })
  if (error) throw error
  window.dispatchEvent(new Event(UNREAD_EVENT))
}

const UNREAD_EVENT = 'ocotillo:messages-read'

/**
 * Unread count for the badge. Checks on load, every minute while the app is open,
 * when the app comes back to the foreground, and right after a chat is opened.
 * Fails quietly (no badge) if messages aren't set up yet.
 */
export function useUnreadCount(enabled: boolean) {
  const [count, setCount] = useState(0)
  const check = useCallback(async () => {
    if (!enabled || !isConfigured || !supabase) return
    const { data, error } = await supabase.rpc('unread_message_count')
    if (!error) setCount((data as number) ?? 0)
  }, [enabled])
  useEffect(() => {
    void check()
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void check() }, 60_000)
    const onVis = () => { if (document.visibilityState === 'visible') void check() }
    const onRead = () => { void check() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener(UNREAD_EVENT, onRead)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener(UNREAD_EVENT, onRead) }
  }, [check])
  return count
}

/** "2:14 PM" today, "Mon" this week, else "Dec 3". */
export function shortWhen(iso: string) {
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString(undefined, { weekday: 'short' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
