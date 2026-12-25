import { createProject, submit, candidate, last, act, checks } from '../shared/engine.js'
import first from './assets/checkout-1.png'
import second from './assets/checkout-2.png'
import third from './assets/checkout-3.png'
const hashes = [
  'fbe96c197228569da813ef9c8968ed2d6d6e7057575563819a917fa3f7b0ec9e',
  '33fef2f076dd7a79d7b81ba3ed5b00584f63efe73f16b7d8b212fae325f596ba',
  'a534188c064ecc6f77c15d2f9b2253b157445215ee5ae8addc42e162a3bbbb4d',
]
export const sampleImages = Object.fromEntries(
  hashes.map((hash, i) => [hash, [first, second, third][i]]),
)
const image = (n) => [{ hash: hashes[n], width: 1000, height: 630 }]
export function sample() {
  const p = createProject(
    {
      name: 'Studio checkout',
      mode: 'climb',
      budget: 2,
      brief:
        'Help visitors understand the monthly cost and subscribe to a design studio in one step.',
      locked: 'Keep the two-column layout and the Forma identity.',
      criteria: ['Clarity', 'Hierarchy', 'Trust', 'Contrast'],
      judges: ['Atlas', 'Nova', 'Lumen'].map((name) => ({ provider: 'manual', name })),
    },
    image(0),
  )
  p.id = 'sample'
  p.sample = true
  const replies = [
    [6, 6, 5],
    [6, 5, 5],
    [7, 7, 8],
    [9, 9, 8],
  ]
  const findings = [
    [
      'The button hides the price.',
      'The illustration crowds the plan.',
      'The billing interval is missing.',
    ],
    [
      'Repeat the monthly price on the button.',
      'Reduce the flower and align the summary.',
      'Show the cancellation terms before payment.',
    ],
    [
      'The button omits the billing interval.',
      'The footer is too faint to read comfortably.',
      'Cancellation details get lost below the action.',
    ],
    [
      'The monthly price is clear at both decision points.',
      'The stronger button gives the page a clear focal point.',
      'The subscription terms are easier to find, but the footer still feels small.',
    ],
  ]
  for (let n = 0; n < 4; n++) {
    if (n >= 2)
      candidate(
        p,
        image(n - 1),
        n === 2
          ? 'Added the plan details, a priced action and cancellation text.'
          : 'Repeated the billing interval, darkened the button and increased footer contrast.',
      )
    const r = last(p)
    for (const task of r.tasks) {
      const j = task.judge,
        overall = replies[n][j],
        verdict = findings[n][j]
      const pick = task.order?.indexOf(n === 3 && j === 2 ? 'kept' : 'new') === 0 ? 'A' : 'B'
      const issue = n < 3 || j === 2
      submit(
        p,
        task.id,
        task.kind === 'compare'
          ? {
              pick,
              verdict:
                n === 3 && j === 2 ? 'I prefer the warmer accent on the payment button.' : verdict,
            }
          : {
              verdict,
              scores: {
                Clarity: overall,
                Hierarchy: overall + (j === 1 ? 1 : 0),
                Trust: overall - (j === 2 ? 1 : 0),
                Contrast: overall - (n === 2 ? 1 : 0),
                overall,
              },
              findings: issue
                ? [
                    {
                      severity: n < 2 ? 'high' : n === 2 ? 'medium' : 'low',
                      issue: verdict,
                      fix:
                        n === 3
                          ? 'Increase the footer to 16 px.'
                          : n < 2
                            ? findings[1][j]
                            : 'Clarify the recurring charge and increase contrast.',
                    },
                  ]
                : [],
            },
      )
    }
  }
  for (const item of checks)
    act(p, 'check', { item, result: 'pass', note: 'Illustrative check only.' })
  act(p, 'close')
  return p
}
