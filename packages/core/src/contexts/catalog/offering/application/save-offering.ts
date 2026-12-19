import {
  offeringCommandSchema,
  type OfferingCommand,
} from "@open-base/core/catalog/offering/domain/offering-command"
import { OfferingEntity } from "@open-base/core/catalog/offering/domain/entities/offering.entity"
import type { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"

export async function saveOffering(
  repository: OfferingRepository,
  input: OfferingCommand,
  key: string,
) {
  const command = offeringCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "offering_revision_conflict"
  const entity = OfferingEntity.change(previous, command)
  if (!entity) return "invalid_offering_transition"
  return repository.save(entity, key, [])
}
