import { expect, test } from "vitest"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import type { PayeeAccount } from "@open-base/core/procurement/payment-request/domain/values/payee-account.value"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"
import {
  approver,
  invoiceFileOf,
  nextFieldsOf,
  payeeAccountOf,
  paymentRequestEntityOf,
  paymentRequestOf,
  requester,
  submissionFor,
  transferTo,
} from "@open-base/core/procurement/payment-request/test/payment-request.test-support"

type Fields = Parameters<typeof paymentRequestOf>[0]

const approvalFor = (
  request: PaymentRequestEntity,
  options: { accounts?: readonly PayeeAccount[]; author?: string } = {},
) => {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(request, options),
    procedure: "payment_request_review@1",
    author: options.author ?? requester,
    submittedAt: "2027-04-20T00:00:00Z",
  })
  if (approval instanceof ApplicationError) {
    throw approval
  }
  return approval
}

/** 前の版の項目を写した次の版。 */
const change = (
  request: PaymentRequestEntity,
  extra: Fields,
  context: Partial<Parameters<PaymentRequestEntity["change"]>[1]> = {},
) =>
  request.change(new PaymentRequestChangeValue(nextFieldsOf(request, extra)), {
    accountId: requester,
    canHandleAll: false,
    today: "2027-04-30",
    approval: null,
    accounts: [],
    ...context,
  })

const refused = (code: string) => ({ constructor: ConflictError, code })

const approved = { status: "approved" as const, application_number: 7, reason: "Approved" }
const voided = { status: "voided" as const, application_number: 7, reason: "Billed twice" }

test("最初の版は下書きだけで、今日より後に受け取った証憑を断る", () => {
  const open = (extra: Fields, today = "2027-04-30") =>
    PaymentRequestEntity.open(new PaymentRequestChangeValue(paymentRequestOf(extra)), {
      accountId: requester,
      today,
    })
  const file = invoiceFileOf({ received_on: "2027-04-30" })
  expect(open({ evidence: [file] })).toMatchObject({
    requestedBy: requester,
    revision: 1,
    addedEvidence: [file],
  })
  expect(open({ evidence: [file] }, "2027-04-29")).toMatchObject(
    refused("payment_request_evidence_received_in_future"),
  )
  for (const extra of [approved, voided, { status: "discarded" as const }]) {
    expect(open(extra)).toMatchObject(refused("invalid_payment_request_transition"))
  }
})

test("下書きは依頼した人だけが直せ、証憑は足すだけで外せない", () => {
  const request = paymentRequestEntityOf()
  const added = invoiceFileOf()
  expect(
    change(request, { amount_minor: 1, evidence: [...request.version.evidence, added] }),
  ).toMatchObject({ revision: 2, requestedBy: requester, addedEvidence: [added] })
  expect(
    change(request, { amount_minor: 1 }, { accountId: approver, canHandleAll: true }),
  ).toMatchObject(refused("payment_request_requester_only"))
  for (const evidence of [
    [],
    [added],
    [added, ...request.version.evidence],
    [{ ...request.version.evidence[0]!, received_on: "2027-04-01" }],
  ]) {
    expect(change(request, { evidence })).toMatchObject(refused("payment_request_evidence_fixed"))
  }
})

test("承認の本文に相手、額、期日、口座の番号と名義とその読みを載せ、口座の中身が無ければ本文を作らない", () => {
  const account = payeeAccountOf({ holder_name_kana: "エグザンプル" })
  const request = paymentRequestEntityOf(transferTo(account))
  const payload = request.approvalPayload([payeeAccountOf(), account])
  expect(payload).toMatchObject({
    payment_request_action: "approve",
    payment_request_record_id: request.id,
    payment_request_record_revision: 1,
    currency: "JPY",
    amount_minor: 110000,
  })
  expect(JSON.parse(payload?.payment_request_terms ?? "")).toMatchObject({
    payee: { name: "Example Supplier" },
    amount_minor: 110000,
    due_on: "2027-05-31",
    bank_account: account,
    evidence: request.version.evidence.map((item) => item.attachment_id),
  })
  // 読みの無い口座の本文には、読みの項目を置かない。
  const unread = request.approvalPayload([{ ...account, holder_name_kana: null }])
  expect(unread?.payment_request_terms).toContain(account.holder_name)
  expect(unread?.payment_request_terms).not.toContain("holder_name_kana")
  expect(request.approvalPayload([])).toBeNull()
  expect(request.approvalPayload([{ ...account, revision: 2 }])).toBeNull()

  expect(paymentRequestEntityOf().approvalPayload([])).toMatchObject({
    payment_request_action: "approve",
  })
  for (const extra of [{ evidence: [] }, voided, { status: "discarded" as const }]) {
    expect(paymentRequestEntityOf(extra).approvalPayload([])).toBeNull()
  }
})

