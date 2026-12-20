import {
  personCommandSchema,
  type PersonCommand,
} from "@open-base/core/external/person/domain/person-command"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"

type Context = Readonly<{ people: Pick<PersonRepository, "load" | "save" | "findByLinks"> }>

/**
 * 社外の人物の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同名でも統合しない。別名と
 * 外部リンクを省いた版は前の版の値を引き継ぐ。新しく持たせる外部リンクは、別の人物の最新の版が持たないことを読んで
 * 確かめ、保存の時にはtriggerが確かめる。
 */
export async function savePerson(c: Context, input: PersonCommand, key: string) {
  const command = personCommandSchema.parse(input)
  const { replay, latest } = await c.people.load(command.id, key)
  if (replay)
    return PersonEntity.isSameRequest(replay.snapshot, command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const person = PersonEntity.change(latest, command)
  if (typeof person === "string") return person
  const links = person.claimedLinks(latest)
  if (
    links.length > 0 &&
    (await c.people.findByLinks(links)).some((holder) => holder.id !== command.id)
  )
    return "person_link_taken"
  return c.people.save(person, key, [])
}
