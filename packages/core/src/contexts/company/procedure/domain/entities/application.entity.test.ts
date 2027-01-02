import { ApplicationEntity } from "@open-base/core/company/procedure/domain/entities/application.entity"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { SystemCaseIdValue } from "@open-base/core/approval/workflow/domain/values/system-case-id.value"
import { expect, test } from "vitest"

const at = new Date(0)
const accountId = new AccountIdValue({ value: "00000000-0000-4000-8000-000000000001" }).value
const digest = new ProposalDigestValue({ value: "a".repeat(64) }).value
const target = { proposalVersion: 2, proposalDigest: digest, taskKey: "review", taskRound: 1 }

const decidedAs = (action: "approve" | "reject" | "return") =>
  new ApplicationEntity({
    proposal: {
      number: 1,
      proposalId: "proposal",
      supersedesProposalId: null,
      seriesId: "series",
      version: 2,
      procedureKey: "review",
      procedureRevision: 1,
      procedureNumber: 1,
      title: "Review",
      category: "review",
      description: null,
      inputSchemaJson: "{}",
      decisionPolicyJson: "{}",
      completionOperationKey: null,
      bodyJson: "{}",
      digest,
      createdByAccountId: accountId,
      createdAt: at,
      caseId: new SystemCaseIdValue({ value: "00000000-0000-4000-8000-000000000002" }).value,
      status: "pending",
      updatedAt: at,
      currentTaskKey: "final",
      currentTaskRound: 1,
      currentTaskOpenedAt: at,
      currentTaskDueAt: null,
      lastTaskKey: "final",
      lastTaskRound: 1,
      lastTaskOutcome: "pending",
    },
    decisions: [
      {
        id: "decision",
        taskKey: "review",
        round: 1,
        actorAccountId: accountId,
        representedAccountId: accountId,
        delegationId: null,
        action,
        comment: null,
        decidedAt: at,
      },
    ],
  })

test("前の段階への判断でも、同じ版、段階、向きなら送り直しと分かる", () => {
  const sent = { accountId, action: "approve" as const, decisionTarget: target }

  expect(decidedAs("approve").hasDecision(sent)).toBe(true)
  expect(decidedAs("reject").hasDecision({ ...sent, action: "reject" })).toBe(true)
  // 却下は、段階の設定で差し戻しとして残ることがある。
  expect(decidedAs("return").hasDecision({ ...sent, action: "reject" })).toBe(true)
})

test.each([
  { action: "reject" as const },
  { accountId: "00000000-0000-4000-8000-000000000003" },
  { decisionTarget: { ...target, proposalVersion: 1 } },
  { decisionTarget: { ...target, proposalDigest: "b".repeat(64) } },
  { decisionTarget: { ...target, taskKey: "final" } },
  { decisionTarget: { ...target, taskRound: 2 } },
])("人、向き、版、段階、回のどれかが違えば、送り直しとみなさない: %j", (other) => {
  expect(
    decidedAs("approve").hasDecision({
      accountId,
      action: "approve",
      decisionTarget: target,
      ...other,
    }),
  ).toBe(false)
})
