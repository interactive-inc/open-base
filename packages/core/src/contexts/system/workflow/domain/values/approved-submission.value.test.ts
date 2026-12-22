import { expect, test } from "vitest"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { submissionEvidence } from "@open-base/core/system/workflow/test/approved-submission.test-support"

const body = { id: "record", total: 190 }
const evidence = submissionEvidence({ number: 7, body })

test("提出者以外が最終回で承認した申請だけを受け入れる", () => {
  expect(ApprovedSubmission.verify(evidence)).not.toBeNull()
  expect(ApprovedSubmission.verify({ ...evidence, decisions: [] })).toBeNull()
  for (const change of [
    { round: 1 },
    { taskKey: "other" },
    { action: "reject" },
    { actorAccountId: "author" },
    { representedAccountId: "author" },
  ]) {
    const decisions = evidence.decisions.map((decision) => ({ ...decision, ...change }))
    expect(ApprovedSubmission.verify({ ...evidence, decisions })).toBeNull()
  }
})

test("状態、提出者、時点、手続きの不一致を拒否する", () => {
  for (const change of [
    { status: "pending" as const },
    { lastTaskOutcome: "rejected" as const },
    { createdAt: new Date(0) },
    { createdAt: new Date(Number.NaN) },
    { procedureRevision: 2 },
  ]) {
    const proposal = { ...evidence.proposal, ...change }
    expect(ApprovedSubmission.verify({ ...evidence, proposal })).toBeNull()
  }
  expect(ApprovedSubmission.verify({ ...evidence, author: "other" })).toBeNull()
  expect(ApprovedSubmission.verify({ ...evidence, submittedAt: "invalid" })).toBeNull()
  expect(ApprovedSubmission.verify({ ...evidence, procedure: "" })).toBeNull()
})

test("申請番号と本文の全項目が一致するときだけ対象と認める", () => {
  const approval = ApprovedSubmission.verify(evidence)
  expect(approval?.matches(7, body)).toBe(true)
  expect(approval?.matches(8, body)).toBe(false)
  expect(approval?.matches(undefined, body)).toBe(false)
  expect(approval?.matches(7, { ...body, total: 191 })).toBe(false)
  expect(approval?.matches(7, { id: "record" })).toBe(false)
  expect(approval?.matches(7, { ...body, extra: 1 })).toBe(false)
})
