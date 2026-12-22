import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  departmentsRepository: OrganizationDepartmentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  organizationId: string
  /** 所属か連絡先のどれかの版が、この部署を指しているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 社外の組織の部署を全ての版ごと消す。廃止した部署も誤って作った部署も消せる。指定の組織の部署でなければ無い部署として
 * 扱う。別の部署のどの版かが親か統合先として指す部署と、メモ、所属、連絡先が指す部署は消さない。読んだ最新の版を前提に
 * し、消したことは監査に残す。再送は無い部署として返す。
 */
export class DeleteOrganizationDepartment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    if (!(await this.deps.departmentsRepository.exists(props.organizationId, command.id))) {
      return new NotFoundError("department_not_found")
    }

    if (props.isReferenced) {
      return new ConflictError("department_referenced")
    }

    const result = await this.deps.departmentsRepository.delete(command, props.organizationId)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("department_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("department_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("department_referenced", undefined, { cause: result })
  }
}
