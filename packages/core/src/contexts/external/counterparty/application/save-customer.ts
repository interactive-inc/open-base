import {
  customerCommandSchema,
  type CustomerCommand,
} from "@open-base/core/external/counterparty/domain/customer-command"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"

export async function saveCustomer(
  repository: CustomerRepository,
  input: CustomerCommand,
  key: string,
) {
  const command = customerCommandSchema.parse(input)
  const previous = await repository.load(command.id, command.expected_revision)
  if (!previous && command.expected_revision !== 0) return "customer_revision_conflict"
  const entity = CustomerEntity.change(previous, command)
  if (!entity) return "invalid_customer_transition"
  return repository.save(entity, key, [])
}
