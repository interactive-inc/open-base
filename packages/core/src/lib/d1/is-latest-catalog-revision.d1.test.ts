import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { RevisionStore } from "@open-base/core/lib/d1/revision-store"
import { sql } from "drizzle-orm"
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { catalogHeadTable } from "@open-base/core/lib/d1/catalog-head-table"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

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
const heads = catalogHeadTable("note_heads", notes)

/** 最新の版の表の決まり（`.docs/decisions/014-catalog-heads.md`）を持つ台帳の最小の形。 */
const schema = `
CREATE TABLE note_revisions (
  record_id TEXT NOT NULL, revision INTEGER NOT NULL, actor_account_id TEXT NOT NULL,
  request_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL, PRIMARY KEY (record_id, revision), UNIQUE (actor_account_id, idempotency_key)
);
CREATE TABLE note_heads (
  record_id TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES note_revisions(record_id, revision)
);
CREATE TABLE audit_events (action TEXT NOT NULL, target_id TEXT NOT NULL, revision INTEGER NOT NULL);
CREATE TRIGGER note_heads_forward_only BEFORE UPDATE ON note_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
CREATE TRIGGER note_heads_no_delete BEFORE DELETE ON note_heads
WHEN EXISTS (SELECT 1 FROM note_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
CREATE TRIGGER note_revision_head AFTER INSERT ON note_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM note_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO note_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
END;
CREATE TRIGGER note_revision_deleted AFTER DELETE ON note_revisions
BEGIN DELETE FROM note_heads WHERE record_id = OLD.record_id AND revision = OLD.revision; END;
`

async function setup() {
  const db = await createLocalD1Database({ schema })
  const revisions = new RevisionStore(db, {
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
  })
  const headed: CatalogStorage = { table: notes, target: "note", head: heads }
  const plain: CatalogStorage = { table: notes, target: "note" }
  const save = (id: string, expected: number, name: string) =>
    revisions.save(headed, {
      command: { id, expected_revision: expected, name } as {
        id: string
        expected_revision: number
      },
      key: crypto.randomUUID(),
    })
  const head = async (id: string) =>
    db
      .prepare("SELECT revision FROM note_heads WHERE record_id = ?")
      .bind(id)
      .first<number>("revision")
  const list = (storage: CatalogStorage, history = false) =>
    revisions.read<{ expected_revision: number; name: string }>(
      { ...storage, predicate: () => sql`0` },
      { history, offset: 0, limit: 100 },
    )
  return { db, revisions, headed, plain, save, head, list }
}

test("版を足すと最新の版の表が一つ進み、隙間と同じ版の重ねは書込みの競合として断る", async () => {
  const { save, head } = await setup()
  const id = crypto.randomUUID()
  expect(await save(id, 0, "first")).toEqual({ id, revision: 1 })
  expect(await save(id, 1, "second")).toEqual({ id, revision: 2 })
  expect(await head(id)).toBe(2)
  expectFailure(await save(id, 3, "gap"), ConflictError, "catalog_write_conflict")
  expectFailure(await save(id, 1, "again"), ConflictError, "catalog_write_conflict")
  expectFailure(
    await save(crypto.randomUUID(), 1, "no first"),
    ConflictError,
    "catalog_write_conflict",
  )
  expect(await head(id)).toBe(2)
})

test("最新の版の表を持つ台帳と持たない台帳で、一覧と最新の版の読み取りが同じ答えを返す", async () => {
  const { revisions, headed, plain, save, list } = await setup()
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  await save(a, 0, "a1")
  await save(a, 1, "a2")
  await save(b, 0, "b1")
  const names = (rows: ReadonlyArray<{ name: string }>) => rows.map((row) => row.name).sort()
  expect(names(await list(headed))).toEqual(["a2", "b1"])
  expect(await list(headed)).toEqual(await list(plain))
  expect(names(await list(headed, true))).toEqual(["a1", "a2", "b1"])
  const load = (head?: typeof heads) =>
    revisions.load(notes, { id: a, key: "none", compare: "latest", head })
  expect((await load(heads)).current).toMatchObject({ revision: 2 })
  expect(await load(heads)).toEqual(await load())
})

test("最新の版の条件は、最新の版だけを真にし、読んだ後に足された版を見つける", async () => {
  const { db, headed, plain, save } = await setup()
  const id = crypto.randomUUID()
  await save(id, 0, "first")
  await save(id, 1, "second")
  for (const storage of [headed, plain]) {
    const guard = (revision: number) =>
      db.batch([batchGuard(db, isLatestCatalogRevision(storage, { recordId: id, revision }))])
    await expect(guard(2)).resolves.toHaveLength(1)
    await expect(guard(1)).rejects.toThrow()
  }
})

test("記録を消すと最新の版の行も消え、読んだ後に版が足されていれば消さない", async () => {
  const { revisions, headed, save, head } = await setup()
  const id = crypto.randomUUID()
  await save(id, 0, "first")
  await save(id, 1, "second")
  expectFailure(
    await revisions.delete(headed, { id, expected_revision: 1 }),
    ConflictError,
    "catalog_revision_conflict",
  )
  expect(await head(id)).toBe(2)
  expect(await revisions.delete(headed, { id, expected_revision: 2 })).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(await head(id)).toBeNull()
  expectFailure(
    await revisions.delete(headed, { id, expected_revision: 2 }),
    NotFoundError,
    "catalog_record_unavailable",
  )
  expect(await save(id, 0, "again")).toEqual({ id, revision: 1 })
})

test("最新の版の表は戻らず、指す版が残る間は消せない", async () => {
  const { db, save, head } = await setup()
  const id = crypto.randomUUID()
  await save(id, 0, "first")
  await save(id, 1, "second")
  await expect(
    db.prepare("UPDATE note_heads SET revision = 1 WHERE record_id = ?").bind(id).run(),
  ).rejects.toThrow(/catalog_head_backwards/)
  await expect(
    db.prepare("DELETE FROM note_heads WHERE record_id = ?").bind(id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  expect(await head(id)).toBe(2)
})
