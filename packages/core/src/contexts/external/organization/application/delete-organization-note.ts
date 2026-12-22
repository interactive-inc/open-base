import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  notesRepository: OrganizationNoteRepository
}>

type Props = Readonly<{ id: string; expected_revision: number; organizationId: string }>

/**
 * 社外の組織へのメモを全ての版ごと消す。取り下げたメモも消せる。指定の組織のメモでなければ無いメモとして扱う。読んだ
 * 最新の版を前提にし、消したことは監査に残し、本文は残さない。再送は無いメモとして返す。
 */
export class DeleteOrganizationNote {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.notesRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
      props.organizationId,
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("organization_note_not_found", undefined, { cause: result })
    }

    return new ConflictError("organization_note_revision_conflict", undefined, { cause: result })
  }
}
