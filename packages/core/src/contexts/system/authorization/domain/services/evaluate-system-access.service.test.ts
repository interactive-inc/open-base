import { PermissionValue } from "@open-base/core/system/authorization/domain/values/iam/permission.value"
import { describe, expect, test } from "vitest"
import {
  type SystemAccessPolicyInput,
  EvaluateSystemAccessService,
} from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"

const evaluateSystemAccessService = new EvaluateSystemAccessService()

const baseInput: SystemAccessPolicyInput = {
  permissionKeys: new Set(["record:write"]),
  scopedPermissionKeys: new Map(),
  requiredPermission: "record:write",
  resourceScope: "scope:1",
  field: "amount",
  allowedFields: new Set(["amount"]),
  purpose: "correction",
  allowedPurposes: new Set(["correction"]),
  validFrom: new Date("2026-01-01T00:00:00.000Z"),
  validUntil: new Date("2027-01-01T00:00:00.000Z"),
  evaluatedAt: new Date("2026-06-01T00:00:00.000Z"),
  authorityEvidence: { context: "work", kind: "responsibility", id: "evidence:1", version: "7" },
  authorityRequired: true,
  separationOfDutiesSatisfied: true,
}

describe("EvaluateSystemAccessService.evaluate", () => {
  test("全条件とauthority evidenceが揃う場合だけ許可する", () => {
    expect(evaluateSystemAccessService.evaluate(baseInput)).toEqual({
      allowed: true,
      reason: "allowed",
      authorityEvidence: baseInput.authorityEvidence,
    })
  })

  test("permissionとscopeをfail closedで拒否する", () => {
    const denied = evaluateSystemAccessService.evaluate({
      ...baseInput,
      permissionKeys: new Set(),
      scopedPermissionKeys: new Map(),
    })

    expect(denied).toEqual({ allowed: false, reason: "permission_denied", authorityEvidence: null })
    expect(
      evaluateSystemAccessService.evaluate({
        ...baseInput,
        permissionKeys: new Set(),
        scopedPermissionKeys: new Map([["scope:other", new Set(["record:write"])]]),
      }).reason,
    ).toBe("scope_denied")
  })

  test("field・purpose・期間・職務分離・authorityを独立に拒否する", () => {
    expect(
      evaluateSystemAccessService.evaluate({ ...baseInput, allowedFields: new Set(["title"]) })
        .reason,
    ).toBe("field_denied")
    expect(
      evaluateSystemAccessService.evaluate({ ...baseInput, allowedPurposes: new Set(["review"]) })
        .reason,
    ).toBe("purpose_denied")
    expect(
      evaluateSystemAccessService.evaluate({
        ...baseInput,
        evaluatedAt: new Date("2027-01-01T00:00:00.000Z"),
      }).reason,
    ).toBe("outside_validity")
    expect(
      evaluateSystemAccessService.evaluate({ ...baseInput, separationOfDutiesSatisfied: false })
        .reason,
    ).toBe("separation_of_duties_denied")
    expect(
      evaluateSystemAccessService.evaluate({ ...baseInput, authorityEvidence: null }).reason,
    ).toBe("authority_required")
  })
})

const read = PermissionValue.known("resource:read")
const write = PermissionValue.known("resource:write")

describe("EvaluateSystemAccessService.scoped", () => {
  test("global permission applies to every scope", () => {
    const permissions = evaluateSystemAccessService.scoped(new Set([read.key]), new Map())

    expect(permissions.canAt(read, "scope-1")).toBe(true)
    expect(permissions.canAt(read, "scope-2")).toBe(true)
  })

  test("scoped permission applies only to its scope", () => {
    const permissions = evaluateSystemAccessService.scoped(
      new Set(),
      new Map([["scope-1", new Set([write.key])]]),
    )

    expect(permissions.canAt(write, "scope-1")).toBe(true)
    expect(permissions.canAt(write, "scope-2")).toBe(false)
    expect(permissions.canAt(write, null)).toBe(true)
  })

  test("system administrator bypasses scoped checks", () => {
    const permissions = evaluateSystemAccessService.scoped(new Set(["system:admin"]), new Map())

    expect(permissions.canAt(write, "scope-1")).toBe(true)
  })
})
