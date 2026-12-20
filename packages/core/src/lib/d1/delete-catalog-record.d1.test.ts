import { sql } from "drizzle-orm"
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"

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
);
CREATE TABLE note_marks (note_id TEXT NOT NULL);
CREATE TABLE audit_events (action TEXT NOT NULL, target_id TEXT NOT NULL, revision INTEGER NOT NULL);
CREATE TRIGGER note_no_delete BEFORE DELETE ON note_revisions
WHEN json_extract(OLD.snapshot_json, '$.pinned') = 1
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:note_pinned'); END;
`

async function setup() {
  const db = await createLocalD1Database({ schema })
  const context = {
    db,
    guards: [],
    accountId: "account",
    requestId: "request",
    now: new Date("2027-01-01T00:00:00Z"),
    disclose: async () => {},
    audit: (_target: string, id: string, revision: number, action = "note.record.saved") => [
      db
        .prepare("INSERT INTO audit_events (action, target_id, revision) VALUES (?, ?, ?)")
        .bind(action, id, revision),
    ],
  }
  const write = async (id: string, revision: number, snapshot: Record<string, unknown>) =>
    db
      .prepare(
        "INSERT INTO note_revisions VALUES (?, ?, 'account', 'request', ?, '2027-01-01T00:00:00Z', ?)",
      )
      .bind(id, revision, crypto.randomUUID(), JSON.stringify({ id, ...snapshot }))
      .run()
  const count = async (id: string) =>
    (await db
      .prepare("SELECT count(*) AS n FROM note_revisions WHERE record_id = ?")
      .bind(id)
      .first<number>("n")) ?? 0
  const audits = async () =>
    (await db.prepare("SELECT action, target_id, revision FROM audit_events").all()).results
  const storage = { table: notes, target: "note" }
  return { db, context, write, count, audits, storage }
}

test("最新の版を前提に全ての版を消し、同じバッチで監査に残す。再送は無い記録として返す", async () => {
  const { context, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, { owner: "a" })
  await write(id, 2, { owner: "a" })
  const input = { id, expected_revision: 2 }
  expect(await deleteCatalogRecord(context, storage, input)).toEqual({ id, deleted_revisions: 2 })
  expect(await count(id)).toBe(0)
  expect(await audits()).toEqual([{ action: "note.record.deleted", target_id: id, revision: 2 }])
  expect(await deleteCatalogRecord(context, storage, input)).toBe("catalog_record_unavailable")
  expect(await audits()).toHaveLength(1)
})

test("読んだ後に版が足されていれば消さない", async () => {
  const { context, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  await write(id, 2, {})
  expect(await deleteCatalogRecord(context, storage, { id, expected_revision: 1 })).toBe(
    "catalog_revision_conflict",
  )
  expect(await count(id)).toBe(2)
  expect(await audits()).toEqual([])
})

test("持ち主でない人には無い記録として返す", async () => {
  const { context, write, count, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, { owner: "a" })
  const owner = sql`json_extract(${notes.snapshotJson}, '$.owner') = ${"b"}`
  expect(await deleteCatalogRecord(context, storage, { id, expected_revision: 1, owner })).toBe(
    "catalog_record_unavailable",
  )
  expect(await count(id)).toBe(1)
})

test("呼び出し側の検査が偽なら消さず、trigger が参照を理由に断れば参照として返す", async () => {
  const { db, context, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  const unreferenced = batchGuard(db, sql`NOT EXISTS (SELECT 1 FROM note_marks)`)
  await db.prepare("INSERT INTO note_marks VALUES (?)").bind(id).run()
  expect(
    await deleteCatalogRecord(context, storage, {
      id,
      expected_revision: 1,
      references: [unreferenced],
    }),
  ).toBe("reference_unavailable")
  const pinned = crypto.randomUUID()
  await write(pinned, 1, { pinned: 1 })
  expect(await deleteCatalogRecord(context, storage, { id: pinned, expected_revision: 1 })).toBe(
    "catalog_record_referenced",
  )
  expect([await count(id), await count(pinned)]).toEqual([1, 1])
  expect(await audits()).toEqual([])
})

test("従属の記録を版より先に同じバッチで消す", async () => {
  const { db, context, write, count, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  await db.prepare("INSERT INTO note_marks VALUES (?)").bind(id).run()
  const dependents = [db.prepare("DELETE FROM note_marks WHERE note_id = ?").bind(id)]
  expect(
    await deleteCatalogRecord(context, storage, { id, expected_revision: 1, dependents }),
  ).toEqual({ id, deleted_revisions: 1 })
  expect(await count(id)).toBe(0)
  expect(await db.prepare("SELECT count(*) AS n FROM note_marks").first("n")).toBe(0)
})
