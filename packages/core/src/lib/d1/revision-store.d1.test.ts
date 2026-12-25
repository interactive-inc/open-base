import { ConflictError, NotFoundError, PayloadTooLargeError } from "@open-base/core/lib/errors"
import { RevisionStore } from "@open-base/core/lib/d1/revision-store"
import { sql } from "drizzle-orm"
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const expectFailure = (
  result: unknown,
  kind: typeof ConflictError | typeof NotFoundError,
  code: string,
) => {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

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
  const revisions = new RevisionStore(db, {
    guards: [],
    accountId: "account",
    requestId: "request",
    now: new Date("2027-01-01T00:00:00Z"),
    disclose: async () => {},
    audit: (change) => [
      db
        .prepare("INSERT INTO audit_events (action, target_id, revision) VALUES (?, ?, ?)")
        .bind(change.action, change.targetId, change.revision),
    ],
  })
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
  return { db, revisions, write, count, audits, storage }
}

test("最新の版を前提に全ての版を消し、同じバッチで監査に残す。再送は無い記録として返す", async () => {
  const { revisions, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, { owner: "a" })
  await write(id, 2, { owner: "a" })
  const input = { id, expected_revision: 2 }
  expect(await revisions.delete(storage, input)).toEqual({ id, deleted_revisions: 2 })
  expect(await count(id)).toBe(0)
  expect(await audits()).toEqual([{ action: "note.record.deleted", target_id: id, revision: 2 }])
  expectFailure(await revisions.delete(storage, input), NotFoundError, "catalog_record_not_found")
  expect(await audits()).toHaveLength(1)
})

