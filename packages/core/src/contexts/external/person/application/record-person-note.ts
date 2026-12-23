import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PersonNoteChangeValue } from "@open-base/core/external/person/domain/values/person-note-change.value"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"

type Deps = Readonly<{
  peopleRepository: PersonRepository
  notesRepository: PersonNoteRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
  key: string
}>

/**
 * 社外の人物へのメモの版を一つ足す。最初の版では人物が記録されていることを確かめる。人物は最初の版から変えない。
 * 本文は監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export class RecordPersonNote {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PersonNoteChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      person_id: props.person_id,
      body: props.body,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.notesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const note = loaded.latest ? loaded.latest.change(command) : PersonNoteEntity.open(command)

    if (note instanceof ApplicationError) {
      return note
    }

    if (!loaded.latest && !(await this.deps.peopleRepository.exists(props.person_id))) {
      return new NotFoundError("person_not_found")
    }

    return this.deps.notesRepository.save(note, props.key)
  }
}
