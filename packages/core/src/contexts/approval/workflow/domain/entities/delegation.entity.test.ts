import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { DelegationEntity } from "@open-base/core/approval/workflow/domain/entities/delegation.entity"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const account = (name: string) => new AccountIdValue({ value: testAccountId(name) }).value

const input = {
  id: testLiteralId("delegation"),
  delegatorAccountId: account("delegator"),
  delegateAccountId: account("delegate"),
  procedureKey: null,
  subject: null,
  createdAt: new Date(100),
  startsAt: new Date(100),
  endsAt: new Date(200),
}

test("自分への委任、終わりが始まりより後でない委任、作る前から始まる委任は作らない", () => {
  expect(DelegationEntity.create(input)).toMatchObject({ number: null, revokedAt: null })
  expect(
    DelegationEntity.create({ ...input, delegateAccountId: input.delegatorAccountId }),
  ).toMatchObject({ reason: "invalid_shape" })
  for (const period of [
    { endsAt: input.startsAt },
    { startsAt: new Date(99) },
    { endsAt: new Date(Number.NaN) },
  ]) {
    expect(DelegationEntity.create({ ...input, ...period })).toMatchObject({
      reason: "invalid_chronology",
    })
  }
})

test("任せた本人だけが、作ってから終わりまでの間に一度だけ取り消せる", () => {
  const delegation = DelegationEntity.create(input)
  if (delegation instanceof Error) {
    throw delegation
  }
  const revoke = (at: number, by = "delegator") =>
    delegation.revoke({ delegatorAccountId: account(by), at: new Date(at) })
  for (const refused of [revoke(150, "delegate"), revoke(99), revoke(201)]) {
    expect(refused).toMatchObject({ reason: "invalid_transition" })
  }
  const revoked = revoke(200)
  if (revoked instanceof Error) {
    throw revoked
  }
  expect(revoked.revokedAt).toEqual(new Date(200))
  expect(
    revoked.revoke({ delegatorAccountId: account("delegator"), at: new Date(200) }),
  ).toMatchObject({ reason: "invalid_transition" })
})
