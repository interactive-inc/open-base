import { ExecutionGrantEntity } from "@open-base/core/approval/workflow/domain/entities/execution-grant.entity"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const input = {
  id: testLiteralId("grant-1"),
  operationKey: "apply-approved-change",
  grantedToAccountId: testAccountId("service-account-1"),
  grantedAt: new Date(100),
  expiresAt: new Date(200),
}

test("出した時刻から期限の前までに、一度だけ使える", () => {
  const grant = ExecutionGrantEntity.create(input)
  if (grant instanceof Error) {
    throw grant
  }
  expect(grant.use(new Date(99))).toMatchObject({ reason: "invalid_chronology" })
  expect(grant.use(new Date(Number.NaN))).toMatchObject({ reason: "invalid_chronology" })
  expect(grant.use(new Date(200))).toMatchObject({ reason: "authorization_expired" })
  const used = grant.use(new Date(150))
  if (used instanceof Error) {
    throw used
  }
  expect(used.usedAt).toEqual(new Date(150))
  expect(grant.usedAt).toBeNull()
  expect(used.use(new Date(150))).toMatchObject({ reason: "authorization_already_used" })
})

test("操作の名前が無い許可と、期限が出した時刻より後でない許可は作らない", () => {
  expect(ExecutionGrantEntity.create({ ...input, operationKey: "" })).toMatchObject({
    reason: "invalid_shape",
  })
  expect(ExecutionGrantEntity.create({ ...input, operationKey: "a".repeat(101) })).toMatchObject({
    reason: "invalid_shape",
  })
  expect(ExecutionGrantEntity.create({ ...input, expiresAt: input.grantedAt })).toMatchObject({
    reason: "invalid_chronology",
  })
})
