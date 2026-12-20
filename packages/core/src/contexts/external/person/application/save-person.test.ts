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
}) {
  const saved: PersonEntity[] = []
  const context = {
    people: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (entity: PersonEntity) => {
        saved.push(entity)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
  }
  return { context, saved }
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
