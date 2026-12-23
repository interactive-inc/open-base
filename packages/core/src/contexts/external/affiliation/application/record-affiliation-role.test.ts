import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"
import { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"
import { expect, test } from "vitest"
import { RecordAffiliationRole } from "@open-base/core/external/affiliation/application/record-affiliation-role"
import { RecordAffiliationNote } from "@open-base/core/external/affiliation/application/record-affiliation-note"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import { AffiliationNoteChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-note-change.value"
import { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import {
  affiliationOf,
  noteOf,
  roleOf,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

const affiliation = affiliationOf()
const today = "2027-04-10"

function fake(
  state: {
    status?: "active" | "voided" | null
    latest?: ReturnType<typeof roleOf>
    taken?: boolean
    note?: ReturnType<typeof noteOf>
  } = {},
) {
  const saved: Array<AffiliationRoleEntity | AffiliationNoteEntity> = []
  const affiliations = {
    readStatus: async () => (state.status === undefined ? ("active" as const) : state.status),
  }
  const roles = {
    load: async () => ({
      replay: null,
      latest: state.latest
        ? new AffiliationRoleEntity({ version: new AffiliationRoleChangeValue(state.latest) })
        : null,
    }),
    isRoleTaken: async () => state.taken ?? false,
    save: async (role: AffiliationRoleEntity) => {
      saved.push(role)
      return { id: role.id, revision: role.revision }
    },
  }
  const notes = {
    load: async () => ({
      replay: null,
      latest: state.note
        ? new AffiliationNoteEntity({ version: new AffiliationNoteChangeValue(state.note) })
        : null,
    }),
    save: async (note: AffiliationNoteEntity) => {
      saved.push(note)
      return { id: note.id, revision: note.revision }
    },
  }
  return {
    affiliationsRepository: repositoryFake(AffiliationRepository, affiliations),
    rolesRepository: repositoryFake(AffiliationRoleRepository, roles),
    notesRepository: repositoryFake(AffiliationNoteRepository, notes),
    saved,
  }
}

test("役割は記録された取り消していない所属に、同じ役割を重ねずに足す", async () => {
  const role = roleOf(affiliation.id)
  expect(
    await new RecordAffiliationRole(unitContext, fake()).execute({
      ...role,
      key: "key",
      today,
    }),
  ).toEqual({
    id: role.id,
    revision: 1,
  })
  const affiliationNotFound = await new RecordAffiliationRole(
    unitContext,
    fake({ status: null }),
  ).execute({
    ...role,
    key: "key",
    today,
  })
  expect(affiliationNotFound).toBeInstanceOf(NotFoundError)
  expect(affiliationNotFound).toMatchObject({ code: "affiliation_not_found" })
  const affiliationVoided = await new RecordAffiliationRole(
    unitContext,
    fake({ status: "voided" }),
  ).execute({
    ...role,
    key: "key",
    today,
  })
  expect(affiliationVoided).toBeInstanceOf(ConflictError)
  expect(affiliationVoided).toMatchObject({ code: "affiliation_voided" })
  const taken = fake({ taken: true })
  const affiliationRoleTaken = await new RecordAffiliationRole(unitContext, taken).execute({
    ...role,
    key: "key",
    today,
  })
  expect(affiliationRoleTaken).toBeInstanceOf(ConflictError)
  expect(affiliationRoleTaken).toMatchObject({ code: "affiliation_role_taken" })
  expect(taken.saved).toEqual([])
})

test("役割を取り下げる版は、同じ役割の重なりを確かめない", async () => {
  const role = roleOf(affiliation.id)
  const retracting = fake({ latest: role, taken: true })
  expect(
    await new RecordAffiliationRole(unitContext, retracting).execute({
      ...role,
      expected_revision: 1,
      status: "retracted",
      key: "key",
      today,
    }),
  ).toEqual({ id: role.id, revision: 2 })
})

test("メモは記録された所属にだけ足し、後の版は所属を読み直さない", async () => {
  const note = noteOf(affiliation.id)
  expect(
    await new RecordAffiliationNote(unitContext, fake()).execute({ ...note, key: "key" }),
  ).toEqual({
    id: note.id,
    revision: 1,
  })
  const affiliationNotFound = await new RecordAffiliationNote(
    unitContext,
    fake({ status: null }),
  ).execute({
    ...note,
    key: "key",
  })
  expect(affiliationNotFound).toBeInstanceOf(NotFoundError)
  expect(affiliationNotFound).toMatchObject({ code: "affiliation_not_found" })
  expect(
    await new RecordAffiliationNote(unitContext, fake({ status: null, note })).execute({
      ...note,
      expected_revision: 1,
      body: "Updated.",
      key: "key",
    }),
  ).toEqual({ id: note.id, revision: 2 })
})
