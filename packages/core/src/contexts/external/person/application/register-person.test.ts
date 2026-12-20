import { expect, test } from "vitest"
import { registerPerson } from "@open-base/core/external/person/application/register-person"
import type { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import type {
  PersonCommand,
  PersonRegistration,
} from "@open-base/core/external/person/domain/person-command"

const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
const mail = { kind: "email", id: "you@example.com" }
const crm = { kind: "crm-contact", id: "C-1" }
const person: PersonCommand = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}

const registrationOf = (extra: Partial<PersonRegistration> = {}): PersonRegistration => ({
  name: "Alex Example",
  kana: null,
  aliases: [],
  links: [mail],
  reason: "Imported from the CRM",
  ...extra,
})

function fake(state: { matches?: PersonCommand[]; receipt?: PersonRegistrationEntity } = {}) {
  const saved: PersonEntity[] = []
  const receipts: PersonRegistrationEntity[] = []
  const prepared: PersonRegistrationEntity[] = []
  const context = {
    people: {
      findByLinks: async () => state.matches ?? [],
      load: async () => ({ replay: null, latest: null }),
      requireLatestRevision: () => ({}) as D1PreparedStatement,
      disclose: async () => {},
      save: async (entity: PersonEntity) => {
        saved.push(entity)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
    registrations: {
      find: async () => state.receipt ?? null,
      prepareSave: (receipt: PersonRegistrationEntity) => {
        prepared.push(receipt)
        return {} as D1PreparedStatement
      },
      save: async (receipt: PersonRegistrationEntity) => {
        receipts.push(receipt)
        return receipt.result
      },
    },
    newId: () => newId,
  }
  return { context, saved, receipts, prepared }
}

test("外部リンクを持つ人物が無ければ、読みを含めて最初の版を作る", async () => {
  const { context, saved } = fake()
  expect(
    await registerPerson(
      context,
      // メールの外部リンクは小文字にそろえてから照合し、保存する。
      registrationOf({ kana: "Arekkusu", links: [{ kind: "email", id: "You@Example.com" }] }),
      "key",
    ),
  ).toEqual({ id: newId, revision: 1, outcome: "created" })
  expect(saved[0]?.snapshot).toMatchObject({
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
    await registerPerson(
      context,
      registrationOf({ name: "A. Example", kana: "Other", links: [mail, crm] }),
      "key",
    ),
  ).toEqual({ id: person.id, revision: 2, outcome: "updated" })
  expect(saved[0]?.snapshot).toMatchObject({
    name: "Alex Example",
    kana: "Arekkusu",
    aliases: ["A. Example"],
    links: [mail, crm],
  })
})

test("足すものが無ければ版を足さず、別々の人物に付いた外部リンクでは選ばない", async () => {
  const current = { ...person, aliases: [], links: [mail] }
  const unchanged = fake({ matches: [current] })
  expect(await registerPerson(unchanged.context, registrationOf(), "key")).toEqual({
    id: person.id,
    revision: 1,
    outcome: "unchanged",
  })
  expect(unchanged.saved).toEqual([])
  expect(unchanged.receipts).toHaveLength(1)
  const other = { ...person, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", links: [crm] }
  const ambiguous = fake({ matches: [current, other] })
  expect(
    await registerPerson(ambiguous.context, registrationOf({ links: [mail, crm] }), "key"),
  ).toEqual({ failure: "person_ambiguous", person_ids: [person.id, other.id] })
  expect(ambiguous.saved).toEqual([])
})

test("同じ冪等キーの再送は受付の結果を返し、内容が違えば拒否する", async () => {
  const first = fake()
  await registerPerson(first.context, registrationOf(), "key")
  const replayed = fake({ receipt: first.prepared[0]! })
  expect(await registerPerson(replayed.context, registrationOf(), "key")).toEqual({
    id: newId,
    revision: 1,
    outcome: "created",
  })
  expect(await registerPerson(replayed.context, registrationOf({ kana: "Other" }), "key")).toBe(
    "idempotency_key_reused",
  )
})
