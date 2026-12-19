import { ReadWorkforceBaselineStatesAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/workforce/read-workforce-baseline-states.adapter"

export function readWorkforceBaselineStates(
  context: ConstructorParameters<typeof ReadWorkforceBaselineStatesAdapter>[0],
  ...input: Parameters<ReadWorkforceBaselineStatesAdapter["readWorkforceBaselineStates"]>
): ReturnType<ReadWorkforceBaselineStatesAdapter["readWorkforceBaselineStates"]> {
  return new ReadWorkforceBaselineStatesAdapter(context).readWorkforceBaselineStates(...input)
}
