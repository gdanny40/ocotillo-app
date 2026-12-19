import { useCallback, useEffect, useState } from 'react'
import { isConfigured } from './supabase'

/** Small loader: runs fn on mount and on reload(). Skips when Supabase isn't configured. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(isConfigured)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  const reload = useCallback(async () => {
    if (!isConfigured) return
    setLoading(true); setError(null)
    try { setData(await run()) } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.') }
    finally { setLoading(false) }
  }, [run])
  useEffect(() => { void reload() }, [reload])
  return { data, error, loading, reload }
}
