import { ConflictError } from "@open-base/core/lib/errors"
import { PersonAmbiguousError } from "@open-base/core/external/person/domain/errors"
import {
  createUnitContext,
  repositoryFake,
} from "@open-base/core/lib/database/context.test-support"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { expect, test } from "vitest"
import { RegisterPerson } from "@open-base/core/external/person/application/register-person"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import type { PersonRegistrationValue } from "@open-base/core/external/person/domain/values/person-registration.value"

type Fields = ConstructorParameters<typeof PersonChangeValue>[0]
type Registration = ConstructorParameters<typeof PersonRegistrationValue>[0]

const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
const mail = { kind: "email", id: "you@example.com" }
const crm = { kind: "crm-contact", id: "C-1" }
const person: Fields = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}

const unitContext = createUnitContext(
  () => new Date(0),
  () => newId,
)

const registrationOf = (extra: Partial<Registration> = {}): Registration => ({
  name: "Alex Example",
  kana: null,
  aliases: [],
  links: [mail],
  reason: "Imported from the CRM",
  ...extra,
})

function fake(
  state: {
    matches?: Fields[]
    receipt?: PersonRegistrationEntity
  } = {},
) {
  const saved: PersonEntity[] = []
  const receipts: PersonRegistrationEntity[] = []
  const prepared: PersonRegistrationEntity[] = []
  const context = {
    peopleRepository: repositoryFake(PersonRepository, {
      findByLinks: async () =>
        (state.matches ?? []).map(
          (match) => new PersonEntity({ version: new PersonChangeValue(match) }),
        ),
      load: async () => ({ replay: null, latest: null }),
      disclose: async () => {},
      save: async (entity: PersonEntity, _key: string, receipt?: PersonRegistrationEntity) => {
        saved.push(entity)
        if (receipt) {
          prepared.push(receipt)
        }
        return { id: entity.id, revision: entity.revision }
      },
    }),
    registrationsRepository: repositoryFake(PersonRegistrationRepository, {
      find: async () => state.receipt ?? null,
      save: async (receipt: PersonRegistrationEntity) => {
        receipts.push(receipt)
        return receipt.result
      },
    }),
  }
  return { context, saved, receipts, prepared }
}

test("外部リンクを持つ人物が無ければ、読みを含めて最初の版を作る", async () => {
  const { context, saved } = fake()
  expect(
    await new RegisterPerson(unitContext, context).execute({
      ...registrationOf({
        kana: "Arekkusu",
        links: [{ kind: "email", id: "You@Example.com" }],
      }),
      key: "key",
      internalEmails: [],
    }),
  ).toEqual({ id: newId, revision: 1, outcome: "created" })
  expect(saved[0]?.version).toMatchObject({
    id: newId,
    kana: "Arekkusu",
    aliases: [],
    links: [mail],
    status: "active",
  })
})

test("外部リンクで見つけた人物に足りない外部リンクと氏名を別名として足し、氏名と読みは変えない", async () => {
  const current = { ...person, kana: "Arekkusu", links: [mail] }
  const { context, saved } = fake({ matches: [current] })
  expect(
    await new RegisterPerson(unitContext, context).execute({
      ...registrationOf({ name: "A. Example", kana: "Other", links: [mail, crm] }),
      key: "key",
      internalEmails: [],
    }),
  ).toEqual({ id: person.id, revision: 2, outcome: "updated" })
  expect(saved[0]?.version).toMatchObject({
    name: "Alex Example",
    kana: "Arekkusu",
    aliases: ["A. Example"],
    links: [mail, crm],
  })
})

