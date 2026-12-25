# From a click to a Git revert

The strongest way to explain Framejury is to show a redesign that wins a vote and still loses. Run the five-minute example in the README, then trace what happened. By the end, you should be able to predict the database change before clicking **Save reply**.

## 1. Start with the problem

Imagine a checkout designer replaces **Subscribe for $24 / month** with **Continue**. Two reviewers prefer the shorter copy. A third reviewer notices that the customer can no longer tell whether the charge repeats. Counting only votes would ship that problem.

Framejury keeps two separate signals. A blind comparison measures **preference**. Scores against fixed criteria measure **regression**. A repeat score on unchanged evidence estimates how much movement could be ordinary disagreement. The panel has to clear both tests.

A practical limitation is that a particularly inconsistent judge can produce an allowance so wide that the regression check becomes weak. The product shows that number, so the operator can inspect it and start a fresh review with a clearer rubric. Two baseline passes are a heuristic. They do not establish statistical significance.

## 2. Map this to familiar Express concepts

If you have built a blog, imagine an account owns many posts and every post owns comments. Here an account owns reviews and each review owns evidence. The difference is that submitting a reply can change the state of its parent and create another round. The new reply and resulting decision must succeed together.

| Familiar responsibility | Framejury location | What would fail without it |
| --- | --- | --- |
| Route | `server/app.js` | Express would have no handler for the requested URL and method. |
| Controller | Handlers in `app.js` | JSON fields would never reach the right domain operation. |
| Model and persistence | `schema.sql` and `store.js` | Users, sessions, reviews and images would disappear on restart. |
| Business rules | `shared/engine.js` | Different clients could disagree about which candidate won. |
| View | React components under `client` | The browser would have data but no way to navigate rounds or supply replies. |

Keeping short route handlers in the API file makes each request easy to follow in a small project. With more resource types I would split authentication, evidence and reviews into routers. An extra empty controller file would add a jump without explaining a rule.

## 3. What executes at startup

1. npm reads the selected script from `package.json`. `npm run dev` starts Node in watch mode. The command `npm start` includes the production flag.
2. Node evaluates imports, then `server/index.js` reads environment variables and awaits `openStore`. A MySQL host selects a pool. Otherwise it opens an SQLite file. Table setup happens before the server listens, so a missing DB connection surfaces immediately.
3. `appFor` builds the Express middleware chain. Middleware runs in registration order. Helmet and request rules execute before protected review handlers. Session routes must be reachable before the sign-in check.
4. Vite transforms JSX for local development. In production, the browser receives the prebuilt files in `dist`. Both frontend and API use the same origin.
5. The browser parses `index.html`. The module imports React components and styles. `createRoot` attaches React to the root element. The sample is calculated locally using the real decision functions with fixture replies.
6. After the first render, `useEffect` calls `load`. The session endpoint decides whether to request a private list. The URL hash identifies the selected review on reload. Unsigned visitors see only the example.

**Experiment.** Open DevTools → Network and reload. Look for `/api/session`. Sign in and reload again. Identify the additional list, review and screenshot requests. Repeat on Pages. Those SQL-backed calls are absent because the Pages product uses IndexedDB.

## 4. Trace the most important request

Suppose the last missing reply is a blind vote. Look up `Manual` in `client/Forms.jsx` and place a breakpoint on the form submission.

### In the browser

`event.preventDefault()` stops an HTML form from navigating away. The textarea contains a string. `JSON.parse` turns it into an object and throws if the reviewer supplied prose around the JSON. The form hands a task ID and answer to the app. The UI does not ask the reviewer to calculate a winner.

`action` in `client/main.jsx` builds a path from the active review ID. The API helper converts the request object back to JSON for transport. This may seem redundant. Parsing first allows a useful validation error before the request and turns the pasted answer into one field of a larger object.

```http
POST /api/reviews/REVIEW_ID/reply
Content-Type: application/json
X-Framejury: 1

{"taskId":"TASK_ID","answer":{"pick":"B","verdict":"The monthly total is clearer."}}
```

The session cookie accompanies same-origin requests. JavaScript does not need to read its value.

### On the server

