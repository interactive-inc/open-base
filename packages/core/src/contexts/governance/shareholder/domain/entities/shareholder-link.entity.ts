import { type ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import {
  ShareholderLinkValue,
  type ShareholderLinkCommand,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-link.value"

type Props = Readonly<{
  shareholderId: string
  baseRevision: number
  subject:
    | { type: "person"; person_id: string }
    | { type: "organization"; organization_id: string }
    | null
  evidence: "document" | "meeting" | "call" | "self_declared" | "corporate_number" | "other"
  evidenceNote: string
  reason: string
}>

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。人が本人のセッションで根拠とともに記録し、名前や住所の一致では
 * 結び付けない。結び付けの無い記載を外す版と、同じ相手へ結び直す版は記録しない。
 */
export class ShareholderLinkEntity {
  readonly shareholderId
  readonly baseRevision
  readonly subject
  readonly evidence
  readonly evidenceNote
  readonly reason

  private constructor(props: Props) {
    this.shareholderId = props.shareholderId
    this.baseRevision = props.baseRevision
    this.subject = props.subject
    this.evidence = props.evidence
    this.evidenceNote = props.evidenceNote
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ShareholderLinkCommand | null,
    input: ShareholderLinkCommand,
    context: Readonly<{ decidedByHuman: boolean }>,
  ): ShareholderLinkEntity | ApplicationError {
    const next = new ShareholderLinkValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("shareholder_link_revision_conflict")
    }

    if (!context.decidedByHuman) {
      return new ForbiddenError("shareholder_human_decision_required")
    }

    if (JSON.stringify(previous?.subject ?? null) === JSON.stringify(next.subject)) {
      return new ConflictError("shareholder_link_unchanged")
    }

    return new ShareholderLinkEntity({
      shareholderId: next.shareholder_id,
      baseRevision: next.expected_revision,
      subject: next.subject,
      evidence: next.evidence,
      evidenceNote: next.evidence_note,
      reason: next.reason,
    })
  }
}
