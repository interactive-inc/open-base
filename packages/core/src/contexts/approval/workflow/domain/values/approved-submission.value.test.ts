import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { submissionEvidence } from "@open-base/core/approval/workflow/test/approved-submission.test-support"

const body = { id: "record", total: 190 }
const invalid = { constructor: ConflictError, code: "approval_invalid" }
const evidence = submissionEvidence({ number: 7, body })

test("提出者以外が最終回で承認した申請だけを受け入れる", () => {
  expect(ApprovedSubmission.verify(evidence)).toBeInstanceOf(ApprovedSubmission)
  expect(
    ApprovedSubmission.verify({
      ...evidence,
      submission: { ...evidence.submission, decisions: [] },
    }),
  ).toMatchObject(invalid)
  for (const change of [
    { round: 1 },
    { taskKey: "other" },
    { action: "reject" },
    { actorAccountId: "author" },
    { representedAccountId: "author" },
  ]) {
    const decisions = evidence.submission.decisions.map((decision) => ({ ...decision, ...change }))
    expect(
      ApprovedSubmission.verify({ ...evidence, submission: { ...evidence.submission, decisions } }),
    ).toMatchObject(invalid)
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
    const proposal = { ...evidence.submission.proposal, ...change }
    expect(
      ApprovedSubmission.verify({ ...evidence, submission: { ...evidence.submission, proposal } }),
    ).toMatchObject(invalid)
  }
  expect(ApprovedSubmission.verify({ ...evidence, author: "other" })).toMatchObject(invalid)
  expect(ApprovedSubmission.verify({ ...evidence, submittedAt: "invalid" })).toMatchObject(invalid)
})

test("手続きの設定が無いか申請を読めなければ、承認の不成立と区別して返す", () => {
  expect(ApprovedSubmission.verify({ ...evidence, procedure: undefined })).toMatchObject({
    constructor: UnavailableError,
    code: "approval_unavailable",
  })
  const failure = new UnavailableError("approval_unavailable")
  expect(ApprovedSubmission.verify({ ...evidence, submission: failure })).toBe(failure)
  expect(ApprovedSubmission.verify({ ...evidence, submission: null })).toMatchObject(invalid)
})

test("申請番号と本文の全項目が一致するときだけ対象と認める", () => {
  const approval = ApprovedSubmission.verify(evidence)
  if (approval instanceof ApplicationError) {
    throw approval
  }
  expect(approval.matches(7, body)).toBe(true)
  expect(approval.matches(8, body)).toBe(false)
  expect(approval.matches(undefined, body)).toBe(false)
  expect(approval.matches(7, { ...body, total: 191 })).toBe(false)
  expect(approval.matches(7, { id: "record" })).toBe(false)
  expect(approval.matches(7, { ...body, extra: 1 })).toBe(false)
})
