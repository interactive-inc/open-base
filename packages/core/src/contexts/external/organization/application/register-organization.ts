import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { OrganizationAmbiguousError } from "@open-base/core/external/organization/domain/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  registrationsRepository: OrganizationRegistrationRepository
}>

type Request = Readonly<{
  registration: OrganizationRegistrationValue
  key: string
  digest: string
}>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3

type Props = Readonly<{
  name: string
  aliases?: string[]
  links: { kind: string; id: string }[]
  matchLinks?: { kind: string; id: string }[]
  reason?: string
  key: string
}>

/**
 * 外部リンクで社外の組織を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ組織が一つあれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二つ以上あれば選ばない。名称や別名の一致では探さない。
 * `matchLinks` は組織を探すときだけ使い、足さない。同じ冪等キーの再送は受付に残した同じ結果を返し、依頼の内容が違えば
 * 拒否する。
 */
export class RegisterOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const registration = new OrganizationRegistrationValue({
      name: props.name,
      aliases: props.aliases,
      links: props.links,
      matchLinks: props.matchLinks,
      reason: props.reason,
    })

    const request = {
      registration,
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
    const matches = await this.deps.organizationsRepository.findByLinks(
      request.registration.wantedLinks,
    )

    if (matches.length > 1) {
      await this.deps.organizationsRepository.disclose(
        matches.map((match) => ({ id: match.id, revision: match.revision })),
      )

      return new OrganizationAmbiguousError(matches.map((match) => match.id))
    }

    const existing = matches[0]
    const id = existing?.id ?? this.c.var.uuid()
    const replay = (await this.deps.organizationsRepository.load(id, request.key)).replay

    if (replay) {
      return new ConflictError("idempotency_key_reused")
    }

    if (!existing) {
      return this.save(request, OrganizationEntity.register(id, request.registration), "created")
    }

    const absorbed = existing.absorb(request.registration)

    if (absorbed instanceof ApplicationError) {
      return absorbed
    }

    if (absorbed) {
      return this.save(request, absorbed, "updated")
    }

    await this.deps.organizationsRepository.disclose([{ id, revision: existing.revision }])

    return this.deps.registrationsRepository.save(this.receiptOf(request, existing, "unchanged"))
  }

  private async save(
    request: Request,
    organization: OrganizationEntity,
    outcome: OrganizationRegistrationEntity["outcome"],
  ) {
    const receipt = this.receiptOf(request, organization, outcome)

    const saved = await this.deps.organizationsRepository.save(organization, request.key, receipt)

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
    organization: OrganizationEntity,
    outcome: OrganizationRegistrationEntity["outcome"],
  ) {
    return new OrganizationRegistrationEntity({
      idempotencyKey: request.key,
      requestDigest: request.digest,
      organizationId: organization.id,
      revision: organization.revision,
      outcome,
    })
  }
}
