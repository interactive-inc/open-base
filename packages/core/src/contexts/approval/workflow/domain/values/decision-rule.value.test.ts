import { expect, test } from "vitest"
import { DecisionRuleValue } from "@open-base/core/approval/workflow/domain/values/decision-rule.value"

const conditions = { candidateCount: 4, requiredApprovals: 2, requiredParticipants: 3 }
const approve = { action: "approve" } as const
const reject = { action: "reject" } as const
const sendBack = { action: "return" } as const

test("一票で却下する場合も、差し戻しがあれば差し戻す", () => {
  const rule = new DecisionRuleValue({ ...conditions, negativeDecisionRule: "any-reject" })
  expect(rule.outcomeOf([approve, approve, reject])).toBe("rejected")
  expect(rule.outcomeOf([reject, sendBack])).toBe("returned")
})

test("承認の可能性がなくなるまで待ち、承認数と参加人数がそろった時点で承認する", () => {
  const rule = new DecisionRuleValue({ ...conditions, negativeDecisionRule: "approval-impossible" })
  expect(rule.outcomeOf([])).toBeNull()
  expect(rule.outcomeOf([approve, approve])).toBeNull()
  expect(rule.outcomeOf([reject, reject, approve])).toBeNull()
  expect(rule.outcomeOf([reject, reject, reject])).toBe("rejected")
  expect(rule.outcomeOf([approve, approve, reject])).toBe("approved")
})
