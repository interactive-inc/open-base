import { ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolveHealthHandlerService } from "@open-base/core/safety/health/domain/services/resolve-health-handler.service"
import {
  designationOf,
  savedDesignationOf,
  today,
} from "@open-base/core/safety/health/test/health.test-support"

const resolveHealthHandlerService = new ResolveHealthHandlerService()

const fields = designationOf({ status: "designated", acknowledged_on: today })
const effective = savedDesignationOf(fields)
const handler = { human: true, machine: false, activeEmployee: true, designations: [effective] }

test("受諾した指定を持つ在籍の人の本人だけを担当者とし、受け持つ範囲を返す", () => {
  const grant = resolveHealthHandlerService.resolveHealthHandler(handler)
  expect(grant).not.toMatchObject({ constructor: ForbiddenError, code: "health_handler_required" })
  if (grant instanceof ForbiddenError) {
    throw grant
  }
  expect([...grant.scopes]).toEqual(["checkup", "interview"])
  expect(grant.designationIds).toEqual([effective.id])
})

test("AI、他のサービス、退職した人、指定の無い人、受諾前、案、解除後の指定は拒否する", () => {
  const denied = { constructor: ForbiddenError, code: "health_handler_required" }
  expect(
    resolveHealthHandlerService.resolveHealthHandler({ ...handler, human: false }),
  ).toMatchObject(denied)
  expect(
    resolveHealthHandlerService.resolveHealthHandler({ ...handler, machine: true }),
  ).toMatchObject(denied)
  expect(
    resolveHealthHandlerService.resolveHealthHandler({ ...handler, activeEmployee: false }),
  ).toMatchObject(denied)
  expect(
    resolveHealthHandlerService.resolveHealthHandler({ ...handler, designations: [] }),
  ).toMatchObject(denied)
  for (const patch of [
    { acknowledged_on: null },
    { status: "released" as const },
    { status: "proposed" as const },
  ]) {
    expect(
      resolveHealthHandlerService.resolveHealthHandler({
        ...handler,
        designations: [savedDesignationOf({ ...fields, ...patch })],
      }),
    ).toMatchObject(denied)
  }
})

test("判定は権限の一覧を受け取らず、管理者の権限を渡しても通らない", () => {
  expect(
    resolveHealthHandlerService.resolveHealthHandler({
      ...handler,
      designations: [],
      permissionKeys: new Set(["company:root"]),
    } as never),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_handler_required" })
})
