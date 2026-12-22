import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import {
  ClientProjectEntity,
  type ReferenceSource,
} from "@open-base/core/work/project/domain/entities/client-project.entity"

type ProjectChecks<Effect extends object> = {
  usesExternalReferences: boolean
  readAllocation: (
    orderId: string,
    lineNumber: number,
  ) => Promise<{
    guard: Effect
    quantity: number
    customerId: string
    offeringId: string | null
  } | null>
  requireReference: (
    kind: "customer" | "offering",
    id: string,
  ) =>
    | Promise<{ guard: Effect; source: ReferenceSource }>
    | { guard: Effect; source: ReferenceSource }
  /** 上位の目標を参照してよいかを、保存と同じバッチで確かめる文を返す。 */
  requireObjective: (objective: Readonly<{ id: string; revision: number }>) => Promise<Effect>
}

type Deps = Readonly<{
  checks: ProjectChecks<WriteEffect>
  clientProjectRepository: ClientProjectRepository
}>

type Props = Readonly<
  (
    | {
        kind: "project"
        name: string
        customer_id: string
        owner_employee_id: string
        description: string
        status: "cancelled" | "planned" | "active" | "completed"
        starts_on: string | null
        due_on: string | null
        planned_minutes: number | null
        remaining_minutes: number | null
        id: string
        expected_revision: number
        allocation?: { order_id: string; line_number: number; quantity: number } | undefined
        offering_id?: string | null | undefined
        objective?: { id: string; revision: number } | undefined
        reason?: string | undefined
      }
    | {
        kind: "effort"
        project_id: string
        worked_on: string
        minutes: number
        status: "void" | "recorded"
        id: string
        expected_revision: number
        reason?: string | undefined
      }
  ) & {
    key: string
  }
>

export class RecordClientProject {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command =
      props.kind === "project"
        ? { ...omitKeys(props, ["key"]), offering_id: props.offering_id ?? null }
        : omitKeys(props, ["key"])

    if (
      command.kind === "project" &&
      command.expected_revision === 0 &&
      command.allocation &&
      this.deps.checks.usesExternalReferences
    ) {
      return new ConflictError("project_allocation_local_only")
    }

    const replay = await this.deps.clientProjectRepository.replay(props.key, command)

    if (replay) {
      return replay
    }

    const previous = await this.deps.clientProjectRepository.load(command)

    if (previous instanceof ApplicationError) {
      return previous
    }

    const prior = previous
    const references: WriteEffect[] = []
    const sources: { customer?: ReferenceSource; offering?: ReferenceSource } = {}

    if (command.kind === "project") {
      const before = prior?.kind === "project" ? prior : null

      if (before?.customerId !== command.customer_id) {
        const customer = await this.deps.checks.requireReference("customer", command.customer_id)

        references.push(customer.guard)
        sources.customer = customer.source
      }

      if (command.offering_id && before?.offeringId !== command.offering_id) {
        const offering = await this.deps.checks.requireReference("offering", command.offering_id)

        references.push(offering.guard)
        sources.offering = offering.source
      }

      if (command.objective && !sameJson(before?.objective, command.objective)) {
        references.push(await this.deps.checks.requireObjective(command.objective))
      }
    }

    const entity = ClientProjectEntity.change(previous, command, sources)

    if (entity instanceof ApplicationError) {
      return entity
    }

    if (command.kind === "project" && command.allocation && !previous) {
      const order_id = command.allocation.order_id
      const line_number = command.allocation.line_number
      const check = await this.deps.checks.readAllocation(order_id, line_number)

      if (
        !check ||
        check.customerId !== command.customer_id ||
        check.offeringId !== command.offering_id
      ) {
        return new ConflictError("order_reference_invalid")
      }

      references.push(
        check.guard,
        this.deps.clientProjectRepository.requireCapacity(command.allocation, check.quantity),
      )
    }

    return this.deps.clientProjectRepository.save(entity, props.key, references)
  }
}
