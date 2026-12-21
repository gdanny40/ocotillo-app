/**
 * Reads a picked photo so it can be drawn onto a canvas, whatever the browser.
 * Older Safari rejects createImageBitmap's options (or createImageBitmap entirely for some
 * formats), so fall back step by step and finally to a plain <img>, which every browser
 * that can show the photo can decode (and which honors EXIF rotation).
 */
export interface Decoded { source: CanvasImageSource; width: number; height: number; close: () => void }

/** Some browsers leave file.type empty for HEIC/HEIF photos: fall back to the file name. */
export function looksLikeImage(file: File) {
  return file.type.startsWith('image/') || (!file.type && /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i.test(file.name))
}

export async function decodeImage(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    for (const opts of [{ imageOrientation: 'from-image' } as ImageBitmapOptions, undefined]) {
      try {
        const bmp = await (opts ? createImageBitmap(file, opts) : createImageBitmap(file))
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
      } catch { /* try the next way */ }
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('bad image')); img.src = url })
    if (!img.naturalWidth) throw new Error('bad image')
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('Couldn’t open that image. Try a JPG or PNG, or take a screenshot of it and upload that.')
  }
}

/** Supabase database errors are plain objects, not Error instances: still show their message. */
export function errText(e: unknown, fallback: string) {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string' && (e as { message: string }).message) {
    return (e as { message: string }).message
  }
  return fallback
}
