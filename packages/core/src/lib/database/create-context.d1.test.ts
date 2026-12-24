import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { sql } from "drizzle-orm"
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

const notes = sqliteTable("note_revisions", {
  recordId: text("record_id").notNull(),
  revision: integer("revision").notNull(),
  actorAccountId: text("actor_account_id").notNull(),
  requestId: text("request_id").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  recordedAt: text("recorded_at").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
})

const schema = `
CREATE TABLE note_revisions (
  record_id TEXT NOT NULL, revision INTEGER NOT NULL, actor_account_id TEXT NOT NULL,
  request_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL, PRIMARY KEY (record_id, revision)
);`

test("D1の束縛の代わりにsessionを渡しても、台帳の読み書きとDrizzleの問い合わせが動く", async () => {
  const database = await createLocalD1Database({ schema })
  const context = withRevisionAccess(createContext(database.withSession("first-primary")), {
    guards: [],
    accountId: "account",
    requestId: "request",
    now: new Date("2027-01-01T00:00:00Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const revisions = context.var.revisions
  const storage = { table: notes, target: null }
  const id = crypto.randomUUID()

  expect(
    await revisions.save(storage, {
      command: { id, expected_revision: 0 },
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id, revision: 1 })
  expect(
    await revisions.read(
      { ...storage, predicate: () => sql`0` },
      { history: false, offset: 0, limit: 1 },
    ),
  ).toMatchObject([{ id, revision: 1 }])

  const query = context.var.database.select({ id: notes.recordId }).from(notes)
  expect(await query).toEqual([{ id }])
  expect(await context.var.database.batch([query])).toEqual([[{ id }]])

  expect(await revisions.delete(storage, { id, expected_revision: 1 })).toEqual({
    id,
    deleted_revisions: 1,
  })
  expect(await database.prepare("SELECT count(*) AS n FROM note_revisions").first("n")).toBe(0)
})
