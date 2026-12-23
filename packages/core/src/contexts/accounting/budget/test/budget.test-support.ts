import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { BudgetChangeValue } from "@open-base/core/accounting/budget/domain/values/budget-change.value"
import { BudgetEntity } from "@open-base/core/accounting/budget/domain/entities/budget.entity"

export const drafter = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const sales = crypto.randomUUID()
export const supplies = crypto.randomUUID()
export const unitId = crypto.randomUUID()

type Fields = ConstructorParameters<typeof BudgetChangeValue>[0]

export function draftOf(extra: Partial<Fields> = {}) {
  return new BudgetChangeValue({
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
  })
}

/** 予算の次の版。変えない項目は前の版から写す。 */
export function nextOf(budget: BudgetEntity, extra: Partial<Fields>) {
  return new BudgetChangeValue({
    ...budget.version,
    expected_revision: budget.revision,
    ...extra,
  })
}

/** 失敗を投げて、足した版を返す。 */
export function savedOf(result: BudgetEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

export function openOf(command = draftOf()) {
  return savedOf(BudgetEntity.open(command, { accountId: drafter, others: [] }))
}

/** 下書きを承認に回し、承認を受けて確定した版。 */
export function confirmedOf(draft: BudgetEntity) {
  return savedOf(
    draft.change(nextOf(draft, { change: { type: "confirmed", application_number: 7 } }), {
      accountId: approver,
      approval: approvalFor(draft.approvalPayload!),
      organizationUnit: unitOf(),
    }),
  )
}

export const unitOf = (id = unitId) => ({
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
  body: NonNullable<BudgetEntity["approvalPayload"]>,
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
  body: NonNullable<BudgetEntity["approvalPayload"]>,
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
