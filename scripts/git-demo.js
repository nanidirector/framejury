// Reproducible demonstration against a disposable repository, app and database.
import { mkdtempSync, writeFileSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { openStore } from '../server/store.js'
import { appFor } from '../server/app.js'
import { last } from '../shared/engine.js'
import { login } from './cli.js'
const dir = mkdtempSync(join(tmpdir(), 'framejury-')),
  repo = join(dir, 'repo'),
  config = join(dir, 'run.json')
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
mkdirSync(repo)
git(repo, 'init', '-q')
git(repo, 'config', 'user.name', 'Framejury demo')
git(repo, 'config', 'user.email', 'test@example.test')
copyFileSync('examples/checkout.html', join(repo, 'index.html'))
git(repo, 'add', 'index.html')
git(repo, 'commit', '-qm', 'Original')
const initial = git(repo, 'rev-parse', 'HEAD')
writeFileSync(
  config,
  JSON.stringify({
    repo: 'repo',
    page: 'index.html',
    sizes: ['1000x630'],
    review: {
      name: 'Revert example',
      brief: 'Show the complete recurring price',
      budget: 1,
      judges: [{ provider: 'manual', name: 'Fixture' }],
      criteria: ['Price', 'Clarity', 'Trust'],
    },
  }),
)
const db = await openStore({ SQLITE_PATH: ':memory:' })
const server = appFor(db, {}).listen(0, '127.0.0.1')
await once(server, 'listening')
process.env.FJ_URL = 'http://127.0.0.1:' + server.address().port
process.env.FJ_EMAIL = 'test@example.test'
process.env.FJ_PASSWORD = crypto.randomUUID()
const iterate = async (op, ...extra) => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    'scripts/iterate.js',
    op,
    config,
    ...extra,
  ])
  console.log(stdout.trim())
}
try {
  await fetch(process.env.FJ_URL + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Framejury': '1' },
    body: JSON.stringify({ email: process.env.FJ_EMAIL, password: process.env.FJ_PASSWORD }),
  })
  const request = await login()
  await iterate('start')
  const root = join(dir, 'framejury-run'),
    tree = join(root, 'worktree')
  const readState = () => JSON.parse(readFileSync(join(root, 'state.json')))
  const path = '/reviews/' + readState().id
  const vote = async (n) => {
    const p = await request(path)
    for (const t of last(p).tasks) {
      const answer =
        t.kind === 'score'
          ? {
              scores: { Price: n, Clarity: n, Trust: n, overall: n },
              verdict: 'Simulated for Git demo',
              findings: [],
            }
          : {
              pick: t.sets[0][0] === last(p).files[0].hash ? 'A' : 'B',
              verdict: 'Simulated majority',
            }
      await request(path + '/reply', { taskId: t.id, answer })
    }
  }
  await vote(8)
  await vote(8)
  const file = join(tree, 'index.html')
  writeFileSync(file, readFileSync(file, 'utf8').replace('Subscribe for $24 / month', 'Continue'))
  await iterate('submit', 'Remove the total from the button')
  await vote(5)
  await iterate('resolve')
  const final = await request(path)
  assert.equal(last(final).decision, 'reverted')
  assert.equal(git(repo, 'rev-parse', 'HEAD'), initial)
  assert.equal(git(tree, 'rev-parse', 'HEAD^{tree}'), git(repo, 'rev-parse', 'HEAD^{tree}'))
  assert.equal(git(tree, 'rev-list', '--count', 'HEAD'), '3')
  console.log(git(tree, 'log', '--oneline', '-3'))
  console.log('PASS · original branch unchanged, rejected tree restored.', dir)
} finally {
  server.close()
  await db.close()
}
