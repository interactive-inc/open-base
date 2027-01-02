import { IdentityBindingPeriodValue } from "@open-base/core/access/identity/domain/values/identity-binding-period.value"
import { expect, test } from "vitest"

test("紐付けの時刻の矛盾は作成、開始、取消の順で判定する", () => {
  const dates = { createdAt: new Date(1), activatedAt: new Date(2), revokedAt: new Date(3) }
  const period = new IdentityBindingPeriodValue(dates)
  dates.revokedAt.setTime(100)
  expect(period.state).toBe("revoked")
  expect(period.chronologyIssue()).toBeNull()
  expect([1, 2, 3, 4, Number.NaN].map((ms) => period.contains(new Date(ms)))).toEqual([
    false,
    true,
    false,
    false,
    false,
  ])
  const pending = new IdentityBindingPeriodValue({ ...dates, activatedAt: null, revokedAt: null })
  expect(pending.state).toBe("pending")
  expect(pending.contains(new Date(1))).toBe(false)
  expect(
    new IdentityBindingPeriodValue({ ...dates, activatedAt: null }).chronologyIssue(),
  ).toBeNull()
  expect(
    new IdentityBindingPeriodValue({
      ...dates,
      activatedAt: new Date(0),
      revokedAt: new Date(0),
    }).chronologyIssue(),
  ).toBe("activation_before_creation")
  expect(
    new IdentityBindingPeriodValue({ ...dates, revokedAt: new Date(0) }).chronologyIssue(),
  ).toBe("revocation_before_creation")
  expect(
    new IdentityBindingPeriodValue({ ...dates, revokedAt: new Date(1) }).chronologyIssue(),
  ).toBe("revocation_before_activation")
  expect(
    new IdentityBindingPeriodValue({
      ...dates,
      activatedAt: new Date(Number.NaN),
    }).chronologyIssue(),
  ).toBe("invalid_shape")
})
