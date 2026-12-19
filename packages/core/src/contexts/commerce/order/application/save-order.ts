import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import {
  orderCommandSchema,
  type OrderCommand,
} from "@open-base/core/commerce/order/domain/order-command"
import type { ApprovalEvidence } from "@open-base/core/commerce/order/domain/approval"
import type { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"

export async function saveOrder(
  repository: OrderRepository,
  input: OrderCommand,
  key: string,
  verify: (
    order: OrderCommand,
  ) => Promise<{ evidence: ApprovalEvidence | null; references: readonly D1PreparedStatement[] }>,
) {
  const command = orderCommandSchema.parse(input)
  const { original, replay } = await repository.load(command, key)
  if (replay) {
    const { agreement: _agreement, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const { evidence, references } = await verify(command)
  const order = OrderEntity.change(original, command, evidence)
  if (!order) return "invalid_order_transition"
  return repository.save(order, key, references)
}
