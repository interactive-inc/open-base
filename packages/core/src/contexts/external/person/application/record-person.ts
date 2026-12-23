import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"

type Deps = Readonly<{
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
  /** `links` のメールアドレスのうち、自社の従業員かアカウントのもの。入口が確かめ、小文字で渡す。 */
  internalEmails: readonly string[]
}>

/**
 * 社外の人物の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同名でも統合しない。別名と
 * 外部リンクを省いた版は前の版の値を引き継ぐ。新しく持たせる外部リンクは、別の人物の最新の版が持たないことを読んで
 * 確かめ、保存の時にはtriggerが確かめる。新しく持たせるメールアドレスの外部リンクが社内の人のものなら
 * `person_internal_email` で拒否する。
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

    if (loaded.replay) {
      return PersonEntity.isSameRequest(
        loaded.replay.snapshot,
        omitKeys(props, ["key", "internalEmails"]),
      )
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const candidate = PersonEntity.change(loaded.latest, omitKeys(props, ["key", "internalEmails"]))

    if (candidate instanceof ApplicationError) {
      return candidate
    }

    const person = candidate.refuseInternalEmail(
      candidate.claimedEmails(loaded.latest).some((email) => props.internalEmails.includes(email)),
    )

    if (person instanceof ApplicationError) {
      return person
    }

    const links = person.claimedLinks(loaded.latest)

    if (
      links.length > 0 &&
      (await this.deps.peopleRepository.findByLinks(links)).some((holder) => holder.id !== props.id)
    ) {
      return new ConflictError("person_link_taken")
    }

    return this.deps.peopleRepository.save(person, props.key)
  }
}
