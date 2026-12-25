import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const migrationName = names.find((name) => name.endsWith("_organization_search.sql"))!
const prior = names
  .filter((name) => name < migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")
/** 検索の索引を足すmigrationと、索引に項目を足し直す後のmigration。 */
const migrations = names
  .filter((name) => name >= migrationName)
  .map((name) => readFileSync(join(directory, name), "utf8"))
  .join("\n")

const account = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
const page = { history: false, offset: 0, limit: 50 }

test("前の組織の版を一つも変えず、規模と都道府県の項目が無い版も名称で探せる", async () => {
  const db = await createLocalD1Database({ schema: prior })
  const append = (id: string, revision: number, content: object) =>
    db
      .prepare(
        "INSERT INTO organization_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          aliases: [],
          corporate_number: null,
          status: "active",
          ...content,
        }),
      )
      .run()
  const rows = async () =>
    (await db.prepare("SELECT * FROM organization_revisions ORDER BY record_id, revision").all())
      .results
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const [renamed, known] = [crypto.randomUUID(), crypto.randomUUID()]
  await append(renamed, 1, { name: "Example Holdings" })
  await append(renamed, 2, { name: "Example Group" })
  await append(known, 1, { name: "Sample Works", region: "Tokyo", employee_count: 30 })
  const before = await rows()
  await execSql(db, migrations)
  expect(before).toHaveLength(3)
  expect(await rows()).toEqual(before)

  const organizations = new OrganizationRepository(
    withRevisionAccess(createContext(db), {
      guards: [],
      accountId: account,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  const idsOf = async (query: Partial<Parameters<OrganizationRepository["list"]>[0]>) =>
    (await organizations.list({ ...page, ...query })).map((organization) => organization.id)
  expect(await idsOf({ search: "group" })).toEqual([renamed])
  expect(await idsOf({ search: "holdings" })).toEqual([])
  expect(await idsOf({ region: "Tokyo", max_employee_count: 30 })).toEqual([known])
  expect(await idsOf({ min_annual_revenue_yen: 0 })).toEqual([])
  expect((await organizations.list({ ...page, id: known }))[0]).toMatchObject({
    employee_count: 30,
    name_kana: null,
    representative_name: null,
    annual_revenue_yen: null,
    fiscal_year_end_month: null,
  })
})
