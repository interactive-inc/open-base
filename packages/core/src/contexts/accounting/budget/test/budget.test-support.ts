import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
import type { BudgetApprovalPayload } from "@open-base/core/accounting/budget/lib/budget-approval-rules"
import type { BudgetOrganizationUnit } from "@open-base/core/accounting/budget/domain/entities/budget.entity"

export const drafter = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const sales = crypto.randomUUID()
export const supplies = crypto.randomUUID()
export const unitId = crypto.randomUUID()

export function draftOf(extra: Partial<BudgetChangeValue> = {}): Readonly<BudgetChangeValue> {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "Fiscal 2027 budget",
    fiscal_year: { starts_month: "2027-04", ends_month: "2028-03" },
    scope: { kind: "company" },
    lines: [
      { account_id: sales, month: "2027-04", amount_yen: 1000000 },
      { account_id: sales, month: "2027-05", amount_yen: 1200000 },
      { account_id: supplies, month: "2027-04", amount_yen: 50000 },
    ],
    change: { type: "drafted" },
    reason: "Plan the year",
    ...extra,
  }
}

export const unitOf = (id = unitId): BudgetOrganizationUnit => ({
  id,
  period_id: "period-1",
  period_revision: 2,
  code: "SALES",
  name: "Sales department",
  organization_revision: 5,
  as_of: "2027-03-20",
})

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: BudgetApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? drafter
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-03-21T00:00:00Z"),
    procedureKey: "budget_review",
    procedureRevision: 1,
    bodyJson: JSON.stringify(body),
    lastTaskKey: "review",
    lastTaskRound: 1,
  } as unknown as SystemProposalView
  const decider = options.decider ?? approver
  return {
    proposal,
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

/** `submissionFor` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalFor(
  body: BudgetApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "budget_review@1",
    author: options.author ?? drafter,
    submittedAt: "2027-03-20T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
