import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PersonAmbiguousError } from "@open-base/core/external/person/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { receiptOf } from "@open-base/core/external/person/lib/registration/utils"
import {
  type PersonChangeValue,
  type PersonRegistration,
} from "@open-base/core/external/person/domain/values/person-change.value"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { type PersonRegistrationOutcome } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Deps = Readonly<{
  peopleRepository: PersonRepository
  registrationsRepository: PersonRegistrationRepository
}>

type Request = Readonly<{
  registration: PersonRegistration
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
    const registration = {
      name: props.name.trim(),
      kana: props.kana?.trim() ?? null,
      aliases: (props.aliases ?? []).map((alias) => alias.trim()),
      links: props.links.map((link) => ({
        kind: link.kind,
        id: link.kind === "email" ? link.id.trim().toLowerCase() : link.id.trim(),
      })),
      reason: props.reason?.trim(),
    }

    const request = {
      registration,
      internalEmails: props.internalEmails,
      key: props.key,
      digest: await toSha256Hex(JSON.stringify(registration)),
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
        matches.map((match) => ({ id: match.id, revision: match.expected_revision + 1 })),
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

    const absorbed = PersonEntity.absorb(existing, request.registration)

    if (absorbed instanceof ApplicationError) {
      return absorbed
    }

    if (absorbed) {
      return this.save(request, absorbed, existing, "updated")
    }

    const revision = existing.expected_revision + 1

    await this.deps.peopleRepository.disclose([{ id, revision }])

    return this.deps.registrationsRepository.save(receiptOf(request, id, revision, "unchanged"))
  }

  private async save(
    request: Request,
    candidate: PersonEntity,
    previous: PersonChangeValue | null,
    outcome: PersonRegistrationOutcome,
  ) {
    const person = candidate.refuseInternalEmail(
      candidate.claimedEmails(previous).some((email) => request.internalEmails.includes(email)),
    )

    if (person instanceof ApplicationError) {
      return person
    }

    const id = person.id
    const expected_revision = person.baseRevision
    const receipt = receiptOf(request, id, expected_revision + 1, outcome)

    const saved = await this.deps.peopleRepository.save(person, request.key, receipt)

    if (saved instanceof ApplicationError && saved.code === "idempotency_key_reused") {
      return (
        (await this.deps.registrationsRepository.find(request.key))?.replay(request.digest) ?? saved
      )
    }

    return saved instanceof ApplicationError ? saved : receipt.result
  }
}
