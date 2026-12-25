// No HTTP or SQL here. The same rules run in the browser demo and on the server.
export class Invalid extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function ensure(ok, message, status) {
  if (!ok) throw new Invalid(message, status)
}
export function text(value, name, max = 400, min = 1) {
  ensure(
    typeof value === 'string' && value.trim().length >= min && value.trim().length <= max,
    `${name} needs ${min}–${max} characters.`,
  )
  return value.trim()
}
export const last = (p) => p.rounds.at(-1)
export const checks = [
  'Keyboard navigation',
  'Focus visibility',
  'Hover and pointer states',
  'Small screens and resizing',
  'Zoom at 200%',
]
const id = () => crypto.randomUUID()
const event = (p, what) => p.events.push({ at: new Date().toISOString(), what })
function distinct(items, name) {
  ensure(
    new Set(items.map((v) => v.toLowerCase())).size === items.length,
    `Choose distinct ${name}.`,
  )
}
export function createProject(input, files, allowed = []) {
  const { mode, criteria, judges, budget = 4 } = input
  ensure(['climb', 'review'].includes(mode), 'Choose a climb or review.')
  ensure(
    Array.isArray(criteria) && criteria.length >= 3 && criteria.length <= 5,
    'Choose 3–5 criteria.',
  )
  const rubric = criteria.map((s) => text(s, 'Criterion', 32))
  ensure(
    rubric.every(
      (s) =>
        /^[\p{L}\d][\p{L}\d &-]*$/u.test(s) &&
        !['overall', 'constructor', 'prototype'].includes(s.toLowerCase()),
    ),
    'Use simple names. Overall is already included.',
  )
  distinct(rubric, 'criteria')
  ensure(Array.isArray(judges) && judges.length >= 1 && judges.length <= 5, 'Choose 1–5 judges.')
  const council = judges.map((j) => {
    ensure(
      j &&
        (j.provider === 'manual' ||
          allowed.some((a) => a.provider === j.provider && a.model === j.model)),
      'Unavailable model. No substitutions are allowed.',
    )
    return {
      name: text(j.name, 'Judge name', 38),
      provider: j.provider,
      model: j.provider === 'manual' ? 'manual' : j.model,
    }
  })
  distinct(
    council.map((j) => j.name),
    'judge names',
  )
  distinct(
    council.filter((j) => j.provider !== 'manual').map((j) => j.provider + '/' + j.model),
    'AI models',
  )
  ensure(Number.isInteger(budget) && budget >= 1 && budget <= 12, 'Budget must be 1–12 rounds.')
  const p = {
    id: id(),
    name: text(input.name, 'Review name', 70),
    brief: text(input.brief, 'Brief', 1800, 8),
    locked: text(input.locked ?? '', 'Settled decisions', 600, 0),
    criteria: rubric,
    judges: council,
    mode,
    budget,
    noise: null,
    kept: null,
    streak: 0,
    phase: 'pending',
    checks: {},
    events: [],
    rounds: [],
  }
  addRound(p, mode === 'review' ? 'Review' : 'Baseline A', files)
  return p
}
function addRound(p, label, files, note = '', revision = '') {
  ensure(
    Array.isArray(files) && files.length > 0 && files.length <= 3,
    'Add one to three screenshots.',
  )
  const round = {
    label,
    files,
    note,
    revision,
    previous: p.kept,
    decision: 'pending',
    tasks: [],
    at: new Date().toISOString(),
  }
  for (let judge = 0; judge < p.judges.length; judge++) {
    const task = (kind) => ({ id: id(), judge, kind, answer: null })
    round.tasks.push(task('score'))
    if (p.kept !== null) {
      const reversed = crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 1
      round.tasks.push({ ...task('compare'), order: reversed ? ['new', 'kept'] : ['kept', 'new'] })
    }
  }
  p.rounds.push(round)
  p.phase = 'pending'
  event(p, label + ' opened')
}
export function candidate(p, files, note, revision = '') {
  ensure(p.phase === 'ready', 'Finish the current step first.', 409)
  const prior = p.rounds[p.kept].files
  ensure(
    files.length === prior.length &&
      files.every((f, i) => f.width === prior[i].width && f.height === prior[i].height),
    'Match the baseline screenshot count, order and dimensions.',
  )
  ensure(
    files.some((f, i) => f.hash !== prior[i].hash),
    'Candidate is identical to the kept screen.',
  )
  addRound(
    p,
    'Round ' + (p.rounds.length - 1),
    files,
    text(note, 'Change summary', 500),
    text(revision, 'Commit', 64, 0),
  )
}
export function validateAnswer(p, kind, raw) {
  ensure(raw && typeof raw === 'object' && !Array.isArray(raw), 'Provide a JSON object.')
  const verdict = text(raw.verdict, 'Verdict', 400)
  if (kind === 'compare') {
    ensure(['A', 'B', 'tie'].includes(raw.pick), 'Pick A, B or tie.')
    return { verdict, pick: raw.pick }
  }
  const keys = [...p.criteria, 'overall']
  ensure(
    raw.scores &&
      Object.keys(raw.scores).length === keys.length &&
      keys.every(
        (k) => Number.isInteger(raw.scores[k]) && raw.scores[k] >= 1 && raw.scores[k] <= 10,
      ),
    'Return every criterion and overall as integers from 1 to 10.',
  )
  ensure(Array.isArray(raw.findings) && raw.findings.length <= 8, 'Return up to eight findings.')
  const findings = raw.findings.map((f) => {
    ensure(['high', 'medium', 'low'].includes(f?.severity), 'Use high, medium or low severity.')
    return {
      severity: f.severity,
      issue: text(f.issue, 'Issue'),
      fix: text(f.fix, 'Suggested fix'),
    }
  })
  return { verdict, scores: Object.fromEntries(keys.map((k) => [k, raw.scores[k]])), findings }
}
export const scores = (r) => r.tasks.filter((t) => t.kind === 'score').map((t) => t.answer)
export function deltas(p, prev, next) {
  return scores(prev).flatMap((a, i) => {
    const b = scores(next)[i]
    return [...p.criteria, 'overall'].map((key) => ({
      judge: p.judges[i].name,
      key,
      change: b.scores[key] - a.scores[key],
    }))
  })
}
export function submit(p, taskId, value) {
  const r = last(p),
    t = r.tasks.find((s) => s.id === taskId)
  ensure(p.phase === 'pending' && t && !t.answer, 'Task is closed or already answered.', 409)
  t.answer = validateAnswer(p, t.kind, value)
  delete t.lease
  delete t.error
  event(p, `${p.judges[t.judge].name} returned a ${t.kind} reply`)
  if (r.tasks.some((s) => !s.answer)) return
  const n = p.rounds.length - 1
  if (p.mode === 'review') {
    r.decision = 'reviewed'
    p.kept = 0
    p.phase = 'complete'
    p.reason = 'One-pass review finished'
  } else if (n === 0) {
    r.decision = 'measured'
    addRound(p, 'Baseline B', r.files)
    return
  } else if (n === 1) {
    p.noise = Math.max(1, ...deltas(p, p.rounds[0], r).map((x) => Math.abs(x.change)))
    p.kept = 1
    r.decision = 'baseline'
    r.reason = `Noise allowance set to ${p.noise}`
  } else {
    const comparisons = r.tasks.filter((s) => s.kind === 'compare')
    for (const task of comparisons) {
      task.winner =
        task.answer.pick === 'tie' ? 'tie' : task.order[task.answer.pick === 'A' ? 0 : 1]
    }
    r.votes = comparisons.filter((s) => s.winner === 'new').length
    r.regressions = deltas(p, p.rounds[p.kept], r).filter((x) => x.change < -p.noise)
    const majority = r.votes > p.judges.length / 2
    r.decision = majority && !r.regressions.length ? 'kept' : 'reverted'
    r.reason = [
      `${r.votes}/${p.judges.length} preferred the candidate`,
      r.regressions.length
        ? `${r.regressions.length} drops exceeded the allowance`
        : majority
          ? 'All changes within tolerance'
          : 'No majority',
    ].join(' · ')
    if (r.decision === 'kept') {
      p.kept = n
      p.streak = 0
    } else p.streak++
  }
  event(p, r.label + ' · ' + r.decision)
  if (p.mode === 'review') return
  const good = scores(p.rounds[p.kept]).every(
    (s) => s.scores.overall >= 9 && !s.findings.some((f) => f.severity === 'high'),
  )
  if (good || n - 1 >= p.budget) {
    p.phase = 'checks'
    p.reason = good ? 'Quality target reached' : 'Round budget used'
  } else p.phase = p.streak >= 2 ? 'paused' : 'ready'
}
export function act(p, action, data = {}) {
  if (action === 'resume') {
    ensure(p.phase === 'paused', 'Review is not paused.')
    p.streak = 0
    p.phase = 'ready'
    event(p, 'User resumed the climb')
  } else if (action === 'finish') {
    ensure(['paused', 'ready'].includes(p.phase), 'Wait for a decision.')
    p.phase = 'checks'
    p.reason = 'Stopped by owner'
    event(p, p.reason)
  } else if (action === 'check') {
    ensure(
      p.phase === 'checks' && checks.includes(data.item) && ['pass', 'fail'].includes(data.result),
      'Invalid behavior check.',
    )
    p.checks[data.item] = {
      result: data.result,
      note: text(data.note ?? '', 'Note', 300, data.result === 'fail' ? 3 : 0),
    }
    event(p, data.item + ' · ' + data.result)
  } else if (action === 'close') {
    ensure(
      p.phase === 'checks' && checks.every((c) => p.checks[c]),
      'Record each behavior check first.',
    )
    p.phase = 'complete'
    event(p, 'Behavior pass recorded')
  } else throw new Invalid('Unknown operation.')
}
