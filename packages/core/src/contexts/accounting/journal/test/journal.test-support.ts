import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { JournalAccountSnapshot } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import type {
  EntryChangeValue,
  JournalLine,
} from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import type { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"
import type { JournalApprovalPayload } from "@open-base/core/accounting/journal/lib/journal-approval-rules"

export const preparer = crypto.randomUUID()
export const approver = crypto.randomUUID()

export function accountOf(
  code: string,
  category: JournalAccountSnapshot["category"],
  extra: Partial<JournalAccountSnapshot> = {},
): JournalAccountSnapshot {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    code,
    name: `Account ${code}`,
    category,
    valid_from: "2020-01-01",
    valid_until: null,
    sub_accounts: [],
    status: "active",
    change: { type: "registered" },
    reason: "Register",
    ...extra,
  }
}

export const chart = [
  accountOf("100", "asset"),
  accountOf("130", "asset", {
    sub_accounts: [
      { code: "A01", name: "Customer A", valid_from: "2020-01-01", valid_until: "2027-05-01" },
    ],
  }),
  accountOf("240", "liability"),
  accountOf("400", "revenue"),
]

export function lineOf(
  side: JournalLine["side"],
  code: string,
  amount: number,
  extra: Partial<JournalLine> = {},
): JournalLine {
  return {
    side,
    account_code: code,
    sub_account_code: null,
    amount_minor: amount,
    role: "amount",
    tax: null,
    memo: null,
    ...extra,
  }
}

export function draftOf(extra: Partial<EntryChangeValue> = {}): Readonly<EntryChangeValue> {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    entry_date: "2027-04-10",
    description: "Sale",
    counterparty: null,
    lines: [lineOf("debit", "100", 1000), lineOf("credit", "400", 1000)],
    tax: null,
    source: null,
    corrects: null,
    evidence: [],
    status: "draft",
    change: { type: "drafted" },
    reason: "Record",
    ...extra,
  }
}

export function periodOf(extra: Partial<PeriodChangeValue> = {}): Readonly<PeriodChangeValue> {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    period: { type: "month", month: "2027-04" },
    status: "open",
    pending: "close",
    change: { type: "close_requested" },
    reason: "Close",
    ...extra,
  }
}

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: JournalApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? preparer
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-04-11T00:00:00Z"),
    procedureKey: "journal_review",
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
  body: JournalApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "journal_review@1",
    author: options.author ?? preparer,
    submittedAt: "2027-04-10T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}
