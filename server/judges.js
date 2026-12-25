import { packet } from '../shared/brief.js'
import { ensure, last, submit } from '../shared/engine.js'
import { verify } from './images.js'

export function available(env, accountId) {
  const permitted = (env.MODEL_USERS || '')
    .split(',')
    .map((x) => x.toLowerCase().trim())
    .includes(accountId)
  if (!permitted) return []
  return ['openai', 'anthropic', 'gemini'].flatMap((provider) => {
    const prefix = provider.toUpperCase()
    const model = env[prefix + '_MODEL']
    return env[prefix + '_API_KEY'] && model ? [{ provider, model }] : []
  })
}
// Each invocation is a new, independent conversation with exactly one model.
export async function ask(judge, job, env, send = fetch) {
  const { provider, model } = judge,
    key = env[provider.toUpperCase() + '_API_KEY']
  const headers = { 'Content-Type': 'application/json' }
  let url, body, extract
  const parts = [
    { text: job.prompt },
    ...job.images.flatMap((i) => [{ text: i.name }, { data: i.data }]),
  ]
  if (provider === 'openai') {
    headers.Authorization = 'Bearer ' + key
    url = 'https://api.openai.com/v1/responses'
    body = {
      model,
      store: false,
      input: [
        {
          role: 'user',
          content: parts.map((x) =>
            x.text
              ? { type: 'input_text', text: x.text }
              : { type: 'input_image', image_url: 'data:image/png;base64,' + x.data },
          ),
        },
      ],
    }
    extract = (x) =>
      x.output.flatMap((i) => i.content || []).find((i) => i.type === 'output_text')?.text
  } else if (provider === 'anthropic') {
    headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    url = 'https://api.anthropic.com/v1/messages'
    body = {
      model,
      max_tokens: 2400,
      messages: [
        {
          role: 'user',
          content: parts.map((x) =>
            x.text
              ? { type: 'text', text: x.text }
              : {
                  type: 'image',
                  source: { type: 'base64', media_type: 'image/png', data: x.data },
                },
          ),
        },
      ],
    }
    extract = (x) => x.content.find((i) => i.type === 'text')?.text
  } else {
    ensure(provider === 'gemini', 'Unsupported model.')
    headers['x-goog-api-key'] = key
    url =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) +
      ':generateContent'
    body = {
      contents: [
        {
          parts: parts.map((x) =>
            x.text ? x : { inline_data: { mime_type: 'image/png', data: x.data } },
          ),
        },
      ],
      generationConfig: { responseMimeType: 'application/json' },
    }
    extract = (x) => x.candidates[0].content.parts.map((p) => p.text).join('')
  }
  const res = await send(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  })
  ensure(res.ok, 'Provider returned HTTP ' + res.status + '. Check model access and quota.')
  const answer = extract(await res.json())
  return JSON.parse(
    answer
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, ''),
  )
}
export async function runTask(db, user, id, taskId, env, call = ask) {
  const lease = { id: crypto.randomUUID(), expires: Date.now() + 100000 }
  const lane = (p) => last(p).tasks.find((t) => t.id === taskId)
  const p = await db.update(user.id, id, (p) => {
    const t = lane(p)
    ensure(
      t && !t.answer && !(t.lease?.expires > Date.now()),
      'Already complete or in progress.',
      409,
    )
    const j = p.judges[t.judge]
    ensure(
      available(env, user.id).some((a) => a.provider === j.provider && a.model === j.model),
      'Original model unavailable. No call made.',
      403,
    )
    t.lease = lease
    delete t.error
  })
  // Never hold a database lock over a network call.
  let answer, issue
  try {
    const task = lane(p),
      job = packet(p, task)
    for (const img of job.images) {
      img.data = verify(await db.image(user.id, id, img.hash), img.hash).toString('base64')
      delete img.hash
    }
    answer = await call(p.judges[task.judge], job, env)
  } catch (e) {
    issue = e.status ? e.message : 'No usable reply. Check access, timeout or output format.'
  }
  return db.update(user.id, id, (current) => {
    const t = lane(current)
    ensure(t?.lease?.id === lease.id, 'A newer attempt owns this task.', 409)
    delete t.lease
    if (issue) {
      t.error = issue
      return
    }
    try {
      submit(current, taskId, answer)
    } catch (e) {
      t.error = e.status ? e.message : 'Invalid model response.'
    }
  })
}
