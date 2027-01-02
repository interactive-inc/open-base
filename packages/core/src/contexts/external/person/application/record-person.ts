import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"

type Deps = Readonly<{
  peopleRepository: PersonRepository
  registrationsRepository: PersonRegistrationRepository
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
  verification?:
    | {
        evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
        checked_on: string
      }
    | undefined
  key: string
  /** 会社の今日。確かめた日が今日より後の版を断る。 */
  today: string
  /** `links` のメールアドレスのうち、自社の従業員かアカウントのもの。入口が確かめ、小文字で渡す。 */
  internalEmails: readonly string[]
}>

/**
 * 社外の人物の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。版を足さなかった登録に使った
 * 冪等キーも、受付を読んで拒否する。同名でも統合しない。別名と外部リンクを省いた版は前の版の値を引き継ぐ。新しく持たせる
 * 外部リンクは、別の人物の最新の版が持たないことを読んで確かめ、保存の時にはtriggerが確かめる。新しく持たせるメール
 * アドレスの外部リンクが社内の人のものなら `person_internal_email` で拒否する。
 */
export class RecordPerson {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PersonChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      kana: props.kana,
      status: props.status,
      aliases: props.aliases,
      links: props.links,
      reason: props.reason,
      verification: props.verification,
    })

    const loaded = await this.deps.peopleRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (await this.deps.registrationsRepository.find(props.key)) {
      return new ConflictError("idempotency_key_reused")
    }

    const person = loaded.latest ? loaded.latest.change(command) : PersonEntity.open(command)

    if (person instanceof ApplicationError) {
      return person
    }

    if (command.verification && command.verification.checked_on > props.today) {
      return new ConflictError("person_checked_in_future")
    }

    if (person.claimedEmails(loaded.latest).some((email) => props.internalEmails.includes(email))) {
      return new ConflictError("person_internal_email")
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
