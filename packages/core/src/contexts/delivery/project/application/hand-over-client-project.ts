import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"

type Deps = Readonly<{ clientProjectRepository: ClientProjectRepository }>
type Props = Readonly<{
  id: string
  expected_revision: number
  owner_employee_id: string
  successor_employee_id: string
  reason: string
  key: string
  isOwnerRetired: boolean
  isSuccessorActive: boolean
}>

/** 退職済みの責任者に代わり、管理者が後任に引き継ぐ。管理者自身への移管は認めない。 */
export class HandOverClientProject {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!props.isOwnerRetired || this.c.var.revisions.employeeId === props.successor_employee_id) {
      return new ForbiddenError("project_handover_forbidden")
    }

    const prior = await this.deps.clientProjectRepository.forHandover(
      props.id,
      props.expected_revision,
      props.owner_employee_id,
    )

    if (prior instanceof ApplicationError) {
      return prior
    }

    if (!prior) {
      return new ConflictError("project_handover_unavailable")
    }

    const project = prior.handOver(props.successor_employee_id, props.reason)

    if (project instanceof ApplicationError) {
      return project
    }

    const replay = await this.deps.clientProjectRepository.replay(
      props.key,
      project.version,
      project.handoverFrom,
    )

    if (replay) {
      return replay
    }

    if (!props.isSuccessorActive) {
      return new ConflictError("project_member_unavailable")
    }

    return this.deps.clientProjectRepository.save(project, props.key)
  }
}
