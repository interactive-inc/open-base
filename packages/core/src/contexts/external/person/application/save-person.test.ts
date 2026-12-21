import { expect, test } from "vitest"
import { savePerson } from "@open-base/core/external/person/application/save-person"
import { savePersonNote } from "@open-base/core/external/person/application/save-person-note"
import type { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import type { PersonNoteEntity } from "@open-base/core/external/person/domain/entities/person-note.entity"
import type {
  PersonCommand,
  PersonNoteCommand,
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

function people(state: {
  latest?: PersonCommand
  replay?: { snapshot: PersonCommand; revision: number }
  holders?: PersonCommand[]
  internal?: string[]
}) {
  const saved: PersonEntity[] = []
  const guarded: string[][] = []
  const context = {
    people: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      findByLinks: async () => state.holders ?? [],
      save: async (entity: PersonEntity) => {
        saved.push(entity)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
    staff: {
      includesAny: async (emails: readonly string[]) =>
        emails.some((email) => state.internal?.includes(email)),
      requireNone: (emails: readonly string[]) => {
        guarded.push([...emails])
        return {} as D1PreparedStatement
      },
    },
  }
  return { context, saved, guarded }
}

test("人物の版を足し、再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const { context, saved } = people({})
  expect(await savePerson(context, person, "key")).toEqual({ id: person.id, revision: 1 })
  expect(saved).toHaveLength(1)
  const replayed = people({ replay: { snapshot: person, revision: 1 }, latest: person })
  expect(await savePerson(replayed.context, person, "key")).toEqual({ id: person.id, revision: 1 })
  expect(await savePerson(replayed.context, { ...person, name: "Other" }, "key")).toBe(
    "idempotency_key_reused",
  )
  expect(await savePerson(people({ latest: person }).context, person, "key")).toBe(
    "person_revision_conflict",
  )
})

test("メモの最初の版では人物の記録を確かめ、訂正では確かめ直さない", async () => {
  const asked: string[] = []
  const saved: PersonNoteEntity[] = []
  const context = (exists: boolean, latest: PersonNoteCommand | null) => ({
    people: {
      exists: async () => {
        asked.push("person")
        return exists
      },
    },
    notes: {
      load: async () => ({ replay: null, latest }),
      save: async (entity: PersonNoteEntity) => {
        saved.push(entity)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
  })
  expect(await savePersonNote(context(false, null), note, "key")).toBe("person_not_found")
  expect(await savePersonNote(context(true, null), note, "key")).toEqual({
    id: note.id,
    revision: 1,
  })
  expect(asked).toEqual(["person", "person"])
  expect(
    await savePersonNote(
      context(false, note),
      { ...note, expected_revision: 1, body: "Corrected" },
      "key",
    ),
  ).toEqual({ id: note.id, revision: 2 })
  expect(asked).toHaveLength(2)
})

test("別の人物の最新の版が持つ外部リンクは持てず、省いた別名と外部リンクは前の版から引き継ぐ", async () => {
  const mail = { kind: "email", id: "you@example.com" }
  const other = { ...person, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", links: [mail] }
  const taken = people({ holders: [other] })
  expect(await savePerson(taken.context, { ...person, links: [mail] }, "key")).toBe(
    "person_link_taken",
  )
  expect(taken.saved).toEqual([])
  const own = people({ latest: { ...person, aliases: ["A. Example"], links: [mail] } })
  await savePerson(own.context, { ...person, expected_revision: 1, kana: "Arekkusu" }, "key")
  expect(own.saved[0]?.snapshot).toMatchObject({ aliases: ["A. Example"], links: [mail] })
})

test("新しく持たせるメールアドレスが社内の人のものなら拒否し、通すときは保存と同じバッチでも確かめる", async () => {
  const staff = { kind: "email", id: "staff@example.com" }
  const crm = { kind: "crm-contact", id: "C-1" }
  const refused = people({ internal: ["staff@example.com"] })
  expect(await savePerson(refused.context, { ...person, links: [staff] }, "key")).toBe(
    "person_internal_email",
  )
  expect(refused.saved).toEqual([])
  const allowed = people({ internal: ["staff@example.com"] })
  const outside = { kind: "email", id: "you@example.com" }
  expect(await savePerson(allowed.context, { ...person, links: [outside, crm] }, "key")).toEqual({
    id: person.id,
    revision: 1,
  })
  expect(allowed.guarded).toEqual([["you@example.com"]])
  // メールアドレスを持たせない版は確かめない。前の版が持つメールアドレスも確かめ直さない。
  const plain = people({ internal: ["staff@example.com"] })
  await savePerson(plain.context, { ...person, links: [crm] }, "key")
  expect(plain.guarded).toEqual([])
  const held = people({ latest: { ...person, links: [staff] }, internal: ["staff@example.com"] })
  expect(
    await savePerson(held.context, { ...person, expected_revision: 1, status: "inactive" }, "key"),
  ).toEqual({ id: person.id, revision: 2 })
  expect(held.guarded).toEqual([])
  // 読んだ後に社内の人のものになれば、同じバッチの確かめが拒否する。
  const raced = people({})
  raced.context.people.save = async () => "reference_unavailable" as never
  expect(await savePerson(raced.context, { ...person, links: [outside] }, "key")).toBe(
    "person_internal_email",
  )
})
