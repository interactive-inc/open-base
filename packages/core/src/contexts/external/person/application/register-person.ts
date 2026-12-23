import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PersonAmbiguousError } from "@open-base/core/external/person/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonRegistrationValue } from "@open-base/core/external/person/domain/values/person-registration.value"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"

type Deps = Readonly<{
  peopleRepository: PersonRepository
  registrationsRepository: PersonRegistrationRepository
}>

type Request = Readonly<{
  registration: PersonRegistrationValue
  internalEmails: readonly string[]
  key: string
  digest: string
}>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3

type Props = Readonly<{
  name: string
  kana?: string | null
  aliases?: string[]
  links: { kind: string; id: string }[]
  reason?: string
  key: string
  /** `links` のメールアドレスのうち、自社の従業員かアカウントのもの。入口が確かめ、小文字で渡す。 */
  internalEmails: readonly string[]
}>

/**
 * 外部リンクで社外の人物を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ人物が一人あれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二人以上あれば選ばない。氏名や別名の一致では探さない。
 * メールアドレスは種類 `email` の外部リンクとして渡したときだけ照合し、連絡先の記録とは突き合わせない。作るか足すときに
 * 新しく持たせるメールアドレスが社内の人のものなら `person_internal_email` で拒否する。同じ
 * 冪等キーの再送は受付に残した同じ結果を返し、依頼の内容が違えば拒否する。
 */
export class RegisterPerson {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const registration = new PersonRegistrationValue({
      name: props.name,
      kana: props.kana,
      aliases: props.aliases,
      links: props.links,
      reason: props.reason,
    })

    const request = {
      registration,
      internalEmails: props.internalEmails,
      key: props.key,
      digest: await registration.digest(),
    }

    let failure: ApplicationError = new ConflictError("catalog_write_conflict")

    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const prior = await this.deps.registrationsRepository.find(props.key)

      if (prior) {
        return prior.replay(request.digest)
      }

      const result = await this.attemptRegistration(request)

      if (!(result instanceof ApplicationError) || result.code !== "catalog_write_conflict") {
        return result
      }

      failure = result
    }

    return failure
  }

  private async attemptRegistration(request: Request) {
    const matches = await this.deps.peopleRepository.findByLinks(request.registration.links)

    if (matches.length > 1) {
      await this.deps.peopleRepository.disclose(
        matches.map((match) => ({ id: match.id, revision: match.revision })),
      )

      return new PersonAmbiguousError(matches.map((match) => match.id))
    }

    const existing = matches[0]
    const id = existing?.id ?? this.c.var.uuid()
    const replay = (await this.deps.peopleRepository.load(id, request.key)).replay

    if (replay) {
      return new ConflictError("idempotency_key_reused")
    }

    if (!existing) {
      return this.save(request, PersonEntity.register(id, request.registration), null, "created")
    }

    const absorbed = existing.absorb(request.registration)

    if (absorbed instanceof ApplicationError) {
      return absorbed
    }

    if (absorbed) {
      return this.save(request, absorbed, existing, "updated")
    }

    await this.deps.peopleRepository.disclose([{ id, revision: existing.revision }])

    return this.deps.registrationsRepository.save(this.receiptOf(request, existing, "unchanged"))
  }

  private async save(
    request: Request,
    person: PersonEntity,
    previous: PersonEntity | null,
    outcome: PersonRegistrationEntity["outcome"],
  ) {
    if (person.claimedEmails(previous).some((email) => request.internalEmails.includes(email))) {
      return new ConflictError("person_internal_email")
    }

    const receipt = this.receiptOf(request, person, outcome)
    const saved = await this.deps.peopleRepository.save(person, request.key, receipt)

    if (saved instanceof ApplicationError && saved.code === "idempotency_key_reused") {
      return (
        (await this.deps.registrationsRepository.find(request.key))?.replay(request.digest) ?? saved
      )
    }

    return saved instanceof ApplicationError ? saved : receipt.result
  }

  /** 足した版か照合した版を指す受付。 */
  private receiptOf(
    request: Request,
    person: PersonEntity,
    outcome: PersonRegistrationEntity["outcome"],
  ) {
    return new PersonRegistrationEntity({
      idempotencyKey: request.key,
      requestDigest: request.digest,
      personId: person.id,
      revision: person.revision,
      outcome,
    })
  }
}
