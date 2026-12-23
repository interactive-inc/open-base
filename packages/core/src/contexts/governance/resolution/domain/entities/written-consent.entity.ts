import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { WrittenConsentValue } from "@open-base/core/governance/resolution/domain/values/written-consent.value"
import type { WrittenResolutionEntity } from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"

type Props = Readonly<{ version: WrittenConsentValue }>

/**
 * 決議の省略への意思表示の記録。提案中の提案の最新の版に対して、対象者は同意を、監査役は異議を、一人に一つだけ記録する。
 * 決議があったとみなされた提案と、異議が述べられた提案には記録しない。届いた日時は提案した日より前にも、今より後にも
 * しない。記録は人の本人に限る。
 */
export class WrittenConsentEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static record(
    command: WrittenConsentValue,
    context: Readonly<{
      /** 提案の最新の版。 */
      proposal: WrittenResolutionEntity | null
      /** 記録した意思表示。 */
      consents: readonly WrittenConsentEntity[]
      now: Date
      /** 届いた日時を会社の暦日に直す。 */
      dateOf: (instant: string) => string
      decidedByHuman: boolean
    }>,
  ) {
    if (!context.proposal) {
      return new NotFoundError("resolution_written_not_found")
    }

    if (context.proposal.version.status !== "proposed") {
      return new ConflictError("resolution_written_closed")
    }

    if (context.proposal.revision !== command.proposal_revision) {
      return new ConflictError("resolution_written_revision_changed")
    }

    if (!context.proposal.version.asks(command.target_id, command.kind)) {
      return new ConflictError("resolution_written_target_invalid")
    }

    const state = context.proposal.stateOf(context.consents, context.dateOf)

    if (state.status === "resolved") {
      return new ConflictError("resolution_written_resolved")
    }

    if (state.status === "objected") {
      return new ConflictError("resolution_written_objected")
    }

    if (context.consents.some((consent) => consent.version.target_id === command.target_id)) {
      return new ConflictError("resolution_written_target_recorded")
    }

    if (Date.parse(command.declared_at) > context.now.getTime()) {
      return new ConflictError("resolution_written_declared_in_future")
    }

    if (context.dateOf(command.declared_at) < context.proposal.version.proposed_on) {
      return new ConflictError("resolution_written_declared_before_proposal")
    }

    if (!context.decidedByHuman) {
      return new ForbiddenError("resolution_human_decision_required")
    }

    return new WrittenConsentEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  /** 追記だけの記録なので、版は一つだけ。 */
  get revision() {
    return 1
  }
}
