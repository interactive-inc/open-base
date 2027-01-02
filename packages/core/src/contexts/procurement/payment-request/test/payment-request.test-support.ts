import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import type { PayeeAccount } from "@open-base/core/procurement/payment-request/domain/values/payee-account.value"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"

type Fields = ConstructorParameters<typeof PaymentRequestChangeValue>[0]
type Evidence = Fields["evidence"][number]

export const requester = crypto.randomUUID()
export const approver = crypto.randomUUID()

/** 電子で受け取った請求書。内容のハッシュは一つずつ違う。 */
export function invoiceFileOf(extra: Partial<Evidence> = {}): Evidence {
  return {
    attachment_id: crypto.randomUUID(),
    sha256: `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", ""),
    file_name: "invoice.pdf",
    content_type: "application/pdf",
    byte_size: 1024,
    form: "electronic",
    received_on: "2027-04-20",
    ...extra,
  }
}

/** 名前だけの相手に、税込11万円を5月末までに払う依頼。証憑は一つ。 */
export function paymentRequestOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Office cleaning for April",
    payee: { name: "Example Supplier", counterparty: null },
    currency: "JPY",
    amount_minor: 110000,
    issued_on: "2027-04-30",
    due_on: "2027-05-31",
    method: null,
    bank_account: null,
    purchase_ids: [],
    evidence: [invoiceFileOf()],
    note: null,
    status: "draft",
    application_number: null,
    reason: "Invoice received",
    ...extra,
  }
}

/** 口座の版の中身。 */
export function payeeAccountOf(extra: Partial<PayeeAccount> = {}): PayeeAccount {
  return {
    id: crypto.randomUUID(),
    revision: 1,
    bank_code: "0001",
    bank_name: "Example Bank",
    branch_code: "001",
    branch_name: "Main",
    type: "ordinary",
    number: "1234567",
    holder_name: "EXAMPLE SUPPLIER",
    holder_name_kana: null,
    ...extra,
  }
}

/** 台帳にある相手の口座へ振り込む依頼の項目。 */
export function transferTo(account: PayeeAccount) {
  return {
    payee: { name: "Example Supplier", counterparty: { id: crypto.randomUUID(), revision: 1 } },
    method: "bank_transfer" as const,
    bank_account: { id: account.id, revision: account.revision },
  }
}

/** `requester` が記録した版。 */
export function paymentRequestEntityOf(extra: Partial<Fields> = {}) {
  return new PaymentRequestEntity({
    version: new PaymentRequestChangeValue(paymentRequestOf(extra)),
    requestedBy: requester,
    addedEvidence: [],
  })
}

/** 前の版の項目を写した、次の版の入力。 */
export function nextFieldsOf(request: PaymentRequestEntity, extra: Partial<Fields> = {}): Fields {
  return {
    ...request.version.terms,
    id: request.id,
    expected_revision: request.revision,
    status: request.version.status,
    application_number: request.version.application_number,
    reason: request.version.reason,
    ...extra,
  }
}

/** 版を本文にして申請し、`approver` が承認した申請。申請番号は7。 */
export function submissionFor(
  request: PaymentRequestEntity,
  options: {
    accounts?: readonly PayeeAccount[]
    author?: string
    decider?: string
    createdAt?: string
  } = {},
) {
  const decider = options.decider ?? approver

  return {
    proposal: {
      number: 7,
      status: "approved",
      lastTaskOutcome: "approved",
      createdByAccountId: options.author ?? requester,
      createdAt: new Date(options.createdAt ?? "2027-04-21T00:00:00Z"),
      procedureKey: "payment_request_review",
      procedureRevision: 1,
      bodyJson: JSON.stringify(request.approvalPayload(options.accounts ?? [])),
      lastTaskKey: "review",
      lastTaskRound: 1,
    } as unknown as SystemProposalView,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: decider,
        representedAccountId: decider,
      },
    ],
  }
}
