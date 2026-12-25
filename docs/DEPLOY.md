# Publish Framejury from Windows

There are two targets. GitHub holds the code and can serve the static Pages demo. The Express server and MySQL database run on a server host. You can ship both from the same repository.

## 1. Local setup

Install Node.js 24 LTS and Git. Extract the archive. Open the folder containing `package.json` in VS Code. Use the integrated PowerShell terminal.

```powershell
node --version
git --version
npm ci
npm test
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Stop with Ctrl+C. Development runs Vite inside Express. Restart or refresh after editing a component. If Windows blocks the npm PowerShell launcher, use `npm.cmd` instead of changing system policy.

The app creates a local database under `.data`. You can test every manual workflow without installing MySQL. The production build uses a separate command pair.

```powershell
npm run build
npm start
```

## 2. Use MySQL

Run the following once as a database administrator on a local MySQL 8.4 instance. Replace the example password with a new private password.

```sql
CREATE DATABASE framejury CHARACTER SET utf8mb4;
CREATE USER 'framejury'@'localhost' IDENTIFIED BY 'replace-this-with-a-unique-secret';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES
ON framejury.* TO 'framejury'@'localhost';
```

Copy the template with `Copy-Item .env.example .env`. Use a local server configuration like this.

```dotenv
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=framejury
MYSQL_PASSWORD="replace-this-with-a-unique-secret"
MYSQL_DATABASE=framejury
MYSQL_SSL=false
```

Restart the server and open [health](http://localhost:3000/api/health). Look for `"database":"mysql"`. The tables are created automatically. The server will report a connection error if MySQL was requested but cannot start. Switching databases does not migrate old rows. Register a new user in the selected database.

For managed MySQL use the host's connection details, TLS with `MYSQL_SSL=true`, and its CA certificate if required. The CA field accepts escaped newlines. Give the app its own database and credentials. Keep the connection limit within the provider's plan. Never commit `.env`, database files, export packets or account credentials.

## 3. Create the GitHub repository

On GitHub create an empty repository named `framejury` without initializing a README. From your extracted project root run these commands. Replace YOUR_USERNAME with your actual GitHub username.

```powershell
git init -b main
git add .
git status --short
git commit -m "Build Framejury review dashboard, API and decision engine"
git remote add origin https://github.com/YOUR_USERNAME/framejury.git
git push -u origin main
```

Inspect the staged paths before committing. Verify the workflows, source, lockfile, sample images and docs are included. Check that private files and `node_modules` are excluded. If the folder already belongs to a Git repo, inspect its existing remote with `git remote -v` first.

## 4. Publish the demo on Pages

1. In the repository, open **Settings → Pages** and choose **GitHub Actions** as the source.
2. Open **Actions → Publish browser demo → Run workflow**. Select the main branch.
3. After deployment, use the URL displayed by the workflow. Project pages normally use `https://YOUR_USERNAME.github.io/framejury/`.
4. Open a private browser window. Switch rounds, test the divider and create a manual one-pass review. Reload it. Verify it remains in that browser. Add the working URL to the repository's About section.

This workflow is manual so ordinary pushes do not publish without a decision. The separate Test workflow runs on pushes and pull requests. The Pages build uses relative asset paths, browser storage and manual judges. Credentials and SQL never enter this build. Browser data can disappear when site data is cleared. On GitHub Pages, projects under the same host can share an origin. Use synthetic screenshots for the public demo.

## 5. Publish the complete application

For example, connect the GitHub repository to a [Render Node web service](https://render.com/docs/deploy-node-express-app) and provision a managed MySQL database separately. You may use any Node host with outbound database access. Select the repository root.

| Setting | Value |
| --- | --- |
| Runtime | Node 24, one instance to start |
| Build | `npm ci --include=dev && npm run build` |
| Start | `npm start` |
| Health path | `/api/health` |
| Address | Set `HOST=0.0.0.0` and allow the platform to set `PORT` |
| TLS | Use an HTTPS domain, `COOKIE_SECURE=true`, `MYSQL_SSL=true` |
| Database | Set all MySQL connection variables in the host's secret settings |
| Registration | Bootstrap your own account, then set `REGISTRATION=closed` if the full service is private |
| Proxies | Set `PROXY_HOPS` only after verifying the number of trusted reverse proxies on every path |

Create a user and confirm a new review survives a deploy. Check a signed-out visit to the same URL. Confirm the Health response says mysql. The health endpoint describes the configured adapter, so also test an actual save and read. Avoid file-based SQLite on ephemeral disks. Use the public Pages demo for open recruiter access and control registration on your backend.

## 6. Verification and troubleshooting

- To run the MySQL integration test, create a **separate** disposable database ending in `_test`. Export the connection variables into the test process. `npm test` does not read `.env`. It uses in-memory SQLite unless a test database and host are explicitly selected.
- For browser checks run `npx playwright install chromium`, then `npm run build` and `npm run test:ui`. Test Pages with `npm run build:pages` and `npm run test:ui -- --pages`. Rebuild the appropriate target before serving.
- If the app says “This browser” on your full deployment, rebuild using `npm run build`.
- If cookies disappear, confirm HTTPS and the secure-cookie setting. If rate limiting affects unrelated clients, check proxy configuration. Keep registration closed when testing paid models.
- Before a public multi-tenant launch, add email verification and recovery, distributed quotas and rate limits, storage retention controls, backups, migrations and monitoring. This is a portfolio deployment intended for controlled usage.

References include the [GitHub Pages overview](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
