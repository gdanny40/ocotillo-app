import { isConfigured } from '../lib/supabase'

export function LoadState({ loading, error, empty, emptyText }: { loading: boolean; error: string | null; empty: boolean; emptyText: string }) {
  if (!isConfigured) return <div className="card muted">Preview mode: connect Supabase to load real data.</div>
  if (loading) return <div className="card muted">Loading…</div>
  if (error) return <div className="card" role="alert" style={{ color: 'var(--bloom)' }}>{error}</div>
  if (empty) return <div className="card muted">{emptyText}</div>
  return null
}
