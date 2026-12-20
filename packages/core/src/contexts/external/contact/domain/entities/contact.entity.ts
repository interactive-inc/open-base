import {
  contactCommandSchema,
  type ContactCommand,
} from "@open-base/core/external/contact/domain/contact-command"

export class ContactEntity {
  private constructor(readonly command: Readonly<ContactCommand>) {}
  static change(previous: ContactCommand | null, input: ContactCommand) {
    const command = Object.freeze(contactCommandSchema.parse(input))
    if (
      previous
        ? previous.id !== command.id || previous.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    )
      return null

    return new ContactEntity(command)
  }
  get customerIds() {
    return [...new Set(this.command.affiliations.map((a) => a.customer_id))]
  }
}
