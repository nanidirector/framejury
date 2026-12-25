# Operator guide

## A reproducible demo

Start in the fictional Studio checkout review. The two baseline sets yield an allowance of one. Pick **Round 1** to inspect the first change. The second candidate wins 2–1. **Split** slides between the last kept version on the left and the current candidate on the right. **Council** explains each decision. **History** lets you inspect earlier rounds. **Behavior** lists five manual checks. The sample checks and replies are illustrative.

To reproduce the exception in the video, create a full climb with one **manual practice judge**, budget 1, default criteria and `client/assets/checkout-3.png`. Use the rehearsal JSON from the main README twice, in separate baseline tasks. Add `checkout-1.png` as a candidate, with a change summary. For its score change all five scores to 5. For the comparison, use a separate JSON reply such as the following.

```json
{"pick":"A","verdict":"I prefer the shorter label."}
```

The random order is unique to the task. For this synthetic regression demonstration, select whichever side has the short button. The candidate wins the mock preference but fails the safety check because 5 − 8 = −3. Choose **Behavior**, record each actual result and close the climb. In real use, collect replies independently. Do not fill in the votes on behalf of the panel.

## Live models and private manual review

Registration and provider authorization are separate. An owner copies their account UUID from the account dialog. Add that UUID to `MODEL_USERS` on the **server**, along with a key and a specific vision-capable model identifier for each provider you intend to use. Restart the service. Select those exact providers when creating a new council. The full API uses these variables.

