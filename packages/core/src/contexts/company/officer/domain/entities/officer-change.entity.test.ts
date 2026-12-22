import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { describe, expect, test } from "vitest"
import { OfficerChangeEntity } from "@open-base/core/company/officer/domain/entities/officer-change.entity"
import {
  officerActor,
  officerResource,
} from "@open-base/core/company/officer/test/officer.test-support"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

const change = (resources = [officerResource()], extra: object = {}) => ({
  commandId: "command:officer-1",
  expectedRevision: 0,
  reason: "Appointed",
  recordedAt: 1,
  resources,
  ...extra,
})

describe("OfficerChangeEntity", () => {
  test("plans a register change for the officer writer", () => {
    const planned = OfficerChangeEntity.plan("register", officerActor(), change())
    expect(OfficerChangeEntity.isValid(planned)).toBe(true)
  })

  test("refuses a company writer without the officer permission", () => {
    const actor = CompanyActorValue.restore({
      accountId: "c0975461-26d2-43a1-86d2-124bd000d9c9",
      employeeId: null,
      organizationIds: ["*"],
      capabilities: ["company:read", "company:write"],
      permissions: ["org:write", "master:org:write"],
    })
    expect(OfficerChangeEntity.plan("register", actor, change())).toBeInstanceOf(
      CompanyForbiddenError,
    )
  })

  test("refuses another organization", () => {
    expect(
      OfficerChangeEntity.plan(
        "register",
        officerActor(),
        change([officerResource({ organizationId: "01900060-0000-7000-8000-b4069a636599" })]),
      ),
    ).toBeInstanceOf(CompanyForbiddenError)
  })

  test("refuses other resource types in the same change", () => {
    const person = {
      ...officerResource(),
      type: "person" as const,
      id: "person:outside-1",
      attributes: { officialName: "Example Person" },
    }
    expect(
      OfficerChangeEntity.plan("register", officerActor(), change([officerResource(), person])),
    ).toMatchObject({
      code: "invalid_change",
    })
  })

  test("refuses corrections on a register change", () => {
    expect(
      OfficerChangeEntity.plan(
        "register",
        officerActor(),
        change(undefined, {
          corrections: [
            { type: "officer", id: "officer:director-1", revision: 1, correctsRevision: 1 },
          ],
          evidenceReferences: [{ context: "governance", kind: "minutes", id: "m-1", version: "1" }],
        }),
      ),
    ).toMatchObject({ code: "invalid_change" })
  })
})