1. Express populates `req.params.id` from the URL and `req.body` from the JSON parser. The session lookup identifies the account from the cookie. A caller cannot choose the owner by adding a user ID to the request.
2. `db.update` begins a transaction and loads the review for that account. MySQL adds `FOR UPDATE` to the row read. A second writer waits for this transaction to finish.
3. The handler identifies a manual task from the latest round. It rejects a response intended for a different round or an API-managed judge. The engine rejects duplicate submissions and malformed answers.
4. `submit` saves the validated reply in the current in-memory review document. It returns early when a task is still missing. The database wrapper still saves the updated document. This is how one finished judge survives another judge's outage.
5. The final reply triggers the decision. The randomized order maps `A` or `B` to a specific version. The browser cannot simply submit `winner: "new"` to override that mapping.
6. The database serializes the new review document, updates its timestamp and commits. If validation throws, the transaction rolls back. Express sends the resulting review to the browser.
7. React replaces the previous state, closes the dialog and rerenders the new stage. A refresh now sees the same outcome because persistence completed before the success response.

**Race example.** Two tabs submit the same task. Both initially display an empty answer. The first request locks the row, saves and commits. The second sees the newly committed answer when it acquires the lock. Its request gets HTTP 409. The API test sends both requests together using `Promise.all` and expects one 200 and one 409. Disabling the button alone could never guarantee that outcome.

## 5. Work through the algorithm

### Baseline

The criteria are clarity, hierarchy and trust. The table also includes an independent overall judgment.

| Judge | Pass A | Pass B | Largest movement |
| --- | --- | --- | --- |
| A | 8, 8, 7, 8 | 8, 7, 7, 8 | 1 |
| B | 7, 7, 8, 8 | 7, 7, 8, 8 | 0 |
| C | 7, 8, 7, 7 | 7, 8, 8, 7 | 1 |

The largest absolute difference is one. The allowance is therefore 1. Even identical passes would receive the minimum allowance of 1.

### Candidate

Two of three reviewers pick the candidate. Judge C drops trust from 8 to 6. That is a change of −2. Because −2 is below −1, the engine rejects the candidate. If C had scored 7, the change would be exactly −1 and would pass this check.

```js
const majority = candidateVotes > judgeCount / 2
const tooFar = changes.some(change => change < -allowance)
const keep = majority && !tooFar
```

This condensed example is equivalent to the decision. The implementation retains a list of regressions so the report can identify the judge and criterion. A tie is counted in the denominator and does not contribute a candidate vote. The average in the UI is only a display statistic.

### State transitions

| Starting state | Event | Result |
| --- | --- | --- |
| Pending | Valid reply with outstanding tasks | Save reply and stay pending |
| Pending | Last one-pass score | Complete |
| Pending | Last score for baseline A | Open baseline B on the identical evidence |
| Pending | Last baseline B reply | Calculate noise and become ready or enter checks |
| Ready | New same-sized candidate | Create a score and a comparison for each judge |
| Pending | Last candidate reply | Keep or revert, then evaluate stop conditions |
| Paused | User explicitly resumes | Clear loss streak and become ready |
| Ready or paused | Owner ends climb | Enter manual checks |
| Checks | All five results recorded and owner closes | Complete with findings preserved |

Budget and quality stops take priority over a two-loss pause. A failed behavior check can be recorded with a note. **Complete** means the review process finished. Inspect the individual results before deciding whether the design is ready to ship.

## 6. Understand the data model

- `accounts` has one row per email. A random salt and scrypt-derived password hash are stored together. Passwords are never used as session tokens.
- `sessions` holds a hash of a random browser token, an account reference and an expiry. One account can have multiple active sessions. Logout deletes the matching row.
- `reviews` contains the owner, identifier, serialized review state and update time. The document holds criteria, judges, rounds, pending tasks, votes, decisions and checks together.
- `evidence` uses a composite key of review ID and digest. Reusing the baseline does not duplicate its bytes. Identical evidence owned by two accounts remains isolated. Foreign-key cascades remove evidence when a review is deleted.

The serialized document makes a bounded review easy to load, lock, validate and commit. The tradeoff is rewriting the whole document per vote and parsing it for the list page. At larger scale I would add separate round and ballot tables, a unique key on round, judge and task kind, indexed summary columns and private object storage for images. None of those changes are required to understand the current invariant.

Use these read-only queries on your own local development database after creating a climb.

```sql
SELECT id, updated_at,
       JSON_UNQUOTE(JSON_EXTRACT(document, '$.phase')) AS phase,
       JSON_LENGTH(JSON_EXTRACT(document, '$.rounds')) AS rounds
FROM reviews
ORDER BY updated_at DESC;

SELECT review_id, COUNT(*) AS stored_images,
       SUM(OCTET_LENGTH(pixels)) AS bytes_used
FROM evidence
GROUP BY review_id;
```

