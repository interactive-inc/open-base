import { OrderEntity } from "@/contexts/sales/orders/domain/entities/order.entity"
import { orderCommandSchema, type OrderCommand } from "@/contexts/sales/orders/domain/order-command"
import type { ApprovalEvidence } from "@/contexts/sales/orders/domain/approval"
import type { OrderRepository } from "@/contexts/sales/orders/infrastructure/repositories/order.repository"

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
