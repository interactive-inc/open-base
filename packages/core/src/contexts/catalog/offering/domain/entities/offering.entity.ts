import {
  offeringCommandSchema,
  type OfferingCommand,
} from "@open-base/core/catalog/offering/domain/offering-command"

export class OfferingEntity {
  private constructor(readonly command: Readonly<OfferingCommand>) {}
  static change(previous: OfferingCommand | null, input: OfferingCommand) {
    const command = Object.freeze(offeringCommandSchema.parse(input))
    if (
      previous
        ? previous.id !== command.id || previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    )
      return null
    if (previous && previous.type !== command.type) return null
    return new OfferingEntity(command)
  }
}
