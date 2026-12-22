import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  rolesRepository: AffiliationRoleRepository
}>

type Props = Readonly<{ id: string; expected_revision: number; affiliationId: string }>

/**
 * 所属の役割を全ての版ごと消す。取り下げた役割も消せ、消した役割は同じ所属で記録し直せる。指定の所属の役割でなければ無い
 * 役割として扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い役割として返す。
 */
export class DeleteAffiliationRole {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.rolesRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
      props.affiliationId,
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("affiliation_role_not_found", undefined, { cause: result })
    }

    return new ConflictError("affiliation_role_revision_conflict", undefined, { cause: result })
  }
}
