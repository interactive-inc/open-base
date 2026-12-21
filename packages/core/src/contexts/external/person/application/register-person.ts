import {
  personRegistrationSchema,
  type PersonCommand,
  type PersonRegistration,
} from "@open-base/core/external/person/domain/person-command"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import {
  PersonRegistrationEntity,
  type PersonRegistrationOutcome,
} from "@open-base/core/external/person/domain/entities/person-registration.entity"
import type { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import type { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import type { InternalEmailCheck } from "@open-base/core/external/person/domain/internal-email-check"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type Context = Readonly<{
  people: Pick<
    PersonRepository,
    "load" | "findByLinks" | "save" | "requireLatestRevision" | "disclose"
  >
  registrations: Pick<PersonRegistrationRepository, "find" | "prepareSave" | "save">
  staff: InternalEmailCheck
  newId: () => string
}>

type Request = Readonly<{ registration: PersonRegistration; key: string; digest: string }>

/** 渡した外部リンクが別々の人物に付いている。どれかを選ばず、何も書かない。 */
export type PersonAmbiguity = Readonly<{
  failure: "person_ambiguous"
  person_ids: string[]
}>

/** 読んでから書くまでに別の要求が書いたときに、読み直す回数。 */
const ATTEMPTS = 3
const RETRYABLE = new Set(["catalog_write_conflict", "reference_unavailable"])

/**
 * 外部リンクで社外の人物を探し、無ければ作る。渡した外部リンクのどれかを最新の版に持つ人物が一人あれば、足りない外部
 * リンクと別名だけを足し、足すものが無ければ版を足さない。二人以上あれば選ばない。氏名や別名の一致では探さない。
 * メールアドレスは種類 `email` の外部リンクとして渡したときだけ照合し、連絡先の記録とは突き合わせない。作るか足すときに
 * 新しく持たせるメールアドレスが社内の人のものなら `person_internal_email` で拒否し、保存と同じバッチでも確かめる。同じ
 * 冪等キーの再送は受付に残した同じ結果を返し、依頼の内容が違えば拒否する。
 */
export async function registerPerson(c: Context, input: PersonRegistration, key: string) {
  const registration = personRegistrationSchema.parse(input)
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
  const matches = await c.people.findByLinks(request.registration.links)
  if (matches.length > 1) {
    await c.people.disclose(
      matches.map((match) => ({ id: match.id, revision: match.expected_revision + 1 })),
    )
    return {
      failure: "person_ambiguous",
      person_ids: matches.map((match) => match.id),
    } satisfies PersonAmbiguity
  }
  const [existing] = matches
  const id = existing?.id ?? c.newId()
  const { replay } = await c.people.load(id, request.key)
  if (replay) return "idempotency_key_reused"
  if (!existing)
    return save(c, request, PersonEntity.register(id, request.registration), null, "created")
  const absorbed = PersonEntity.absorb(existing, request.registration)
  if (typeof absorbed === "string") return absorbed
  if (absorbed) return save(c, request, absorbed, existing, "updated")
  const revision = existing.expected_revision + 1
  await c.people.disclose([{ id, revision }])
  return c.registrations.save(receiptOf(request, id, revision, "unchanged"), [
    c.people.requireLatestRevision(id, revision),
  ])
}

async function save(
  c: Context,
  request: Request,
  candidate: PersonEntity,
  previous: PersonCommand | null,
  outcome: PersonRegistrationOutcome,
) {
  const emails = candidate.claimedEmails(previous)
  const person =
    emails.length > 0 ? candidate.refuseInternalEmail(await c.staff.includesAny(emails)) : candidate
  if (typeof person === "string") return person
  const { id, expected_revision } = person.snapshot
  const receipt = receiptOf(request, id, expected_revision + 1, outcome)
  const saved = await c.people.save(
    person,
    request.key,
    emails.length > 0 ? [c.staff.requireNone(emails)] : [],
    [c.registrations.prepareSave(receipt)],
  )
  if (saved === "idempotency_key_reused")
    return (await c.registrations.find(request.key))?.replay(request.digest) ?? saved
  if (saved === "reference_unavailable") return "person_internal_email"
  return typeof saved === "string" ? saved : receipt.result
}

function receiptOf(
  request: Request,
  personId: string,
  revision: number,
  outcome: PersonRegistrationOutcome,
) {
  return new PersonRegistrationEntity({
    idempotency_key: request.key,
    request_digest: request.digest,
    person_id: personId,
    revision,
    outcome,
  })
}
