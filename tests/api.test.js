import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { openStore } from '../server/store.js'
import { appFor } from '../server/app.js'
import { runTask, ask } from '../server/judges.js'
import { last } from '../shared/engine.js'
import { verify } from '../server/images.js'
const screenshot = (n) =>
  'data:image/png;base64,' + readFileSync('client/assets/checkout-' + n + '.png').toString('base64')
const settings = {
  name: 'Screen',
  mode: 'climb',
  judges: ['A', 'B', 'C'].map((name) => ({ provider: 'manual', name })),
  brief: 'Check subscription terms',
  criteria: ['Price', 'Trust', 'Text'],
  images: [screenshot(1)],
}
const answer = {
  verdict: 'Good',
  scores: { Price: 7, Trust: 7, Text: 7, overall: 7 },
  findings: [],
}
test('authentication, isolation, concurrency, immutable evidence and full API journey', async (t) => {
  const env =
    process.env.MYSQL_HOST && process.env.MYSQL_DATABASE?.endsWith('_test')
      ? process.env
      : { SQLITE_PATH: ':memory:' }
  const db = await openStore(env),
    server = appFor(db, env).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await db.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port + '/api'
  function client() {
    let cookie = ''
    return async (path, body, expected = 200, method) => {
      const r = await fetch(origin + path, {
        headers: { cookie, 'X-Framejury': '1', 'Content-Type': 'application/json' },
        method: method || (body ? 'POST' : 'GET'),
        body: body && JSON.stringify(body),
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
      const data = r.headers.get('content-type')?.includes('image/')
        ? Buffer.from(await r.arrayBuffer())
        : await r.json()
      if (expected) assert.equal(r.status, expected, JSON.stringify(data).slice(0, 200))
      return expected ? data : r.status
    }
  }
  const a = client(),
    b = client()
  assert.equal((await a('/health')).database, env.MYSQL_HOST ? 'mysql' : 'sqlite')
  const auth = { email: crypto.randomUUID() + '@example.test', password: 'testing-1234' }
  await a('/reviews', undefined, 401)
  const user = await a('/auth/register', auth)
  await b('/auth/register', { ...auth, email: 'b' + auth.email })
  await a('/reviews', { ...settings, images: ['data:image/png;base64,YQ=='] }, 400)
  let p = await a('/reviews', settings, 201),
    url = '/reviews/' + p.id
  const file = last(p).files[0],
    img = url + '/images/' + file.hash
  await b(url, undefined, 404)
  await b(img, undefined, 404)
  await b(url + '/finish', {}, 404)
  const png = await a(img)
  assert.ok(verify(png, file.hash))
  assert.throws(() => verify(png, 'broken'))
  const taskId = last(p).tasks[0].id
  const posted = await Promise.all([
    a(url + '/reply', { taskId, answer }, 0),
    a(url + '/reply', { taskId, answer }, 0),
  ])
  assert.deepEqual(posted.sort(), [200, 409])
  async function collect() {
    await Promise.all(
      last(p)
        .tasks.filter((t) => !t.answer)
        .map((t) =>
          a(url + '/reply', {
            taskId: t.id,
            answer: t.kind === 'score' ? answer : { verdict: 'Equal', pick: 'tie' },
          }),
        ),
    )
    p = await a(url)
  }
  p = await a(url)
  await collect()
  await collect()
  assert.equal(p.noise, 1)
  assert.equal(p.phase, 'ready')
  p = await a(url + '/candidate', { note: 'New CTA', images: [screenshot(2)] })
  assert.equal(last(p).tasks.length, 6)
  assert.equal(last(p).tasks[1].sets.length, 2)
  await collect()
  assert.equal(last(p).decision, 'reverted')
  await a(url + '/finish', {})
  await a(url, {}, 200, 'DELETE')
  await a(img, undefined, 404)
  await a('/auth/logout', {})
  await a('/reviews', undefined, 401)
  await a('/auth/login', auth)
  const mock = { MODEL_USERS: user.id, OPENAI_MODEL: 'test', OPENAI_API_KEY: 'test' }
  const review = await a(
    '/reviews',
    { ...settings, mode: 'review', judges: [settings.judges[0]] },
    201,
  )
  const tid = last(review).tasks[0].id
  await db.update(user.id, review.id, (x) => {
    x.judges[0] = { name: 'Test judge', provider: 'openai', model: 'test' }
  })
  const failed = await runTask(db, user, review.id, tid, mock, async () => {
    throw Error('service error')
  })
  assert.ok(last(failed).tasks[0].error)
  const final = await runTask(db, user, review.id, tid, mock, async (j, packet) => {
    assert.ok(!packet.images[0].hash && packet.images[0].data)
    return answer
  })
  assert.equal(final.phase, 'complete')
  await assert.rejects(() => runTask(db, user, review.id, tid, mock, async () => answer))
  await db.remove(user.id, review.id)
})
test('all three provider adapters accept their respective response formats without live calls', async () => {
  const text = JSON.stringify(answer)
  const responses = {
    openai: { output: [{ content: [{ type: 'output_text', text }] }] },
    anthropic: { content: [{ type: 'text', text }] },
    gemini: { candidates: [{ content: { parts: [{ text }] } }] },
  }
  for (const provider of Object.keys(responses)) {
    const result = await ask(
      { provider, model: 'test' },
      { prompt: 'Private brief', images: [{ data: 'abcd', name: 'A-1.png' }] },
      {},
      async (url, options) => {
        assert.ok(options.body.includes('abcd'))
        assert.match(url, /^https:\/\//)
        return Response.json(responses[provider])
      },
    )
    assert.deepEqual(result, answer)
  }
})
