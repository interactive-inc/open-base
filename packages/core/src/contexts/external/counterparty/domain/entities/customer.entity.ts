import {
  customerCommandSchema,
  type CustomerCommand,
} from "@open-base/core/external/counterparty/domain/customer-command"

export class CustomerEntity {
  private constructor(readonly command: Readonly<CustomerCommand>) {}
  static change(previous: CustomerCommand | null, input: CustomerCommand) {
    const command = Object.freeze(customerCommandSchema.parse(input))
    if (
      previous
        ? previous.id !== command.id || previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    )
      return null
    if (previous?.party_type && previous.party_type !== command.party_type) return null
    if (previous?.relationships && !command.relationships) return null
    if (
      previous &&
      (previous.subject.type !== command.subject.type || previous.subject.id !== command.subject.id)
    )
      return null
    return new CustomerEntity(command)
  }
}