test("承認は、証憑のある下書きを本文にした承認と同じ内容だけを記録する", () => {
  const account = payeeAccountOf()
  const request = paymentRequestEntityOf(transferTo(account))
  const accounts = [account]
  const approval = approvalFor(request, { accounts })
  expect(change(request, approved, { approval, accounts })).toMatchObject({
    revision: 2,
    requestedBy: requester,
    addedEvidence: [],
  })
  expect(change(request, { ...approved, amount_minor: 1 }, { approval, accounts })).toMatchObject(
    refused("invalid_payment_request_transition"),
  )
  expect(
    change(request, { ...approved, application_number: 8 }, { approval, accounts }),
  ).toMatchObject(refused("payment_request_approval_invalid"))
  // 承認した口座と違う番号では、承認を使えない。
  expect(
    change(request, approved, { approval, accounts: [{ ...account, number: "7654321" }] }),
  ).toMatchObject(refused("payment_request_approval_invalid"))
  expect(change(request, approved, { accounts })).toMatchObject(
    refused("payment_request_approval_invalid"),
  )
  expect(change(paymentRequestEntityOf({ evidence: [] }), approved)).toMatchObject(
    refused("payment_request_evidence_required"),
  )

  // 承認の後に直した下書きには、前の承認を使えない。
  const corrected = change(request, { due_on: "2027-06-30" })
  if (corrected instanceof ApplicationError) {
    throw corrected
  }
  expect(change(corrected, approved, { approval, accounts })).toMatchObject(
    refused("payment_request_approval_invalid"),
  )
})

test("承認の後は内容を変えず、承認を受けて取り消すことだけができる", () => {
  const request = paymentRequestEntityOf(approved)
  const approval = approvalFor(request)
  expect(change(request, voided, { approval })).toMatchObject({ revision: 2 })
  for (const extra of [
    { amount_minor: 1 },
    { payee: { name: "Other", counterparty: null } },
    { due_on: "2027-06-30" },
  ]) {
    expect(change(request, { ...voided, ...extra }, { approval })).toMatchObject(
      refused("invalid_payment_request_transition"),
    )
  }
  for (const extra of [
    { status: "draft" as const, application_number: null },
    { status: "discarded" as const, application_number: null },
    approved,
  ]) {
    expect(change(request, extra, { approval })).toMatchObject(refused("payment_request_final"))
  }
  expect(change(request, voided)).toMatchObject(refused("payment_request_approval_invalid"))
  // 払うことの承認は、取り消すことの承認には使えない。
  expect(
    change(request, voided, { approval: approvalFor(paymentRequestEntityOf()) }),
  ).toMatchObject(refused("payment_request_approval_invalid"))

  expect(change(paymentRequestEntityOf(voided), voided, { approval })).toMatchObject(
    refused("payment_request_final"),
  )
  expect(change(paymentRequestEntityOf(), voided, { approval })).toMatchObject(
    refused("invalid_payment_request_transition"),
  )
})

test("ほかの人の依頼は、任された人だけが承認と取り消しを記録し、取り下げる", () => {
  const request = paymentRequestEntityOf()
  const approval = approvalFor(request)
  const discarded = { status: "discarded" as const, reason: "Not needed" }
  for (const extra of [approved, discarded]) {
    expect(change(request, extra, { accountId: approver, approval })).toMatchObject(
      refused("payment_request_requester_only"),
    )
    expect(
      change(request, extra, { accountId: approver, canHandleAll: true, approval }),
    ).toMatchObject({ revision: 2, requestedBy: requester })
  }
  // 証憑の無い下書きも取り下げられる。
  expect(change(paymentRequestEntityOf({ evidence: [] }), discarded)).toMatchObject({
    revision: 2,
  })
  expect(change(request, { ...discarded, note: "Other" })).toMatchObject(
    refused("invalid_payment_request_transition"),
  )
})
