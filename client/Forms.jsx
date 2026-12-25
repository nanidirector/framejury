import React, { useState, useRef, useEffect } from 'react'
import { UploadCloud, Download, X, Plus, Trash2, ArrowRight } from 'lucide-react'
import { readFiles, exportPacket, jobFor } from './api.js'
import { checks } from '../shared/engine.js'

export function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}
function Upload() {
  return (
    <label className="upload">
      <UploadCloud /> Screenshots in viewport order
      <input required name="images" type="file" multiple accept="image/png,image/jpeg,image/webp" />
      <small>1–3 PNG, JPEG or WebP files · 4 MB each · remove sensitive information</small>
    </label>
  )
}
export function Setup({ session, onCreate }) {
  const [mode, setMode] = useState('climb')
  const [judges, set] = useState([{ name: 'Judge 1', provider: 'manual' }])
  const options = [{ provider: 'manual' }, ...session.models]
  const replace = (i, j) => set(judges.map((a, k) => (k === i ? j : a)))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget
        onCreate(async () => ({
          name: f.elements.namedItem('name').value,
          mode,
          brief: f.brief.value,
          locked: f.locked.value,
          criteria: f.criteria.value.split(',').map((x) => x.trim()),
          judges,
          budget: Number(f.budget?.value || 4),
          images: await readFiles(f.images.files),
        }))
      }}
    >
      <div className="segments">
        {['climb', 'review'].map((m) => (
          <button type="button" key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>
            {m === 'climb' ? 'Full climb' : 'Single review'}
          </button>
        ))}
      </div>
      <small>
        {mode === 'climb'
          ? 'Score twice, then compare each revision against the last kept version.'
          : 'One score per judge. No proposed changes or automatic edits.'}
      </small>
      <label>
        Review name
        <input name="name" required maxLength={70} placeholder="Pricing page" />
      </label>
      <label>
        Goal and audience
        <textarea
          required
          name="brief"
          minLength={8}
          maxLength={1800}
          placeholder="What should a visitor be able to do?"
        />
      </label>
      <label>
        Settled decisions
        <input name="locked" placeholder="What should judges leave alone?" maxLength={600} />
      </label>
      <label>
        Criteria · 3–5, separated by commas
        <input name="criteria" required defaultValue="Clarity, Hierarchy, Trust, Contrast" />
      </label>
      {mode === 'climb' && (
        <label>
          Round budget
          <input type="number" defaultValue="4" required min="1" max="12" name="budget" />
        </label>
      )}
      <b>Council</b>
      <small>
        Use one independent reviewer per seat. Three different model providers are ideal. A manual
        seat needs a reply from a reviewer you choose.
      </small>
      {judges.map((j, i) => (
        <div className="row" key={i}>
          <input
            aria-label={'Judge ' + (i + 1)}
            required
            maxLength={38}
            value={j.name}
            onChange={(e) => replace(i, { ...j, name: e.target.value })}
          />
          <select
            aria-label={'Provider ' + (i + 1)}
            value={j.provider}
            onChange={(e) =>
              replace(i, { name: j.name, ...options.find((o) => o.provider === e.target.value) })
            }
          >
            {options.map((o) => (
              <option key={o.provider} value={o.provider}>
                {o.model ? o.provider + ' · ' + o.model : 'Manual'}
              </option>
            ))}
          </select>
          {judges.length > 1 && (
            <button
              type="button"
              aria-label="Remove judge"
              className="icon"
              onClick={() => set(judges.filter((a, k) => i !== k))}
            >
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {judges.length < 5 && (
        <button
          type="button"
          onClick={() =>
            set([...judges, { provider: 'manual', name: 'Judge ' + (judges.length + 1) }])
          }
        >
          <Plus /> Add judge
        </button>
      )}
      <Upload />
      <small>
        Brief, council and criteria lock on creation.{' '}
        {session.local
          ? 'This demo saves data in this browser only.'
          : 'Only the Run button sends evidence to a configured AI provider.'}
      </small>
      <button className="primary">
        Create review <ArrowRight />
      </button>
    </form>
  )
}
export function Candidate({ create, p }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget
        create(async () => ({ note: f.note.value, images: await readFiles(f.images.files) }))
      }}
    >
      <label>
        What changed?
        <textarea name="note" required maxLength={500} />
      </label>
      <p>
        Match the kept frame sizes in order ·{' '}
        {p.rounds[p.kept].files.map((f) => f.width + '×' + f.height).join(', ')}
      </p>
      <Upload />
      <small>
        Submitting screenshots updates the review. The local Git runner handles code reversions
        separately.
      </small>
      <button className="primary">Start blind round</button>
    </form>
  )
}
export function Auth({ session, send }) {
  const [newUser, set] = useState(false)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = e.currentTarget
        send(newUser ? 'register' : 'login', { email: f.email.value, password: f.password.value })
      }}
    >
      <label>
        Email
        <input type="email" required name="email" autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          required
          minLength={10}
          maxLength={128}
          type="password"
          autoComplete={newUser ? 'new-password' : 'current-password'}
        />
      </label>
      <small>Use 10 to 128 characters. Your reviews are private to this account.</small>
      <button className="primary">{newUser ? 'Create account' : 'Sign in'}</button>
      {session.registration && (
        <button type="button" onClick={() => set(!newUser)}>
          {newUser ? 'I already have an account' : 'Create a new account'}
        </button>
      )}
    </form>
  )
}
export function Manual({ p, task, action, perform }) {
  const [value, set] = useState('')
  const [template] = useState(() => jobFor(p, task).template)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        action('reply', () => ({ taskId: task.id, answer: JSON.parse(value) }))
      }}
    >
      <p>
        Send this packet only to <b>{p.judges[task.judge].name}</b> in a fresh session. Attach the
        images and brief. Keep each comparison separate from the scoring conversation.
      </p>
      <button type="button" onClick={() => perform(() => exportPacket(p, task), false)}>
        <Download /> Download private packet
      </button>
      <label>
        Import their reply
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files[0]
            if (f)
              perform(async () => {
                if (f.size > 48000) throw Error('Reply too large.')
                set(await f.text())
              }, false)
          }}
        />
      </label>
      <label>
        Or paste their JSON
        <textarea
          rows="11"
          required
          maxLength="48000"
          className="mono"
          value={value}
          placeholder={JSON.stringify(template, null, 2)}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <small>Example values are placeholders. Saved votes cannot be replaced.</small>
      <button className="primary">Save reply</button>
    </form>
  )
}
export function Behavior({ p, action }) {
  return (
    <div className="panel pad">
      <h2>Behavior checks</h2>
      <p>
        Test the kept build with a keyboard, a pointer and different viewport sizes. Record failures
        explicitly.
      </p>
      {checks.map((c) => (
        <form
          className="check"
          key={c + JSON.stringify(p.checks[c])}
          onSubmit={(e) => {
            e.preventDefault()
            const f = e.currentTarget
            action('check', () => ({ item: c, result: f.result.value, note: f.note.value }))
          }}
        >
          <b>{c}</b>
          {p.phase === 'checks' ? (
            <>
              <select
                name="result"
                aria-label={'Result for ' + c}
                required
                defaultValue={p.checks[c]?.result || ''}
              >
                <option value="">Result</option>
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
              </select>
              <input
                placeholder="Notes required for failure"
                aria-label={'Notes for ' + c}
                name="note"
                defaultValue={p.checks[c]?.note}
              />
              <button>Save</button>
            </>
          ) : (
            <span>
              {p.checks[c]?.result || 'Pending'} · {p.checks[c]?.note}
            </span>
          )}
        </form>
      ))}
      {p.phase === 'checks' && (
        <button
          className="primary"
          disabled={!checks.every((c) => p.checks[c])}
          onClick={() => action('close')}
        >
          Complete review
        </button>
      )}
    </div>
  )
}
