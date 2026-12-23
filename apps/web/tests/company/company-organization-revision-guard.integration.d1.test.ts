import { expect, test } from "vitest"
import { companyOrganizations } from "@open-base/core/database/schema/company/revision"
import { CompanyRevisionGuard } from "@open-base/core/company/revision/interface/operations/company-revision-guard"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createUnregisteredCompanyDatabase } from "@tests/company/create-unregistered-company-database.test-support"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

test("Company 版の競合と組織不在で他 context の batch 書込を戻す", async () => {
  const database = await createUnregisteredCompanyDatabase()
  await database
    .prepare(`INSERT INTO company_organizations
      (id, revision, name, representative_name, created_at, updated_at)
      VALUES ('${CompanyOrganizationIdValue.DEFAULT}', 1, 'Before', '', 1, 1)`)
    .run()
  const orm = drizzle(database)
  const write = orm
    .update(companyOrganizations)
    .set({ name: "After" })
    .where(eq(companyOrganizations.id, CompanyOrganizationIdValue.DEFAULT))
  const revisions = new CompanyRevisionGuard(createContext(database))
  const guard = (
    expectedRevision: number,
    organizationId: string = CompanyOrganizationIdValue.DEFAULT,
  ) => {
    const statement = revisions.prepare({
      organizationId,
      expectedRevision,
    })
    if (statement instanceof Error) {
      throw statement
    }
    return statement
  }
  const name = () =>
    database
      .prepare(
        `SELECT name FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<string>("name")

  await expect(orm.batch([guard(0), write])).rejects.toThrow("company_revision_conflict")
  expect(await name()).toBe("Before")

  await expect(
    orm.batch([guard(1, "01900060-0000-7000-8000-9f96a06e569f"), write]),
  ).rejects.toThrow("company_revision_conflict")
  expect(await name()).toBe("Before")

  await orm.batch([guard(1), write])
  expect(await name()).toBe("After")
})
