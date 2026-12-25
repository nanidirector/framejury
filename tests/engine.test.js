import test from 'node:test'
import assert from 'node:assert/strict'
import { createProject, candidate, last, act, submit, scores, checks } from '../shared/engine.js'
import { packet } from '../shared/brief.js'
import { report } from '../shared/report.js'
const cfg = {
  name: 'Checkout',
  brief: 'Check the price and interval.',
  mode: 'climb',
  criteria: ['A', 'B', 'C'],
  judges: ['a', 'b', 'c'].map((name) => ({ name, provider: 'manual' })),
}
const image = (hash) => [{ hash, width: 600, height: 400 }]
const project = (data = {}) => createProject({ ...cfg, ...data }, image('zero'))
const score = (n = 7) => ({
  scores: { A: n, B: n, C: n, overall: n },
  verdict: 'Good',
  findings: [],
})
function collect(p, reply = () => score(), votes = 2) {
  for (const t of last(p).tasks)
    submit(
      p,
      t.id,
      t.kind === 'score'
        ? reply(t.judge)
        : {
            pick: t.order.indexOf(t.judge < votes ? 'new' : 'kept') ? 'B' : 'A',
            verdict: 'Clearer',
          },
    )
}
function ready(settings) {
  const p = project(settings)
  collect(p)
  collect(p)
  return p
}
function next(p) {
  candidate(p, image('v' + p.rounds.length), 'New contrast')
}
test('settings are bounded and criteria unique', () => {
  for (const cfg of [
    { criteria: ['A', 'a', 'B'] },
    { budget: 13 },
    { criteria: ['A', 'B', 'overall'] },
    { judges: [] },
    { judges: [{ name: 'AI', provider: 'other' }] },
  ])
    assert.throws(() => project(cfg))
})
test('review only completes after a single pass', () => {
  const p = project({ mode: 'review' })
  collect(p)
  assert.equal(p.phase, 'complete')
  assert.equal(p.noise, null)
  assert.throws(() => next(p))
})
test('missing criteria and duplicate replies cannot advance a round', () => {
  const p = project(),
    [a, b] = last(p).tasks
  assert.throws(() => submit(p, a.id, { ...score(), scores: { A: 2 } }))
  assert.throws(() => submit(p, a.id, score(11)))
  submit(p, a.id, score())
  assert.throws(() => submit(p, a.id, score()))
  submit(p, b.id, score())
  assert.equal(p.rounds.length, 1)
  assert.equal(p.phase, 'pending')
})
test('unchanged baseline measured twice, greatest fluctuation, including overall', () => {
  const p = project()
  collect(p)
  assert.deepEqual(p.rounds[0].files, p.rounds[1].files)
  collect(p, (i) => ({ ...score(), scores: { ...score().scores, overall: i ? 7 : 4 } }))
  assert.equal(p.noise, 3)
  assert.equal(ready().noise, 1)
})
test('blind order is stable, private and independent of scores and notes', () => {
  const p = ready()
  next(p)
  const t = last(p).tasks[1],
    before = packet(p, t)
  assert.deepEqual(before, packet(p, t))
  assert.deepEqual(before.images.map((i) => i.hash).sort(), ['v2', 'zero'])
  assert.doesNotMatch(before.prompt, /New contrast|Good|Baseline B/)
  assert.deepEqual(
    before.images.map((i) => i.name),
    ['A-1.png', 'B-1.png'],
  )
})
test('a unanimous pick cannot hide a single large regression', () => {
  const p = ready()
  next(p)
  collect(p, (i) => ({ ...score(8), scores: { ...score(8).scores, A: i === 2 ? 5 : 9 } }), 3)
  assert.equal(last(p).decision, 'reverted')
  assert.equal(p.kept, 1)
  assert.equal(last(p).regressions.length, 1)
  next(p)
  assert.equal(last(p).previous, 1)
  collect(p, () => score(6))
  assert.equal(last(p).decision, 'kept')
  assert.equal(p.kept, 3)
})
test('blind ties count against strict majority', () => {
  const p = ready()
  next(p)
  for (const t of last(p).tasks)
    submit(p, t.id, t.kind === 'compare' ? { pick: 'tie', verdict: 'Equal' } : score(9))
  assert.equal(last(p).decision, 'reverted')
})
test('pause after two losses, manual resume, budget, behavior gates', () => {
  const p = ready({ budget: 3 })
  for (let i = 0; i < 2; i++) {
    next(p)
    collect(p, () => score(8), 1)
  }
  assert.equal(p.phase, 'paused')
  assert.throws(() => next(p))
  act(p, 'resume')
  next(p)
  collect(p)
  assert.equal(p.phase, 'checks')
  assert.throws(() => act(p, 'close'))
  assert.throws(() => act(p, 'check', { item: checks[0], result: 'fail' }))
  for (const item of checks) act(p, 'check', { item, result: 'pass' })
  act(p, 'close')
  assert.equal(p.phase, 'complete')
  assert.match(report(p), /Round 3/)
})
test('high findings prevent early stop even with nines', () => {
  const p = ready()
  next(p)
  collect(p, () => ({
    ...score(9),
    findings: [{ severity: 'high', issue: 'Hidden price', fix: 'Show price' }],
  }))
  assert.equal(p.phase, 'ready')
  next(p)
  collect(p, () => score(9))
  assert.equal(p.phase, 'checks')
})
test('mismatched or duplicate frames cannot enter a vote', () => {
  const p = ready()
  assert.throws(() => candidate(p, image('zero'), 'duplicate'))
  assert.throws(() => candidate(p, [{ ...image('bad')[0], width: 1 }], 'resized'))
  assert.equal(scores(last(p)).length, 3)
})
