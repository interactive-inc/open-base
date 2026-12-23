import { expect, test } from "vitest"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { createPasskeyEnrollmentIssue } from "@open-base/core/system/identity/lib/create-passkey-enrollment-issue"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/hash-system-passkey-enrollment-token"
import { zIdentityId } from "@open-base/core/system/identity/lib/identity-id"

const props = {
  id: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0001",
  auditEventId: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0002",
  accountId: zAccountId.parse("5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0003"),
  identityId: zIdentityId.parse("5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0004"),
  reason: "provisioning" as const,
  issuedByAccountId: null,
  now: new Date("2027-01-01T00:00:00.000Z"),
}

test("保存する内容にはtokenのhashだけを含め、期限は既定で72時間後にする", async () => {
  const enrollment = await createPasskeyEnrollmentIssue(props)
  if (enrollment instanceof Error) {
    throw enrollment
  }
  expect(enrollment.expiresAt).toEqual(new Date("2027-01-04T00:00:00.000Z"))
  expect(enrollment.issue.tokenHash).toBe(await hashSystemPasskeyEnrollmentToken(enrollment.token))
  expect(JSON.stringify(enrollment.issue)).not.toContain(enrollment.token)
  expect(enrollment.issue.audit).toMatchObject({
    targetId: props.accountId,
    eventId: props.auditEventId,
  })
})

test("日時か有効な長さが不正なら招待を作らない", async () => {
  for (const invalid of [
    { now: new Date(Number.NaN) },
    { lifetimeMilliseconds: 0 },
    { lifetimeMilliseconds: 1.5 },
  ]) {
    expect(await createPasskeyEnrollmentIssue({ ...props, ...invalid })).toBeInstanceOf(Error)
  }
})
