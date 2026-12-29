// D1 uses SQLite. Exercise the real schema and the Worker's conditional
// queries with isolated memory databases and fake gateway identities.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
export function testDB() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../cloud/drizzle/0000_saves.sql', import.meta.url), 'utf8'))
  return {
    prepare(sql) {
      const statement = db.prepare(sql)
      let args = []
      return {
        bind(...values) {
          args = values
          return this
        },
        async run() {
          return { meta: statement.run(...args) }
        },
        async all() {
          return { results: statement.all(...args) }
        },
        async first() {
          return statement.get(...args) || null
        },
      }
    },
    close: () => db.close(),
  }
}
