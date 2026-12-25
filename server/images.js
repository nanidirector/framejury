import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { ensure, Invalid } from '../shared/engine.js'
export const digest = (data) => createHash('sha256').update(data).digest('hex')
export function verify(bytes, hash) {
  ensure(digest(bytes) === hash, 'Evidence failed integrity check.', 409)
  return bytes
}
export async function normalize(images) {
  ensure(
    Array.isArray(images) && images.length >= 1 && images.length <= 3,
    'Choose 1–3 screenshots.',
  )
  const files = []
  for (const item of images) {
    ensure(
      typeof item === 'string' &&
        item.length < 5600000 &&
        /^data:image\/(png|jpeg|webp);base64,/.test(item),
      'Use PNG, JPG or WebP up to 4 MB each.',
    )
    const raw = Buffer.from(item.split(',')[1], 'base64')
    try {
      const image = sharp(raw, { limitInputPixels: 8000000 })
      const meta = await image.metadata()
      ensure(
        ['png', 'jpeg', 'webp'].includes(meta.format) && !(meta.pages > 1),
        'Only static PNG, JPG and WebP are supported.',
      )
      const {
        data: bytes,
        info: { width, height },
      } = await image.rotate().png().toBuffer({ resolveWithObject: true })
      ensure(bytes.length < 3800000, 'Use a smaller capture. Decoded PNG exceeds 3.8 MB.')
      files.push({ bytes, width, height, hash: digest(bytes), source: digest(raw) })
    } catch (e) {
      if (e instanceof Invalid) throw e
      throw new Invalid('Unreadable image. Use a static screenshot below 8 megapixels.')
    }
  }
  return files
}
export const manifest = (files) => files.map(({ bytes, ...meta }) => meta)
