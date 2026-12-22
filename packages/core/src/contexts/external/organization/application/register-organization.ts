import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { OrganizationAmbiguousError } from "@open-base/core/external/organization/domain/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { receiptOf } from "@open-base/core/external/organization/lib/registration/utils"
import { type OrganizationRegistration } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { type OrganizationRegistrationOutcome } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  registrationsRepository: OrganizationRegistrationRepository
  newId: () => string
}>

type Request = Readonly<{ registration: OrganizationRegistration; key: string; digest: string }>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3
const RETRYABLE = new Set(["catalog_write_conflict", "reference_unavailable"])

type Props = Readonly<{
  name: string
  aliases?: string[]
  links: { kind: string; id: string }[]
  reason?: string
  key: string
}>

/**
 * 外部リンクで社外の組織を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ組織が一つあれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二つ以上あれば選ばない。名称や別名の一致では探さない。同じ
 * 冪等キーの再送は受付に残した同じ結果を返し、依頼の内容が違えば拒否する。
 */
export class RegisterOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const registration = {
      name: props.name.trim(),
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
    const matches = await this.deps.organizationsRepository.findByLinks(request.registration.links)

    if (matches.length > 1) {
      await this.deps.organizationsRepository.disclose(
        matches.map((match) => ({ id: match.id, revision: match.expected_revision + 1 })),
      )

      return new OrganizationAmbiguousError(matches.map((match) => match.id))
    }

    const existing = matches[0]
    const id = existing?.id ?? this.deps.newId()
    const replay = (await this.deps.organizationsRepository.load(id, request.key)).replay

    if (replay) {
      return new ConflictError("idempotency_key_reused")
    }

    if (!existing) {
      return this.save(request, OrganizationEntity.register(id, request.registration), "created")
    }

    const absorbed = OrganizationEntity.absorb(existing, request.registration)

    if (absorbed instanceof ApplicationError) {
      return absorbed
    }

    if (absorbed) {
      return this.save(request, absorbed, "updated")
    }

    const revision = existing.expected_revision + 1

    await this.deps.organizationsRepository.disclose([{ id, revision }])

    return this.deps.registrationsRepository.save(receiptOf(request, id, revision, "unchanged"), [
      this.deps.organizationsRepository.requireLatestRevision(id, revision),
    ])
  }

  private async save(
    request: Request,
    organization: OrganizationEntity,
    outcome: OrganizationRegistrationOutcome,
  ) {
    const id = organization.id
    const expected_revision = organization.baseRevision
    const receipt = receiptOf(request, id, expected_revision + 1, outcome)

    const saved = await this.deps.organizationsRepository.save(
      organization,
      request.key,
      [],
      [this.deps.registrationsRepository.prepareSave(receipt)],
    )

    if (saved instanceof ApplicationError && saved.code === "idempotency_key_reused") {
      return (
        (await this.deps.registrationsRepository.find(request.key))?.replay(request.digest) ?? saved
      )
    }

    return saved instanceof ApplicationError ? saved : receipt.result
  }
}
