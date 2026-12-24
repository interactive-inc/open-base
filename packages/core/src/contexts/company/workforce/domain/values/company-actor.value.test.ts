import { InvalidCompanyActorError } from "@open-base/core/company/workforce/domain/errors"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { describe, expect, test } from "vitest"

function allowedWorkforceActions(actor: CompanyActorValue) {
  return (["create", "update", "delete"] as const).filter((action) =>
    actor.canChangeWorkforce(action),
  )
}

describe("CompanyActorValue", () => {
  test("owns organization scope and capability checks", () => {
    const actor = CompanyActorValue.restore({
      accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      employeeId: "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1",
      organizationIds: ["01900060-0000-7000-8000-e53d7d4223a9"],
      capabilities: ["company:read"],
    })

    expect(actor.canAccessOrganization("01900060-0000-7000-8000-e53d7d4223a9")).toBe(true)
    expect(actor.canAccessOrganization("01900060-0000-7000-8000-b4069a636599")).toBe(false)
    expect(actor.hasCapability("company:read")).toBe(true)
    expect(actor.hasCapability("company:write")).toBe(false)
    expect(actor.canChangeWorkforce("update")).toBe(false)
    expect(Object.isFrozen(actor)).toBe(true)
    expect(Object.isFrozen(actor.organizationIds)).toBe(true)
  })

  test("the capability to initialize the company does not stand in for the others", () => {
    const actor = CompanyActorValue.restore({
      accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      employeeId: null,
      organizationIds: ["*"],
      capabilities: ["company:admin"],
    })

    expect(actor.canAccessOrganization("01900060-0000-7000-8000-974d7bba80bb")).toBe(true)
    expect(actor.hasCapability("company:admin")).toBe(true)
    expect(actor.hasCapability("company:read")).toBe(false)
    expect(actor.hasCapability("company:write")).toBe(false)
    expect(COMPANY_PERMISSION_KEYS.filter((key) => actor.hasPermission(key))).toEqual([])
    expect(allowedWorkforceActions(actor)).toEqual([])
    expect(actor.canReadResource("employee")).toBe(false)
  })

  test("workforce update does not imply broad Company write", () => {
    const actor = CompanyActorValue.restore({
      accountId: "76e2eea1-f607-4020-90cf-7433ebf4d242",
      employeeId: null,
      organizationIds: ["01900060-0000-7000-8000-e53d7d4223a9"],
      capabilities: ["company:workforce:update"],
    })

    expect(allowedWorkforceActions(actor)).toEqual(["update"])
    expect(actor.hasCapability("company:write")).toBe(false)
  })

  test("registering and cancelling the workforce needs both Company write and employee:write", () => {
    const allowed = (
      capabilities: CompanyActorValue["capabilities"],
      permissions: CompanyActorValue["permissions"],
    ) =>
      allowedWorkforceActions(
        CompanyActorValue.restore({
          accountId: "76e2eea1-f607-4020-90cf-7433ebf4d242",
          employeeId: null,
          organizationIds: ["01900060-0000-7000-8000-e53d7d4223a9"],
          capabilities,
          permissions,
        }),
      )

    expect(allowed(["company:write"], [])).toEqual([])
    expect(allowed(["company:write"], ["org:write", "employee:write:basic"])).toEqual([])
    expect(allowed([], ["employee:write"])).toEqual([])
    expect(allowed(["company:workforce:update"], ["employee:write"])).toEqual(["update"])
    expect(allowed(["company:write", "company:workforce:update"], [])).toEqual(["update"])
    expect(allowed(["company:write"], ["employee:write"])).toEqual(["create", "update", "delete"])
  })

  test("rejects ambiguous or duplicated actor claims", () => {
    expect(() =>
      CompanyActorValue.restore({
        accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
        employeeId: null,
        organizationIds: [
          "01900060-0000-7000-8000-e53d7d4223a9",
          "01900060-0000-7000-8000-e53d7d4223a9",
        ],
        capabilities: ["company:read"],
      }),
    ).toThrow(InvalidCompanyActorError)
  })
})
