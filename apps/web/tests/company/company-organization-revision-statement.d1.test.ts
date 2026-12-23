import { execSql } from "@tests/system/exec-sql.test-support"
import { CompanyRevisionGuard } from "@open-base/core/company/revision/interface/operations/company-revision-guard"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadOrganizationLifecycleRevision } from "@open-base/core/company/organization/interface/queries/read-organization-lifecycle-revision"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

async function createDatabase(): Promise<D1Database> {
  const database = await createLocalD1Database({ schema: "" })
  await execSql(
    database,
    "CREATE TABLE company_organizations (id TEXT PRIMARY KEY, revision INTEGER NOT NULL)",
  )
  await execSql(
    database,
    `INSERT INTO company_organizations VALUES ('${CompanyOrganizationIdValue.DEFAULT}', 7)`,
  )
  await execSql(
    database,
    "CREATE TABLE company_organization_lifecycle_states (id INTEGER PRIMARY KEY, revision INTEGER)",
  )
  await execSql(database, "CREATE TABLE effects (id INTEGER PRIMARY KEY)")
  return database
}

function guard(database: D1Database, organizationId: string, expectedRevision: number) {
  const revisions = new CompanyRevisionGuard(createContext(database))
  const statement = revisions.statement({
    organizationId,
    expectedRevision,
  })
  if (statement instanceof Error) {
    throw statement
  }
  return statement
}

test("会社版が一致すれば同じbatchの書込みを確定する", async () => {
  const database = await createDatabase()

  await database.batch([
    guard(database, CompanyOrganizationIdValue.DEFAULT, 7),
    database.prepare("INSERT INTO effects VALUES (1)"),
  ])

  expect(await database.prepare("SELECT count(*) AS n FROM effects").first<number>("n")).toBe(1)
})

test("会社版の不一致と組織の不在では、同じbatchの書込みを全体で戻す", async () => {
  const database = await createDatabase()

  for (const [organizationId, revision] of [
    [CompanyOrganizationIdValue.DEFAULT, 6],
    ["01900060-0000-7000-8000-12268fccf2cc", 7],
  ] as const) {
    await expect(
      database.batch([
        database.prepare("INSERT INTO effects VALUES (2)"),
        guard(database, organizationId, revision),
      ]),
    ).rejects.toThrow("malformed JSON")
  }

  expect(await database.prepare("SELECT count(*) AS n FROM effects").first<number>("n")).toBe(0)
})

test("不正な組織IDと版を拒否する", async () => {
  const database = await createDatabase()

  const revisions = new CompanyRevisionGuard(createContext(database))
  expect(
    revisions.statement({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      expectedRevision: -1,
    }),
  ).toBeInstanceOf(Error)
  expect(
    revisions.statement({
      organizationId: "",
      expectedRevision: 1,
    }),
  ).toBeInstanceOf(Error)
})

test("期間台帳の版を返し、未作成はnull、参照できない場合は失敗を返す", async () => {
  const database = await createDatabase()

  expect(await new ReadOrganizationLifecycleRevision(createContext(database)).execute()).toBeNull()
  await database.prepare("INSERT INTO company_organization_lifecycle_states VALUES (1, 12)").run()
  expect(await new ReadOrganizationLifecycleRevision(createContext(database)).execute()).toBe(12)
  expect(
    await new ReadOrganizationLifecycleRevision(
      createContext(await createLocalD1Database({ schema: "" })),
    ).execute(),
  ).toBeInstanceOf(Error)
})
