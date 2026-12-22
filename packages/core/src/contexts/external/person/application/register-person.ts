import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PersonAmbiguousError } from "@open-base/core/external/person/domain/errors"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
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
  externalEmailGuard: (emails: readonly string[]) => Promise<WriteEffect | null>
  peopleRepository: PersonRepository
  registrationsRepository: PersonRegistrationRepository
  newId: () => string
}>

type Request = Readonly<{ registration: PersonRegistration; key: string; digest: string }>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3
const RETRYABLE = new Set(["catalog_write_conflict", "reference_unavailable"])

type Props = Readonly<{
  name: string
  kana?: string | null
  aliases?: string[]
  links: { kind: string; id: string }[]
  reason?: string
  key: string
}>

/**
 * 外部リンクで社外の人物を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ人物が一人あれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二人以上あれば選ばない。氏名や別名の一致では探さない。
 * メールアドレスは種類 `email` の外部リンクとして渡したときだけ照合し、連絡先の記録とは突き合わせない。作るか足すときに
 * 新しく持たせるメールアドレスが社内の人のものなら `person_internal_email` で拒否し、保存と同じバッチでも確かめる。同じ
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

      if (!(result instanceof ApplicationError) || !RETRYABLE.has(result.code)) {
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
    const id = existing?.id ?? this.deps.newId()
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

    return this.deps.registrationsRepository.save(receiptOf(request, id, revision, "unchanged"), [
      this.deps.peopleRepository.requireLatestRevision(id, revision),
    ])
  }

  private async save(
    request: Request,
    candidate: PersonEntity,
    previous: PersonChangeValue | null,
    outcome: PersonRegistrationOutcome,
  ) {
    const emails = candidate.claimedEmails(previous)
    const guard = emails.length > 0 ? await this.deps.externalEmailGuard(emails) : undefined
    const person = candidate.refuseInternalEmail(guard === null)

    if (person instanceof ApplicationError) {
      return person
    }

    const id = person.id
    const expected_revision = person.baseRevision
    const receipt = receiptOf(request, id, expected_revision + 1, outcome)

    const saved = await this.deps.peopleRepository.save(person, request.key, guard ? [guard] : [], [
      this.deps.registrationsRepository.prepareSave(receipt),
    ])

    if (saved instanceof ApplicationError && saved.code === "reference_unavailable") {
      return new ConflictError("person_internal_email", undefined, { cause: saved })
    }

    if (saved instanceof ApplicationError && saved.code === "idempotency_key_reused") {
      return (
        (await this.deps.registrationsRepository.find(request.key))?.replay(request.digest) ?? saved
      )
    }

    return saved instanceof ApplicationError ? saved : receipt.result
  }
}
