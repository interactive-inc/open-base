import { UnavailableError, UnprocessableError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  RoutineAccess,
  WorkExecutionRepository,
} from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import type { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

type Deps = Readonly<{
  employees: CompanyEmployeeDirectory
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
}>

export class RecordRoutineDefinition {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const definition = omitKeys(props, ["access"])

    const recorded = await this.deps.workExecutionRepository.findRecordedDefinition(
      props.access,
      definition,
    )

    if (recorded) {
      return recorded
    }

    const owner = await this.deps.employees.findById(
      restoreOpaqueWorkforceId("employee", props.owner_employee_id),
    )

    if (owner instanceof Error) {
      return new UnavailableError("routine_directory_unavailable", undefined, { cause: owner })
    }

    if (props.status === "active" && owner?.employment?.status !== "ACTIVE") {
      return new UnprocessableError("active_owner_required")
    }

    return this.deps.workExecutionRepository.saveDefinition(props.access, definition)
  }
}
