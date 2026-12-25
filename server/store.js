import { readFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { ensure } from '../shared/engine.js'

// Each callback owns its connection until commit. Local SQLite queues transactions
// because its single connection must not be shared across an await inside a write.
async function connection(env) {
  if (env.MYSQL_HOST) {
    const { default: mysql } = await import('mysql2/promise')
    const pool = mysql.createPool({
      host: env.MYSQL_HOST,
      port: Number(env.MYSQL_PORT || 3306),
      user: env.MYSQL_USER,
      password: env.MYSQL_PASSWORD,
      database: env.MYSQL_DATABASE,
      connectionLimit: 8,
      charset: 'utf8mb4',
      ssl:
        env.MYSQL_SSL === 'true'
          ? {
              rejectUnauthorized: true,
              ...(env.MYSQL_CA ? { ca: env.MYSQL_CA.replace(/\\n/g, '\n') } : {}),
            }
          : undefined,
    })
    return {
      dialect: 'mysql',
      lock: ' FOR UPDATE',
      close: () => pool.end(),
      async tx(work) {
        const db = await pool.getConnection()
        try {
          await db.beginTransaction()
          const value = await work(async (sql, ...params) => (await db.execute(sql, params))[0])
          await db.commit()
          return value
        } catch (e) {
          await db.rollback()
          throw e
        } finally {
          db.release()
        }
      },
    }
  }
  const { DatabaseSync } = await import('node:sqlite')
  const path = env.SQLITE_PATH || '.data/framejury.sqlite'
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  let tail = Promise.resolve()
  return {
    dialect: 'sqlite',
    lock: '',
    close: () => db.close(),
    tx(work) {
      const result = tail.then(async () => {
        db.exec('BEGIN IMMEDIATE')
        try {
          const out = await work((sql, ...params) =>
            db.prepare(sql)[/^SELECT/i.test(sql) ? 'all' : 'run'](...params),
          )
          db.exec('COMMIT')
          return out
        } catch (e) {
          db.exec('ROLLBACK')
          throw e
        }
      })
      tail = result.catch(() => {})
      return result
    },
  }
}
export async function openStore(env) {
  const { tx, lock, close, dialect } = await connection(env)
  const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  for (const line of schema
    .split(';')
    .map((x) => x.trim())
    .filter(Boolean))
    await tx((q) => q(line))
  async function load(q, user, id, write = false) {
    const [row] = await q(
      'SELECT document FROM reviews WHERE account_id=? AND id=?' + (write ? lock : ''),
      user,
      id,
    )
    ensure(row, 'Review not found.', 404)
    return JSON.parse(row.document)
  }
  async function storeFiles(q, id, files) {
    for (const { hash, bytes } of files) {
      if (!(await q('SELECT digest FROM evidence WHERE review_id=? AND digest=?', id, hash)).length)
        await q('INSERT INTO evidence VALUES (?,?,?)', id, hash, bytes)
    }
  }
  return {
    close,
    dialect,
    account: (email) =>
      tx(async (q) => (await q('SELECT * FROM accounts WHERE email=?', email))[0]),
    register: (id, email, hash) =>
      tx((q) => q('INSERT INTO accounts VALUES (?,?,?)', id, email, hash)),
    login: (user, token, expiry) =>
      tx(async (q) => {
        await q('DELETE FROM sessions WHERE expires_at<=?', Date.now())
        await q('INSERT INTO sessions VALUES (?,?,?)', token, user, expiry)
      }),
    session: (token) =>
      tx(
        async (q) =>
          (
            await q(
              'SELECT a.id,a.email FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?',
              token,
              Date.now(),
            )
          )[0],
      ),
    logout: (token) => tx((q) => q('DELETE FROM sessions WHERE token_hash=?', token)),
    list: (user) =>
      tx(async (q) =>
        (
          await q('SELECT document FROM reviews WHERE account_id=? ORDER BY updated_at DESC', user)
        ).map((row) => {
          const { id, name, phase, mode, rounds } = JSON.parse(row.document)
          return { id, name, phase, mode, round: rounds.at(-1).label }
        }),
      ),
    create: (user, p, files) =>
      tx(async (q) => {
        await q('SELECT id FROM accounts WHERE id=?' + lock, user)
        ensure(
          (await q('SELECT id FROM reviews WHERE account_id=?', user)).length < 20,
          'Delete an old review before starting another.',
          409,
        )
        await q('INSERT INTO reviews VALUES (?,?,?,?)', p.id, user, JSON.stringify(p), Date.now())
        await storeFiles(q, p.id, files)
        return p
      }),
    read: (user, id) => tx((q) => load(q, user, id)),
    update: (user, id, change, files = []) =>
      tx(async (q) => {
        const p = await load(q, user, id, true)
        change(p)
        await storeFiles(q, p.id, files)
        await q(
          'UPDATE reviews SET document=?,updated_at=? WHERE id=? AND account_id=?',
          JSON.stringify(p),
          Date.now(),
          id,
          user,
        )
        return p
      }),
    image: (user, id, hash) =>
      tx(async (q) => {
        const [row] = await q(
          'SELECT pixels FROM evidence e JOIN reviews r ON e.review_id=r.id WHERE r.account_id=? AND r.id=? AND e.digest=?',
          user,
          id,
          hash,
        )
        ensure(row, 'Evidence not found.', 404)
        return Buffer.from(row.pixels)
      }),
    remove: (user, id) => tx((q) => q('DELETE FROM reviews WHERE id=? AND account_id=?', id, user)),
  }
}