Complete baseline A. The first query should report two rounds. With one baseline screenshot, the second query should still report one image. That is a concrete explanation of evidence reuse.

## 7. File-by-file implementation map

Each row gives you a reason to open the file and a specific line of investigation. Generated dependencies and build output are deliberately excluded from source control.

### Application and shared logic

| File | Why it exists and what to trace |
| --- | --- |
| `index.html` | The browser entry point. Find the empty root and module script, then follow that script into React. |
| `client/main.jsx` | Owns session, selected review, dialogs, error handling and the busy flag. Follow `perform`, `load` and `action` to understand asynchronous UI updates. |
| `client/Forms.jsx` | Turns setup, login, upload, manual review and behavior inputs into structured actions. Native dialogs supply keyboard focus and Escape handling. |
| `client/Review.jsx` | Displays evidence, votes, scores, history and checks. The split slider clips one screenshot over another. Changing the slider never changes the saved result. |
| `client/api.js` | Chooses HTTP or local storage, reads files, downloads reports and builds one ZIP per task. Look at how reviewer-facing file names hide the source names. |
| `client/local.js` | Implements manual workflows in IndexedDB. It decodes screenshots through a canvas and saves them in the browser. It never holds provider credentials. |
| `client/sample.js` | Builds the fictional checkout review by feeding deterministic score fixtures and choices into the real engine. The randomized order is translated back to the intended example preference. |
| `client/style.css` | Defines color and spacing variables, the sidebar, review panels and responsive arrangements. Resize the screen and watch the sidebar become a drawer. |
| `shared/engine.js` | Enforces the fixed review contract and all decisions. Trace `createProject → addRound → submit → deltas`. `act` handles deliberate user transitions. |
| `shared/brief.js` | Builds the narrow reviewer packet. Only include the goal, settled constraints, rubric, response format and evidence. A score task receives a single version. A comparison gets two sets. |
| `shared/report.js` | Converts saved state into display averages and Markdown. It lists named score rows, open findings, verdicts, drops and the event timeline without requesting new votes. |

### Server and persistence

| File | Why it exists and what to trace |
| --- | --- |
| `server/index.js` | The composition root. It chooses the store, creates the app, serves development or production assets and closes resources on shutdown. |
| `server/app.js` | HTTP boundary. Authentication, owner checks, upload limits, HTTP errors and response projections live here. Search for `/reviews/:id/:action`. |
| `server/schema.sql` | Table definitions, primary keys and ownership relationships. The schema runs at startup. Existing deployments would need migrations to change columns later. |
| `server/store.js` | Adapts SQLite and MySQL to the same transaction operations. Pay attention to parameterized values, owner predicates and the lock on updates. |
| `server/images.js` | Decodes a limited image, normalizes it as PNG, records the original and normalized SHA-256 hashes and verifies stored bytes before use. |
| `server/judges.js` | Freezes model selection and translates one packet to a provider's request format. `runTask` claims a temporary lease, performs network I/O outside SQL and checks the lease again when saving. |

Pulling the network call outside the lock matters. A vision request can last tens of seconds. Holding a database lock that long would block other voters. If a worker dies, the lease expires and a new attempt can run. Its ID prevents the old attempt from overwriting a newer result. Duplicate provider charges following a timeout remain possible.

### Commands, tests and delivery

