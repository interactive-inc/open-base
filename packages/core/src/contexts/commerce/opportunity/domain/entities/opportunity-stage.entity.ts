import { ConflictError } from "@open-base/core/lib/errors"
import type { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"

type Props = Readonly<{ version: OpportunityStageChangeValue }>

/** 商談の段階の版。名前、確度、並び順、使うかどうかを直せる。終わりの種類は最初の版から変えない。 */
export class OpportunityStageEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: OpportunityStageChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("opportunity_stage_revision_conflict")
    }

    return new OpportunityStageEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。終わりの種類を変えると、終わった商談の受注と失注が後から入れ替わるので断る。 */
  change(command: OpportunityStageChangeValue) {
    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new ConflictError("opportunity_stage_revision_conflict")
    }

    if (command.outcome !== this.version.outcome) {
      return new ConflictError("opportunity_stage_outcome_fixed")
    }

    return new OpportunityStageEntity({ version: command })
  }
}
