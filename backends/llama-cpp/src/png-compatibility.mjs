import { createHash } from 'node:crypto'

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const isWebp = bytes => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'

/** Read once at request arrival; later setting changes affect later requests. */
export function pngCompatibilityEnabled(config) {
  const setting = config.pngImageCompatibility
  return (typeof setting?.get === 'function' ? setting.get() : setting) === true
}

/** Decode a static WebP and encode PNG at the same dimensions, without resizing. */
async function webpToPng(bytes) {
  const { default: sharp } = await import('sharp')
  const image = sharp(bytes, { failOn: 'error', limitInputPixels: 64 * 1024 * 1024 })
  const info = await image.metadata()
  if (info.format !== 'webp' || (info.pages ?? 1) !== 1) throw new Error('PNG compatibility requires a valid static WebP image')
  return image.png().toBuffer()
}

/** Bounded per-proxy cache; no original attachments, files or history are changed. */
export function createPngCompatibility({ decode = webpToPng, cacheBytes = 32 * 1024 * 1024 } = {}) {
  const cache = new Map(), inflight = new Map()
  let retained = 0
  async function convert(bytes) {
    const key = createHash('sha256').update(bytes).digest('hex')
    if (cache.has(key)) {
      const hit = cache.get(key); cache.delete(key); cache.set(key, hit)
      return hit
    }
    if (inflight.has(key)) return inflight.get(key)
    const operation = (async () => {
      const png = Buffer.from(await decode(bytes))
      if (!png.subarray(0, 8).equals(PNG)) throw new Error('PNG compatibility encoder returned a non-PNG image')
      if (png.length <= cacheBytes) {
        while (retained + png.length > cacheBytes && cache.size) {
          const oldest = cache.keys().next().value
          retained -= cache.get(oldest).length; cache.delete(oldest)
        }
        cache.set(key, png); retained += png.length
      }
      return png
    })()
    inflight.set(key, operation)
    try { return await operation } finally { inflight.delete(key) }
  }

  return {
    async body(body, signal, maxBodyBytes, log) {
      signal?.throwIfAborted()
      let payload
      try { payload = JSON.parse(body.toString('utf8')) } catch { return body }
      if (!Array.isArray(payload?.messages)) return body
      let count = 0
      for (const message of payload.messages) {
        if (!Array.isArray(message.content)) continue
        for (const part of message.content) {
          if (part?.type !== 'image_url' || typeof part.image_url?.url !== 'string') continue
          const match = /^data:(image\/[^;,]+);base64,([\s\S]*)$/i.exec(part.image_url.url)
          if (!match) continue // Never fetch remote URLs or interpret tool-argument text.
          const [, mime, encoded] = match
          if (mime.toLowerCase() !== 'image/webp' && !isWebp(Buffer.from(encoded.slice(0, 24), 'base64'))) continue
          if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 !== 0) throw new Error('PNG compatibility: invalid WebP base64')
          const bytes = Buffer.from(encoded, 'base64')
          if (!isWebp(bytes)) throw new Error('PNG compatibility: image/webp payload is not a WebP image')
          signal?.throwIfAborted()
          const png = await convert(bytes)
          signal?.throwIfAborted()
          part.image_url.url = `data:image/png;base64,${png.toString('base64')}`
          count++
        }
      }
      if (!count) return body
      const result = Buffer.from(JSON.stringify(payload))
      if (result.length > maxBodyBytes) throw new Error(`PNG compatibility: converted request exceeds ${maxBodyBytes} bytes; no images were resized or omitted`)
      log(`PNG compatibility: converted ${count} WebP image occurrence(s); wire bytes ${body.length} -> ${result.length}`)
      return result
    },
  }
}
