import {
  clientProjectCommandSchema,
  type ClientProjectCommand,
} from "@open-base/core/work/project/domain/client-project-command"
import {
  ClientProjectEntity,
  type ReferenceSource,
} from "@open-base/core/work/project/domain/entities/client-project.entity"
import type { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"

export type ProjectChecks = {
  prepareAllocation: (
    orderId: string,
    lineNumber: number,
    customerId: string,
    offeringId: string | null,
  ) => Promise<{ guard: D1PreparedStatement; quantity: number }>
  requireReference: (
    kind: "customer" | "offering",
    id: string,
  ) =>
    | Promise<{ guard: D1PreparedStatement; source: ReferenceSource }>
    | { guard: D1PreparedStatement; source: ReferenceSource }
  /** 上位の目標を参照してよいかを、保存と同じバッチで確かめる文を返す。 */
  requireObjective: (
    objective: Readonly<{ id: string; revision: number }>,
  ) => Promise<D1PreparedStatement>
}
export async function saveClientProject(
  repository: ClientProjectRepository,
  checks: ProjectChecks,
  input: ClientProjectCommand,
  key: string,
) {
  const command = clientProjectCommandSchema.parse(input)
  const replay = await repository.replay(key, command)
  if (replay) return replay
  const previous = await repository.load(command)
  const prior = previous?.command
  const references: D1PreparedStatement[] = []
  const sources: { customer?: ReferenceSource; offering?: ReferenceSource } = {}
  if (command.kind === "project") {
    const before = prior?.kind === "project" ? prior : null
    if (before?.customer_id !== command.customer_id) {
      const customer = await checks.requireReference("customer", command.customer_id)
      references.push(customer.guard)
      sources.customer = customer.source
    }
    if (command.offering_id && before?.offering_id !== command.offering_id) {
      const offering = await checks.requireReference("offering", command.offering_id)
      references.push(offering.guard)
      sources.offering = offering.source
    }
    if (
      command.objective &&
      JSON.stringify(before?.objective) !== JSON.stringify(command.objective)
    )
      references.push(await checks.requireObjective(command.objective))
  }
  const entity = ClientProjectEntity.change(previous, command, sources)
  if (command.kind === "project" && command.allocation && !previous) {
    const { order_id, line_number } = command.allocation
    const check = await checks.prepareAllocation(
      order_id,
      line_number,
      command.customer_id,
      command.offering_id,
    )
    references.push(check.guard, repository.requireCapacity(command.allocation, check.quantity))
  }
  return repository.save(entity, key, references)
}
