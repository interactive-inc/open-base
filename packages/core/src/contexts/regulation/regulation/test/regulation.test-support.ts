import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { RegulationChangeValue } from "@open-base/core/regulation/regulation/domain/values/regulation-change.value"
import { RegulationEntity } from "@open-base/core/regulation/regulation/domain/entities/regulation.entity"

type Fields = ConstructorParameters<typeof RegulationChangeValue>[0]
type ApprovalPayload = NonNullable<RegulationEntity["approvalPayload"]>

export const drafter = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const owner = crypto.randomUUID()

export function draftOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "overtime_agreement",
    title: "Overtime and holiday work agreement",
    body: "Overtime is limited to the hours below.",
    effective_from: "2027-04-01",
    effective_until: "2028-03-31",
    limits: [
      { key: "monthly_overtime", label: "Monthly overtime", value: 45, unit: "hours" },
      { key: "yearly_overtime", label: "Yearly overtime", value: 360, unit: "hours" },
    ],
    documents: [],
    renewal: { owner_employee_id: owner, notice_days: 30 },
    amendment_summary: null,
    change: { type: "drafted" },
    reason: "Prepare the agreement",
    ...extra,
  }
}

export const documentOf = (): Fields["documents"][number] => ({
  attachment_id: crypto.randomUUID(),
  sha256: "a".repeat(64),
  file_name: "agreement.pdf",
  content_type: "application/pdf",
  byte_size: 1024,
})

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: ApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const author = options.author ?? drafter
  const proposal = {
    number: options.number ?? 7,
    status: "approved",
    lastTaskOutcome: "approved",
    createdByAccountId: author,
    createdAt: new Date("2027-03-21T00:00:00Z"),
    procedureKey: "regulation_review",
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
  body: ApprovalPayload,
  options: { number?: number; author?: string; decider?: string } = {},
) {
  const approval = ApprovedSubmission.verify({
    submission: submissionFor(body, options),
    procedure: "regulation_review@1",
    author: options.author ?? drafter,
    submittedAt: "2027-03-20T00:00:00Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}

/** 前の版に、送られた版を足す。前の版が無ければ最初の下書きになる。 */
export function change(
  previous: RegulationEntity | null,
  next: Fields,
  context: Parameters<RegulationEntity["change"]>[1] = { accountId: drafter, approval: null },
) {
  const command = new RegulationChangeValue(next)
  return previous ? previous.change(command, context) : RegulationEntity.open(command, context)
}

/** 足せた版。断られたら試験を失敗させる。 */
export function saved(result: ReturnType<typeof change>) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

/** 下書きから確定まで進めた版。 */
export function establishedOf(draft: Fields = draftOf(), previous: RegulationEntity | null = null) {
  const drafted = saved(change(previous, draft))
  const payload = drafted.approvalPayload
  if (!payload) {
    throw new Error("not a draft")
  }
  const established = saved(
    change(
      drafted,
      {
        ...draft,
        expected_revision: draft.expected_revision + 1,
        change: { type: "established", application_number: 7 },
        reason: "Approved",
      },
      { accountId: drafter, approval: approvalFor(payload) },
    ),
  )
  return { drafted, established }
}
