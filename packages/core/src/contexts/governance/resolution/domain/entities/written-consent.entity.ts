import {
  WrittenConsentValue,
  type WrittenConsentCommand,
} from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import type { WrittenResolutionVersion } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import {
  writtenResolutionStateRules,
  type StoredWrittenConsent,
} from "@open-base/core/governance/resolution/lib/written-resolution-state-rules"

export type WrittenConsentFailure =
  | "resolution_written_not_found"
  | "resolution_written_closed"
  | "resolution_written_revision_changed"
  | "resolution_written_target_invalid"
  | "resolution_written_target_recorded"
  | "resolution_written_resolved"
  | "resolution_written_objected"
  | "resolution_written_declared_before_proposal"
  | "resolution_written_declared_in_future"
  | "resolution_human_decision_required"

/** 意思表示を記録するときに読む、提案の最新の版、記録した意思表示、今の時刻、要求の主体。 */
export type WrittenConsentContext = Readonly<{
  proposal: WrittenResolutionVersion | null
  consents: ReadonlyArray<StoredWrittenConsent>
  now: Date
  /** 届いた日時を会社の暦日に直す。 */
  dateOf: (instant: string) => string
  decidedByHuman: boolean
}>

type Props = Readonly<{
  id: string
  writtenResolutionId: string
  proposalRevision: number
  targetId: string
  kind: "consent" | "objection"
  declaredAt: string
  form: "paper" | "electronic"
  document: { attachment_id: string; sha256: string } | null
  note: string | null
}>

/**
 * 決議の省略への意思表示の記録。提案中の提案の最新の版に対して、対象者は同意を、監査役は異議を、一人に一つだけ記録する。
 * 決議があったとみなされた提案と、異議が述べられた提案には記録しない。届いた日時は提案した日より前にも、今より後にも
 * しない。記録は人の本人に限る。
 */
export class WrittenConsentEntity {
  readonly id
  readonly writtenResolutionId
  readonly proposalRevision
  readonly targetId
  readonly kind
  readonly declaredAt
  readonly form
  readonly document
  readonly note

  private constructor(props: Props) {
    this.id = props.id
    this.writtenResolutionId = props.writtenResolutionId
    this.proposalRevision = props.proposalRevision
    this.targetId = props.targetId
    this.kind = props.kind
    this.declaredAt = props.declaredAt
    this.form = props.form
    this.document = props.document
    this.note = props.note
    Object.freeze(this)
  }

  static record(
    input: WrittenConsentCommand,
    context: WrittenConsentContext,
  ): WrittenConsentEntity | WrittenConsentFailure {
    const command = new WrittenConsentValue(input)
    const proposal = context.proposal
    if (!proposal) return "resolution_written_not_found"
    if (proposal.snapshot.status !== "proposed") return "resolution_written_closed"
    if (proposal.revision !== command.proposal_revision)
      return "resolution_written_revision_changed"
    const asked =
      command.kind === "consent"
        ? proposal.snapshot.targets.some((target) => target.id === command.target_id)
        : proposal.snapshot.auditors.some((auditor) => auditor.id === command.target_id)
    if (!asked) return "resolution_written_target_invalid"
    const state = writtenResolutionStateRules.writtenResolutionState(
      proposal.snapshot,
      context.consents,
      context.dateOf,
    )
    if (state.status === "resolved") return "resolution_written_resolved"
    if (state.status === "objected") return "resolution_written_objected"
    if (context.consents.some((consent) => consent.target_id === command.target_id))
      return "resolution_written_target_recorded"
    if (Date.parse(command.declared_at) > context.now.getTime())
      return "resolution_written_declared_in_future"
    if (context.dateOf(command.declared_at) < proposal.snapshot.proposed_on)
      return "resolution_written_declared_before_proposal"
    if (!context.decidedByHuman) return "resolution_human_decision_required"
    return new WrittenConsentEntity({
      id: command.id,
      writtenResolutionId: command.written_resolution_id,
      proposalRevision: command.proposal_revision,
      targetId: command.target_id,
      kind: command.kind,
      declaredAt: command.declared_at,
      form: command.form,
      document: command.document,
      note: command.note,
    })
  }
}
