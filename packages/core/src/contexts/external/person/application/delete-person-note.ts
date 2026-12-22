import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  notesRepository: PersonNoteRepository
}>

type Props = Readonly<{ id: string; expected_revision: number; personId: string }>

/**
 * 社外の人物へのメモを全ての版ごと消す。取り下げたメモも消せる。指定の人物のメモでなければ無いメモとして扱う。読んだ
 * 最新の版を前提にし、消したことは監査に残し、本文は残さない。再送は無いメモとして返す。
 */
export class DeletePersonNote {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.notesRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
      props.personId,
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("person_note_not_found", undefined, { cause: result })
    }

    return new ConflictError("person_note_revision_conflict", undefined, { cause: result })
  }
}
