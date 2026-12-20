import {
  personNoteCommandSchema,
  type PersonNoteCommand,
} from "@open-base/core/external/person/domain/person-command"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"

type Context = Readonly<{
  people: Pick<PersonRepository, "exists">
  notes: Pick<PersonNoteRepository, "load" | "save">
}>

/**
 * 社外の人物へのメモの版を一つ足す。最初の版では人物が記録されていることを確かめる。人物は最初の版から変えない。
 * 本文は監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export async function savePersonNote(c: Context, input: PersonNoteCommand, key: string) {
  const command = personNoteCommandSchema.parse(input)
  const { replay, latest } = await c.notes.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const note = PersonNoteEntity.change(latest, command)
  if (typeof note === "string") return note
  if (!latest && !(await c.people.exists(command.person_id))) return "person_not_found"
  return c.notes.save(note, key, [])
}
