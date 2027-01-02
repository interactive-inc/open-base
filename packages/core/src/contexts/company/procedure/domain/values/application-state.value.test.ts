import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { expect, test } from "vitest"

const proposal = {
  version: 2,
  digest: new ProposalDigestValue({ value: "a".repeat(64) }).value,
  status: "pending" as const,
  currentTaskKey: "final",
  currentTaskRound: 3,
  lastTaskKey: "final",
  lastTaskRound: 3,
}
const closed = { ...proposal, currentTaskKey: null, currentTaskRound: null }

test("判断を待つ申請は、今の段階と、判断のときに送り返す対象を示す", () => {
  expect(new ApplicationStateValue({ proposal })).toEqual({
    status: "pending",
    currentStep: "final",
    decisionTarget: {
      proposalVersion: 2,
      proposalDigest: "a".repeat(64),
      taskKey: "final",
      taskRound: 3,
    },
  })
})

test.each([
  ["returned", "pending", "returned:final"],
  ["approved", "approved", null],
  ["executed", "approved", null],
  ["rejected", "rejected", null],
  ["cancelled", "withdrawn", null],
] as const)("案件が%sなら、申請は%sで、段階は%s", (status, expected, currentStep) => {
  const state = new ApplicationStateValue({ proposal: { ...closed, status } })
  expect(state).toMatchObject({
    status: expected,
    currentStep,
    decisionTarget: { taskKey: "final", taskRound: 3 },
  })
  expect(ApplicationStateValue.systemStatusesOf(expected)).toContain(status)
})
