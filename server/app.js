import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { createProject, candidate, submit, act, last, ensure, Invalid } from '../shared/engine.js'
import { normalize, digest, verify, manifest } from './images.js'
import { runTask, available } from './judges.js'

const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 })
const week = 7 * 86400000
// Never disclose the randomized mapping in a pending round.
function publicView(project) {
  const p = structuredClone(project)
  for (const round of p.rounds)
    for (const t of round.tasks) {
      if (t.order) {
        if (p.judges[t.judge].provider === 'manual' && !t.answer)
          t.sets = t.order.map((v) =>
            (v === 'new' ? round.files : p.rounds[round.previous].files).map((f) => f.hash),
          )
        delete t.order
      }
      if (t.lease) t.lease = { expires: t.lease.expires }
    }
  return p
}
export function appFor(db, env = process.env) {
  const app = express(),
    api = express.Router()
  const cookie = {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE === 'true',
    path: '/',
  }
  if (env.PROXY_HOPS) app.set('trust proxy', Number(env.PROXY_HOPS))
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'upgrade-insecure-requests': null, 'img-src': ["'self'", 'data:', 'blob:'] },
      },
    }),
  )
  app.use('/api', api)
  api.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    if (req.method !== 'GET' && (req.get('X-Framejury') !== '1' || !req.is('application/json')))
      throw new Invalid('Use the JSON API.', 403)
    req.token = digest(req.headers.cookie?.match(/(?:^|;\s*)fj=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
    next()
  })
  const limit = (limit, windowMs = 60000) =>
    rateLimit({
      limit,
      windowMs,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Too many requests. Try again later.' },
    })
  api.use(limit(360))
  api.get('/health', (_, res) => res.json({ ok: true, database: db.dialect }))
  api.get('/session', async (req, res) => {
    const user = await db.session(req.token)
    res.json({
      user: user || null,
      models: user ? available(env, user.id) : [],
      registration: env.REGISTRATION !== 'closed',
    })
  })
  let active = 0
  api.post('/auth/:action', limit(15, 600000), express.json({ limit: '8kb' }), async (req, res) => {
    const op = req.params.action
    if (op === 'logout') {
      await db.logout(req.token)
      res.clearCookie('fj', cookie)
      return res.json({ ok: true })
    }
    ensure(['register', 'login'].includes(op), 'Invalid operation.')
    const { email: raw, password } = req.body
    const email = String(raw || '')
      .trim()
      .toLowerCase()
    ensure(email.length <= 191 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email.')
    ensure(
      typeof password === 'string' && password.length >= 10 && password.length <= 128,
      'Use 10–128 characters for your password.',
    )
    ensure(active < 2, 'Sign-in busy. Please retry.', 503)
    active++
    try {
      const row = await db.account(email)
      const [salt, stored] = row?.password_hash.split(':') || [randomBytes(16).toString('hex')]
      const key = await derive(password, salt)
      let uid = row?.id
      if (op === 'register') {
        ensure(env.REGISTRATION !== 'closed', 'Registration is closed.', 403)
        ensure(!row, 'Account already exists.', 409)
        uid = crypto.randomUUID()
        await db.register(uid, email, salt + ':' + key.toString('hex'))
      } else
        ensure(
          stored && timingSafeEqual(key, Buffer.from(stored, 'hex')),
          'Incorrect email or password.',
          401,
        )
      const token = randomBytes(32).toString('hex')
      await db.login(uid, digest(token), Date.now() + week)
      res.cookie('fj', token, { ...cookie, maxAge: week }).json({ id: uid, email })
    } finally {
      active--
    }
  })
  api.use(async (req, res, next) => {
    req.user = await db.session(req.token)
    ensure(req.user, 'Sign in to continue.', 401)
    next()
  })
  api.get('/reviews', async (req, res) => res.json(await db.list(req.user.id)))
  const uploads = [limit(24), express.json({ limit: '17mb' })]
  api.post('/reviews', ...uploads, async (req, res) => {
    const files = await normalize(req.body.images)
    const p = createProject(req.body, manifest(files), available(env, req.user.id))
    res.status(201).json(publicView(await db.create(req.user.id, p, files)))
  })
  api.get('/reviews/:id', async (req, res) =>
    res.json(publicView(await db.read(req.user.id, req.params.id))),
  )
  api.get('/reviews/:id/images/:hash', async (req, res) => {
    const { id, hash } = req.params
    const bytes = await db.image(req.user.id, id, hash)
    res.type('png').send(verify(bytes, hash))
  })
  api.delete('/reviews/:id', async (req, res) => {
    await db.remove(req.user.id, req.params.id)
    res.json({ ok: true })
  })
  api.post('/reviews/:id/candidate', ...uploads, async (req, res) => {
    const files = await normalize(req.body.images)
    const p = await db.update(
      req.user.id,
      req.params.id,
      (p) => candidate(p, manifest(files), req.body.note, req.body.revision),
      files,
    )
    res.json(publicView(p))
  })
  api.post('/reviews/:id/run', limit(45, 600000), express.json(), async (req, res) => {
    res.json(publicView(await runTask(db, req.user, req.params.id, req.body.taskId, env)))
  })
  api.post('/reviews/:id/:action', express.json({ limit: '48kb' }), async (req, res) => {
    const { action, id } = req.params
    const p = await db.update(req.user.id, id, (p) => {
      if (action === 'reply') {
        const t = last(p).tasks.find((t) => t.id === req.body.taskId)
        ensure(
          t && p.judges[t.judge].provider === 'manual',
          'Only current manual tasks accept replies.',
          409,
        )
        submit(p, t.id, req.body.answer)
      } else act(p, action, req.body)
    })
    res.json(publicView(p))
  })
  api.use((req, res) => res.status(404).json({ error: 'Unknown API endpoint.' }))
  api.use((err, req, res, next) => {
    if (err instanceof Invalid) return res.status(err.status).json({ error: err.message })
    if (err.code === 'ER_DUP_ENTRY' || err.errcode === 2067)
      return res.status(409).json({ error: 'Already exists.' })
    if (err.type === 'entity.too.large')
      return res.status(413).json({ error: 'Upload is too large.' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
    console.error(err.code || err.name)
    res.status(500).json({ error: 'Unexpected server error.' })
  })
  return app
}
