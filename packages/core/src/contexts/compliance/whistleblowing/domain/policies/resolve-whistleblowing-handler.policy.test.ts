import { expect, test } from "vitest"
import { resolveWhistleblowingHandler } from "@open-base/core/compliance/whistleblowing/domain/policies/resolve-whistleblowing-handler.policy"
import {
  designationOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

const effective = designationOf({ status: "designated", acknowledged_on: today })
const handler = { human: true, machine: false, activeEmployee: true, designations: [effective] }

test("受諾した指定を持つ在籍の人の本人だけを担当者とし、受け持つ種類を返す", () => {
  const grant = resolveWhistleblowingHandler(handler)
  expect(grant).not.toBe("whistleblowing_handler_required")
  if (typeof grant === "string") return
  expect([...grant.kinds]).toEqual(["public_interest", "power_harassment"])
  expect(grant.designationIds).toEqual([effective.id])
})

test("AI、他のサービス、退職した人、指定の無い人、受諾前、解除後の指定は拒否する", () => {
  const denied = "whistleblowing_handler_required"
  expect(resolveWhistleblowingHandler({ ...handler, human: false })).toBe(denied)
  expect(resolveWhistleblowingHandler({ ...handler, machine: true })).toBe(denied)
  expect(resolveWhistleblowingHandler({ ...handler, activeEmployee: false })).toBe(denied)
  expect(resolveWhistleblowingHandler({ ...handler, designations: [] })).toBe(denied)
  expect(
    resolveWhistleblowingHandler({
      ...handler,
      designations: [{ ...effective, acknowledged_on: null }],
    }),
  ).toBe(denied)
  expect(
    resolveWhistleblowingHandler({
      ...handler,
      designations: [{ ...effective, status: "released" }],
    }),
  ).toBe(denied)
  expect(
    resolveWhistleblowingHandler({
      ...handler,
      designations: [{ ...effective, status: "proposed" }],
    }),
  ).toBe(denied)
})

test("判定は権限の一覧を受け取らず、管理者の権限を渡しても通らない", () => {
  expect(
    resolveWhistleblowingHandler({
      ...handler,
      designations: [],
      permissionKeys: new Set(["company:root"]),
    } as never),
  ).toBe("whistleblowing_handler_required")
})
