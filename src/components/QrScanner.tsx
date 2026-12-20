import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'

/**
 * Live camera QR reader. Works inside the installed app on iPhone and Android
 * (the phone's own camera app would open the link in the browser instead, which on
 * iPhone may not be signed in).
 */
export function QrScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let done = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    function tick() {
      const v = video.current
      if (done || !v || !ctx) return
      if (v.readyState >= 2 && v.videoWidth) {
        const scale = Math.min(1, 640 / v.videoWidth)
        canvas.width = Math.round(v.videoWidth * scale)
        canvas.height = Math.round(v.videoHeight * scale)
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
        const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })
        if (hit?.data) { done = true; onResult(hit.data); return }
      }
      raf = requestAnimationFrame(tick)
    }

    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        stream = s
        if (!video.current) return
        video.current.srcObject = s
        void video.current.play()
        raf = requestAnimationFrame(tick)
      })
      .catch(() => setErr('The camera is blocked. Allow camera access for this app, or type the 6-digit code instead.'))

    return () => {
      done = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onResult])

  return (
    <div className="scanner">
      {err ? <p role="alert" style={{ color: 'var(--bloom)', margin: 0 }}>{err}</p> : (
        <div className="scanner-view">
          <video ref={video} playsInline muted aria-label="Camera view" />
          <span className="scanner-frame" aria-hidden="true" />
        </div>
      )}
      <button className="btn ghost block" style={{ marginTop: 10 }} onClick={onClose}>Close camera</button>
    </div>
  )
}
