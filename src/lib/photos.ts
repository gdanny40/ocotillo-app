import { supabase } from './supabase'
import { decodeImage, looksLikeImage } from './image'

const SIZE = 512

/**
 * Center-crops and shrinks a picked photo to a 512px JPEG in the browser.
 * Re-encoding through a canvas also drops EXIF data, including GPS location,
 * which matters because many members are minors.
 */
export async function toAvatarJpeg(file: File): Promise<Blob> {
  if (!looksLikeImage(file)) throw new Error('Please choose a photo.')
  const bmp = await decodeImage(file)
  const side = Math.min(bmp.width, bmp.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bmp.source, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE)
  bmp.close()
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85))
  if (!blob) throw new Error('Couldn’t process that photo. Try another one.')
  return blob
}

export async function uploadAvatar(userId: string, file: File) {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  const blob = await toAvatarJpeg(file)
  const path = `${userId}/avatar.jpg`
  const up = await supabase.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '60' })
  if (up.error) throw up.error
  const { error } = await supabase.from('profiles').update({ avatar_path: path, updated_at: new Date().toISOString() }).eq('id', userId)
  if (error) throw error
  urlCache.delete(path)
  return path
}

export async function removeAvatar(userId: string, path: string) {
  if (!supabase) throw new Error('Supabase is not configured yet.')
  const { error: se } = await supabase.storage.from('avatars').remove([path])
  if (se) throw se
  const { error } = await supabase.from('profiles').update({ avatar_path: null, updated_at: new Date().toISOString() }).eq('id', userId)
  if (error) throw error
  urlCache.delete(path)
}

// Signed URLs expire after an hour; cache them a little less than that.
const urlCache = new Map<string, { url: string; exp: number }>()

export async function avatarUrl(path: string): Promise<string | null> {
  if (!supabase) return null
  const hit = urlCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from('avatars').createSignedUrl(path, 3600)
  if (error || !data) return null
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 })
  return data.signedUrl
}
