import { sampleImages } from './sample.js'
import { last } from '../shared/engine.js'
import { packet } from '../shared/brief.js'

export const pages = import.meta.env.MODE === 'pages'
export async function api(path, body, method) {
  if (pages) return (await import('./local.js')).local(path, body, method)
  const response = await fetch('/api' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', 'X-Framejury': '1' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Request failed.')
  return data
}
export const imageUrl = (p, hash) =>
  p.sample
    ? sampleImages[hash]
    : pages
      ? p.pixels[hash]
      : '/api/reviews/' + p.id + '/images/' + hash
export function download(name, value, type = 'text/plain') {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(value instanceof Blob ? value : new Blob([value], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
export function jobFor(p, t) {
  if (!t.sets) return packet(p, t)
  // The server supplies randomized sets in display order, without a winner label.
  const view = structuredClone(p),
    r = last(view),
    copy = r.tasks.find((s) => s.id === t.id)
  copy.order = ['kept', 'new']
  ;[view.rounds[r.previous].files, r.files] = t.sets.map((set) => set.map((hash) => ({ hash })))
  return packet(view, copy)
}
export async function exportPacket(p, t) {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const { prompt, template, images } = jobFor(p, t)
  zip.file('brief.txt', prompt)
  zip.file('answer-template.json', JSON.stringify(template, null, 2))
  for (const img of images) {
    const res = await fetch(imageUrl(p, img.hash))
    if (!res.ok) throw Error('Could not retrieve evidence.')
    zip.file(img.name, await res.arrayBuffer())
  }
  download(t.id + '.zip', await zip.generateAsync({ type: 'blob' }))
}
export function readFiles(input) {
  const files = Array.from(input)
  if (!files.length || files.length > 3 || files.some((file) => file.size > 4 * 1024 ** 2))
    throw Error('Use 1–3 images up to 4 MB each.')
  return Promise.all(
    files.map(
      (file) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(file)
        }),
    ),
  )
}
