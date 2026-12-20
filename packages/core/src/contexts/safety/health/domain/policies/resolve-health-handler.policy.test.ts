import { expect, test } from "vitest"
import { resolveHealthHandler } from "@open-base/core/safety/health/domain/policies/resolve-health-handler.policy"
import { designationOf, today } from "@open-base/core/safety/health/domain/health.test-support"

const effective = designationOf({ status: "designated", acknowledged_on: today })
const handler = { human: true, machine: false, activeEmployee: true, designations: [effective] }

test("受諾した指定を持つ在籍の人の本人だけを担当者とし、受け持つ範囲を返す", () => {
  const grant = resolveHealthHandler(handler)
  expect(grant).not.toBe("health_handler_required")
  if (typeof grant === "string") return
  expect([...grant.scopes]).toEqual(["checkup", "interview"])
  expect(grant.designationIds).toEqual([effective.id])
})

test("AI、他のサービス、退職した人、指定の無い人、受諾前、案、解除後の指定は拒否する", () => {
  const denied = "health_handler_required"
  expect(resolveHealthHandler({ ...handler, human: false })).toBe(denied)
  expect(resolveHealthHandler({ ...handler, machine: true })).toBe(denied)
  expect(resolveHealthHandler({ ...handler, activeEmployee: false })).toBe(denied)
  expect(resolveHealthHandler({ ...handler, designations: [] })).toBe(denied)
  for (const patch of [
    { acknowledged_on: null },
    { status: "released" as const },
    { status: "proposed" as const },
  ])
    expect(resolveHealthHandler({ ...handler, designations: [{ ...effective, ...patch }] })).toBe(
      denied,
    )
})

test("判定は権限の一覧を受け取らず、管理者の権限を渡しても通らない", () => {
  expect(
    resolveHealthHandler({
      ...handler,
      designations: [],
      permissionKeys: new Set(["company:root"]),
    } as never),
  ).toBe("health_handler_required")
})
