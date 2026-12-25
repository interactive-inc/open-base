import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"

async function fixture() {
  const database = await createLocalD1Database()
  const root = await publishCompanyRoot(database, { actorAccountId: "account:one", recordedAt: 1 })
  return { database, root, units: new ReadOrganizationUnits(createContext(database)) }
}

test("組織単位を、会社と組織の版と一緒に返す", async () => {
  const f = await fixture()

  expect(await f.units.readSnapshot()).toMatchObject({
    companyRevision: 1,
    units: [
      {
        organizationUnitId: f.root.organizationUnitId,
        code: "COMPANY",
        kind: "COMPANY",
        parentOrganizationUnitId: null,
        startsOn: "2020-01-01",
        endsOn: null,
      },
    ],
  })
})

test("取り消した組織単位は返さない", async () => {
  const f = await fixture()
  const revisions = new RevisionFixture({ database: f.database })
  const stored = await revisions.findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["organization-unit"],
  })

  if (!stored.ok) {
    throw stored.cause
  }

  const change = CompanyChangeValue.create({
    commandId: "remove-root",
    expectedRevision: 1,
    actorAccountId: "account:one",
    recordedAt: 2,
    reason: "Remove the organization",
    resources: stored.resources.map((unit) => ({ ...unit.toProps(), revision: 2, state: "void" })),
  })

  if (change instanceof Error) {
    throw change
  }

  expect(await revisions.write(change)).toMatchObject({ kind: "applied" })
  expect(await f.units.readSnapshot()).toMatchObject({ units: [] })
})

test("組織の版の行が無ければ、組織が無いとは答えず失敗を返す", async () => {
  const f = await fixture()
  await f.database.prepare("DELETE FROM company_organization_lifecycle_states").run()

  expect(await f.units.readSnapshot()).toMatchObject({
    code: "invalid_organization_lifecycle_state",
  })
})
