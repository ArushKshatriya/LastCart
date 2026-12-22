import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const bridge = fileURLToPath(new URL('./sqlite.py', import.meta.url))

let nodeSqlitePromise
async function loadNodeSqlite() {
  if (!nodeSqlitePromise) {
    nodeSqlitePromise = import('node:sqlite').then(module => module.DatabaseSync).catch(() => null)
  }
  return nodeSqlitePromise
}

function registerMath(database) {
  for (const name of ['asin', 'cos', 'radians', 'sin', 'sqrt']) {
    const fn = name === 'radians' ? value => value * Math.PI / 180 : Math[name]
    database.function(name, { deterministic: true }, fn)
  }
  database.function('pow', { deterministic: true }, (base, exp) => Math.pow(base, exp))
}

function normalizeRows(rows) {
  return rows.map(row => ({ ...row }))
}

export function sqliteBinding(path) {
  let queue = Promise.resolve()

  async function runNative(request) {
    const DatabaseSync = await loadNodeSqlite()
    if (!DatabaseSync) return undefined
    const db = new DatabaseSync(path)
    try {
      db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=15000;')
      registerMath(db)
      if (request.setup) {
        for (const scriptPath of request.setup) {
          db.exec(await readFile(scriptPath, 'utf8'))
        }
        return []
      }
      db.exec('BEGIN IMMEDIATE')
      try {
        const results = request.statements.map(([sql, bindings]) => {
          const statement = db.prepare(sql)
          const args = bindings.map(value => value === undefined ? null : value)
          const rows = statement.all(...args)
          return { results: normalizeRows(rows) }
        })
        db.exec('COMMIT')
        return results
      } catch (error) {
        try { db.exec('ROLLBACK') } catch {}
        throw error
      }
    } finally {
      db.close()
    }
  }

  function send(request) {
    const task = queue.then(async () => {
      const nativeResult = await runNative(request)
      if (nativeResult !== undefined) return nativeResult
      const { stdout } = await execute('python3', [bridge, path, JSON.stringify(request)])
      return JSON.parse(stdout)
    })
    queue = task.catch(() => {})
    return task
  }

  function prepare(sql, values = []) {
    const query = [sql, values]
    return {
      query,
      bind: (...bindings) => prepare(sql, bindings),
      run: async () => (await send({ statements: [query] }))[0],
      all: async () => (await send({ statements: [query] }))[0],
      raw: async () => (await send({ statements: [query] }))[0].results.map(row => Object.values(row)),
      first: async () => (await send({ statements: [query] }))[0].results[0] ?? null,
    }
  }
  return {
    prepare,
    setup: (...paths) => send({ setup: paths }),
    batch: statements => send({ statements: statements.map(item => item.query) }),
  }
}
