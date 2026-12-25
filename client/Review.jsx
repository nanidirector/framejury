import React, { useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Expand,
  Users,
  ShieldCheck,
  Layers3,
  ArrowLeftRight,
  Image as ImageIcon,
  CircleCheck,
  Clock,
} from 'lucide-react'
import { average } from '../shared/report.js'
import { last, scores } from '../shared/engine.js'
import { imageUrl } from './api.js'
import { Behavior } from './Forms.jsx'

function Trend({ p, n }) {
  const values = p.rounds
    .slice(0, n + 1)
    .map(average)
    .filter((x) => x !== null)
  if (values.length < 2) return null
  const path = values.map((a, i) => [4 + (i * 94) / (values.length - 1), 40 - (a - 1) * 3.9])
  return (
    <svg
      viewBox="0 0 102 46"
      className="trend"
      aria-label={'Scores over time ' + values.join(', ')}
    >
      <defs>
        <linearGradient id="fill" x2="0" y2="1">
          <stop stopColor="#31ae86" stopOpacity=".26" />
          <stop offset="1" stopColor="#31ae86" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={[[4, 45], ...path, [98, 45]].join(' ')} fill="url(#fill)" />
      <polyline fill="none" stroke="#078767" strokeWidth="2.5" points={path.join(' ')} />
      {path.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.4" fill="#078767" stroke="white" strokeWidth="1.4" />
      ))}
    </svg>
  )
}
function Stats({ p, r, n }) {
  const avg = average(r),
    ref = average(p.rounds[r.previous ?? 0])
  const delta = avg !== null && ref !== null ? (avg - ref).toFixed(1) : null
  const all = r.tasks.filter((t) => t.kind === 'compare')
  const done = r.tasks.filter((t) => t.answer).length
  return (
    <div className="stats">
      <div>
        <small>Overall score</small>
        <div className="stat">
          <strong>{avg?.toFixed(1) ?? '—'}</strong>
          <span>/ 10</span>
          {Number(delta) !== 0 && (
            <em>
              {delta > 0 ? '+' : ''}
              {delta}
            </em>
          )}
        </div>
        <Trend p={p} n={n} />
      </div>
      <div>
        <small>{all.length ? 'Blind preference' : 'Replies collected'}</small>
        <div className="stat">
          <strong>{all.length ? (r.votes ?? '—') : done}</strong>
          <span>/ {all.length || r.tasks.length}</span>
          <div className="bubbles">
            {(all.length ? all : r.tasks).map((t, i) => (
              <i
                title={t.winner || 'Reply'}
                className={t.winner === 'new' || (!all.length && t.answer) ? 'yes' : ''}
                key={i}
              >
                {t.winner === 'new' || (!all.length && t.answer) ? (
                  <Check />
                ) : t.winner === 'kept' ? (
                  'K'
                ) : t.winner === 'tie' ? (
                  '='
                ) : (
                  '·'
                )}
              </i>
            ))}
          </div>
        </div>
      </div>
      <div>
        <small>{p.mode === 'review' ? 'Judges' : 'Noise allowance'}</small>
        <div className="stat">
          <strong>
            {p.mode === 'review'
              ? p.judges.length
              : p.noise === null || n === 0
                ? '—'
                : '±' + p.noise}
          </strong>
          <span>{p.mode === 'review' ? 'independent' : 'pts'}</span>
          <ShieldCheck className="shield" />
        </div>
      </div>
    </div>
  )
}
function Evidence({ p, r, open }) {
  const [view, set] = useState('Current'),
    [size, choose] = useState(0),
    [split, move] = useState(50)
  const prior = p.rounds[r.previous]
  const src = (frame) => imageUrl(p, frame.files[size].hash)
  return (
    <section className="panel evidence">
      <header>
        <h3>
          <ImageIcon /> Screen evidence
        </h3>
        <button
          aria-label="Enlarge screen"
          className="icon"
          onClick={() => open({ type: 'image', url: src(view === 'Prior' ? prior : r) })}
        >
          <Expand />
        </button>
      </header>
      <div className="paper">
        <div className="screen">
          <img alt={r.label + ' screenshot'} src={src(view === 'Prior' ? prior : r)} />
          {view === 'Split' && (
            <>
              <img
                alt="Previous kept screenshot"
                className="overlay"
                style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                src={src(prior)}
              />
              <div className="divider" style={{ left: split + '%' }}>
                <ArrowLeftRight />
              </div>
              <input
                type="range"
                min="0"
                max="100"
                aria-label="Before and after"
                value={split}
                onChange={(e) => move(+e.target.value)}
              />
            </>
          )}
        </div>
      </div>
      <footer>
        {r.files.length > 1 ? (
          <select aria-label="Viewport" value={size} onChange={(e) => choose(+e.target.value)}>
            {r.files.map((f, i) => (
              <option key={i} value={i}>
                {i + 1} · {f.width} × {f.height}
              </option>
            ))}
          </select>
        ) : (
          <small className="mono">
            {r.files[0].width} × {r.files[0].height}
          </small>
        )}
        {prior && (
          <div className="segments">
            {['Prior', 'Split', 'Current'].map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => set(v)}>
                {v}
              </button>
            ))}
          </div>
        )}
      </footer>
    </section>
  )
}
function Verdicts({ p, r, go }) {
  return (
    <section className="panel verdicts">
      <header>
        <h3>
          <Users /> Council verdicts
        </h3>
        <small>
          {p.judges.length} {p.judges.length === 1 ? 'judge' : 'judges'}
        </small>
      </header>
      {scores(r).map((s, i) => (
        <div key={i} className="judge">
          <div className={'avatar a' + i}>{p.judges[i].name[0]}</div>
          <div>
            <h4>
              {p.judges[i].name}
              <span>{s ? s.scores.overall + ' / 10' : 'Pending'}</span>
            </h4>
            <p>{s?.verdict || 'Waiting for an independent score.'}</p>
            {r.tasks
              .filter((t) => t.judge === i && t.winner)
              .map((t) => (
                <small key={t.id} className={'pick ' + t.winner}>
                  {t.winner === 'new'
                    ? '✓ Preferred candidate'
                    : t.winner === 'kept'
                      ? 'Preferred prior version'
                      : 'No preference'}
                </small>
              ))}
          </div>
        </div>
      ))}
      <button onClick={go} className="link">
        View all findings <ChevronRight />
      </button>
    </section>
  )
}
function Tasks({ p, r, action, open }) {
  const tasks = r.tasks.filter((t) => !t.answer)
  if (!tasks.length) return null
  return (
    <section className="panel pad">
      <h3>
        <Clock /> {tasks.length} pending {tasks.length === 1 ? 'reply' : 'replies'}
      </h3>
      <p>
        Completed votes are locked. Run sends the brief and screenshots to the selected provider and
        may incur charges.
      </p>
      {tasks.map((t) => {
        const j = p.judges[t.judge]
        const manual = j.provider === 'manual'
        return (
          <div key={t.id} className="task">
            <span>
              <b>{j.name}</b> · {t.kind === 'compare' ? 'Blind pick' : 'Score'}
              <small>{manual ? 'Manual packet' : j.provider + ' / ' + j.model}</small>
              {t.error && <small className="error">{t.error}</small>}
            </span>
            <button
              disabled={t.lease?.expires > Date.now()}
              onClick={() =>
                manual ? open({ type: 'reply', task: t }) : action('run', () => ({ taskId: t.id }))
              }
            >
              {manual
                ? 'Get packet & reply'
                : t.error
                  ? 'Retry'
                  : t.lease?.expires > Date.now()
                    ? 'Running…'
                    : 'Run'}{' '}
              <ChevronRight />
            </button>
          </div>
        )
      })}
    </section>
  )
}
function Council({ p, r }) {
  return (
    <>
      <section className="panel pad">
        <h3>
          <Users /> Scores by judge
        </h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Judge</th>
                {[...p.criteria, 'Overall', 'Blind pick'].map((k, i) => (
                  <th key={i}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scores(r).map((s, i) => (
                <tr key={i}>
                  <th>{p.judges[i].name}</th>
                  {[...p.criteria, 'overall'].map((k) => (
                    <td key={k}>{s?.scores[k] ?? '—'}</td>
                  ))}
                  <td>
                    {r.tasks.find((t) => t.kind === 'compare' && t.judge === i)?.winner || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {r.regressions?.map((d) => (
          <p className="error" key={d.judge + d.key}>
            {d.judge} · {d.key} dropped {Math.abs(d.change)} points
          </p>
        ))}
      </section>
      {p.judges.map((j, i) => {
        const vote = scores(r)[i],
          pick = r.tasks.find((t) => t.kind === 'compare' && t.judge === i)
        return (
          <div key={i} className="panel pad">
            <h3>
              <span className={'avatar a' + i}>{j.name[0]}</span>
              {j.name}
              <small>{j.model}</small>
            </h3>
            <p>{vote?.verdict || 'Awaiting score'}</p>
            {vote?.findings.map((f, i) => (
              <div className="finding" key={i}>
                <span className={'pill ' + f.severity}>{f.severity}</span> <b>{f.issue}</b>
                <p>{f.fix}</p>
              </div>
            ))}
            {pick?.answer && (
              <p>
                <b>Blind choice {pick.answer.pick}</b> · {pick.answer.verdict}
              </p>
            )}
          </div>
        )
      })}
    </>
  )
}
export default function Review({ p, open, action, busy }) {
  const [round, select] = useState(null),
    [tab, go] = useState('Overview')
  const n = round ?? p.rounds.length - 1,
    r = p.rounds[n],
    current = last(p) === r
  return (
    <>
      <div className="title">
        <div>
          <div className="eyebrow">
            <Layers3 />
            {p.mode === 'climb' ? 'Design climb' : 'Council review'}{' '}
            {p.sample && <span>· Sample data</span>}
          </div>
          <h1>{p.name}</h1>
        </div>
        <div className="row">
          <select
            aria-label="Review round"
            className="roundselect"
            value={n}
            onChange={(e) => {
              select(+e.target.value === p.rounds.length - 1 ? null : +e.target.value)
              go('Overview')
            }}
          >
            {p.rounds.map((r, i) => (
              <option key={i} value={i}>
                {r.label} · {r.decision}
              </option>
            ))}
          </select>
          {current && p.phase === 'ready' && (
            <button className="primary" onClick={() => open({ type: 'candidate' })}>
              Add candidate
            </button>
          )}
        </div>
      </div>
      <p className="description">{p.brief}</p>
      <Stats {...{ p, r, n }} />
      <nav className="tabs">
        {['Overview', 'Council', 'History', ...(p.mode === 'climb' ? ['Behavior'] : [])].map(
          (name) => (
            <button className={name === tab ? 'selected' : ''} key={name} onClick={() => go(name)}>
              {name}
            </button>
          ),
        )}
      </nav>
      <fieldset disabled={busy}>
        {tab === 'Overview' ? (
          <>
            {current && p.phase === 'pending' && <Tasks {...{ p, r, action, open }} />}
            {current && p.phase === 'paused' && (
              <div className="notice">
                Two consecutive reversions. Review the findings before continuing.
                <button onClick={() => action('resume')}>Resume</button>
              </div>
            )}
            {current && p.phase === 'checks' && (
              <div className="notice">
                {p.reason}
                <button onClick={() => go('Behavior')}>Run behavior checks</button>
              </div>
            )}
            <div className="pair">
              <Evidence key={n} {...{ p, r, open }} />
              <Verdicts {...{ p, r }} go={() => go('Council')} />
            </div>
            <section className="panel pad result">
              <div className="row">
                <span className={'pill ' + r.decision}>
                  {r.decision === 'kept' && <CircleCheck />}
                  {r.decision}
                </span>{' '}
                <b>{r.reason || r.label}</b>
              </div>
              {r.note && <p>{r.note}</p>}
              {p.reason && current && (
                <small>
                  {p.reason} · {p.phase}
                </small>
              )}
              {r.decision === 'reverted' && (
                <p>
                  The previous frame stays selected. For code changes, confirm the revert in the
                  local runner.
                </p>
              )}
              {current && ['paused', 'ready'].includes(p.phase) && (
                <button onClick={() => action('finish')}>End climb & check behavior</button>
              )}
            </section>
            <details className="panel pad">
              <summary>Review setup and evidence</summary>
              <p>Settled · {p.locked || 'None'}</p>
              <p>
                {p.criteria.join(' · ')} · {p.mode === 'review' ? 'One pass' : p.budget + ' rounds'}
              </p>
              <small>Review ID</small>
              <code>{p.id}</code>
              {r.files.map((f, i) => (
                <p key={i} className="mono">
                  PNG SHA-256 · {f.hash}
                </p>
              ))}
              {r.revision && <p>Commit · {r.revision}</p>}
            </details>
          </>
        ) : tab === 'Council' ? (
          <Council {...{ p, r }} />
        ) : tab === 'History' ? (
          <section className="panel pad">
            <h3>Round history</h3>
            {p.rounds.map((a, i) => (
              <button
                key={i}
                className="history"
                onClick={() => {
                  select(i === p.rounds.length - 1 ? null : i)
                  go('Overview')
                }}
              >
                {a.label}
                <span className={'pill ' + a.decision}>{a.decision}</span>
                <span>{average(a) ?? '—'} / 10</span>
                <ArrowUpRight />
              </button>
            ))}
            <h3>Activity</h3>
            {[...p.events].reverse().map((e, i) => (
              <p key={i}>
                <small>{new Date(e.at).toLocaleString()}</small> {e.what}
              </p>
            ))}
          </section>
        ) : (
          <Behavior {...{ p, action }} />
        )}
      </fieldset>
    </>
  )
}
