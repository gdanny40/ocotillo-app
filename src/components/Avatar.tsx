import { useEffect, useState } from 'react'
import { avatarUrl } from '../lib/photos'

export function initials(name: string | null | undefined) {
  return (name ?? '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?'
}

/** Photo if one exists (via a short-lived signed URL), otherwise initials. */
export function Avatar({ path, name, size = 38, version }: { path: string | null | undefined; name: string | null | undefined; size?: number; version?: number }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setUrl(null)
    if (path) void avatarUrl(path).then((u) => { if (live) setUrl(u) })
    return () => { live = false }
  }, [path, version])
  return (
    <span className="avatar" style={{ width: size, height: size, flexBasis: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      {url ? <img src={url} alt="" /> : initials(name)}
    </span>
  )
}
