import { expect, test } from "vitest"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import {
  personCommandSchema,
  type PersonCommand,
  type PersonNoteCommand,
} from "@open-base/core/external/person/domain/person-command"

const person: PersonCommand = {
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
  expect(personCommandSchema.safeParse({ ...person, email: "you@example.com" }).success).toBe(false)
  const first = PersonEntity.change(null, person)
  if (typeof first === "string") throw new Error(first)
  expect(PersonEntity.change(first.snapshot, person)).toBe("person_revision_conflict")
  expect(
    PersonEntity.change(first.snapshot, { ...person, expected_revision: 1, kana: "Arekkusu" }),
  ).toBeInstanceOf(PersonEntity)
})

test("メモの人物は変えず、取り下げたメモには版を足さない", () => {
  const first = PersonNoteEntity.change(null, note)
  if (typeof first === "string") throw new Error(first)
  expect(
    PersonNoteEntity.change(first.snapshot, {
      ...note,
      expected_revision: 1,
      person_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    }),
  ).toBe("person_note_subject_fixed")
  const retracted = PersonNoteEntity.change(first.snapshot, {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (typeof retracted === "string") throw new Error(retracted)
  expect(PersonNoteEntity.change(retracted.snapshot, { ...note, expected_revision: 2 })).toBe(
    "person_note_retracted",
  )
})

test("人物の別名と外部リンクは省くと引き継ぎ、登録は氏名と読みを変えずに足りない分だけを足す", () => {
  const mail = { kind: "email", id: "you@example.com" }
  const first = PersonEntity.change(null, { ...person, aliases: ["A. Example"], links: [mail] })
  if (typeof first === "string") throw new Error(first)
  const next = PersonEntity.change(first.snapshot, { ...person, expected_revision: 1 })
  if (typeof next === "string") throw new Error(next)
  expect(next.snapshot).toMatchObject({ aliases: ["A. Example"], links: [mail] })
  expect(PersonEntity.isSameRequest(first.snapshot, { ...person, aliases: ["A. Example"] })).toBe(
    true,
  )
  const registration = {
    name: "Alex Example",
    kana: "Other",
    aliases: ["A. Example"],
    links: [mail],
    reason: "Import",
  }
  expect(PersonEntity.absorb(next.snapshot, registration)).toBeNull()
  const absorbed = PersonEntity.absorb(next.snapshot, {
    ...registration,
    name: "Alexander Example",
  })
  if (absorbed === null || typeof absorbed === "string") throw new Error("not absorbed")
  expect(absorbed.snapshot).toMatchObject({
    name: "Alex Example",
    kana: null,
    aliases: ["A. Example", "Alexander Example"],
    expected_revision: 2,
  })
})
