import {
  personCommandSchema,
  type PersonCommand,
} from "@open-base/core/external/person/domain/person-command"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

type Context = Readonly<{ people: Pick<PersonRepository, "load" | "save"> }>

/** 社外の人物の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同名でも統合しない。 */
export async function savePerson(c: Context, input: PersonCommand, key: string) {
  const command = personCommandSchema.parse(input)
  const { replay, latest } = await c.people.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const person = PersonEntity.change(latest, command)
  if (typeof person === "string") return person
  return c.people.save(person, key, [])
}