| File | Why it exists and what to trace |
| --- | --- |
| `scripts/capture.js` | Starts Chromium, freezes viewport and locale, waits for fonts and captures each requested size. A manifest records content hashes and order. |
| `scripts/cli.js` | Calls the same authenticated REST endpoints as React. It verifies capture files, prepares manual packets, runs missing lanes and prints results. |
| `scripts/iterate.js` | Connects a trusted local Git checkout to the remote review. It tracks head, branch, pending commit and round count. It refuses unexpected revisions. |
| `scripts/git-demo.js` | Creates a temporary repo and service, simulates a losing ballot and verifies a real revert by comparing tree hashes. Read the assertions at the end. |
| `scripts/browser-test.js` | Drives Chromium through login, review creation, downloads, replies, persistence, full climb, checks and deletion. It also checks keyboard movement and narrow widths. |
| `scripts/portable.js` | Builds the Pages edition in memory and embeds JS, fonts, CSS, example images and license text into one offline HTML file. |
| `tests/engine.test.js` | Tests the decision rules without starting a web server. Start here when changing a scoring threshold. |
| `tests/api.test.js` | Starts Express on an ephemeral port. Tests account isolation, concurrent writes, evidence verification, retry paths and mocked provider formats. |
| `examples/checkout.html` | An original static checkout fixture with three presentations. The button is illustrative. No real payment is collected. |
| `examples/review.json` | An example council and brief to send to the CLI. Its three manual seats incur no model calls. |
| `examples/run.json` | Example local runner configuration. Replace its target path with a trusted repository. Keep this configuration outside that repository. |
| `package.json` | Lists entry commands and direct dependencies, including Vite and Playwright as development tools. |
| `package-lock.json` | Generated exact dependency graph and integrity metadata. Commit it so `npm ci` can reproduce the installation. |
| `.env.example` | Lists operational variables without secrets. Copy into a private environment file for local server use. |
| `.gitignore` | Keeps secrets, local databases, build products, review packets and dependencies out of ordinary Git staging. Still inspect changes before pushing. |
| `.github/workflows/test.yml` | Runs tests with SQLite and a temporary MySQL service, then exercises Git and both browser builds. |
| `.github/workflows/pages.yml` | Builds the static edition and publishes the Pages artifact on an explicit workflow dispatch. |
| `README.md` | Public project overview, example, architecture and verification commands. This is the first document most reviewers will see. |
| `docs/LEARN.md` | The guided implementation tour you are reading. |
| `docs/OPERATIONS.md` | Instructions for real judges, manual review, retries, CLI and agent-assisted Git work. |
| `docs/DEPLOY.md` | Local setup, MySQL provisioning, GitHub publishing, Pages and backend deployment. |
| `client/assets/checkout-1.png` | Starting checkout screenshot with the generic action. |
| `client/assets/checkout-2.png` | Intermediate screenshot with the improved price but weaker contrast. |
| `client/assets/checkout-3.png` | Kept screenshot with an explicit recurring price. |
| `docs/workspace.png` | Desktop screenshot of the running application used in the project README. |
| `docs/mobile.png` | Phone-width screenshot used to check and explain the responsive layout. |

## 8. Debug it in VS Code

Open a JavaScript Debug Terminal, run `npm run dev` and set breakpoints in the API handler, `store.update` and `submit`. With the server edition, inspect the following expressions before and after the final vote.

| Expression | Prediction |
| --- | --- |
| `p.rounds.at(-1).tasks.filter(t => !t.answer).length` | One before the final reply. A new baseline pass may open immediately afterward. |
| `p.kept` | Null before measurement, then the index of baseline B or the last accepted candidate. |
| `p.noise` | Null before baseline B finishes. It remains fixed throughout that climb. |
| `p.streak` | Increments on a rejection, resets after a keep or manual resume. |
| `r.regressions` | The exact judge and score names that blocked an otherwise popular change. |

The browser and Node run separate JavaScript environments. Use browser DevTools for React event handlers and the Node debugger for the Express side. Both can load shared code. The server remains the authority for private reviews.

## 9. Practice for a recruiter conversation

**What was technically hard?** Keeping a review fair across retries. A judge can fail while others succeed. Persisting each task, preserving comparison order and checking for duplicates lets the review continue without replacing valid votes.

**Why use Git revert?** It adds a visible undo commit, preserving the rejected attempt for audit. Comparing the resulting tree to the previous tree proves the tracked content matches. The commit IDs should differ.

**What cannot the system promise?** It cannot prove the identity of a manual reviewer, prevent every model bias, or determine real accessibility from pixels. It cannot atomically commit both an external Git change and a remote database transaction. It records enough state to detect many interruptions and stop for inspection.

**What would you improve first?** Choose a limitation you can reproduce. For instance, an unreliable judge can inflate noise. Add a warning when the measured allowance exceeds two, then write a test showing the warning never changes the agreed scoring rule.

## 10. Make a change you can defend

1. Reproduce a rejection without looking at the test file. Explain the difference between a score drop of one and two.
2. Run `npm run demo:git`. In the printed worktree, inspect `git log -3 --oneline` and `git diff HEAD~2 HEAD`. Predict why the second command prints nothing.
3. Add a filter on the Council tab for high-severity findings. Keep the original report unchanged. Add a browser assertion, commit the change and explain your design.
4. Modify a test to exercise an even-sized panel with a 2–2 split. Make it pass without changing the majority rule.
5. Deploy the demo and collect comments from one real reviewer. Record what changed and what you learned. Keep their screenshots private.

A truthful introduction you can adapt after doing the work is “I used AI assistance to build a full-stack implementation inspired by design-hillclimb. I can walk through the data model, the scoring rule and the Git rollback. Here is a change I implemented and tested myself.” Only include the parts you have actually done.
