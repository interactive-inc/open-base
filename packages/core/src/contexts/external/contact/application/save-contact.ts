import {
  contactCommandSchema,
  type ContactCommand,
} from "@open-base/core/external/contact/domain/contact-command"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

export async function saveContact(
  repository: ContactRepository,
  input: ContactCommand,
  key: string,
  requireParties: (ids: readonly string[]) => D1PreparedStatement,
) {
  const command = contactCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "contact_revision_conflict"
  const entity = ContactEntity.change(previous, command)
  if (!entity) return "invalid_contact_transition"
  return repository.save(
    entity,
    key,
    entity.customerIds.length ? [requireParties(entity.customerIds)] : [],
  )
}
