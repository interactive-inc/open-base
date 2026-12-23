import type { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import type { DepartmentRecord } from "@open-base/core/external/organization/lib/department-record"

type DepartmentPeriod = DepartmentRecord["periods"][number]

export const organizationId = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"
export const otherOrganizationId = "5d2c1b0a-9e8f-4a7b-8c6d-5e4f3a2b1c0d"

export function organizationOf(
  extra: Partial<OrganizationChangeValue> = {},
): Readonly<OrganizationChangeValue> {
  return {
    id: organizationId,
    expected_revision: 0,
    name: "Example Holdings",
    aliases: ["Example"],
    corporate_number: "9999999999990",
    status: "active",
    reason: "Register",
    ...extra,
  }
}

export function periodOf(
  starts_on: string,
  ends_on: string | null,
  extra: Partial<DepartmentPeriod> = {},
): DepartmentPeriod {
  return { starts_on, ends_on, name: "Sales", parent_id: null, ...extra }
}

export function departmentOf(
  id: string,
  periods: DepartmentPeriod[],
  extra: Partial<DepartmentRecord> = {},
): DepartmentRecord {
  return {
    id,
    expected_revision: 0,
    organization_id: organizationId,
    periods,
    ending: null,
    reason: "Register",
    ...extra,
  }
}
