import {
  opportunityCommandSchema,
  type OpportunityCommand,
} from "@open-base/core/commerce/opportunity/domain/opportunity-command"

const stages: Record<OpportunityCommand["stage"], readonly OpportunityCommand["stage"][]> = {
  lead: ["lead", "qualified", "lost", "cancelled"],
  qualified: ["qualified", "negotiating", "lost", "cancelled"],
  negotiating: ["negotiating", "lost", "cancelled"],
  lost: ["qualified", "cancelled"],
  cancelled: [],
}
export class OpportunityEntity {
  private constructor(
    readonly command: Readonly<OpportunityCommand>,
    readonly checkCustomer: string | null,
  ) {}
  static change(previous: OpportunityCommand | null, input: OpportunityCommand) {
    const next = Object.freeze(opportunityCommandSchema.parse(input))
    if (previous === null) {
      if (next.expected_revision !== 0 || next.stage !== "lead") return null
    } else {
      if (
        previous.id !== next.id ||
        previous.expected_revision + 1 !== next.expected_revision ||
        !stages[previous.stage].includes(next.stage)
      )
        return null
      if (previous.customer_id !== null && previous.customer_id !== next.customer_id) return null
    }
    const changed =
      previous?.customer_id !== next.customer_id ||
      (next.stage !== previous?.stage &&
        (next.stage === "qualified" || next.stage === "negotiating"))
    return new OpportunityEntity(next, changed ? next.customer_id : null)
  }
}
