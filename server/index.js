import { existsSync } from 'node:fs'
import express from 'express'
import { openStore } from './store.js'
import { appFor } from './app.js'
if (existsSync('.env')) process.loadEnvFile()
const prod = process.argv.includes('--production')
const db = await openStore(process.env)
const app = appFor(db)
if (prod) {
  if (!existsSync('dist/index.html')) throw Error('Run npm run build first.')
  app.use(express.static('dist'))
} else {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      hmr: false,
      fs: { deny: ['**/.env*', '**/.git/**', '**/.data/**', '**/*.sqlite*', '**/*.pem'] },
    },
  })
  app.use(vite.middlewares)
}
const port = Number(process.env.PORT || 3000)
const server = app.listen(port, process.env.HOST || (prod ? '0.0.0.0' : '127.0.0.1'), () =>
  console.log(`Framejury · http://localhost:${port} · ${db.dialect}`),
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () =>
    server.close(async () => {
      await db.close()
      process.exit(0)
    }),
  )
