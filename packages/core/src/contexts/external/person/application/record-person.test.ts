import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"
import { expect, test } from "vitest"
import { RecordPerson } from "@open-base/core/external/person/application/record-person"
import { RecordPersonNote } from "@open-base/core/external/person/application/record-person-note"
import type { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import type {
  PersonChangeValue,
  PersonNoteCommand,
} from "@open-base/core/external/person/domain/values/person-change.value"

const person: Readonly<PersonChangeValue> = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}
const note: PersonNoteCommand = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  person_id: person.id,
  body: "Prefers meetings in the morning.",
  status: "active",
  reason: "Meeting memo",
}

function people(state: {
  latest?: Readonly<PersonChangeValue>
  replay?: { snapshot: Readonly<PersonChangeValue>; revision: number }
  internal?: string[]
  raced?: boolean
  holders?: PersonChangeValue[]
}) {
  const checked: string[][] = []
  const guarded: string[][] = []
  const guard = fakeWriteEffect({})
  const saved: PersonEntity[] = []
  const context = {
    externalEmailGuard: async (emails: readonly string[]) => {
      checked.push([...emails])
      return emails.some((email) => state.internal?.includes(email)) ? null : guard
    },
    peopleRepository: repositoryFake(PersonRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      findByLinks: async () => state.holders ?? [],
      save: async (
        entity: PersonEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        if (references.includes(guard)) {
          guarded.push(checked[checked.length - 1]!)
          if (state.raced) {
            return new ConflictError("reference_unavailable")
          }
        }
        saved.push(entity)
        return { id: entity.id, revision: entity.baseRevision + 1 }
      },
    }),
  }
  return { context, checked, guarded, saved }
}

test("人物の版を足し、再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const { context, saved } = people({})
  expect(await new RecordPerson(unitContext, context).execute({ ...person, key: "key" })).toEqual({
    id: person.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  const replayed = people({ replay: { snapshot: person, revision: 1 }, latest: person })
  expect(
    await new RecordPerson(unitContext, replayed.context).execute({ ...person, key: "key" }),
  ).toEqual({
    id: person.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordPerson(unitContext, replayed.context).execute({
    ...person,
    name: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const personRevisionConflict = await new RecordPerson(
    unitContext,
    people({ latest: person }).context,
  ).execute({
    ...person,
    key: "key",
  })
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
})

test("メモの最初の版では人物の記録を確かめ、訂正では確かめ直さない", async () => {
  const asked: string[] = []
  const saved: PersonNoteEntity[] = []
  const context = (exists: boolean, latest: PersonNoteCommand | null) => ({
    peopleRepository: repositoryFake(PersonRepository, {
      exists: async () => {
        asked.push("person")
        return exists
      },
    }),
    notesRepository: repositoryFake(PersonNoteRepository, {
      load: async () => ({ replay: null, latest }),
      save: async (entity: PersonNoteEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.baseRevision + 1 }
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
  })
  expect(own.saved[0]).toMatchObject({ aliases: ["A. Example"], links: [mail] })
})

test("新しく持たせるメールアドレスが社内の人のものなら拒否し、通すときは保存と同じバッチでも確かめる", async () => {
  const staff = { kind: "email", id: "staff@example.com" }
  const crm = { kind: "crm-contact", id: "C-1" }
  const refused = people({ internal: ["staff@example.com"] })
  const personInternalEmail = await new RecordPerson(unitContext, refused.context).execute({
    ...person,
    links: [staff],
    key: "key",
  })
  expect(personInternalEmail).toBeInstanceOf(ConflictError)
  expect(personInternalEmail).toMatchObject({ code: "person_internal_email" })
  expect(refused.saved).toEqual([])
  const allowed = people({ internal: ["staff@example.com"] })
  const outside = { kind: "email", id: "you@example.com" }
  expect(
    await new RecordPerson(unitContext, allowed.context).execute({
      ...person,
      links: [outside, crm],
      key: "key",
    }),
  ).toEqual({
    id: person.id,
    revision: 1,
  })
  expect(allowed.guarded).toEqual([["you@example.com"]])
  // メールアドレスを持たせない版は確かめない。前の版が持つメールアドレスも確かめ直さない。
  const plain = people({ internal: ["staff@example.com"] })
  await new RecordPerson(unitContext, plain.context).execute({
    ...person,
    links: [crm],
    key: "key",
  })
  expect(plain.guarded).toEqual([])
  const held = people({ latest: { ...person, links: [staff] }, internal: ["staff@example.com"] })
  expect(
    await new RecordPerson(unitContext, held.context).execute({
      ...person,
      expected_revision: 1,
      status: "inactive",
      key: "key",
    }),
  ).toEqual({ id: person.id, revision: 2 })
  expect(held.guarded).toEqual([])
  // 読んだ後に社内の人のものになれば、同じバッチの確かめが拒否する。
  const raced = people({ raced: true })

  const personInternalEmail2 = await new RecordPerson(unitContext, raced.context).execute({
    ...person,
    links: [outside],
    key: "key",
  })
  expect(personInternalEmail2).toBeInstanceOf(ConflictError)
  expect(personInternalEmail2).toMatchObject({ code: "person_internal_email" })
})
