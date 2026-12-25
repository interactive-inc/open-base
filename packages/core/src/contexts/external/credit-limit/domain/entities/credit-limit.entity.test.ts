import { expect, test } from "vitest"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"
import {
  approver,
  creditLimitEntityOf,
  creditLimitOf,
  requester,
  submissionFor,
} from "@open-base/core/external/credit-limit/test/credit-limit.test-support"

type Fields = Parameters<typeof creditLimitOf>[0]

const approvalFor = (limit: CreditLimitEntity) => {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(limit),
    procedure: "credit_limit_review@1",
    author: requester,
    submittedAt: "2027-03-20T00:00:00Z",
  })
  if (approval instanceof ApplicationError) {
    throw approval
  }
  return approval
}

/** 前の版の項目を写した次の版。 */
const change = (
  limit: CreditLimitEntity,
  extra: Fields,
  context: { accountId?: string; approval?: ApprovedSubmission } = {},
) =>
  limit.change(
    new CreditLimitChangeValue({
      ...limit.version,
      expected_revision: limit.revision,
      ...extra,
    }),
    { accountId: context.accountId ?? requester, approval: context.approval ?? null },
  )

const refused = (code: string) => ({ constructor: ConflictError, code })

test("最初の版は申請だけで、承認の番号の無い決定は明示して受けるときに限る", () => {
  const open = (extra: Fields, waivesApproval = false) =>
    CreditLimitEntity.open(new CreditLimitChangeValue(creditLimitOf(extra)), {
      accountId: requester,
      waivesApproval,
    })
  expect(open({})).toMatchObject({ requestedBy: requester, revision: 1 })
  expect(open({ status: "withdrawn" })).toMatchObject(refused("invalid_credit_limit_transition"))
  expect(open({ status: "approved" })).toMatchObject(refused("credit_limit_approval_required"))
  // 申請の版が無いので、番号があっても何を承認したのかを確かめられない。
  for (const waivesApproval of [false, true]) {
    expect(open({ status: "approved", application_number: 7 }, waivesApproval)).toMatchObject(
      refused("credit_limit_approval_invalid"),
    )
  }
  expect(open({ status: "approved" }, true)).toMatchObject({
    version: { status: "approved", application_number: null },
    approvalPayload: null,
  })
})

test("申請は本人だけが直せ、取引先と通貨は変えられない", () => {
  const limit = creditLimitEntityOf()
  expect(change(limit, { limit_minor: 500000, counterparty_revision: 2 })).toMatchObject({
    revision: 2,
    requestedBy: requester,
    approvalPayload: { credit_limit_revision: 2, limit_minor: 500000, currency: "JPY" },
  })
  expect(change(limit, { limit_minor: 500000 }, { accountId: approver })).toMatchObject(
    refused("credit_limit_requester_only"),
  )
  for (const extra of [{ counterparty_id: crypto.randomUUID() }, { currency: "USD" }]) {
    expect(change(limit, extra)).toMatchObject(refused("invalid_credit_limit_transition"))
  }
})

test("承認は、直前の申請の版を本文にした承認と同じ内容だけを記録する", () => {
  const limit = creditLimitEntityOf()
  const approval = approvalFor(limit)
  const approved = { status: "approved" as const, application_number: 7, reason: "Approved" }
  expect(change(limit, approved, { accountId: approver, approval })).toMatchObject({
    revision: 2,
    requestedBy: requester,
    approvalPayload: null,
  })
  expect(change(limit, { ...approved, limit_minor: 1000001 }, { approval })).toMatchObject(
    refused("invalid_credit_limit_transition"),
  )
  for (const extra of [
    { ...approved, application_number: 8 },
    { ...approved, application_number: null },
  ]) {
    expect(change(limit, extra, { approval })).toMatchObject(
      refused("credit_limit_approval_invalid"),
    )
  }
  expect(change(limit, approved)).toMatchObject(refused("credit_limit_approval_invalid"))

  // 承認の後に額を直した申請には、前の承認を使えない。
  const corrected = change(limit, { limit_minor: 2000000 })
  if (corrected instanceof ApplicationError) {
    throw corrected
  }
  expect(change(corrected, approved, { approval })).toMatchObject(
    refused("credit_limit_approval_invalid"),
  )
})

test("取り下げは内容を変えず、決まった記録には版を足さない", () => {
  const limit = creditLimitEntityOf()
  const withdrawn = { status: "withdrawn" as const, reason: "Not needed" }
  expect(change(limit, { ...withdrawn, basis: "Other" })).toMatchObject(
    refused("invalid_credit_limit_transition"),
  )
  expect(change(limit, withdrawn, { accountId: approver })).toMatchObject({ revision: 2 })
  for (const status of ["approved", "withdrawn"] as const) {
    expect(change(creditLimitEntityOf({ status }), { status: "requested" })).toMatchObject(
      refused("credit_limit_final"),
    )
  }
})
