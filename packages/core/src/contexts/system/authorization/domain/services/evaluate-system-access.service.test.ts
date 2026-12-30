import { describe, expect, test } from "vitest"
import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"

const evaluateSystemAccessService = new EvaluateSystemAccessService()

const baseInput: Parameters<EvaluateSystemAccessService["evaluate"]>[0] = {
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

test("対象なしの有無の確認と、指定した対象での操作を混同しない", () => {
  const check = {
    ...baseInput,
    permissionKeys: new Set<string>(),
    scopedPermissionKeys: new Map([
      ["scope:1", new Set(["record:write"])],
      ["scope:2", new Set(["system:admin"])],
    ]),
  }
  expect(evaluateSystemAccessService.permissionDecision({ ...check, resourceScope: null })).toBe(
    "allowed",
  )
  expect(evaluateSystemAccessService.permissionDecision(check)).toBe("allowed")
  expect(
    evaluateSystemAccessService.permissionDecision({ ...check, resourceScope: "scope:2" }),
  ).toBe("scope_denied")
  expect(
    evaluateSystemAccessService.permissionDecision({
      ...check,
      requiredPermission: "record:delete",
    }),
  ).toBe("permission_denied")
  expect(evaluateSystemAccessService.evaluate({ ...check, field: "private" }).reason).toBe(
    "field_denied",
  )
  expect(
    evaluateSystemAccessService.evaluate({
      ...check,
      evaluatedAt: new Date(NaN),
      permissionKeys: new Set(["system:admin"]),
    }).reason,
  ).toBe("invalid_context")
  expect(
    evaluateSystemAccessService.evaluate({
      ...check,
      permissionKeys: new Set(["system:admin"]),
      authorityEvidence: null,
    }).reason,
  ).toBe("authority_required")
})
