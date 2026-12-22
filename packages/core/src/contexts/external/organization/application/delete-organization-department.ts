import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  departmentsRepository: OrganizationDepartmentRepository
}> &
  DepartmentDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type DepartmentDeletionReferences<Effect extends object> = Readonly<{
  /** 所属と連絡先のどの版もこの部署を指していないことを確かめる文。 */
  unreferenced: (departmentId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number; organizationId: string }>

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

    const result = await this.deps.departmentsRepository.delete(
      command,
      props.organizationId,
      this.deps.unreferenced(command.id),
    )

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
