import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"

type Fields = ConstructorParameters<typeof CreditLimitChangeValue>[0]

export const requester = crypto.randomUUID()
export const approver = crypto.randomUUID()

/** 円で100万の限度額の申請。 */
export function creditLimitOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    counterparty_id: crypto.randomUUID(),
    counterparty_revision: 1,
    counterparty_name: "Example Holdings",
    currency: "JPY",
    limit_minor: 1000000,
    effective_on: "2027-04-01",
    review_on: "2028-03-31",
    basis: "Paid on time for three years",
    status: "requested",
    application_number: null,
    reason: "Annual review",
    ...extra,
  }
}

/** `requester` が記録した版。 */
export function creditLimitEntityOf(extra: Partial<Fields> = {}) {
  return new CreditLimitEntity({
    version: new CreditLimitChangeValue(creditLimitOf(extra)),
    requestedBy: requester,
  })
}

/** 申請の版を本文にして `requester` が申請し、`approver` が承認した申請。申請番号は7。 */
export function submissionFor(
  limit: CreditLimitEntity,
  options: { author?: string; decider?: string; createdAt?: string } = {},
) {
  const decider = options.decider ?? approver

  return {
    proposal: {
      number: 7,
      status: "approved",
      lastTaskOutcome: "approved",
      createdByAccountId: options.author ?? requester,
      createdAt: new Date(options.createdAt ?? "2027-03-21T00:00:00Z"),
      procedureKey: "credit_limit_review",
      procedureRevision: 1,
      bodyJson: JSON.stringify(limit.approvalPayload),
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
