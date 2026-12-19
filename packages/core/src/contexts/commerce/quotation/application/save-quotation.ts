import {
  quotationCommandSchema,
  type QuotationCommand,
} from "@open-base/core/commerce/quotation/domain/quotation-command"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"

export async function saveQuotation(
  repository: QuotationRepository,
  input: QuotationCommand,
  key: string,
  prepareReference: (quote: QuotationCommand) => D1PreparedStatement[],
) {
  const command = quotationCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "quotation_revision_conflict"
  const entity = QuotationEntity.change(previous, command)
  if (!entity) return "invalid_quotation_transition"
  return repository.save(
    entity,
    key,
    entity.command.status === "withdrawn" ? [] : prepareReference(entity.command),
  )
}
