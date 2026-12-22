import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"

type Deps = Readonly<{
  externalEmailGuard: (emails: readonly string[]) => Promise<WriteEffect | null>
  peopleRepository: PersonRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kana: string | null
  status: "active" | "inactive"
  aliases?: string[] | undefined
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
  key: string
}>

/**
 * 社外の人物の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同名でも統合しない。別名と
 * 外部リンクを省いた版は前の版の値を引き継ぐ。新しく持たせる外部リンクは、別の人物の最新の版が持たないことを読んで
 * 確かめ、保存の時にはtriggerが確かめる。新しく持たせるメールアドレスの外部リンクが社内の人のものなら
 * `person_internal_email` で拒否し、保存と同じバッチでも確かめる。
 */
export class RecordPerson {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.peopleRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return PersonEntity.isSameRequest(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const candidate = PersonEntity.change(latest, omitKeys(props, ["key"]))

    if (candidate instanceof ApplicationError) {
      return candidate
    }

    const emails = candidate.claimedEmails(latest)
    const guard = emails.length > 0 ? await this.deps.externalEmailGuard(emails) : undefined
    const person = candidate.refuseInternalEmail(guard === null)

    if (person instanceof ApplicationError) {
      return person
    }

    const links = person.claimedLinks(latest)

    if (
      links.length > 0 &&
      (await this.deps.peopleRepository.findByLinks(links)).some((holder) => holder.id !== props.id)
    ) {
      return new ConflictError("person_link_taken")
    }

    const saved = await this.deps.peopleRepository.save(person, props.key, guard ? [guard] : [])

    return saved instanceof ApplicationError && saved.code === "reference_unavailable"
      ? new ConflictError("person_internal_email", undefined, { cause: saved })
      : saved
  }
}
