import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  relationsRepository: OrganizationRelationRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/** 組織どうしの関係を全ての版ごと消す。読んだ最新の版を前提にし、ログは残さない。再送は無い関係として返す。 */
export class DeleteOrganizationRelation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.relationsRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result instanceof NotFoundError) {
      return new NotFoundError("organization_relation_not_found", undefined, { cause: result })
    }

    return new ConflictError("organization_relation_revision_conflict", undefined, {
      cause: result,
    })
  }
}
