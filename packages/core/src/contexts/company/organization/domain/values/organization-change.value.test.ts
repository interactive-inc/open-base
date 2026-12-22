import { describe, expect, test } from "vitest"
import type { CompanyPermissionKey } from "@open-base/core/company/workforce/lib/iam/company-permission-key"
import {
  type CompanyResourceType,
  companyResourceTypes,
} from "@open-base/core/company/revision/lib/company-resource-type"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { OrganizationChangeValue } from "@open-base/core/company/organization/domain/values/organization-change.value"
import {
  CompanyActorValue,
  type CompanyCapability,
} from "@open-base/core/company/workforce/domain/values/company-actor.value"

function actor(
  capabilities: ReadonlyArray<CompanyCapability>,
  permissions: ReadonlyArray<CompanyPermissionKey>,
): CompanyActorValue {
  return CompanyActorValue.restore({
    accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
    employeeId: null,
    organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
    capabilities,
    permissions,
  })
}

const expectedPermissions: ReadonlyArray<
  readonly [CompanyResourceType, ReadonlyArray<CompanyPermissionKey>]
> = [
  ["legal-entity", ["org:write"]],
  ["company-profile", ["org:write"]],
  ["site", ["org:write"]],
  ["workplace", ["org:write"]],
  ["organization-unit", ["org:write"]],
  ["assignment", ["org:write"]],
  ["reporting-relation", ["org:write"]],
  ["job", ["org:write"]],
  ["organizational-office", ["org:write"]],
  ["office-assignment", ["org:write"]],
  ["responsibility", ["org:write"]],
  ["authority-scope", ["org:write"]],
  ["responsibility-assignment", ["org:write"]],
  ["collective-body", ["org:write"]],
  ["collective-body-membership", ["org:write"]],
  ["organizational-authority", ["org:write"]],
  ["person", ["employee:write"]],
  ["employee", ["employee:write"]],
  ["employment", ["employee:write"]],
  ["grade", ["master:grade:write"]],
  ["position", ["master:position:write"]],
  ["grade-assignment", ["employee:write", "employee:write:attributes"]],
]
const unmappedTypes: ReadonlyArray<CompanyResourceType> = [
  "account-employee-link",
  "personnel-action",
  "officer",
]
const allPermissions: ReadonlyArray<CompanyPermissionKey> = [
  "org:write",
  "master:org:write",
  "master:grade:write",
  "master:position:write",
  "employee:write",
  "employee:write:basic",
  "employee:write:attributes",
  "account_link:write",
  "officer:write",
]

describe("OrganizationChangeValue.canBeAppliedBy", () => {
  test("変更対象は作成時の資源種別を重複なく保持する", () => {
    const resourceTypes: CompanyResourceType[] = ["employee", "employee"]
    const change = new OrganizationChangeValue({ resourceTypes })
    resourceTypes.push("grade")
    expect(change.resourceTypes).toEqual(["employee"])
    expect(Object.isFrozen(change.resourceTypes)).toBe(true)
    expect(Object.isFrozen(change)).toBe(true)
  })

  test("すべての資源種別に写像か拒否のどちらかを定める", () => {
    expect(new Set([...expectedPermissions.map(([type]) => type), ...unmappedTypes])).toEqual(
      new Set(companyResourceTypes),
    )
  })

  for (const [type, permissions] of expectedPermissions) {
    test(`${type}はcompany:writeだけでは変更できず、個別権限で変更できる`, () => {
      expect(
        new OrganizationChangeValue({ resourceTypes: [type] }).canBeAppliedBy(
          actor(["company:write"], []),
        ),
      ).toBe(false)
      expect(
        new OrganizationChangeValue({ resourceTypes: [type] }).canBeAppliedBy(
          actor(
            ["company:write"],
            allPermissions.filter((permission) => !permissions.includes(permission)),
          ),
        ),
      ).toBe(false)
      for (const permission of permissions) {
        expect(
          new OrganizationChangeValue({ resourceTypes: [type] }).canBeAppliedBy(
            actor(["company:write"], [permission]),
          ),
        ).toBe(true)
        expect(
          new OrganizationChangeValue({ resourceTypes: [type] }).canBeAppliedBy(
            actor([], [permission]),
          ),
        ).toBe(false)
      }
    })
  }

  for (const type of unmappedTypes) {
    test(`${type}は全権限を持っても組織変更では変更できない`, () => {
      expect(
        new OrganizationChangeValue({ resourceTypes: [type] }).canBeAppliedBy(
          actor(["company:write"], allPermissions),
        ),
      ).toBe(false)
    })
  }

  test("混在する変更はすべての種別の権限を要求する", () => {
    const orgWriter = actor(["company:write"], ["org:write"])
    expect(
      new OrganizationChangeValue({
        resourceTypes: ["organization-unit", "grade-assignment"],
      }).canBeAppliedBy(orgWriter),
    ).toBe(false)
    expect(
      new OrganizationChangeValue({
        resourceTypes: ["organization-unit", "grade-assignment"],
      }).canBeAppliedBy(actor(["company:write"], ["org:write", "employee:write:attributes"])),
    ).toBe(true)
  })

  test("種別が無い変更は拒否し、company:adminは全写像種別を変更できる", () => {
    const admin = actor(["company:admin"], [])
    expect(new OrganizationChangeValue({ resourceTypes: [] }).canBeAppliedBy(admin)).toBe(false)
    expect(
      new OrganizationChangeValue({
        resourceTypes: expectedPermissions.map(([type]) => type),
      }).canBeAppliedBy(admin),
    ).toBe(true)
    expect(
      new OrganizationChangeValue({ resourceTypes: ["account-employee-link"] }).canBeAppliedBy(
        admin,
      ),
    ).toBe(false)
  })
})
