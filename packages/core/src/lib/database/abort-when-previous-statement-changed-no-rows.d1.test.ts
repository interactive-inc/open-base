import { expect, test } from "vitest"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"

async function setup() {
  const db = await createLocalD1Database({
    schema: "CREATE TABLE revisions (version INTEGER NOT NULL);",
  })
  return {
    save: (version: number) =>
      db.batch([
        db.prepare("INSERT INTO revisions VALUES (1)"),
        db.prepare("UPDATE revisions SET version = 2 WHERE version = ?").bind(version),
        abortWhenPreviousStatementChangedNoRows(db),
      ]),
    read: () => db.prepare("SELECT version FROM revisions").first<number>("version"),
  }
}

test("直前の更新が0件なら先行する挿入も取り消す", async () => {
  const { save, read } = await setup()
  await expect(save(3)).rejects.toThrow(/malformed JSON/i)
  expect(await read()).toBeNull()
})

test("直前の更新が成功すればその版を保存する", async () => {
  const { save, read } = await setup()
  await save(1)
  expect(await read()).toBe(2)
})
