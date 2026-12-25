import { expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { createCompanyEmployerTestContext } from "@tests/company/company-employer.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"

test("決まりの外の雇用形態を持つ古い記録があっても一覧を返し、次の版で決まりの値へ直せる", async () => {
  const f = await createCompanyEmployerTestContext()
  await execSql(
    f.database,
    `DROP TRIGGER company_resource_revisions_no_update;
     UPDATE company_resource_revisions
       SET attributes_json = json_set(attributes_json, '$.employmentType', 'UNKNOWN')
       WHERE resource_type = 'employment' AND resource_id = '${f.employment.id}';
     UPDATE company_resource_heads
       SET attributes_json = json_set(attributes_json, '$.employmentType', 'UNKNOWN')
       WHERE resource_type = 'employment' AND resource_id = '${f.employment.id}';`,
  )

  expect(await f.readEmployer(f.employment.effectiveFrom)).toHaveLength(1)
  const ledger = await new ReadCompanyResources(f.context).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
  })
  if (!ledger.ok) {
    throw ledger.cause
  }
  expect(ledger.resources.map((resource) => resource.attributes["employmentType"])).toContain(
    "UNKNOWN",
  )

  expect(
    CompanyChangeValue.create({
      resources: [
        {
          ...f.employment,
          effectiveFrom: CalendarDateValue.restore(f.employment.effectiveFrom),
          effectiveTo: null,
          attributes: { ...f.employment.attributes, employmentType: "UNKNOWN" },
        },
      ],
      expectedRevision: ledger.organizationRevision,
      commandId: "imported:kept",
      actorAccountId: f.creator.accountId,
      reason: "Keep the imported type",
      recordedAt: 1,
    }),
  ).toMatchObject({ code: "invalid_resource" })
  const corrected = await f.write(
    [f.legalEntity, f.employment],
    ledger.organizationRevision,
    "imported:corrected",
  )
  expect(Number(corrected.status)).toBe(201)
})