test("足すものが無ければ版を足さず、別々の人物に付いた外部リンクでは選ばない", async () => {
  const current = { ...person, aliases: [], links: [mail] }
  const unchanged = fake({ matches: [current] })
  expect(
    await new RegisterPerson(unitContext, unchanged.context).execute({
      ...registrationOf(),
      key: "key",
      internalEmails: [],
    }),
  ).toEqual({
    id: person.id,
    revision: 1,
    outcome: "unchanged",
  })
  expect(unchanged.saved).toEqual([])
  expect(unchanged.receipts).toHaveLength(1)
  const other = { ...person, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", links: [crm] }
  const ambiguous = fake({ matches: [current, other] })
  const refusal = await new RegisterPerson(unitContext, ambiguous.context).execute({
    ...registrationOf({ links: [mail, crm] }),
    key: "key",
    internalEmails: [],
  })
  expect(refusal).toBeInstanceOf(PersonAmbiguousError)
  expect(refusal).toBeInstanceOf(ConflictError)
  expect(refusal).toMatchObject({ code: "person_ambiguous", personIds: [person.id, other.id] })
  expect(ambiguous.saved).toEqual([])
})

test("同じ冪等キーの再送は受付の結果を返し、内容が違えば拒否する", async () => {
  const first = fake()
  await new RegisterPerson(unitContext, first.context).execute({
    ...registrationOf(),
    key: "key",
    internalEmails: [],
  })
  const replayed = fake({ receipt: first.prepared[0]! })
  expect(
    await new RegisterPerson(unitContext, replayed.context).execute({
      ...registrationOf(),
      key: "key",
      internalEmails: [],
    }),
  ).toEqual({
    id: newId,
    revision: 1,
    outcome: "created",
  })
  const idempotencyKeyReused = await new RegisterPerson(unitContext, replayed.context).execute({
    ...registrationOf({ kana: "Other" }),
    key: "key",
    internalEmails: [],
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})

test("社内の人のメールアドレスで作るか足す登録は、何も書かずに拒否する", async () => {
  const staff = { kind: "email", id: "staff@example.com" }
  const created = fake()
  const personInternalEmail = await new RegisterPerson(unitContext, created.context).execute({
    ...registrationOf({ links: [staff] }),
    key: "key",
    internalEmails: [staff.id],
  })
  expect(personInternalEmail).toBeInstanceOf(ConflictError)
  expect(personInternalEmail).toMatchObject({ code: "person_internal_email" })
  expect(created.saved).toEqual([])
  expect(created.prepared).toEqual([])
  const current = { ...person, links: [crm] }
  const absorbed = fake({ matches: [current] })
  const personInternalEmail2 = await new RegisterPerson(unitContext, absorbed.context).execute({
    ...registrationOf({ links: [crm, staff] }),
    key: "key",
    internalEmails: [staff.id],
  })
  expect(personInternalEmail2).toBeInstanceOf(ConflictError)
  expect(personInternalEmail2).toMatchObject({ code: "person_internal_email" })
  expect(absorbed.saved).toEqual([])
  const allowed = fake({ matches: [current] })
  expect(
    await new RegisterPerson(unitContext, allowed.context).execute({
      ...registrationOf({ links: [crm, mail] }),
      key: "key",
      internalEmails: [],
    }),
  ).toEqual({ id: person.id, revision: 2, outcome: "updated" })
  // 前の版が持つメールアドレスは確かめ直さず、足すものが無い登録も通す。
  const unchanged = fake({ matches: [{ ...person, links: [mail] }] })
  expect(
    await new RegisterPerson(unitContext, unchanged.context).execute({
      ...registrationOf(),
      key: "key",
      internalEmails: [mail.id],
    }),
  ).toMatchObject({
    outcome: "unchanged",
  })
})

test("登録した後に社内の人のメールアドレスになっても、同じ冪等キーの再送は受付の結果を返す", async () => {
  const first = fake()
  await new RegisterPerson(unitContext, first.context).execute({
    ...registrationOf(),
    key: "key",
    internalEmails: [],
  })
  const replayed = fake({ receipt: first.prepared[0]! })
  expect(
    await new RegisterPerson(unitContext, replayed.context).execute({
      ...registrationOf(),
      key: "key",
      internalEmails: [mail.id],
    }),
  ).toEqual({ id: newId, revision: 1, outcome: "created" })
})
