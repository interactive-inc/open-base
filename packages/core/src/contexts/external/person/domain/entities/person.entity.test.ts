import { PersonRegistrationValue } from "@open-base/core/external/person/domain/values/person-registration.value"
import { PersonNoteChangeValue } from "@open-base/core/external/person/domain/values/person-note-change.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"

const person: ConstructorParameters<typeof PersonChangeValue>[0] = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
}
const note = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  person_id: person.id,
  body: "Prefers meetings in the morning.",
  status: "active" as const,
  reason: "Meeting memo",
}

const changePerson = (
  previous: ConstructorParameters<typeof PersonChangeValue>[0] | null,
  next: ConstructorParameters<typeof PersonChangeValue>[0],
) => {
  const command = new PersonChangeValue(next)

  return previous
    ? new PersonEntity({ version: new PersonChangeValue(previous) }).change(command)
    : PersonEntity.open(command)
}

const changePersonNote = (
  previous: ConstructorParameters<typeof PersonNoteChangeValue>[0] | null,
  next: ConstructorParameters<typeof PersonNoteChangeValue>[0],
) => {
  const command = new PersonNoteChangeValue(next)

  return previous
    ? new PersonNoteEntity({ version: new PersonNoteChangeValue(previous) }).change(command)
    : PersonNoteEntity.open(command)
}

test("人物は連絡先を持たず、版は一つずつ足す", () => {
  expect(() =>
    Reflect.construct(PersonChangeValue, [{ ...person, email: "you@example.com" }]),
  ).toThrow()
  const first = changePerson(null, person)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const personRevisionConflict = changePerson(first.version, person)
  expect(personRevisionConflict).toBeInstanceOf(ConflictError)
  expect(personRevisionConflict).toMatchObject({ code: "person_revision_conflict" })
  expect(
    changePerson(first.version, {
      ...person,
      expected_revision: 1,
      kana: "Arekkusu",
    }),
  ).toBeInstanceOf(PersonEntity)
})

test("メモの人物は変えず、取り下げたメモには版を足さない", () => {
  const first = changePersonNote(null, note)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const personNoteSubjectFixed = changePersonNote(first.version, {
    ...note,
    expected_revision: 1,
    person_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  })
  expect(personNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(personNoteSubjectFixed).toMatchObject({ code: "person_note_subject_fixed" })
  const retracted = changePersonNote(first.version, {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (retracted instanceof ApplicationError) {
    throw new Error(retracted.code)
  }
  const personNoteRetracted = changePersonNote(retracted.version, {
    ...note,
    expected_revision: 2,
  })
  expect(personNoteRetracted).toBeInstanceOf(ConflictError)
  expect(personNoteRetracted).toMatchObject({ code: "person_note_retracted" })
})

test("人物の別名と外部リンクは省くと引き継ぎ、登録は氏名と読みを変えずに足りない分だけを足す", () => {
  const mail = { kind: "email", id: "you@example.com" }
  const first = changePerson(null, { ...person, aliases: ["A. Example"], links: [mail] })
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const next = changePerson(first.version, { ...person, expected_revision: 1 })
  if (next instanceof ApplicationError) {
    throw new Error(next.code)
  }
  expect(next.version).toMatchObject({ aliases: ["A. Example"], links: [mail] })
  expect(first.isRecordOf(new PersonChangeValue({ ...person, aliases: ["A. Example"] }))).toBe(true)
  const registration = {
    name: "Alex Example",
    kana: "Other",
    aliases: ["A. Example"],
    links: [mail],
    reason: "Import",
  }
  expect(next.absorb(new PersonRegistrationValue(registration))).toBeNull()
  const absorbed = next.absorb(
    new PersonRegistrationValue({ ...registration, name: "Alexander Example" }),
  )
  if (absorbed === null || absorbed instanceof ApplicationError) {
    throw new Error("not absorbed")
  }
  expect(absorbed.version).toMatchObject({
    name: "Alex Example",
    kana: null,
    aliases: ["A. Example", "Alexander Example"],
    expected_revision: 2,
  })
})
