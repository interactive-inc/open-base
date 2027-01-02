import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonRegistrationRepository } from "@open-base/core/external/person/infrastructure/repositories/person-registration.repository"
import { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"
import { expect, test } from "vitest"
import { RecordPerson } from "@open-base/core/external/person/application/record-person"
import { RecordPersonNote } from "@open-base/core/external/person/application/record-person-note"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import { PersonNoteChangeValue } from "@open-base/core/external/person/domain/values/person-note-change.value"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"

type Fields = ConstructorParameters<typeof PersonChangeValue>[0]
type NoteFields = ConstructorParameters<typeof PersonNoteChangeValue>[0]

const entityOf = (fields: Fields) => new PersonEntity({ version: new PersonChangeValue(fields) })

const person: Fields = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}
const note: NoteFields = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  person_id: person.id,
  body: "Prefers meetings in the morning.",
  status: "active",
  reason: "Meeting memo",
}

function people(state: {
  latest?: Fields
  replay?: Fields
  holders?: Fields[]
  receipt?: PersonRegistrationEntity
}) {
  const saved: PersonEntity[] = []
  const context = {
    peopleRepository: repositoryFake(PersonRepository, {
      load: async () => ({
        replay: state.replay ? entityOf(state.replay) : null,
        latest: state.latest ? entityOf(state.latest) : null,
      }),
      findByLinks: async () => (state.holders ?? []).map(entityOf),
      save: async (entity: PersonEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.revision }
      },
    }),
    registrationsRepository: repositoryFake(PersonRegistrationRepository, {
      find: async () => state.receipt ?? null,
    }),
  }
  return { context, saved }
}

test("人物の版を足し、再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const { context, saved } = people({})
  expect(
    await new RecordPerson(unitContext, context).execute({
      ...person,
      key: "key",
      today: "2026-07-18",
      internalEmails: [],
    }),
  ).toEqual({
    id: person.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  const replayed = people({ replay: person, latest: person })
  expect(
    await new RecordPerson(unitContext, replayed.context).execute({
      ...person,
      key: "key",
      today: "2026-07-18",
      internalEmails: [],
    }),
  ).toEqual({
    id: person.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordPerson(unitContext, replayed.context).execute({
    ...person,
    name: "Other",
    key: "key",
    today: "2026-07-18",
    internalEmails: [],
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const personRevisionConflict = await new RecordPerson(
    unitContext,
    people({ latest: person }).context,
  ).execute({
    ...person,
    key: "key",
    today: "2026-07-18",
    internalEmails: [],
  })
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
})

test("版を足さなかった登録に使った冪等キーでは、版を足さない", async () => {
  const { context, saved } = people({
    latest: person,
    receipt: new PersonRegistrationEntity({
      idempotencyKey: "key",
      requestDigest: "digest",
      personId: person.id,
      revision: 1,
      outcome: "unchanged",
    }),
  })
  const idempotencyKeyReused = await new RecordPerson(unitContext, context).execute({
    ...person,
    expected_revision: 1,
    name: "Renamed",
    key: "key",
    today: "2026-07-18",
    internalEmails: [],
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("メモの最初の版では人物の記録を確かめ、訂正では確かめ直さない", async () => {
  const asked: string[] = []
  const saved: PersonNoteEntity[] = []
  const context = (exists: boolean, latest: NoteFields | null) => ({
    peopleRepository: repositoryFake(PersonRepository, {
      exists: async () => {
        asked.push("person")
        return exists
      },
    }),
    notesRepository: repositoryFake(PersonNoteRepository, {
      load: async () => ({
        replay: null,
        latest: latest
          ? new PersonNoteEntity({ version: new PersonNoteChangeValue(latest) })
          : null,
      }),
      save: async (entity: PersonNoteEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.revision }
      },
    }),
  })
  const personNotFound = await new RecordPersonNote(unitContext, context(false, null)).execute({
    ...note,
    key: "key",
  })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  expect(
    await new RecordPersonNote(unitContext, context(true, null)).execute({
      ...note,
      key: "key",
    }),
  ).toEqual({
    id: note.id,
    revision: 1,
  })
  expect(asked).toEqual(["person", "person"])
  expect(
    await new RecordPersonNote(unitContext, context(false, note)).execute({
      ...note,
      expected_revision: 1,
      body: "Corrected",
      key: "key",
    }),
  ).toEqual({ id: note.id, revision: 2 })
  expect(asked).toHaveLength(2)
})

test("別の人物の最新の版が持つ外部リンクは持てず、省いた別名と外部リンクは前の版から引き継ぐ", async () => {
  const mail = { kind: "email", id: "you@example.com" }
  const other = { ...person, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", links: [mail] }
  const taken = people({ holders: [other] })
  const personLinkTaken = await new RecordPerson(unitContext, taken.context).execute({
    ...person,
    links: [mail],
    key: "key",
    today: "2026-07-18",
    internalEmails: [],
  })
  expect(personLinkTaken).toBeInstanceOf(ConflictError)
  expect(personLinkTaken).toMatchObject({ code: "person_link_taken" })
  expect(taken.saved).toEqual([])
  const own = people({ latest: { ...person, aliases: ["A. Example"], links: [mail] } })
  await new RecordPerson(unitContext, own.context).execute({
    ...person,
    expected_revision: 1,
    kana: "Arekkusu",
    key: "key",
    today: "2026-07-18",
    internalEmails: [],
  })
  expect(own.saved[0]?.version).toMatchObject({ aliases: ["A. Example"], links: [mail] })
})

test("新しく持たせるメールアドレスが社内の人のものなら拒否し、前の版が持つものは確かめ直さない", async () => {
  const staff = { kind: "email", id: "staff@example.com" }
  const crm = { kind: "crm-contact", id: "C-1" }
  const outside = { kind: "email", id: "you@example.com" }
  const refused = people({})
  const personInternalEmail = await new RecordPerson(unitContext, refused.context).execute({
    ...person,
    links: [outside, staff],
    key: "key",
    today: "2026-07-18",
    internalEmails: [staff.id],
  })
  expect(personInternalEmail).toBeInstanceOf(ConflictError)
  expect(personInternalEmail).toMatchObject({ code: "person_internal_email" })
  expect(refused.saved).toEqual([])
  const allowed = people({})
  expect(
    await new RecordPerson(unitContext, allowed.context).execute({
      ...person,
      links: [outside, crm],
      key: "key",
      today: "2026-07-18",
      internalEmails: [],
    }),
  ).toEqual({
    id: person.id,
    revision: 1,
  })
  const held = people({ latest: { ...person, links: [staff] } })
  expect(
    await new RecordPerson(unitContext, held.context).execute({
      ...person,
      expected_revision: 1,
      links: [staff],
      status: "inactive",
      key: "key",
      today: "2026-07-18",
      internalEmails: [staff.id],
    }),
  ).toEqual({ id: person.id, revision: 2 })
})

test("保存した後に社内の人のメールアドレスになっても、同じ冪等キーの再送は保存済みの版を返す", async () => {
  const staff = { kind: "email", id: "staff@example.com" }
  const command = { ...person, aliases: [], links: [staff] }
  const replayed = people({ replay: command, latest: command })
  expect(
    await new RecordPerson(unitContext, replayed.context).execute({
      ...command,
      key: "key",
      today: "2026-07-18",
      internalEmails: [staff.id],
    }),
  ).toEqual({ id: person.id, revision: 1 })
  expect(replayed.saved).toEqual([])
})
