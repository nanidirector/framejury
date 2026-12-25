import { pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { packet } from '../shared/brief.js'
import { last, deltas } from '../shared/engine.js'
import { report } from '../shared/report.js'
import { verify } from '../server/images.js'

export async function login() {
  const origin = new URL(process.env.FJ_URL || 'http://127.0.0.1:3000')
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) &&
    origin.protocol !== 'https:'
  )
    throw Error('Use HTTPS for a hosted API.')
  let cookie = ''
  async function request(path, body, binary = false) {
    const res = await fetch(origin.origin + '/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'X-Framejury': '1', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      redirect: 'error',
    })
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    if (res.ok && binary) return Buffer.from(await res.arrayBuffer())
    const data = await res.json()
    if (!res.ok) throw Error(data.error || 'Request failed')
    return data
  }
  await request('/auth/login', { email: process.env.FJ_EMAIL, password: process.env.FJ_PASSWORD })
  return request
}
// Stop at a fresh baseline pass, manual dependency or provider error.
// Only tasks without saved replies are eligible on the next invocation.
export async function runPass(request, p) {
  const current = last(p)
  if (p.phase !== 'pending') return p
  for (const t of current.tasks) {
    if (t.answer || p.judges[t.judge].provider === 'manual' || t.lease?.expires > Date.now())
      continue
    p = await request('/reviews/' + p.id + '/run', { taskId: t.id })
  }
  return p
}
export async function readCapture(folder) {
  const files = JSON.parse(await readFile(resolve(folder, 'manifest.json'), 'utf8'))
  return Promise.all(
    files.map(async (f) => {
      if (!/^\d{2,4}x\d{2,4}\.png$/.test(f.name)) throw Error('Unexpected file name')
      const data = await readFile(resolve(folder, f.name))
      verify(data, f.sha256)
      return 'data:image/png;base64,' + data.toString('base64')
    }),
  )
}
export function summary(p) {
  const r = last(p)
  return {
    id: p.id,
    phase: p.phase,
    round: r.label,
    decision: r.decision,
    reason: r.reason || p.reason,
    noise: p.noise,
    kept: p.rounds[p.kept]?.label,
    complete: r.tasks.every((t) => t.answer),
    missing: r.tasks
      .filter((t) => !t.answer)
      .map((t) => ({ taskId: t.id, judge: p.judges[t.judge].name, kind: t.kind, error: t.error })),
  }
}
async function packets(request, p, dir) {
  if (p.phase !== 'pending') throw Error('No pending tasks.')
  for (const t of last(p).tasks) {
    if (t.answer || p.judges[t.judge].provider !== 'manual') continue
    const path = resolve(dir, t.id)
    const copy = structuredClone(p),
      r = last(copy),
      task = r.tasks.find((a) => a.id === t.id)
    if (t.sets) {
      task.order = ['kept', 'new']
      ;[copy.rounds[r.previous].files, r.files] = t.sets.map((s) => s.map((hash) => ({ hash })))
    }
    const { prompt, images, template } = packet(copy, task)
    await mkdir(path, { recursive: true })
    await writeFile(resolve(path, 'brief.txt'), prompt)
    await writeFile(resolve(path, 'answer-template.json'), JSON.stringify(template, null, 2))
    for (const i of images) {
      const bytes = await request('/reviews/' + p.id + '/images/' + i.hash, null, true)
      await writeFile(resolve(path, i.name), verify(bytes, i.hash))
    }
  }
}
async function cli() {
  const [cmd, id, a, b] = process.argv.slice(2)
  const request = await login()
  try {
    if (cmd === 'list') return console.log(await request('/reviews'))
    if (cmd === 'judges') return console.log((await request('/session')).models)
    if (cmd === 'create') {
      const config = JSON.parse(await readFile(id, 'utf8'))
      return console.log(
        summary(await request('/reviews', { ...config, images: await readCapture(a) })),
      )
    }
    if (!id || !/^[a-f0-9-]{36}$/.test(id))
      throw Error('Supply a review ID. See docs/OPERATIONS.md.')
    const path = '/reviews/' + id
    let p = await request(path)
    switch (cmd) {
      case 'report':
        return console.log(report(p))
      case 'status':
        break
      case 'diff': {
        const r = last(p)
        if (r.previous === null || p.phase === 'pending') throw Error('Complete a candidate first.')
        return console.table(deltas(p, p.rounds[r.previous], r))
      }
      case 'run':
        p = await runPass(request, p)
        break
      case 'packets':
        await packets(request, p, a)
        break
      case 'candidate':
        p = await request(path + '/candidate', { images: await readCapture(a), note: b })
        break
      case 'reply':
        p = await request(path + '/reply', {
          taskId: a,
          answer: JSON.parse(await readFile(b, 'utf8')),
        })
        break
      case 'resume':
        p = await request(path + '/resume', {})
        break
      default:
        throw Error('Unknown command. See docs/OPERATIONS.md.')
    }
    console.log(summary(p))
  } finally {
    await request('/auth/logout', {})
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  cli().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
