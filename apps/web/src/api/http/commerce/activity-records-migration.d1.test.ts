import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_activity_records.sql"))
const read = (name: string) => readFileSync(join(directory, name), "utf8")
const prior = names.slice(0, target).map(read).join("\n")
const migration = names
  .slice(target, target + 1)
  .map(read)
  .join("\n")

const [author, editor] = [crypto.randomUUID(), crypto.randomUUID()]

type Version = Readonly<{
  id: string
  opportunity: string
  revision: number
  account: string
  recordedAt: string
  key: string
  change?: Readonly<Record<string, unknown>>
}>

/** 移行の前の表に活動の版を入れ、移行を流したDBを返す。 */
async function migrate(versions: readonly Version[]) {
  const db = await createLocalD1Database({ schema: prior })
  await db.batch([
    ...[author, editor].map((account) =>
      db
        .prepare(
          "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
        )
        .bind(account),
    ),
    ...versions.map((version) =>
      db
        .prepare(
          "INSERT INTO activity_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
        )
        .bind(
          version.id,
          version.revision,
          version.account,
          crypto.randomUUID(),
          version.key,
          version.recordedAt,
          JSON.stringify({
            id: version.id,
            expected_revision: version.revision - 1,
            opportunity_id: version.opportunity,
            name: "Call",
            channel: "call",
            occurred_at: "2026-01-01T08:30:00+09:00",
            notes: "Discuss",
            status: "recorded",
            ...version.change,
          }),
        ),
    ),
  ])
  await execSql(db, migration)
  return db
}

test("活動の今の内容と商談への結び付きを新しい表へ移し、作った人と最後に直した人を残す", async () => {
  const opportunity = crypto.randomUUID()
  const [revised, voided] = ["a", "b"].map((head) => head + crypto.randomUUID().slice(1)) as [
    string,
    string,
  ]
  const keys = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const
  const first = {
    opportunity,
    revision: 1,
    account: author,
    recordedAt: "2026-01-02T00:00:00.000Z",
  }
  const db = await migrate([
    { ...first, id: revised, key: keys[0], change: { name: "Draft" } },
    {
      ...first,
      id: revised,
      revision: 2,
      account: editor,
      recordedAt: "2026-01-03T00:00:00.000Z",
      key: keys[1],
      change: { reason: "Corrected", notes: "Line 1\nLine 2" },
    },
    {
      ...first,
      id: voided,
      key: keys[2],
      change: { status: "void", channel: "visit", occurred_at: "2026-03-01T10:00Z" },
    },
  ])

  expect((await db.prepare("SELECT * FROM activity_records ORDER BY id").all()).results).toEqual([
    {
      id: revised,
      revision: 2,
      name: "Call",
      channel: "call",
      status: "done",
      outcome: null,
      owner_employee_id: null,
      activity_on: "2026-01-01",
      starts_at: "2025-12-31T23:30:00.000Z",
      ends_at: null,
      location: null,
      created_by_account_id: author,
      created_at: "2026-01-02T00:00:00.000Z",
      updated_by_account_id: editor,
      updated_at: "2026-01-03T00:00:00.000Z",
      idempotency_key: keys[1],
      notes: "Line 1\nLine 2",
    },
    expect.objectContaining({
      id: voided,
      revision: 1,
      channel: "visit",
      status: "cancelled",
      activity_on: "2026-03-01",
      starts_at: "2026-03-01T10:00:00.000Z",
      created_by_account_id: author,
      updated_by_account_id: author,
    }),
  ])
  expect(
    (await db.prepare("SELECT * FROM activity_references ORDER BY activity_id").all()).results,
  ).toEqual([
    {
      type: "opportunity",
      record_id: opportunity,
      activity_id: revised,
      activity_on: "2026-01-01",
      status: "done",
      position: 0,
    },
    {
      type: "opportunity",
      record_id: opportunity,
      activity_id: voided,
      activity_on: "2026-03-01",
      status: "cancelled",
      position: 0,
    },
  ])
  expect(
    await db
      .prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'activity_catalog%'")
      .first("n"),
  ).toBe(0)
})
