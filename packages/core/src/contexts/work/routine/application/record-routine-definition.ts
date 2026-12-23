import { UnprocessableError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  RoutineAccess,
  WorkExecutionRepository,
} from "@open-base/core/work/routine/infrastructure/repositories/work.repository"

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
    const definition = omitKeys(props, ["access", "isOwnerActive"])

    const recorded = await this.deps.workExecutionRepository.findRecordedDefinition(
      props.access,
      definition,
    )

    if (recorded) {
      return recorded
    }

    if (props.status === "active" && !props.isOwnerActive) {
      return new UnprocessableError("active_owner_required")
    }

    return this.deps.workExecutionRepository.saveDefinition(props.access, definition)
  }
}
