import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { AssetChangeValue } from "@open-base/core/asset/equipment/domain/values/asset-change.value"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

test("点検の結果で絞る索引は備品の入ったDBに当たり、結果の無い前の点検を残し、全部を読まずに引く", async () => {
  const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((name) => name.endsWith(".sql"))
    .sort()
  const migration = names.find((name) => name.endsWith("_equipment_inspection_result.sql"))!
  const sqlOf = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
  const db = await createLocalD1Database({
    schema: names
      .filter((name) => name < migration)
      .map(sqlOf)
      .join("\n"),
  })
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const actor = {
    employeeId: crypto.randomUUID(),
    now: new Date("2027-04-01T00:00:00.000Z"),
    today: "2027-04-01",
  }
  const unit = {
    id: crypto.randomUUID(),
    tag: "UNIT-1",
    kind: "equipment",
    name: "Display",
    location: "Office",
    holder_id: null,
    due_on: null,
  } as const
  /** 点検の結果を残す前に記録した版の形。 */
  const former = (revision: number, action: string, inspectedAt: string | null) =>
    db
      .prepare(
        "INSERT INTO equipment_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES (?,?,?,'request',?,'2026-04-01T00:00:00.000Z',?)",
      )
      .bind(
        unit.id,
        revision,
        accountId,
        crypto.randomUUID(),
        JSON.stringify({
          ...unit,
          expected_revision: revision - 1,
          action,
          status: "available",
          performed_by: actor.employeeId,
          inspected_at: inspectedAt,
        }),
      )
  const inspectedAt = "2026-04-01T00:00:00.000Z"
  await db.batch([former(1, "register", null), former(2, "inspect", inspectedAt)])
  await execSql(db, sqlOf(migration))

  const issued: string[] = []
  const assets = new AssetRepository(
    withRevisionAccess(
      createContext({
        prepare: (query) => {
          issued.push(query)
          return db.prepare(query)
        },
        batch: db.batch.bind(db),
      }),
      {
        guards: [],
        accountId,
        requestId: crypto.randomUUID(),
        now: actor.now,
        disclose: async () => {},
        audit: () => [],
      },
    ),
  )
  const page = { history: false, offset: 0, limit: 50 }
  expect(await assets.list({ ...page, id: unit.id, history: true })).toMatchObject([
    { revision: 2, action: "inspect", inspected_at: inspectedAt, inspection: null },
    { revision: 1, action: "register", inspected_at: null, inspection: null },
  ])
  expect(await assets.list({ ...page, inspection_result: "missing" })).toEqual([])

  const { latest } = await assets.load(unit.id, crypto.randomUUID())
  const inspection = { on: "2027-03-31", result: "missing", note: null } as const
  const checked = latest!.change(
    new AssetChangeValue({ ...unit, expected_revision: 2, action: "inspect", inspection }),
    actor,
  )!
  expect(await assets.save(checked, crypto.randomUUID())).toEqual({ id: unit.id, revision: 3 })
  expect(await assets.list({ ...page, inspection_result: "missing" })).toMatchObject([
    { id: unit.id, revision: 3, inspected_at: actor.now.toISOString(), inspection },
  ])
  const query = issued.at(-1)!
  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${query}`)
    .bind(...Array.from(query.matchAll(/\?/g), () => 1))
    .all<{ detail: string }>()
  expect(plan.results.map(({ detail }) => detail)).toContain(
    "SEARCH current USING INDEX equipment_inspection_result (<expr>=?)",
  )
})
