import { ApplicationError, ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import type { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import type { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

type Props = Readonly<{ version: OpportunityChangeValue }>

/**
 * 商談の版。使っている段階ならどれからでも始められ、進める、戻す、受注か失注にする、終わった商談を進行中に戻すのも、
 * 段階を替えるだけで表す。一度決めた取引先は差し替えない。間違えて作った商談は状態で取り消し、段階を変えずに戻せる。
 */
export class OpportunityEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。`stage` は `command` が指す段階の最新の版。 */
  static open(command: OpportunityChangeValue, stage: OpportunityStageEntity) {
    if (command.expected_revision !== 0) {
      return new ConflictError("opportunity_revision_conflict")
    }

    const version = command.carriedFrom(null)

    return OpportunityEntity.refuse(version, stage, null) ?? new OpportunityEntity({ version })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。`stage` は `command` が指す段階の最新の版。 */
  change(command: OpportunityChangeValue, stage: OpportunityStageEntity) {
    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("opportunity_revision_conflict")
    }

    if (this.version.customer_id !== null && this.version.customer_id !== command.customer_id) {
      return new ConflictError("opportunity_customer_fixed")
    }

    const version = command.carriedFrom(this.version)

    return (
      OpportunityEntity.refuse(version, stage, this.version.stage_id) ??
      new OpportunityEntity({ version })
    )
  }

  /** 省略と解除を区別するため、保存したときと同じ直前の版から引き継いで比べる。 */
  isRecordOf(command: OpportunityChangeValue, previous: OpportunityEntity | null) {
    return (
      (previous?.revision ?? 0) === this.version.expected_revision &&
      this.version.equals(command.carriedFrom(previous?.version ?? null))
    )
  }

  /** 段階で決まる規則に合わない版を断る理由。使わなくなった段階には、今そこにいる商談だけが残れる。 */
  private static refuse(
    command: OpportunityChangeValue,
    stage: OpportunityStageEntity,
    previousStageId: string | null,
  ): ApplicationError | null {
    if (stage.version.status === "inactive" && previousStageId !== stage.id) {
      return new ConflictError("opportunity_stage_unavailable")
    }

    if (
      command.partial_won_yen != null &&
      (stage.version.outcome !== "open" ||
        command.customer_id === null ||
        command.close_on === null ||
        command.amount_yen === null ||
        command.partial_won_yen >= command.amount_yen)
    ) {
      return new UnprocessableError("opportunity_partial_won_invalid")
    }

    // 相手と日が決まらない受注は、どの取引先のどの期間にも数えられない。
    if (
      stage.version.outcome === "won" &&
      (command.customer_id === null || command.close_on === null)
    ) {
      return new UnprocessableError("opportunity_won_incomplete")
    }

    if (stage.version.outcome !== "lost" && command.loss_reason !== undefined) {
      return new UnprocessableError("opportunity_loss_reason_unexpected")
    }

    return null
  }
}
