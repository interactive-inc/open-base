import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { storeLedgerVersions } from "@tests/company/store-ledger-versions.test-support"

type EmploymentRow = Readonly<{
  organization_id: string
  resource_id: string
  revision: number
  effective_from: string
  attributes_json: string
}>

/** 従業員の雇用を、渡した日か、省けば始まった日の翌日に終える。所属などの後始末は確かめない。 */
export async function endEmployment(
  database: D1Database,
  employeeId: string,
  endsOn?: string,
): Promise<void> {
  const employments = await database
    .prepare(
      `SELECT organization_id, resource_id, revision, effective_from, attributes_json FROM company_resource_heads
       WHERE resource_type = 'employment' AND json_extract(attributes_json, '$.employeeId') = ?1`,
    )
    .bind(employeeId)
    .all<EmploymentRow>()

  await storeLedgerVersions(
    database,
    employments.results.map((employment): CompanyResourceDraft => {
      const started = new Date(`${employment.effective_from}T00:00:00Z`)
      started.setUTCDate(started.getUTCDate() + 1)

      return {
        organizationId: employment.organization_id,
        type: "employment",
        id: employment.resource_id,
        revision: employment.revision + 1,
        state: "active",
        effectiveFrom: CalendarDateValue.restore(employment.effective_from),
        effectiveTo: CalendarDateValue.restore(endsOn ?? started.toISOString().slice(0, 10)),
        attributes: JSON.parse(employment.attributes_json),
      }
    }),
  )
}
