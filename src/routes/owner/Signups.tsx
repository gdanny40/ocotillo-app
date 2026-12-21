import { useState } from 'react'
import { approveMember, deleteMember, listSignups, rejectMember, sendWelcomeEmail, setMemberRole, setMemberType, type SignupRow } from '../../lib/api'
import { useLoad } from '../../lib/useLoad'
import { LoadState } from '../../components/State'
import { Avatar } from '../../components/Avatar'
import { CURRENT_VERSION } from '../../lib/onboarding'
import type { MemberType } from '../../lib/types'

type Filter = 'pending' | 'approved' | 'rejected'

const ROLE_LABEL = { owner: 'Director', coach: 'Coach', parent: 'Parent', dancer: 'Dancer' } as const
const ROLE_RANK = ['owner', 'coach', 'parent', 'dancer'] as const

/** Granted role if any (approved members), else what they signed up as. */
function badge(row: SignupRow) {
  const top = ROLE_RANK.find((r) => row.user_roles?.some((u) => u.role === r))
  return top ? ROLE_LABEL[top] : row.account_type === 'parent' ? 'Parent' : 'Dancer'
}

function age(birthdate: string | null) {
  if (!birthdate) return null
  const b = new Date(birthdate), n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--
  return a
}

export function Signups() {
  const [filter, setFilter] = useState<Filter>('pending')
  const { data, error, loading, reload } = useLoad(() => listSignups(filter), [filter])
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  async function act(row: SignupRow, fn: (id: string) => Promise<void>) {
    setBusy(row.id); setActionError(null); setNotice(null)
    try { await fn(row.id); await reload() }
    catch (e) { setActionError(e instanceof Error ? e.message : 'That didn’t work.') }
    finally { setBusy(null) }
  }

  async function approve(row: SignupRow) {
    await act(row, async (id) => {
      await approveMember(id)
      const err = await sendWelcomeEmail(id)
      const first = row.full_name.split(' ')[0]
      if (err) setActionError(`${first} is approved, but the welcome email didn’t send: ${err}`)
      else setNotice(`${first} is approved and a welcome email is on its way to ${row.email}.`)
    })
  }

  async function remove(row: SignupRow) {
    await act(row, async (id) => {
      await deleteMember(id, row.avatar_path)
      setConfirmDelete(null)
      setNotice(`${row.full_name} was deleted.`)
    })
  }

  return (
    <>
      <p className="eyebrow">Owner</p>
      <h1 className="title">Signups</h1>
      <div className="seg" role="tablist">
        {(['pending', 'approved', 'rejected'] as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}>{f[0].toUpperCase() + f.slice(1)}</button>
        ))}
      </div>
      {notice && <div className="card" role="status">{notice}</div>}
      {actionError && <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{actionError}</div>}
      <LoadState loading={loading} error={error} empty={!!data && data.length === 0} emptyText={filter === 'pending' ? 'No signups waiting. Share the join link to get people in.' : `No ${filter} members yet.`} />
      {data?.map((row) => {
        const kids = row.guardian_links.map((g) => g.dancers).filter(Boolean) as { id: string; full_name: string; birthdate: string | null }[]
        return (
          <div className="card" key={row.id}>
            <span className="pill pending" style={{ float: 'right' }}>{badge(row)}</span>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 6 }}>
              <Avatar path={row.avatar_path} name={row.full_name} size={44} />
              <h3 style={{ margin: 0 }}>{row.full_name}</h3>
            </div>
            <p className="muted" style={{ margin: '0 0 6px' }}>{row.email}{row.phone ? ` · ${row.phone}` : ''}</p>
            {kids.length > 0 && (
              <ul style={{ margin: '6px 0 10px', paddingLeft: 18 }}>
                {kids.map((k) => <li key={k.id}>{k.full_name}{age(k.birthdate) !== null ? `, ${age(k.birthdate)} · birthday ${bday(k.birthdate!)}` : ''}</li>)}
              </ul>
            )}
            <p className="muted" style={{ fontSize: 12 }}>Signed up {new Date(row.created_at).toLocaleDateString()}{ownBirthday(row) ? ` · Birthday ${ownBirthday(row)}` : ''}</p>
            {!row.user_roles?.some((u) => u.role === 'owner') && filter !== 'rejected' && <AgreementPills row={row} />}
            {filter !== 'rejected' && !row.user_roles?.some((u) => u.role === 'owner' || u.role === 'coach') && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                <label htmlFor={`type-${row.id}`} style={{ margin: 0, whiteSpace: 'nowrap' }}>Type</label>
                <select
                  id={`type-${row.id}`}
                  disabled={busy === row.id}
                  value={row.member_type ?? 'team'}
                  onChange={(e) => act(row, (id) => setMemberType(id, e.target.value as MemberType))}
                >
                  <option value="team">Team member</option>
                  <option value="private">Private student</option>
                </select>
              </div>
            )}
            {filter === 'approved' && !row.user_roles?.some((u) => u.role === 'owner') && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <label htmlFor={`role-${row.id}`} style={{ margin: 0, whiteSpace: 'nowrap' }}>Role</label>
                <select
                  id={`role-${row.id}`}
                  disabled={busy === row.id}
                  value={row.user_roles?.find((u) => u.role !== 'owner')?.role ?? row.account_type}
                  onChange={(e) => act(row, (id) => setMemberRole(id, e.target.value as 'dancer' | 'parent' | 'coach'))}
                >
                  <option value="dancer">Dancer</option>
                  <option value="parent">Parent</option>
                  <option value="coach">Coach</option>
                </select>
              </div>
            )}
            {filter !== 'approved' && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" disabled={busy === row.id} onClick={() => approve(row)}>Approve</button>
                {filter === 'pending' && <button className="btn ghost" disabled={busy === row.id} onClick={() => act(row, rejectMember)}>Reject</button>}
              </div>
            )}
            {!row.user_roles?.some((u) => u.role === 'owner') && (
              confirmDelete === row.id ? (
                <div className="danger-zone" role="group" aria-label={`Confirm deleting ${row.full_name}`}>
                  <p style={{ margin: '0 0 8px' }}>
                    Permanently delete <b>{row.full_name}</b>{row.guardian_links.length ? ' and the dancers linked only to them' : ''}? Their login, profile, photo, team spots, attendance and points are removed. This can’t be undone.
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn danger" disabled={busy === row.id} onClick={() => remove(row)}>{busy === row.id ? 'Deleting…' : 'Delete forever'}</button>
                    <button className="btn ghost" disabled={busy === row.id} onClick={() => setConfirmDelete(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button className="link" style={{ marginTop: 10, paddingLeft: 0 }} onClick={() => setConfirmDelete(row.id)}>Delete member…</button>
              )
            )}
          </div>
        )
      })}
    </>
  )
}

function AgreementPills({ row }: { row: SignupRow }) {
  const has = (k: 'welcome' | 'team') => (row.member_agreements ?? []).some((a) => a.agreement === k && a.version === CURRENT_VERSION[k])
  const coach = row.user_roles?.some((u) => u.role === 'coach')
  const privateStudent = row.member_type === 'private'
  return (
    <p style={{ margin: '0 0 10px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <span className={`pill ${has('welcome') ? 'ok' : 'pending'}`}>{has('welcome') ? '✓' : '○'} Welcome read</span>
      {!coach && !privateStudent && <span className={`pill ${has('team') ? 'ok' : 'pending'}`}>{has('team') ? '✓' : '○'} Team agreement</span>}
    </p>
  )
}

function ownBirthday(row: SignupRow) {
  const self = Array.isArray(row.self) ? row.self[0] : row.self
  if (!self?.birthdate) return null
  const [y, m, d] = self.birthdate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function bday(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
