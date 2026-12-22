import {
  type OpportunityCommand,
  OpportunityChangeValue,
} from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

const stages: Record<OpportunityCommand["stage"], readonly OpportunityCommand["stage"][]> = {
  lead: ["lead", "qualified", "lost", "cancelled"],
  qualified: ["qualified", "negotiating", "lost", "cancelled"],
  negotiating: ["negotiating", "lost", "cancelled"],
  lost: ["qualified", "cancelled"],
  cancelled: [],
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  customerId: string | null
  stage: "cancelled" | "lead" | "qualified" | "negotiating" | "lost"
  expectedCloseOn: string | null
  amountYen: number | null
  lossReason: string | undefined
  reason: string | undefined
  checkCustomer: string | null
}>

export class OpportunityEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly customerId
  readonly stage
  readonly expectedCloseOn
  readonly amountYen
  readonly lossReason
  readonly reason
  readonly checkCustomer

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.customerId = props.customerId
    this.stage = props.stage
    this.expectedCloseOn = props.expectedCloseOn
    this.amountYen = props.amountYen
    this.lossReason = props.lossReason
    this.reason = props.reason
    this.checkCustomer = props.checkCustomer
    Object.freeze(this)
  }

  /** 記録した版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  static isSame(recorded: OpportunityCommand, change: OpportunityCommand): boolean {
    return (
      JSON.stringify(new OpportunityChangeValue(recorded)) ===
      JSON.stringify(new OpportunityChangeValue(change))
    )
  }

  static change(previous: OpportunityCommand | null, input: OpportunityCommand) {
    const next = new OpportunityChangeValue(input)

    if (previous === null) {
      if (next.expected_revision !== 0 || next.stage !== "lead") {
        return null
      }
    } else {
      if (
        previous.id !== next.id ||
        previous.expected_revision + 1 !== next.expected_revision ||
        !stages[previous.stage].includes(next.stage)
      ) {
        return null
      }

      if (previous.customer_id !== null && previous.customer_id !== next.customer_id) {
        return null
      }
    }

    const changed =
      previous?.customer_id !== next.customer_id ||
      (next.stage !== previous?.stage &&
        (next.stage === "qualified" || next.stage === "negotiating"))

    return new OpportunityEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      name: next.name,
      customerId: next.customer_id,
      stage: next.stage,
      expectedCloseOn: next.expected_close_on,
      amountYen: next.amount_yen,
      lossReason: next.loss_reason,
      reason: next.reason,
      checkCustomer: changed ? next.customer_id : null,
    })
  }
}
