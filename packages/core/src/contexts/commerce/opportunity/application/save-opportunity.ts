import {
  opportunityCommandSchema,
  type OpportunityCommand,
} from "@open-base/core/commerce/opportunity/domain/opportunity-command"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

export async function saveOpportunity(
  repository: OpportunityRepository,
  input: OpportunityCommand,
  key: string,
  prepareReference: (id: string) => D1PreparedStatement,
) {
  const command = opportunityCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "opportunity_revision_conflict"
  const entity = OpportunityEntity.change(previous, command)
  if (!entity) return "invalid_opportunity_transition"
  return repository.save(
    entity,
    key,
    entity.checkCustomer ? [prepareReference(entity.checkCustomer)] : [],
  )
}
