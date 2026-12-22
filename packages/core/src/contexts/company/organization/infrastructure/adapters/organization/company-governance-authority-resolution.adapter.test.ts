import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { testDerivedId } from "@system/test/system-test-id.test-support"
import { expect, test } from "vitest"
import { CompanyGovernanceAuthorityResolutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-governance-authority-resolution.adapter"
import {
  ResourceRevisionValue,
  type CompanyJsonObject,
} from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const asOf = CalendarDateValue.restore("2030-01-01")
function resource(type: ResourceRevisionValue["type"], id: string, attributes: CompanyJsonObject) {
  const value = ResourceRevisionValue.create({
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    type,
    id,
    attributes,
    revision: 1,
    state: "active",
    effectiveFrom: asOf,
    effectiveTo: null,
  })
  if (value instanceof Error) {
    throw value
  }
  return value
}
function fixture() {
  const resources = [
    resource("responsibility", "responsibility:review", { code: "REVIEW", officialName: "Review" }),
    resource("responsibility-assignment", "responsibility-assignment:review", {
      responsibilityId: "responsibility:review",
      holderType: "employee",
      holderId: "d129cf6a-1452-4b63-be62-59c8ce4e2580",
      authorityScopeId: null,
      delegationAllowed: false,
    }),
    ...Array.from({ length: 1001 }, (_, index) => [
      resource("employee", testDerivedId("employee", index), {
        personId: `person:${index}`,
        employeeCode: `E${index}`,
      }),
      resource("employment", testDerivedId("employment", index), {
        employeeId: testDerivedId("employee", index),
        status: "ACTIVE",
        employmentType: "FULL_TIME",
      }),
      resource("account-employee-link", `link:${index}`, {
        employeeId: testDerivedId("employee", index),
        accountId: testDerivedId("account", index),
      }),
    ]).flat(),
  ]
  return {
    repository: repositoryFake(ReadCompanyResources, {
      findMany: async () => ({ ok: true as const, organizationRevision: 7, resources }),
    }),
    input: {
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      asOf,
      subjectEmployeeId: null,
      criteria: [{ responsibilityCode: "REVIEW", scope: null }],
    },
  }
}

test("千人を超えるAccountの現在状態を一度に確認し、責務を持つ候補だけを返す", async () => {
  const f = fixture()
  let calls = 0
  const result = await new CompanyGovernanceAuthorityResolutionAdapter(unitContext).resolve(
    {
      repository: f.repository,
      readActiveAccountIds: async (ids) => {
        calls += 1
        expect(ids).toHaveLength(1001)
        expect(new Set(ids).size).toBe(1001)
        return new Set(ids)
      },
    },
    f.input,
  )
  expect(result).toMatchObject({
    kind: "resolved",
    resolution: {
      candidates: [
        {
          employeeId: "d129cf6a-1452-4b63-be62-59c8ce4e2580",
          accountId: "b33d54c7-457c-4d51-9623-9298350e0e56",
        },
      ],
    },
  })
  expect(calls).toBe(1)
})

test.each(["unavailable", "unexpected", "inactive"])(
  "一括確認の失敗や対象外IDを管理者への補完で隠さない: %s",
  async (kind) => {
    const f = fixture()
    const result = await new CompanyGovernanceAuthorityResolutionAdapter(unitContext).resolve(
      {
        repository: f.repository,
        readActiveAccountIds: async (ids) => {
          if (kind === "unavailable") {
            return new Error("Account read failed")
          }
          if (kind === "unexpected") {
            return new Set([...ids, "account:unexpected"])
          }
          return new Set(ids.filter((id) => id !== "b33d54c7-457c-4d51-9623-9298350e0e56"))
        },
      },
      f.input,
    )
    if (kind === "inactive") {
      expect(result).toMatchObject({ kind: "resolved", resolution: { candidates: [] } })
    } else {
      expect(result.kind).toBe("unavailable")
    }
  },
)
