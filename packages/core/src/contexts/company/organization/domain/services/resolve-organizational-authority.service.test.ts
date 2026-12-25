import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { ResolveOrganizationalAuthorityService } from "@open-base/core/company/organization/domain/services/resolve-organizational-authority.service"
import type { ProcedureAuthorityCriterion } from "@open-base/core/company/organization/domain/values/procedure-authority-criterion.value"
import { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { WorkforceStateResolutionError } from "@open-base/core/company/workforce/domain/errors"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"

const asOf = CalendarDateValue.restore("2026-06-01")
const names = ["subject", "manager", "executive", "owner", "retired"] as const

type Name = (typeof names)[number]

const id = (name: string) => WorkforceIdValue.restore("employee", testLiteralId(name))

function resource(
  type: ResourceRevisionValue["type"],
  key: string,
  attributes: ResourceRevisionValue["attributes"],
) {
  const created = ResourceRevisionValue.restore({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id: testLiteralId(`${type}-${key}`),
    revision: 2,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2026-01-01"),
    effectiveTo: null,
    attributes,
  })

  if (created instanceof Error) {
    throw created
  }

  return created
}

const unit = (key: string) =>
  resource("organization-unit", key, {
    organizationUnitId: testLiteralId(key),
    code: key.toUpperCase(),
    officialName: `Example ${key}`,
    kind: "TEAM",
    parentOrganizationUnitId: null,
  })

const assignment = (name: Name, unitKey: string, assignmentType = "PRIMARY") =>
  resource("assignment", `${name}-${unitKey}`, {
    employeeId: id(name),
    employmentId: testLiteralId(`employment-${name}`),
    organizationUnitId: testLiteralId(unitKey),
    assignmentType,
    positionTitle: null,
  })

const reporting = (name: string, manager: string, unitKey = "product") =>
  resource("reporting-relation", `${name}-${manager}`, {
    employeeId: id(name),
    managerEmployeeId: id(manager),
    organizationUnitId: testLiteralId(unitKey),
  })

const link = (name: string, account = name) =>
  resource("account-employee-link", `${name}-${account}`, {
    employeeId: id(name),
    accountId: testLiteralId(`account-${account}`),
  })

const responsibility = (name: Name, unitKey: string, code: string) => [
  resource("responsibility", code, { code, officialName: code }),
  resource("authority-scope", unitKey, {
    scopeType: "organization-unit",
    scopeId: testLiteralId(unitKey),
  }),
  resource("responsibility-assignment", `${name}-${unitKey}-${code}`, {
    responsibilityId: testLiteralId(`responsibility-${code}`),
    authorityScopeId: testLiteralId(`authority-scope-${unitKey}`),
    holderType: "employee",
    holderId: id(name),
    delegationAllowed: false,
  }),
]

const standard = [
  unit("product"),
  unit("finance"),
  assignment("subject", "product"),
  assignment("subject", "finance", "CONCURRENT"),
  assignment("owner", "product"),
  ...names.map((name) => link(name)),
]

function dayOf(resources: ReadonlyArray<ResourceRevisionValue>) {
  return WorkforceDayValue.create({
    asOf,
    companyRevision: 7,
    organizationRevision: 3,
    employees: names.map((name) => ({
      id: id(name),
      code: `CODE-${name}`,
      revision: 1,
      status: name === "retired" ? "TERMINATED" : name === "executive" ? "ON_LEAVE" : "ACTIVE",
      employmentId: name === "retired" ? null : testLiteralId(`employment-${name}`),
    })),
    resources,
  })
}

function resolve(
  resources: ReadonlyArray<ResourceRevisionValue>,
  criteria: ReadonlyArray<ProcedureAuthorityCriterion>,
  input: Readonly<{
    subject?: string | null
    targetUnitCode?: string | null
    active?: ReadonlyArray<string>
  }> = {},
) {
  const day = dayOf(resources)

  if (day instanceof Error) {
    throw day
  }

  const resolved = new ResolveOrganizationalAuthorityService().resolve({
    day,
    criteria,
    subjectEmployeeId: input.subject === null ? null : id(input.subject ?? "subject"),
    targetUnitCode: input.targetUnitCode ?? null,
    activeAccountIds: new Set(
      (input.active ?? names).map((name) => testLiteralId(`account-${name}`)),
    ),
  })

  return resolved instanceof Error
    ? resolved.code
    : resolved.map((candidate) => [
        candidate.qualification.criterionIndex,
        names.find((name) => id(name) === candidate.employeeId),
        candidate.qualification.evidence.kind,
      ])
}

describe("判断できる人を、ある日の会社の状態から選ぶ", () => {
  test("条件の順に候補を並べ、所属の部署、指定した部署、責任の種類から選ぶ", () => {
    const resources = [
      ...standard,
      reporting("subject", "manager"),
      reporting("manager", "executive"),
      ...responsibility("owner", "product", "MANAGER"),
      ...responsibility("subject", "finance", "FINANCE_APPROVER"),
    ]

    expect(
      resolve(
        resources,
        [
          { kind: "employee", employeeCode: "CODE-executive" },
          { kind: "direct_manager" },
          { kind: "department_manager" },
          { kind: "target_department_manager" },
          { kind: "responsibility", responsibilityType: "MANAGER", organizationUnitCode: null },
          {
            kind: "responsibility",
            responsibilityType: "MANAGER",
            organizationUnitCode: "FINANCE",
          },
          { kind: "management_chain" },
        ],
        { targetUnitCode: "PRODUCT" },
      ),
    ).toEqual([
      [0, "executive", "employee"],
      [1, "manager", "direct_manager"],
      [2, "owner", "organization_manager"],
      [3, "owner", "organization_manager"],
      [4, "owner", "responsibility"],
      [6, "manager", "management_chain"],
      [6, "executive", "management_chain"],
    ])
  })

  test("発令が書いた古い符号の責任者も、部署の責任者として選ぶ", () => {
    expect(
      resolve(
        [...standard, ...responsibility("owner", "product", "department_manager")],
        [{ kind: "department_manager" }],
      ),
    ).toEqual([[0, "owner", "organization_manager"]])
  })

  test("所属していない部署への責任は、判断の資格にしない", () => {
    expect(
      resolve(
        [...standard, ...responsibility("owner", "finance", "MANAGER")],
        [{ kind: "target_department_manager" }],
        { targetUnitCode: "FINANCE" },
      ),
    ).toEqual([])
  })

  test("本人、退職した人、使えないアカウントの人は候補にしない", () => {
    expect(
      resolve(
        standard,
        [
          { kind: "employee", employeeCode: "CODE-subject" },
          { kind: "employee", employeeCode: "CODE-retired" },
          { kind: "employee", employeeCode: "CODE-manager" },
          { kind: "employee", employeeCode: "CODE-owner" },
        ],
        { active: ["subject", "retired", "owner"] },
      ),
    ).toEqual([[3, "owner", "employee"]])
  })

  test("上長が分かれても、届く人を一度ずつ近い順に並べる", () => {
    expect(
      resolve(
        [
          ...standard,
          reporting("subject", "manager"),
          reporting("subject", "owner", "finance"),
          reporting("manager", "executive"),
          reporting("owner", "executive"),
        ],
        [{ kind: "management_chain" }],
      ),
    ).toHaveLength(3)
  })

  test("本人のいない手続きでは、本人から決まる条件に候補を出さない", () => {
    expect(
      resolve(
        [...standard, reporting("subject", "manager")],
        [{ kind: "direct_manager" }, { kind: "department_manager" }, { kind: "management_chain" }],
        { subject: null },
      ),
    ).toEqual([])
  })

  test.each([
    [
      "上長の輪",
      [reporting("subject", "manager"), reporting("manager", "subject")],
      "manager_cycle",
    ],
    ["自分が上長", [reporting("subject", "subject")], "manager_cycle"],
    ["退職した上長", [reporting("subject", "retired")], "state_invalid"],
    ["いない上長", [reporting("subject", "unknown")], "employee_reference_missing"],
    ["いない人のアカウント", [link("unknown")], "account_employee_missing"],
    ["一人に二つのアカウント", [link("subject", "second")], "account_employee_duplicate"],
  ])("%sがあれば誰も選ばない", (_, broken, code) => {
    expect(resolve([...standard, ...broken], [{ kind: "direct_manager" }])).toBe(
      `organizational_authority_${code}`,
    )
  })

  test("一つのアカウントが二人につながっていれば誰も選ばない", () => {
    expect(
      resolve(
        [
          ...standard.filter((entry) => entry.id !== link("manager").id),
          link("manager", "subject"),
        ],
        [{ kind: "direct_manager" }],
      ),
    ).toBe("organizational_authority_account_duplicate")
  })

  test("条件が指す相手や本人を引けなければ、候補なしとは答えない", () => {
    expect(resolve(standard, [{ kind: "employee", employeeCode: "UNKNOWN" }])).toBe(
      "organizational_authority_employee_reference_missing",
    )
    expect(resolve(standard, [{ kind: "target_department_manager" }])).toBe(
      "organizational_authority_organization_reference_missing",
    )
    expect(resolve(standard, [{ kind: "direct_manager" }], { subject: "unknown" })).toBe(
      "organizational_authority_subject_missing",
    )
  })

  test("主務が二つある従業員がいれば、その日の状態を作らない", () => {
    expect(dayOf([...standard, assignment("subject", "finance", "PRIMARY")])).toBeInstanceOf(
      WorkforceStateResolutionError,
    )
  })
})
