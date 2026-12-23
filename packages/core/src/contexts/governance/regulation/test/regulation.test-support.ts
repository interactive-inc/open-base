import { ApplicationError } from "@open-base/core/lib/errors"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type {
  RegulationChangeValue,
  RegulationDocument,
} from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import type { RegulationApprovalPayload } from "@open-base/core/governance/regulation/lib/regulation-approval-rules"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationSnapshot } from "@open-base/core/governance/regulation/lib/stored-regulation-rules"

export const drafter = crypto.randomUUID()
export const approver = crypto.randomUUID()
export const owner = crypto.randomUUID()

export function draftOf(
  extra: Partial<RegulationChangeValue> = {},
): Readonly<RegulationChangeValue> {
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

export const documentOf = (): RegulationDocument => ({
  attachment_id: crypto.randomUUID(),
  sha256: "a".repeat(64),
  file_name: "agreement.pdf",
  content_type: "application/pdf",
  byte_size: 1024,
})

/** 本文を作った人以外が最後に承認した申請。 */
export function submissionFor(
  body: RegulationApprovalPayload,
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
  body: RegulationApprovalPayload,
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

/** 下書きから確定まで進めた版。 */
export function establishedOf(
  draft: Readonly<RegulationChangeValue> = draftOf(),
  previous: RegulationSnapshot | null = null,
) {
  const drafted = RegulationEntity.change(previous, draft, { accountId: drafter, approval: null })
  if (drafted instanceof ApplicationError) {
    throw drafted
  }
  const payload = RegulationEntity.approvalPayloadOf(toRegulationRecord(drafted))
  if (!payload) {
    throw new Error("not a draft")
  }
  const established = RegulationEntity.change(
    toRegulationRecord(drafted),
    {
      ...draft,
      expected_revision: draft.expected_revision + 1,
      change: { type: "established", application_number: 7 },
      reason: "Approved",
    },
    { accountId: drafter, approval: approvalFor(payload) },
  )
  if (established instanceof ApplicationError) {
    throw established
  }
  return { drafted: toRegulationRecord(drafted), established: toRegulationRecord(established) }
}

function toRegulationRecord(value: RegulationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    kind: value.kind,
    title: value.title,
    body: value.body,
    effective_from: value.effectiveFrom,
    effective_until: value.effectiveUntil,
    limits: value.limits,
    documents: value.documents,
    renewal: value.renewal,
    amendment_summary: value.amendmentSummary,
    change: value.change,
    reason: value.reason,
    status: value.status,
    drafted_by: value.draftedBy,
    version: value.version,
    established: value.established,
  }
}
