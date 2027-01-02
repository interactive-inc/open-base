import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"

type Fields = ConstructorParameters<typeof PurchaseChangeValue>[0]

export const requester = crypto.randomUUID()
export const approver = crypto.randomUUID()

/** 委託の依頼。取引先は従業員のいる小さな会社と申告している。 */
export const requested: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Website build",
  purpose: "Renew the company website",
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Example Supplier",
  contract: null,
  kind: "program",
  currency: "JPY",
  lines: [
    { description: "Build", quantity: 1, unit: null, unit_minor: 500000, amount_minor: 500000 },
    { description: "Review", quantity: 2, unit: "hour", unit_minor: 10000, amount_minor: 20000 },
  ],
  total_minor: 520000,
  scale: {
    self_capital_yen: 20_000_000,
    self_employees: 30,
    supplier_capital_yen: 5_000_000,
    supplier_employees: 4,
    supplier_declared_on: "2026-05-01",
    supplier_declaration: "Written declaration",
  },
  notice: null,
  receipts: [],
  inspections: [],
  nonconformities: [],
  negotiations: [],
  payment: null,
  status: "requested",
  change: { type: "requested" },
  reason: "Need a new website",
}

export const notice: NonNullable<Fields["notice"]> = {
  ordered_on: "2026-06-01",
  buyer_name: "Example Buyer",
  delivery_due_on: "2026-06-30",
  delivery_place: "Online delivery",
  inspects: true,
  inspection_due_on: "2026-07-10",
  payment_due_on: "2026-07-31",
  payment_method: "bank_transfer",
  payment_note: null,
  pending: [],
  delivery: "electronic",
  notified_on: "2026-06-01",
}

export function ordered(application_number: number | null = 7): Fields {
  return {
    ...requested,
    expected_revision: 1,
    notice,
    status: "ordered",
    change: { type: "ordered", application_number },
    reason: "Approved",
  }
}

/** 依頼の版を本文にして、依頼した人以外が最後に承認した申請。 */
export function submissionFor(
  body: Record<string, string | number>,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? requester
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2026-05-02T00:00:00Z"),
    procedureKey: "purchase_review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(body),
    lastTaskKey: "review",
    lastTaskRound: 1,
  } as unknown as SystemProposalView
  return {
    proposal,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: options.decider ?? approver,
        representedAccountId: options.decider ?? approver,
      },
    ],
  }
}

/** `submissionFor` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalFor(
  body: Record<string, string | number>,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "purchase_review@1",
    author: options.author ?? requester,
    submittedAt: "2026-05-01T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
