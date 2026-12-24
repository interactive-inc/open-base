import { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { describe, expect, test } from "vitest"
import { toCompanyActorGrants } from "@/api/http/company/to-company-actor-grants"
import { ApplyOrganizationChange } from "@open-base/core/company/change/application/apply-organization-change"
import { CreateAccountEmployeeLinks } from "@open-base/core/company/change/application/create-account-employee-links"
import { CreateEmployees } from "@open-base/core/company/change/application/create-employees"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { toCompanyPersonnelSession } from "@/api/http/company/to-company-personnel-session"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

const managerPermissions = [
  "employee:read",
  "employee:create",
  "employee:update",
  "employee:lifecycle:request",
]
const organizationManagerPermissions = ["employee:read", "org:manage", "employee:lifecycle:apply"]

function toActor(granted: ReadonlyArray<string>): CompanyActorValue {
  const grants = toCompanyActorGrants((permission) => granted.includes(permission))
  return CompanyActorValue.restore({
    accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
    employeeId: "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1",
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: grants.capabilities,
    permissions: grants.permissions,
  })
}

function createRepository() {
  const writes: unknown[] = []
  const applied: CompanyResourceWriteResult = {
    kind: "applied",
    organizationRevision: 1,
    replayed: false,
  }
  const store = new CompanyChangeRepository(unitContext)
  store.save = async (change) => {
    writes.push(change)
    return applied
  }
  store.restoresVoided = async () => false
  return { writes, store }
}

const organizationUnitChange = {
  commandId: "command:organization-unit",
  expectedRevision: 0,
  reason: "組織を作成する",
  recordedAt: 1,
  resources: [
    {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "organization-unit" as const,
      id: "organization-unit-period:root",
      revision: 1,
      state: "active" as const,
      effectiveFrom: CalendarDateValue.restore("2026-01-01"),
      effectiveTo: null,
      attributes: {
        organizationUnitId: "organization-unit:root",
        code: "ROOT",
        officialName: "Company",
        kind: "COMPANY",
        parentOrganizationUnitId: null,
      },
    },
  ],
}

const accountLinkChange = {
  commandId: "command:account-link",
  expectedRevision: 0,
  reason: "アカウントを紐付ける",
  recordedAt: 1,
  resources: [
    {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "account-employee-link" as const,
      id: "account-link:one",
      revision: 1,
      state: "active" as const,
      effectiveFrom: CalendarDateValue.restore("2026-01-01"),
      effectiveTo: null,
      attributes: {
        accountId: "f3b9abc8-e975-4769-98eb-ffca70786ee5",
        employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
      },
    },
  ],
}

describe("toCompanyActorGrants", () => {
  test("従業員の登録・更新権限から会社全体の変更資格と発令確定権限を導出しない", () => {
    const grants = toCompanyActorGrants((permission) => managerPermissions.includes(permission))

    expect(grants.capabilities).toEqual(["company:read", "company:workforce:update"])
    expect(grants.permissions).toContain("employee:write:basic")
    expect(grants.permissions).not.toContain("employee:write")
    expect(grants.permissions).not.toContain("org:write")
  })

  test("employee:createだけでは変更資格を持たない", () => {
    const grants = toCompanyActorGrants((permission) => permission === "employee:create")

    expect(grants).toEqual({ capabilities: [], permissions: [] })
  })

  test("アカウント管理権限だけがaccount_link:writeになる", () => {
    expect(toCompanyActorGrants((permission) => permission === "account:manage")).toEqual({
      capabilities: [],
      permissions: ["account_link:write"],
    })
    expect(
      toCompanyActorGrants((permission) => organizationManagerPermissions.includes(permission))
        .permissions,
    ).not.toContain("account_link:write")
    expect(
      toCompanyActorGrants((permission) => managerPermissions.includes(permission)).permissions,
    ).not.toContain("account_link:write")
  })

  test("発令確定権限だけがemployee:writeになる", () => {
    const grants = toCompanyActorGrants((permission) => permission === "employee:lifecycle:apply")

    expect(grants.permissions).toEqual(["employee:write"])
    expect(grants.capabilities).toEqual([])
  })

  test("管理者の権限は会社を初期化する資格だけになる", () => {
    expect(toCompanyActorGrants((permission) => permission === "system:admin")).toEqual({
      capabilities: ["company:admin"],
      permissions: [],
    })
  })

  test("組織管理者は会社全体の変更資格を持つ", () => {
    expect(
      toCompanyActorGrants((permission) => organizationManagerPermissions.includes(permission)),
    ).toMatchObject({ capabilities: ["company:read", "company:write"] })
  })
})

describe("組織の管理と従業員の編集を持つ主体", () => {
  test("両方の資格を持ち、従業員を更新できるが登録と取消はできない", () => {
    const granted = ["org:manage", "employee:update"]

    expect(toCompanyActorGrants((permission) => granted.includes(permission))).toEqual({
      capabilities: ["company:read", "company:write", "company:workforce:update"],
      permissions: ["org:read", "org:write", "master:org:write", "employee:write:basic"],
    })
    expect(toActor(granted).canChangeWorkforce("create")).toBe(false)
    expect(toActor(granted).canChangeWorkforce("update")).toBe(true)
    expect(toActor(granted).canChangeWorkforce("delete")).toBe(false)
  })

  test("組織の管理だけでは従業員を更新できず、人事発令の確定を足すと登録も取消もできる", () => {
    for (const action of ["create", "update", "delete"] as const) {
      expect(toActor(["org:manage"]).canChangeWorkforce(action)).toBe(false)
      expect(toActor(["org:manage", "employee:lifecycle:apply"]).canChangeWorkforce(action)).toBe(
        true,
      )
    }
  })
})

describe("業務管理者相当のCompany Actor", () => {
  const actor = toActor(managerPermissions)

  test("人事発令を直接確定できない", () => {
    expect(actor.hasPermission("employee:write")).toBe(false)
    expect(toCompanyPersonnelSession(actor)?.hasPermission("employee:lifecycle:apply")).toBe(false)
  })

  test("組織変更を書き込めない", async () => {
    const repository = createRepository()
    const result = await new ApplyOrganizationChange(unitContext, {
      companyChangeRepository: repository.store,
    }).execute({ ...organizationUnitChange, actor })

    expect(result).toEqual({ kind: "forbidden" })
    expect(repository.writes).toHaveLength(0)
  })

  test("アカウントと従業員の紐付けを書き込めない", async () => {
    const repository = createRepository()
    const result = await new CreateAccountEmployeeLinks(unitContext, {
      companyChangeRepository: repository.store,
    }).execute({ ...accountLinkChange, actor })

    expect(result).toEqual({ kind: "forbidden" })
    expect(repository.writes).toHaveLength(0)
  })

  test("登録手続きを経ずに従業員を作成できない", async () => {
    const repository = createRepository()
    const result = await new CreateEmployees(unitContext, {
      companyChangeRepository: repository.store,
    }).execute({
      ...accountLinkChange,
      actor,
      resources: [
        {
          ...accountLinkChange.resources[0],
          type: "employee",
          id: "employee:one",
          attributes: {},
        },
      ],
    })

    expect(result).toEqual({ kind: "forbidden" })
    expect(repository.writes).toHaveLength(0)
  })
})

describe("管理者と組織管理者のCompany Actor", () => {
  test("組織とアカウントの管理者は組織変更と紐付けを書き込み、発令を確定できる", async () => {
    const actor = toActor([...organizationManagerPermissions, "account:manage"])
    const repository = createRepository()

    expect(
      await new ApplyOrganizationChange(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...organizationUnitChange, actor }),
    ).toMatchObject({ kind: "applied" })
    expect(
      await new CreateAccountEmployeeLinks(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...accountLinkChange, actor }),
    ).toMatchObject({ kind: "applied" })
    expect(toCompanyPersonnelSession(actor)?.hasPermission("employee:lifecycle:apply")).toBe(true)
  })

  test("管理者の権限だけでは組織変更も紐付けも発令も確定できない", async () => {
    const actor = toActor(["system:admin"])
    const repository = createRepository()

    expect(
      await new ApplyOrganizationChange(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...organizationUnitChange, actor }),
    ).toEqual({ kind: "forbidden" })
    expect(
      await new CreateAccountEmployeeLinks(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...accountLinkChange, actor }),
    ).toEqual({ kind: "forbidden" })
    expect(toCompanyPersonnelSession(actor)?.hasPermission("employee:lifecycle:apply")).toBe(false)
    expect(repository.writes).toHaveLength(0)
  })

  test("アカウント管理権限の無い組織管理者は組織変更できるが紐付けを書き込めない", async () => {
    const actor = toActor(organizationManagerPermissions)
    const repository = createRepository()

    expect(
      await new ApplyOrganizationChange(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...organizationUnitChange, actor }),
    ).toMatchObject({ kind: "applied" })
    expect(
      await new CreateAccountEmployeeLinks(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...accountLinkChange, actor }),
    ).toEqual({ kind: "forbidden" })
    expect(repository.writes).toHaveLength(1)
  })

  test("アカウント管理権限だけでは会社全体の変更資格が無く紐付けを書き込めない", async () => {
    const actor = toActor(["account:manage"])
    const repository = createRepository()

    expect(actor.hasPermission("account_link:write")).toBe(true)
    expect(
      await new CreateAccountEmployeeLinks(unitContext, {
        companyChangeRepository: repository.store,
      }).execute({ ...accountLinkChange, actor }),
    ).toEqual({ kind: "forbidden" })
    expect(repository.writes).toHaveLength(0)
  })
})
