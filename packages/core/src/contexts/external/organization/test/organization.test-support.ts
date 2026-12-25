import type { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import type { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import type { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"

type OrganizationFields = ConstructorParameters<typeof OrganizationChangeValue>[0]
type DepartmentFields = ConstructorParameters<typeof DepartmentChangeValue>[0]
type DepartmentPeriod = DepartmentFields["periods"][number]
type RelationFields = ConstructorParameters<typeof OrganizationRelationChangeValue>[0]

export const organizationId = "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12"
export const otherOrganizationId = "5d2c1b0a-9e8f-4a7b-8c6d-5e4f3a2b1c0d"

export function organizationOf(extra: Partial<OrganizationFields> = {}): OrganizationFields {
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
  extra: Partial<DepartmentFields> = {},
): DepartmentFields {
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

/** 一つ目の組織が、二つ目の団体の会員である関係。 */
export function relationOf(extra: Partial<RelationFields> = {}): RelationFields {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    expected_revision: 0,
    from_organization_id: organizationId,
    to_organization_id: otherOrganizationId,
    kind: "member_of",
    starts_on: null,
    ends_on: null,
    note: null,
    ...extra,
  }
}
