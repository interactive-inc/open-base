import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { expect, test } from "vitest"
import { PasskeyEnrollmentEntity } from "@open-base/core/system/identity/domain/entities/passkey-enrollment.entity"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

const props = {
  id: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0001",
  accountId: new AccountIdValue({ value: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0003" }).value,
  identityId: new IdentityIdValue({ value: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0004" }).value,
  reason: "provisioning" as const,
  issuedByAccountId: null,
  now: new Date("2027-01-01T00:00:00.000Z"),
}

test("保存する内容にはtokenのhashだけを含め、期限は既定で72時間後にする", async () => {
  const issue = await PasskeyEnrollmentEntity.issue(props)
  if (issue instanceof Error) {
    throw issue
  }
  const token = new SystemSecretValue({ value: issue.token })
  expect(issue.enrollment.expiresAt).toEqual(new Date("2027-01-04T00:00:00.000Z"))
  expect(token.isWellFormed).toBe(true)
  expect(issue.enrollment.tokenHash).toBe(await token.hash())
  expect(JSON.stringify(issue.enrollment)).not.toContain(issue.token)

  const audit = issue.enrollment.toAuditEvent("5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0002")
  expect(audit).toMatchObject({
    targetId: props.accountId,
    eventId: "5b0c8a0e-7a43-4f0c-9d5e-2d6a3b1c0002",
    metadataJson: '{"expires_at":"2027-01-04T00:00:00.000Z","reason":"provisioning"}',
  })
  expect(JSON.stringify(audit)).not.toContain(issue.token)
})

test("日時か有効な長さが不正なら招待を作らない", async () => {
  for (const invalid of [
    { now: new Date(Number.NaN) },
    { lifetimeMilliseconds: 0 },
    { lifetimeMilliseconds: 1.5 },
  ]) {
    expect(await PasskeyEnrollmentEntity.issue({ ...props, ...invalid })).toBeInstanceOf(Error)
  }
})
