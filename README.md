# Framejury

**Would you ship a redesign that won the vote but made the price harder to read?**

Framejury is a full-stack design review tool. Reviewers score screenshots independently, then pick between two unlabeled variants. A strict majority can still lose if a single score drops more than the panel's measured variation. The previous version stays selected. A separate local runner can undo the losing Git commit.

![Framejury showing the checkout, score trend, blind picks and reviewer comments](docs/workspace.png)

## Try it in five minutes

Use Node.js 24, npm and Git. From the extracted project directory run the following commands.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). No paid account, key or database setup is needed. The local default is SQLite. The same server supports MySQL 8.4.

1. Explore **Studio checkout**. These are fictional replies applied to real screenshots of the included checkout fixture. Drag **Split**, switch rounds, inspect **Council**, then export the report.
2. Click **New review**, create an account and click **New review** again. Choose **Single review**. Use a screenshot from `client/assets`.
3. Keep the four default criteria and one manual seat for a practice run. Open **Get packet & reply**. For a real assessment, send only that ZIP's contents to the designated independent reviewer. Use a fresh conversation for each task.
4. For practice only, paste the example below. Save it and reload. The same decision should return from the database.

```json
{
  "scores": {"Clarity": 8, "Hierarchy": 8, "Trust": 8, "Contrast": 8, "overall": 8},
  "verdict": "The monthly total is visible before payment.",
  "findings": [{"severity":"low","issue":"Small footer","fix":"Increase the footer size."}]
}
```

## What it does

| Capability | Implementation |
| --- | --- |
| Review once | One independent ballot per judge, with issues and fixes. |
| Full climb | Two baseline passes, 3–5 fixed criteria, 1–5 judges and 1–12 candidate rounds. The default budget is four. |
| Retry and resume | Save each ballot independently. Refresh the dashboard or read CLI status without triggering model calls. Failed tasks can be retried. |
| Blind preference | A new random order per judge, stable across retries. Each score request is separate from its comparison. |
| Model choice | Manual ZIP packets or explicitly configured OpenAI, Anthropic and Gemini vision APIs. No model is selected automatically. |
| Change control | Review state keeps the last winner. The opt-in local runner uses a separate Git worktree and verifies the reverted tree. |
| Final checks | Record five human behavior checks, including failures, before closing a climb. |
| Data portability | Download a human-readable Markdown report or machine-readable JSON audit record. Export excludes image data. |

### The decision in numbers

Start with 1 as the minimum noise allowance. For every judge and every score, including overall, compare two passes on the same screenshots. The largest absolute difference sets the allowance. Baseline B supplies the initial reference scores.

Suppose the allowance is 1. Two of three judges prefer a candidate. One judge lowers trust from 8 to 6. The two-point drop breaks the rule, so Framejury rejects the change. A drop to 7 would be inside the allowance. The trend line shows averages for context. It never decides the winner.

Two consecutive losses pause the climb. A kept screen with every overall score at least 9 and zero high findings, or an exhausted budget, leads to the behavior checks. A one-pass review ends after its last score.

## Architecture

```mermaid
flowchart TD
  UI[React dashboard] --> API[Express API]
  CLI[Local CLI] --> API
  CLI --> G[Git worktree and Playwright]
  API --> E[Decision engine]
  API --> DB[(MySQL or SQLite)]
  API --> M[Selected vision providers]
  UI --> F[Manual judge packets]
  P[Pages build] --> E
  P --> I[(IndexedDB)]
```

The app is written in JavaScript. React manages view state. Express owns authorization, evidence validation and model calls. A shared module implements scoring. MySQL transactions serialize competing updates to the same review. The browser-only edition reuses the rule engine locally.

## Run and verify

| Command | Result |
| --- | --- |
| `npm test` | Decision, API, access-control, concurrency and provider contract tests |
| `npx playwright install chromium` | Install a browser for capture, UI tests and the Git example |
| `npm run demo:git` | Use a disposable repository and simulated replies to demonstrate a real revert |
| `npm run build` then `npm start` | Build and serve the full app on a single origin |
| `npm run test:ui` | Exercise the preceding full build in Chromium |
| `npm run build:pages` | Replace `dist` with the local-only GitHub Pages edition |
| `npm run test:ui -- --pages` | Exercise that browser-only build |
| `npm run portable` | Write the single-file offline demo to `portable/Framejury-Demo.html` |

Build the correct edition before serving it. Both main build commands overwrite `dist`.

## Documentation

- [Guided implementation and file map](docs/LEARN.md)
- [Running a council, command line, Git and model setup](docs/OPERATIONS.md)
- [GitHub, Pages and full-stack deployment](docs/DEPLOY.md)
- [Mobile preview](docs/mobile.png)

## Scope and attribution

The workflow is inspired by [amElnagdy/design-hillclimb](https://github.com/amElnagdy/design-hillclimb). Framejury is an independent implementation of that review method with an API, browser workspace, SQL storage, local automation and a Pages edition. It does not install or require the original skill or delegate-skills. Manual replies rely on the operator to keep judges independent. The app cannot prove who supplied pasted JSON.

A review describes visible evidence. It cannot establish accessibility compliance or real user conversion. The Git runner must be explicitly linked to a local repository. The web server has no endpoint to run commands on that repository. See the deployment notes before exposing the server publicly.
