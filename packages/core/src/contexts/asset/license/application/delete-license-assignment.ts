import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  licenseAssignmentRepository: LicenseAssignmentRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 割当を回収の版も含めて全ての版ごと消す。割当は危険度の低い記録なので、誤った割当も回収した割当も消せる。回収して
 * いない割当を消すと、その席は空く。読んだ最新の版を前提にする。再送は無い割当として返す。
 */
export class DeleteLicenseAssignment {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.licenseAssignmentRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new NotFoundError("license_assignment_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("license_assignment_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
