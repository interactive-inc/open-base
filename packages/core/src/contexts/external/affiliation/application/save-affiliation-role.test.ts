import { expect, test } from "vitest"
import { saveAffiliationRole } from "@open-base/core/external/affiliation/application/save-affiliation-role"
import { saveAffiliationNote } from "@open-base/core/external/affiliation/application/save-affiliation-note"
import type {
  AffiliationNoteCommand,
  AffiliationRoleCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import type { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import type { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import {
  affiliationOf,
  noteOf,
  roleOf,
} from "@open-base/core/external/affiliation/domain/affiliation.test-support"

const affiliation = affiliationOf()
const today = "2027-04-10"

function fake(
  state: {
    status?: "active" | "voided" | null
    latest?: AffiliationRoleCommand
    taken?: boolean
    note?: AffiliationNoteCommand
  } = {},
) {
  const saved: Array<AffiliationRoleEntity | AffiliationNoteEntity> = []
  const affiliations = {
    readStatus: async () => (state.status === undefined ? ("active" as const) : state.status),
  }
  const roles = {
    load: async () => ({ replay: null, latest: state.latest ?? null }),
    isRoleTaken: async () => state.taken ?? false,
    save: async (role: AffiliationRoleEntity) => {
      saved.push(role)
      return { id: role.snapshot.id, revision: role.snapshot.expected_revision + 1 }
    },
  }
  const notes = {
    load: async () => ({ replay: null, latest: state.note ?? null }),
    save: async (note: AffiliationNoteEntity) => {
      saved.push(note)
      return { id: note.snapshot.id, revision: note.snapshot.expected_revision + 1 }
    },
  }
  return { affiliations, roles, notes, saved }
}

test("役割は記録された取り消していない所属に、同じ役割を重ねずに足す", async () => {
  const role = roleOf(affiliation.id)
  expect(await saveAffiliationRole(fake(), role, "key", today)).toEqual({
    id: role.id,
    revision: 1,
  })
  expect(await saveAffiliationRole(fake({ status: null }), role, "key", today)).toBe(
    "affiliation_not_found",
  )
  expect(await saveAffiliationRole(fake({ status: "voided" }), role, "key", today)).toBe(
    "affiliation_voided",
  )
  const taken = fake({ taken: true })
  expect(await saveAffiliationRole(taken, role, "key", today)).toBe("affiliation_role_taken")
  expect(taken.saved).toEqual([])
})

test("役割を取り下げる版は、同じ役割の重なりを確かめない", async () => {
  const role = roleOf(affiliation.id)
  const retracting = fake({ latest: role, taken: true })
  expect(
    await saveAffiliationRole(
      retracting,
      { ...role, expected_revision: 1, status: "retracted" },
      "key",
      today,
    ),
  ).toEqual({ id: role.id, revision: 2 })
})

test("メモは記録された所属にだけ足し、後の版は所属を読み直さない", async () => {
  const note = noteOf(affiliation.id)
  expect(await saveAffiliationNote(fake(), note, "key")).toEqual({ id: note.id, revision: 1 })
  expect(await saveAffiliationNote(fake({ status: null }), note, "key")).toBe(
    "affiliation_not_found",
  )
  expect(
    await saveAffiliationNote(
      fake({ status: null, note }),
      { ...note, expected_revision: 1, body: "Updated." },
      "key",
    ),
  ).toEqual({ id: note.id, revision: 2 })
})