| Provider | Secret and model variables | Protocol |
| --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` and `OPENAI_MODEL` | [Responses](https://developers.openai.com/api/docs/guides/images-vision) with image data URLs |
| Anthropic | `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` | [Messages](https://platform.claude.com/docs/en/build-with-claude/vision) with base64 images |
| Gemini | `GEMINI_API_KEY` and `GEMINI_MODEL` | [generateContent](https://ai.google.dev/gemini-api/docs/image-understanding) with inline image data |

Choose model IDs available to your account. No credentials are shipped. API billing is separate from consumer chat subscriptions. **Run** sends the brief, settled decisions, criteria and screenshots for one task to that provider. The model can see any personal data inside the images. Redact before uploading. Keep the implementation agent separate from the chosen judges. The software does not verify the identity behind aliases or attest that manual replies came from AI.

A one-pass panel of three costs three calls. A two-pass baseline costs six. Each subsequent candidate costs six more. Four candidate rounds total 30 calls before retries. Set provider spending limits. There is a 60-second outbound timeout and a 100-second lease. If a process exits during a call, refresh after lease expiry. Invalid JSON and provider failures leave the task pending. Provider billing may still occur even when a call times out. Model choice remains frozen. A changed model or changed brief requires a new review.

Manual judges receive separate ZIPs. Extract the packet, give the reviewer the brief and matching image files in order, and import their JSON. Never forward the combined report, names of other judges or score history. The owner is trusted to route replies honestly. In the browser-only edition, all evidence and mapping data are local and accessible to that browser's owner.

## CLI

Start the full server in one terminal. In a second terminal set the CLI login for a dedicated development account. In PowerShell the following avoids hardcoding a password in a command or repository.

```powershell
$env:FJ_URL = "http://127.0.0.1:3000"
$env:FJ_EMAIL = "your-account@example.com"
$env:FJ_PASSWORD = [System.Net.NetworkCredential]::new("", (Read-Host "Password" -AsSecureString)).Password
npx playwright install chromium
npm run cli -- judges
npm run cli -- list
```

Use your real registered account. This example captures a page you own at a chosen viewport. Use a stable URL. Set `READY_SELECTOR` if a particular element signals readiness. If using two captures in one set, specify both in the same order every time.

```powershell
npm run capture -- http://127.0.0.1:3000 captures/base 1280x800 390x844
npm run cli -- create examples/review.json captures/base
npm run cli -- status REVIEW_ID
npm run cli -- packets REVIEW_ID packets/baseline-a
npm run cli -- reply REVIEW_ID TASK_ID answer.json
npm run cli -- run REVIEW_ID
npm run cli -- report REVIEW_ID
```

Replace uppercase placeholders. `packets` creates a folder for each outstanding manual task. Share folders separately. The task ID is the folder name. `run` calls only unfinished configured providers in the current pass. Another baseline pass requires another invocation. Inspect `complete` and `missing` even after a successful exit. For large panels prefer the dashboard or local auto runner over many rapid CLI logins. A login limiter allows 15 attempts per ten minutes per address.

Once ready, edit the target, create a fresh capture directory and submit. A report never invokes models. Use the interface to perform the final behavior pass.

```powershell
npm run capture -- http://127.0.0.1:3000 captures/next 1280x800 390x844
npm run cli -- candidate REVIEW_ID captures/next "Increased price contrast"
npm run cli -- diff REVIEW_ID
npm run cli -- resume REVIEW_ID
Remove-Item Env:FJ_PASSWORD
```

Use `diff` after the vote. Use `resume` only after a two-loss pause. Source hashes are checked on CLI import. The server normalizes images, records hashes and verifies stored PNGs on retrieval. A packet is tied to a saved task. There is no importer for prior versions of another tool's council directory.

## Git worktree and optional editing agent

Run `npm run demo:git` first. It starts a temporary server, creates a tiny local Git repository, removes the price, feeds it synthetic replies and asserts that Git restores the exact original tree in a new revert commit. Inspect the three commits printed at the end. It needs Git and Chromium, no API account.

For a real climb use a clean, trusted target repository with a committed starting screen. Set up a local Git author and create a **separate** folder outside the target. Copy `examples/run.json` to this folder. Edit `repo` relative to the configuration file and `page` relative to the new worktree. An absolute file path on Windows uses forward slashes in JSON. Set the council and viewport sizes before starting. Keep the config immutable.

```powershell
npm run iterate -- start C:/demo/run.json
npm run iterate -- status C:/demo/run.json
npm run iterate -- resolve C:/demo/run.json
```

Use the same environment as the CLI. The runner creates `framejury-run/worktree` on a separate branch and saves the review ID in `state.json`. Complete both baseline passes in the dashboard. **Resolve** writes the brief and kept findings into `framejury-run/task.txt`. Make edits only in the new worktree. Leave them unstaged. Do not add untracked files or change branches.

```powershell
npm run iterate -- submit C:/demo/run.json "Show the recurring price on the button"
npm run iterate -- resolve C:/demo/run.json
```

**Submit** captures the revised screen and commits tracked changes. Collect the replies before **resolve**. An accepted commit remains on the worktree branch. A rejected one receives a separate `git revert`, followed by a tree-hash comparison. Use the printed branch name to inspect a diff or open a PR when ready. There is no automatic merge or push. A web decision alone cannot alter code.

Optional JSON fields accept trusted local command arrays. `"build": ["node","scripts/build.mjs"]` runs before each capture. `"agent": ["node","scripts/your-editor.mjs"]` invokes **your installed editing agent or adapter** with the task on stdin and the worktree as its working directory. These examples are interface contracts, not bundled editors. Use `npm run iterate -- auto C:/demo/run.json` only when you want to authorize local edits and available paid judge calls. It stops at manual replies, failures, a pause or the behavior pass. Run it again after manual work. With no agent, it writes the prompt and waits for your edits.

For a JavaScript site served locally, `url` may point to an already running loopback preview of that exact worktree. A static `page` with relative assets is simpler. The runner does not start or stop a long-running dev server. Verify the preview points at the correct checkout before collecting evidence. Make sure commands are trusted. Worktrees isolate commits, not processes, network or disk permissions. Use a disposable development environment for an agent and review the diff yourself.

After an interrupted upload, use status and resolve. A pending saved commit can be re-captured. Unexpected heads, untracked files, dirty worktrees, changed configuration or conflicting remote rounds stop automation. Inspect Git history and the dashboard before recovery. Never reset your original checkout to fix a run. A crash between Git and the local state write can require manual reconciliation.
