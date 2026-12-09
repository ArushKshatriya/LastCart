import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const bridge = fileURLToPath(new URL('./sqlite.py', import.meta.url))

export function sqliteBinding(path) {
  async function send(request) {
    const { stdout } = await execute('python3', [bridge, path, JSON.stringify(request)])
    return JSON.parse(stdout)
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
