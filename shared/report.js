import { scores } from './engine.js'
export const average = (r) => {
  const all = scores(r)
  return all.some((s) => !s)
    ? null
    : Math.round((all.reduce((n, s) => n + s.scores.overall, 0) * 10) / all.length) / 10
}
const escape = (s) =>
  String(s)
    .replace(/[\\`*_{}[\]()<>|!#]/g, '\\$&')
    .replace(/\s+/g, ' ')
export function report(p) {
  const lines = [
    '# ' + escape(p.name),
    p.sample ? '**Illustrative data. All judge replies are fictional.**' : '',
    escape(p.brief),
    'Settled decisions — ' + escape(p.locked || 'None'),
    `Status — ${p.phase} · ${p.reason || ''} · Noise allowance — ${p.noise ?? 'n/a'} · Kept — ${p.rounds[p.kept]?.label || 'Pending'}`,
    'Council — ' +
      p.judges.map((j) => escape(j.name + ' (' + j.provider + ' / ' + j.model + ')')).join(', '),
  ]
  const keys = [...p.criteria, 'overall']
  for (const r of p.rounds) {
    lines.push(
      `## ${r.label} · ${r.decision}`,
      escape(r.note || '') + ' ' + escape(r.revision || ''),
      r.reason || '',
      r.files.map((f) => `- ${f.width}×${f.height} · SHA-256 ${f.hash}`).join('\n'),
    )
    const grid = [['Judge', ...keys, 'Blind pick'], Array(keys.length + 2).fill('---')]
    scores(r).forEach((a, i) => {
      const c = r.tasks.find((t) => t.judge === i && t.kind === 'compare')
      grid.push([
        escape(p.judges[i].name),
        ...keys.map((k) => a?.scores[k] ?? '—'),
        c?.winner || (c ? 'pending' : '—'),
      ])
    })
    lines.push(grid.map((row) => '| ' + row.join(' | ') + ' |').join('\n'))
    for (const t of r.tasks) {
      lines.push(
        `**${escape(p.judges[t.judge].name)} · ${t.kind}** — ${escape(t.answer?.verdict || 'Pending')}`,
      )
      for (const f of t.answer?.findings || [])
        lines.push(`- ${f.severity} · ${escape(f.issue)} → ${escape(f.fix)}`)
    }
    for (const d of r.regressions || [])
      lines.push(`- Outside tolerance · ${escape(d.judge)} / ${escape(d.key)} ${d.change}`)
  }
  if (p.mode === 'climb')
    lines.push(
      '## Behavior checks',
      Object.entries(p.checks)
        .map(([k, v]) => `- ${k} — ${v.result} ${escape(v.note)}`)
        .join('\n') || 'Not recorded',
    )
  lines.push(
    '## Event history',
    p.events.map((e) => '- ' + e.at + ' · ' + escape(e.what)).join('\n'),
  )
  return lines.join('\n\n')
}
