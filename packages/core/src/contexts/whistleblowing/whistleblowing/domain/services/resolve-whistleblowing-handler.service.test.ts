import { ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolveWhistleblowingHandlerService } from "@open-base/core/whistleblowing/whistleblowing/domain/services/resolve-whistleblowing-handler.service"
import {
  designationOf,
  today,
  failureOf,
  savedDesignationOf,
} from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"

const resolveWhistleblowingHandlerService = new ResolveWhistleblowingHandlerService()

const effective = designationOf({ status: "designated", acknowledged_on: today })
const handler = {
  human: true,
  machine: false,
  activeEmployee: true,
  designations: [savedDesignationOf(effective)],
}

test("受諾した指定を持つ在籍の人の本人だけを担当者とし、受け持つ種類を返す", () => {
  const grant = resolveWhistleblowingHandlerService.resolveWhistleblowingHandler(handler)
  if (grant instanceof ForbiddenError) {
    throw grant
  }
  expect([...grant.kinds]).toEqual(["public_interest", "power_harassment"])
  expect(grant.designationIds).toEqual([effective.id])
})

test("AI、他のサービス、退職した人、指定の無い人、受諾前、解除後の指定は拒否する", () => {
  const denied = [ForbiddenError, "whistleblowing_handler_required"]
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        human: false,
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        machine: true,
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        activeEmployee: false,
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        designations: [],
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        designations: [savedDesignationOf({ ...effective, acknowledged_on: null })],
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        designations: [savedDesignationOf({ ...effective, status: "released" })],
      }),
    ),
  ).toEqual(denied)
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        designations: [savedDesignationOf({ ...effective, status: "proposed" })],
      }),
    ),
  ).toEqual(denied)
})

test("判定は権限の一覧を受け取らず、管理者の権限を渡しても通らない", () => {
  expect(
    failureOf(
      resolveWhistleblowingHandlerService.resolveWhistleblowingHandler({
        ...handler,
        designations: [],
        permissionKeys: new Set(["company:root"]),
      } as never),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_handler_required"])
})
