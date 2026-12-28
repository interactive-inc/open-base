import { test, expect } from "vitest"
import { SequentialApprovalValue } from "@open-base/core/system/workflow/domain/values/sequential-approval.value"
import { DelegationWindowValue } from "@open-base/core/system/workflow/domain/values/delegation-window.value"
import { isEffectiveAt } from "@open-base/core/lib/utils"

test("順番に判断し、却下は途中でも終了する", () => {
  const first = new SequentialApprovalValue({ approvers: ["a", "b"], completed: 0 })
  expect(first.principal).toBe("a")
  expect(first.finishes("approved")).toBe(false)
  expect(first.finishes("rejected")).toBe(true)
  const last = new SequentialApprovalValue({ approvers: ["a", "b"], completed: 1 })
  expect(last.principal).toBe("b")
  expect(last.finishes("approved")).toBe(true)
  expect(new SequentialApprovalValue({ approvers: undefined, completed: 0 }).stages).toBe(1)
  const row = { consumedAt: null, expiresAt: "2026-04-01T00:00:00Z", decision: "approved" }
  expect(SequentialApprovalValue.status(row, row.expiresAt)).toBe("expired")
  expect(SequentialApprovalValue.status({ ...row, decision: "rejected" }, row.expiresAt)).toBe(
    "rejected",
  )
  expect(SequentialApprovalValue.status({ ...row, consumedAt: row.expiresAt }, row.expiresAt)).toBe(
    "executed",
  )
})
test("開始は含み、終了・取消は含まない。上限は期間ちょうどまで", () => {
  const p = { createdAt: 5, startsAt: 5, endsAt: 15, maximumMs: 10 }
  expect(new DelegationWindowValue(p).valid).toBe(true)
  for (const changes of [{ endsAt: 16 }, { startsAt: 4 }, { endsAt: 5 }, { endsAt: NaN }]) {
    expect(new DelegationWindowValue({ ...p, ...changes }).valid).toBe(false)
  }
  expect(isEffectiveAt(5, 5, 15, null)).toBe(true)
  expect(isEffectiveAt(15, 5, 15, null)).toBe(false)
  expect(isEffectiveAt(7, 5, 15, 7)).toBe(false)
  expect(isEffectiveAt(NaN, 5, null, null)).toBe(false)
})
