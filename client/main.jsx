import React, { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  PanelLeft,
  Download,
  RefreshCw,
  LogOut,
  BookOpen,
  Layers,
  UserRound,
  ChevronRight,
  FlaskConical,
  Trash2,
  FileText,
  Menu,
  X,
} from 'lucide-react'
import { sample } from './sample.js'
import { api, pages, download } from './api.js'
import { report } from '../shared/report.js'
import Review from './Review.jsx'
import { Modal, Setup, Candidate, Auth, Manual } from './Forms.jsx'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'

const titles = {
  new: 'New review',
  auth: 'Private workspace',
  candidate: 'Add a candidate',
  reply: 'Manual review',
  image: 'Screen evidence',
  help: 'How Framejury works',
  export: 'Export report',
  remove: 'Delete review?',
  account: 'Your account',
}
const example = sample()
function App() {
  const [session, setSession] = useState({}),
    [reviews, setReviews] = useState([]),
    [p, set] = useState(example)
  const [modal, show] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [menu, expand] = useState(false)
  const open = (m) => {
    fail('')
    show(m)
    expand(false)
  }
  async function perform(fn, close = true) {
    if (busy) return
    wait(true)
    fail('')
    try {
      await fn()
      if (close) open(null)
    } catch (e) {
      fail(e.message || 'Unable to process request.')
    } finally {
      wait(false)
    }
  }
  async function load(id) {
    const s = await api('/session')
    setSession(s)
    const list = s.user ? await api('/reviews') : []
    setReviews(list)
    const selected = id ?? location.hash.slice(1)
    const value = list.find((item) => item.id === selected) || (!selected && list[0])
    set(value ? await api('/reviews/' + value.id) : example)
    history.replaceState(null, '', '#' + (value?.id || 'sample'))
  }
  useEffect(() => {
    perform(() => load())
  }, [])
  const path = '/reviews/' + p.id
  const action = (name, data = () => ({})) =>
    perform(async () => {
      const updated = await api(path + '/' + name, await data())
      open(null)
      set(updated)
      setReviews(await api('/reviews'))
    })
  const panel = modal?.type
  const banner = error && (
    <div className="error notice" role="alert">
      {error}
      <button className="icon" aria-label="Dismiss message" onClick={() => fail('')}>
        <X />
      </button>
    </div>
  )
  return (
    <div className={'layout ' + (menu ? 'show' : '')}>
      {menu && <button className="scrim" aria-label="Close menu" onClick={() => expand(false)} />}
      <aside>
        <div className="brand">
          <svg width="30" height="30" viewBox="0 0 32 32" fill="currentColor">
            <path d="M2 9 16 1l14 8-14 8zM2 14l14 8 14-8v6l-14 8-14-8z" />
            <path opacity=".55" d="M2 23l14 8 14-8-14 4z" />
          </svg>
          Framejury
        </div>
        <button
          disabled={busy}
          className="lime"
          onClick={() => open({ type: session.user ? 'new' : 'auth' })}
        >
          <Plus /> New review
        </button>
        <div className="asideLabel">Workspace</div>
        <div className="reviews">
          {[...reviews, example].map((item) => (
            <button
              key={item.id}
              disabled={busy}
              className={p.id === item.id ? 'active' : ''}
              onClick={() => perform(() => load(item.id))}
            >
              {item.sample ? <FlaskConical /> : <Layers />}
              <span>{item.name}</span>
            </button>
          ))}
        </div>
        <div className="bottom">
          <button onClick={() => open({ type: 'help' })}>
            <BookOpen /> How it works
          </button>
          <button
            className="account"
            onClick={() => open({ type: session.user ? 'account' : 'auth' })}
          >
            <UserRound />
            <span>{session.user?.email || 'Sign in'}</span>
            <ChevronRight />
          </button>
        </div>
      </aside>
      <main>
        <div className="bar">
          <button aria-label="Open navigation" className="icon menu" onClick={() => expand(true)}>
            <Menu />
          </button>
          <div className="crumb">
            <PanelLeft /> Reviews <ChevronRight />
            <b>{p.name}</b>
          </div>
          <div className="row">
            {busy && <small role="status">Working…</small>}
            {!p.sample && (
              <>
                <button
                  className="icon"
                  aria-label="Refresh"
                  disabled={busy}
                  onClick={() => perform(() => load(p.id))}
                >
                  <RefreshCw />
                </button>
                <button
                  aria-label="Delete review"
                  className="icon"
                  onClick={() => open({ type: 'remove' })}
                >
                  <Trash2 />
                </button>
              </>
            )}
            <button onClick={() => open({ type: 'export' })}>
              <Download /> Export report
            </button>
          </div>
        </div>
        <div className="content">
          {!modal && banner}
          <Review key={p.id} {...{ p, action, open, busy }} />
        </div>
      </main>
      {modal && (
        <Modal key={panel} title={titles[panel]} close={() => open(null)}>
          {banner}
          <fieldset disabled={busy}>
            {panel === 'auth' && (
              <Auth
                session={session}
                send={(op, data) =>
                  perform(async () => {
                    await api('/auth/' + op, data)
                    await load('')
                  })
                }
              />
            )}
            {panel === 'new' && (
              <Setup
                session={session}
                onCreate={(data) =>
                  perform(async () => {
                    const created = await api('/reviews', await data())
                    await load(created.id)
                  })
                }
              />
            )}
            {panel === 'candidate' && (
              <Candidate p={p} create={(data) => action('candidate', data)} />
            )}
            {panel === 'reply' && (
              <Manual p={p} task={modal.task} action={action} perform={perform} />
            )}
            {panel === 'image' && <img className="full" src={modal.url} alt="Selected evidence" />}
            {panel === 'account' &&
              (pages ? (
                <p>
                  Local demo. Manual reviews are saved in this browser only. Use the server edition
                  for accounts, the Git runner and provider APIs.
                </p>
              ) : (
                <>
                  <p>{session.user.email}</p>
                  <p>Account ID for model access</p>
                  <code>{session.user.id}</code>
                  <p>{session.models.length} configured providers</p>
                  <button
                    onClick={() =>
                      perform(async () => {
                        await api('/auth/logout', {})
                        await load('sample')
                      })
                    }
                  >
                    <LogOut /> Sign out
                  </button>
                </>
              ))}
            {panel === 'remove' && (
              <>
                <p>Permanently remove {p.name}, all screenshots and all replies?</p>
                <button
                  className="danger"
                  onClick={() =>
                    perform(async () => {
                      await api(path, {}, 'DELETE')
                      await load('sample')
                    })
                  }
                >
                  Delete permanently
                </button>
              </>
            )}
            {panel === 'export' && (
              <div className="stack">
                <p>
                  Every round, judge, finding, outcome and behavior check. Screenshots are excluded.
                </p>
                <button onClick={() => download('review.md', report(p))}>
                  <FileText /> Markdown report
                </button>
                <button
                  onClick={() =>
                    download(
                      'review.json',
                      JSON.stringify({ ...p, pixels: undefined }, null, 2),
                      'application/json',
                    )
                  }
                >
                  <Download /> JSON record
                </button>
              </div>
            )}
            {panel === 'help' && (
              <>
                <p>
                  Studio checkout is a read-only example with fictional replies. Use the round
                  selector, Split and History to explore the decision.
                </p>
                <h3>1. Start a review</h3>
                <p>
                  {pages
                    ? 'This Pages edition saves manual reviews in this browser.'
                    : 'Sign in or create an account.'}{' '}
                  Choose a single review or a climb. Select a fixed panel and upload the baseline.
                </p>
                <h3>2. Collect replies</h3>
                <p>
                  Send each manual packet separately to the named judge. Import the completed JSON.
                  A climb scores the same evidence twice to measure drift.
                </p>
                <h3>3. Test a change</h3>
                <p>
                  Keep screenshot sizes identical. Each judge scores the new screen and makes an
                  independent blind pick. A majority must prefer the new version and no score may
                  fall beyond the allowance.
                </p>
                <h3>4. Verify behavior</h3>
                <p>
                  Check keyboard use, focus, hover, resizing and zoom before closing the climb.
                  Export a report for your team.
                </p>
              </>
            )}
          </fieldset>
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
