import { DatabaseSync } from "node:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")

test("migration の trigger と view は存在する表だけを参照する", () => {
  const database = new DatabaseSync(":memory:")
  for (const file of readdirSync(MIGRATIONS_ROOT)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    // 配備と同じく、一つのファイルを一つのtransactionで当てる。外部キーは終わりに確かめる。
    database.exec(`BEGIN;${readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8")};COMMIT;`)
  }

  // 表の改名は schema 全体を読み直すので、参照先の無い trigger と view があると失敗する。
  database.exec("PRAGMA legacy_alter_table = OFF")
  database.exec("CREATE TABLE schema_probe (id INTEGER)")
  expect(() =>
    database.exec("ALTER TABLE schema_probe RENAME TO schema_probe_renamed"),
  ).not.toThrow()
})

test("D1 が文の区切りと取り違えないように、migration の comment にセミコロンを書かない", () => {
  for (const file of readdirSync(MIGRATIONS_ROOT).filter((name) => name.endsWith(".sql"))) {
    const comments =
      readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8").match(/\/\*[\s\S]*?\*\/|--[^\n]*/g) ?? []
    expect(comments.filter((comment) => comment.includes(";"))).toEqual([])
  }
})
