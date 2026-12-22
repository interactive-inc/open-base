import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import {
  PersonChangeValue,
  type PersonNoteCommand,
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

test("人物は連絡先を持たず、版は一つずつ足す", () => {
  expect(PersonChangeValue.schema.safeParse({ ...person, email: "you@example.com" }).success).toBe(
    false,
  )
  const first = PersonEntity.change(null, person)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const personRevisionConflict = PersonEntity.change(toPersonRecord(first), person)
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
  expect(
    PersonEntity.change(toPersonRecord(first), {
      ...person,
      expected_revision: 1,
      kana: "Arekkusu",
    }),
  ).toBeInstanceOf(PersonEntity)
})

test("メモの人物は変えず、取り下げたメモには版を足さない", () => {
  const first = PersonNoteEntity.change(null, note)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const personNoteSubjectFixed = PersonNoteEntity.change(toPersonNoteRecord(first), {
    ...note,
    expected_revision: 1,
    person_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  })
  expect(personNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(personNoteSubjectFixed).toMatchObject({ code: "person_note_subject_fixed" })
  const retracted = PersonNoteEntity.change(toPersonNoteRecord(first), {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (retracted instanceof ApplicationError) {
    throw new Error(retracted.code)
  }
  const personNoteRetracted = PersonNoteEntity.change(toPersonNoteRecord(retracted), {
    ...note,
    expected_revision: 2,
  })
  expect(personNoteRetracted).toBeInstanceOf(ConflictError)
  expect(personNoteRetracted).toMatchObject({ code: "person_note_retracted" })
})

test("人物の別名と外部リンクは省くと引き継ぎ、登録は氏名と読みを変えずに足りない分だけを足す", () => {
  const mail = { kind: "email", id: "you@example.com" }
  const first = PersonEntity.change(null, { ...person, aliases: ["A. Example"], links: [mail] })
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const next = PersonEntity.change(toPersonRecord(first), { ...person, expected_revision: 1 })
  if (next instanceof ApplicationError) {
    throw new Error(next.code)
  }
  expect(toPersonRecord(next)).toMatchObject({ aliases: ["A. Example"], links: [mail] })
  expect(
    PersonEntity.isSameRequest(toPersonRecord(first), { ...person, aliases: ["A. Example"] }),
  ).toBe(true)
  const registration = {
    name: "Alex Example",
    kana: "Other",
    aliases: ["A. Example"],
    links: [mail],
    reason: "Import",
  }
  expect(PersonEntity.absorb(toPersonRecord(next), registration)).toBeNull()
  const absorbed = PersonEntity.absorb(toPersonRecord(next), {
    ...registration,
    name: "Alexander Example",
  })
  if (absorbed === null || absorbed instanceof ApplicationError) {
    throw new Error("not absorbed")
  }
  expect(toPersonRecord(absorbed)).toMatchObject({
    name: "Alex Example",
    kana: null,
    aliases: ["A. Example", "Alexander Example"],
    expected_revision: 2,
  })
})

function toPersonNoteRecord(value: PersonNoteEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    person_id: value.personId,
    body: value.body,
    status: value.status,
    reason: value.reason,
  }
}

function toPersonRecord(value: PersonEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    name: value.name,
    kana: value.kana,
    status: value.status,
    aliases: value.aliases,
    links: value.links,
    reason: value.reason,
  }
}
