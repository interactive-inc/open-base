import { UnprocessableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WorkExecutionRepository } from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import type { RoutineAccess } from "@open-base/core/work/routine/infrastructure/repositories/routine-access"
import { RoutineDefinitionValue } from "@open-base/core/work/routine/domain/values/routine-definition.value"

type Deps = Readonly<{
  workExecutionRepository: WorkExecutionRepository
}>

type Props = Readonly<{
  slug: string
  expected_revision: number
  name: string
  description: string
  tags: string[]
  agent_id: string | null
  monitor?: Readonly<{ host_id: string; interval_seconds: number; config_revision: string | null }>
  owner_employee_id: string
  external_app_id: string | null
  document_reference: string | null
  execution_note: string
  status: "active" | "retired"
  reason: string

  access: RoutineAccess
  /** 責任者が今在籍しているか。 */
  isOwnerActive: boolean
}>

export class RecordRoutineDefinition {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const definition = new RoutineDefinitionValue({
      slug: props.slug,
      expected_revision: props.expected_revision,
      name: props.name,
      description: props.description,
      tags: props.tags,
      agent_id: props.agent_id,
      monitor: props.monitor,
      owner_employee_id: props.owner_employee_id,
      external_app_id: props.external_app_id,
      document_reference: props.document_reference,
      execution_note: props.execution_note,
      status: props.status,
      reason: props.reason,
    })

    const recorded = await this.deps.workExecutionRepository.findRecordedDefinition(
      props.access,
      definition,
    )

    if (recorded) {
      return recorded
    }

    if (!RoutineDefinitionValue.acceptsText(definition)) {
      return new UnprocessableError("individual_number_detected")
    }

    if (props.status === "active" && !props.isOwnerActive) {
      return new UnprocessableError("active_owner_required")
    }

    return this.deps.workExecutionRepository.saveDefinition(props.access, definition)
  }
}