test("一行に入らない大きさの版は、大きさを理由に断り、監査も残さない", async () => {
  const { revisions, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  const command = { id, expected_revision: 0, body: "a".repeat(3_000_000) }
  const refused = revisions.save(storage, { command, key: "too-large" })
  await expect(refused).rejects.toBeInstanceOf(PayloadTooLargeError)
  await expect(refused).rejects.toMatchObject({ code: "record_too_large" })
  expect(await count(id)).toBe(0)
  expect(await audits()).toEqual([])
})

test("保存の監査に、対象、版、操作の名前を渡す。読み取りでは監査の文を求めない", async () => {
  const { db, revisions, storage } = await setup()
  const changes: unknown[] = []
  const observed = new RevisionStore(db, {
    ...revisions.access,
    audit: (change) => {
      changes.push(change)
      return revisions.access.audit(change)
    },
  })
  const id = crypto.randomUUID()
  await observed.save(storage, {
    command: { id, expected_revision: 0 },
    key: crypto.randomUUID(),
  })
  await observed.load(notes, { id, key: "other", compare: "latest" })
  await observed.read(
    { ...storage, predicate: () => sql`0` },
    { history: false, offset: 0, limit: 1 },
  )
  await observed.snapshot(notes, { id, revision: 1 }, (value) => value)
  expect(changes).toEqual([
    { targetType: "note", targetId: id, revision: 1, action: "note.record.saved" },
  ])
})

test("監査の対象を持たない台帳は、保存も削除も監査に残さない", async () => {
  const { revisions, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  const unlogged = { ...storage, target: null }
  const command = { id, expected_revision: 0 }
  expect(await revisions.save(unlogged, { command, key: crypto.randomUUID() })).toEqual({
    id,
    revision: 1,
  })
  expect(await count(id)).toBe(1)
  expect(await revisions.delete(unlogged, { id, expected_revision: 1 })).toMatchObject({
    deleted_revisions: 1,
  })
  expect(await audits()).toEqual([])
})

test("読んだ後に版が足されていれば消さない", async () => {
  const { revisions, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  await write(id, 2, {})
  expectFailure(
    await revisions.delete(storage, { id, expected_revision: 1 }),
    ConflictError,
    "catalog_revision_conflict",
  )
  expect(await count(id)).toBe(2)
  expect(await audits()).toEqual([])
})

test("持ち主でない人には無い記録として返す", async () => {
  const { revisions, write, count, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, { owner: "a" })
  const owner = sql`json_extract(${notes.snapshotJson}, '$.owner') = ${"b"}`
  expectFailure(
    await revisions.delete(storage, { id, expected_revision: 1, owner }),
    NotFoundError,
    "catalog_record_not_found",
  )
  expect(await count(id)).toBe(1)
})

test("呼び出し側の検査が偽なら消さず、trigger が参照を理由に断れば参照として返す", async () => {
  const { db, revisions, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  const unreferenced = batchGuard(db, sql`NOT EXISTS (SELECT 1 FROM note_marks)`)
  await db.prepare("INSERT INTO note_marks VALUES (?)").bind(id).run()
  expectFailure(
    await revisions.delete(storage, {
      id,
      expected_revision: 1,
      references: [unreferenced],
    }),
    ConflictError,
    "reference_unavailable",
  )
  const pinned = crypto.randomUUID()
  await write(pinned, 1, { pinned: 1 })
  expectFailure(
    await revisions.delete(storage, { id: pinned, expected_revision: 1 }),
    ConflictError,
    "catalog_record_referenced",
  )
  expect([await count(id), await count(pinned)]).toEqual([1, 1])
  expect(await audits()).toEqual([])
})

test("従属の記録を版より先に同じバッチで消す", async () => {
  const { db, revisions, write, count, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  await db.prepare("INSERT INTO note_marks VALUES (?)").bind(id).run()
  const dependents = [db.prepare("DELETE FROM note_marks WHERE note_id = ?").bind(id)]
  expect(await revisions.delete(storage, { id, expected_revision: 1, dependents })).toEqual({
    id,
    deleted_revisions: 1,
  })
  expect(await count(id)).toBe(0)
  expect(await db.prepare("SELECT count(*) AS n FROM note_marks").first("n")).toBe(0)
})

test("主体の照合が外れると、読み書きのどれも、理由の名前が入った誤りをそのまま投げる", async () => {
  const { db, revisions, write, count, audits, storage } = await setup()
  const id = crypto.randomUUID()
  await write(id, 1, {})
  const refused = new RevisionStore(db, {
    ...revisions.access,
    guards: [db.prepare("SELECT json_extract('{}', 'permission_required')")],
  })
  const unreferenced = batchGuard(db, sql`NOT EXISTS (SELECT 1 FROM note_marks)`)
  for (const operation of [
    () => refused.load(notes, { id, key: "other", compare: "latest" }),
    () => refused.snapshot(notes, { id, revision: 1 }, (value) => value),
    () =>
      refused.read(
        { ...storage, predicate: () => sql`0` },
        { history: false, offset: 0, limit: 1 },
      ),
    () =>
      refused.save(storage, {
        command: { id, expected_revision: 1 },
        key: crypto.randomUUID(),
        references: [unreferenced],
      }),
    () => refused.delete(storage, { id, expected_revision: 1, references: [unreferenced] }),
  ]) {
    await expect(operation()).rejects.toThrow("permission_required")
  }
  expect(await count(id)).toBe(1)
  expect(await audits()).toEqual([])
})

test("主体のない台帳は読み書きを拒み、主体を指定しても元の台帳は変わらない", async () => {
  const { db, revisions, storage, count } = await setup()
  const base = new RevisionStore(db)
  const actor = base.forActor(revisions.access)
  const other = base.forActor({ ...revisions.access, accountId: "other" })
  expect(actor.access.accountId).toBe("account")
  expect(other.access.accountId).toBe("other")
  expect(() => base.access).toThrow()
  const id = crypto.randomUUID()
  await expect(base.load(notes, { id, key: "request", compare: "latest" })).rejects.toMatchObject({
    code: "revision_access_required",
  })
  await expect(
    base.save(storage, { command: { id, expected_revision: 0 }, key: "request" }),
  ).rejects.toMatchObject({
    code: "revision_access_required",
  })
  expect(await count(id)).toBe(0)
})
