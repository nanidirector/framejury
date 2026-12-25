// The GitHub Pages edition has no server, account or AI keys.
import { act, candidate, createProject, last, submit, ensure } from '../shared/engine.js'
let database
async function open() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open('framejury-local', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('reviews', { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return database
}
async function clean(data) {
  ensure(
    typeof data === 'string' && /^data:image\/(jpeg|webp|png);base64,/.test(data),
    'Select a screenshot.',
  )
  const image = await createImageBitmap(await (await fetch(data)).blob())
  const { width, height } = image
  ensure(width * height <= 8000000, 'Maximum size is 8 megapixels.')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').drawImage(image, 0, 0)
  image.close()
  const url = canvas.toDataURL()
  const bytes = await (await fetch(url)).arrayBuffer()
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return { hash, width, height, url }
}
export async function local(path, body, method) {
  if (path === '/session') return { user: { email: 'This browser' }, models: [], local: true }
  const [, , id, action] = path.split('/')
  const images = body?.images ? await Promise.all(body.images.map(clean)) : []
  const files = images.map(({ url, ...f }) => f)
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('reviews', 'readwrite'),
      store = tx.objectStore('reviews')
    const op = id ? store.get(id) : store.getAll()
    let result
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error || Error('Unable to save. Check browser storage.'))
    op.onsuccess = () => {
      try {
        if (!id && !body) {
          result = op.result
            .sort((a, b) => b.events.at(-1).at.localeCompare(a.events.at(-1).at))
            .map(({ id, name, phase }) => ({ id, name, phase }))
          return
        }
        if (method === 'DELETE') {
          store.delete(id)
          return
        }
        const p = id ? op.result : createProject(body, files)
        ensure(p, 'Review no longer exists.')
        if (action === 'candidate') candidate(p, files, body.note)
        else if (action === 'reply') submit(p, body.taskId, body.answer)
        else if (action) act(p, action, body)
        if (body) {
          p.pixels ??= {}
          for (const f of images) p.pixels[f.hash] = f.url
          store.put(p)
        }
        result = p
      } catch (error) {
        reject(error)
        tx.abort()
      }
    }
  })
}
