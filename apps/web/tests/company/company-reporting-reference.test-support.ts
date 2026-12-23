import { testDerivedId } from "@tests/system/system-test-id.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { createCompanyPlaceTestContext } from "@tests/company/company-place.test-support"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 独立した二人の在籍と、組織を指定した上長関係の履歴を検証する。 */
export async function createCompanyReportingReferenceTestContext() {
  const company = await createCompanyPlaceTestContext()
  const people = ["worker", "manager"].flatMap(
    (id): ReadonlyArray<CompanyResourceDraft> => [
      {
        ...company.common,
        type: "person",
        id: `person:${id}`,
        attributes: { officialName: id },
      },
      {
        ...company.common,
        type: "employee",
        id: testDerivedId("employee", id),
        attributes: { personId: `person:${id}` },
      },
      {
        ...company.common,
        type: "employment",
        id: testDerivedId("employment", id),
        attributes: {
          employeeId: testDerivedId("employee", id),
          status: "ACTIVE",
          employmentType: "FULL_TIME",
        },
      },
    ],
  )
  const reporting: CompanyResourceDraft = {
    ...company.common,
    type: "reporting-relation",
    id: "reporting:worker",
    effectiveTo: CalendarDateValue.restore("2030-07-01"),
    attributes: {
      employeeId: testDerivedId("employee", "worker"),
      managerEmployeeId: testDerivedId("employee", "manager"),
      organizationUnitId: "0190005f-0000-7000-8000-3d39a82ae356",
    },
  }
  const closed: CompanyResourceDraft = {
    ...reporting,
    revision: 2,
    state: "void",
    effectiveFrom: CalendarDateValue.restore("2030-07-01"),
    effectiveTo: null,
  }
  return { ...company, people, reporting, closed, resources: [company.unit, ...people, reporting] }
}
