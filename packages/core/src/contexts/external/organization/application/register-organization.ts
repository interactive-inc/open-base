import {
  organizationRegistrationSchema,
  type OrganizationRegistration,
} from "@open-base/core/external/organization/domain/organization-command"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import {
  OrganizationRegistrationEntity,
  type OrganizationRegistrationOutcome,
} from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import type { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Context = Readonly<{
  organizations: Pick<
    OrganizationRepository,
    "load" | "findByLinks" | "save" | "requireLatestRevision" | "disclose"
  >
  registrations: Pick<OrganizationRegistrationRepository, "find" | "prepareSave" | "save">
  newId: () => string
}>

type Request = Readonly<{ registration: OrganizationRegistration; key: string; digest: string }>

/** 渡した外部リンクが別々の組織に付いている。どれかを選ばず、何も書かない。 */
export type OrganizationAmbiguity = Readonly<{
  failure: "organization_ambiguous"
  organization_ids: string[]
}>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3
const RETRYABLE = new Set(["catalog_write_conflict", "reference_unavailable"])

/**
 * 外部リンクで社外の組織を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ組織が一つあれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二つ以上あれば選ばない。名称や別名の一致では探さない。同じ
 * 冪等キーの再送は受付に残した同じ結果を返し、依頼の内容が違えば拒否する。
 */
export async function registerOrganization(
  c: Context,
  input: OrganizationRegistration,
  key: string,
) {
  const registration = organizationRegistrationSchema.parse(input)
  const request = { registration, key, digest: await toSha256Hex(JSON.stringify(registration)) }
  let failure = "catalog_write_conflict"
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const prior = await c.registrations.find(key)
    if (prior) return prior.replay(request.digest)
    const result = await attemptRegistration(c, request)
    if (typeof result !== "string" || !RETRYABLE.has(result)) return result
    failure = result
  }
  return failure
}

async function attemptRegistration(c: Context, request: Request) {
  const matches = await c.organizations.findByLinks(request.registration.links)
  if (matches.length > 1) {
    await c.organizations.disclose(
      matches.map((match) => ({ id: match.id, revision: match.expected_revision + 1 })),
    )
    return {
      failure: "organization_ambiguous",
      organization_ids: matches.map((match) => match.id),
    } satisfies OrganizationAmbiguity
  }
  const [existing] = matches
  const id = existing?.id ?? c.newId()
  const { replay } = await c.organizations.load(id, request.key)
  if (replay) return "idempotency_key_reused"
  if (!existing)
    return save(c, request, OrganizationEntity.register(id, request.registration), "created")
  const absorbed = OrganizationEntity.absorb(existing, request.registration)
  if (typeof absorbed === "string") return absorbed
  if (absorbed) return save(c, request, absorbed, "updated")
  const revision = existing.expected_revision + 1
  await c.organizations.disclose([{ id, revision }])
  return c.registrations.save(receiptOf(request, id, revision, "unchanged"), [
    c.organizations.requireLatestRevision(id, revision),
  ])
}

async function save(
  c: Context,
  request: Request,
  organization: OrganizationEntity,
  outcome: OrganizationRegistrationOutcome,
) {
  const { id, expected_revision } = organization.snapshot
  const receipt = receiptOf(request, id, expected_revision + 1, outcome)
  const saved = await c.organizations.save(
    organization,
    request.key,
    [],
    [c.registrations.prepareSave(receipt)],
  )
  if (saved === "idempotency_key_reused")
    return (await c.registrations.find(request.key))?.replay(request.digest) ?? saved
  return typeof saved === "string" ? saved : receipt.result
}

function receiptOf(
  request: Request,
  organizationId: string,
  revision: number,
  outcome: OrganizationRegistrationOutcome,
) {
  return new OrganizationRegistrationEntity({
    idempotency_key: request.key,
    request_digest: request.digest,
    organization_id: organizationId,
    revision,
    outcome,
  })
}
