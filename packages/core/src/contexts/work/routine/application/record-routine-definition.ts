import { UnavailableError, UnprocessableError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type {
  RoutineAccess,
  WorkExecutionRepository,
} from "@open-base/core/work/routine/infrastructure/repositories/work.repository"
import type { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import type { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

type Deps = Readonly<{
  authority: CompanyAuthoritySnapshotGuard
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
    const guard = await this.deps.authority.execute({ accountIds: [], employeeCodes: [] })

    if (guard instanceof Error) {
      return new UnavailableError("routine_directory_unavailable", undefined, { cause: guard })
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

    const access = { ...props.access, guards: [...props.access.guards, guard] }

    return this.deps.workExecutionRepository.saveDefinition(access, omitKeys(props, ["access"]))
  }
}
