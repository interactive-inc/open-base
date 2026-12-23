import { ConflictError } from "@open-base/core/lib/errors"
import type { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

type Stage = OpportunityChangeValue["stage"]

type Props = Readonly<{ version: OpportunityChangeValue }>

/** 商談の版。段階は決めた順にだけ進み、一度決めた取引先は差し替えない。 */
export class OpportunityEntity {
  private static readonly NEXT_STAGES: Readonly<Record<Stage, readonly Stage[]>> = {
    lead: ["lead", "qualified", "lost", "cancelled"],
    qualified: ["qualified", "negotiating", "lost", "cancelled"],
    negotiating: ["negotiating", "lost", "cancelled"],
    lost: ["qualified", "cancelled"],
    cancelled: [],
  }

  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。見込みの段階だけで始める。 */
  static open(command: OpportunityChangeValue) {
    if (command.expected_revision !== 0 || command.stage !== "lead") {
      return new ConflictError("invalid_opportunity_transition")
    }

    return new OpportunityEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: OpportunityChangeValue) {
    if (
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      !OpportunityEntity.NEXT_STAGES[this.version.stage].includes(command.stage)
    ) {
      return new ConflictError("invalid_opportunity_transition")
    }

    if (this.version.customer_id !== null && this.version.customer_id !== command.customer_id) {
      return new ConflictError("invalid_opportunity_transition")
    }

    return new OpportunityEntity({ version: command })
  }
}
