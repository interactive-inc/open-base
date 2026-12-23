import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"
import { expect, test } from "vitest"
import { RecordOrganizationNote } from "@open-base/core/external/organization/application/record-organization-note"
import { OrganizationNoteChangeValue } from "@open-base/core/external/organization/domain/values/organization-note-change.value"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import { organizationId } from "@open-base/core/external/organization/test/organization.test-support"

const departmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
type Fields = ConstructorParameters<typeof OrganizationNoteChangeValue>[0]

const note: Fields = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  organization_id: organizationId,
  department_id: departmentId,
  body: "Decisions go through the purchasing manager.",
  status: "active",
  reason: "Meeting memo",
}

function fake(state: { latest?: Fields; organization?: boolean; department?: boolean } = {}) {
  const saved: OrganizationNoteEntity[] = []
  const asked: string[] = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      exists: async () => {
        asked.push("organization")
        return state.organization ?? true
      },
    }),
    departmentsRepository: repositoryFake(OrganizationDepartmentRepository, {
      exists: async () => {
        asked.push("department")
        return state.department ?? true
      },
    }),
    notesRepository: repositoryFake(OrganizationNoteRepository, {
      load: async () => ({
        replay: null,
        latest: state.latest
          ? new OrganizationNoteEntity({ version: new OrganizationNoteChangeValue(state.latest) })
          : null,
      }),
      save: async (entity: OrganizationNoteEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.revision }
      },
    }),
  }
  return { context, saved, asked }
}

test("最初の版では対象の組織と部署を確かめる", async () => {
  const { context, asked } = fake()
  expect(
    await new RecordOrganizationNote(unitContext, context).execute({ ...note, key: "key" }),
  ).toEqual({
    id: note.id,
    revision: 1,
  })
  expect(asked).toEqual(["organization", "department"])
  const organizationNotFound = await new RecordOrganizationNote(
    unitContext,
    fake({ organization: false }).context,
  ).execute({
    ...note,
    key: "key",
  })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const departmentNotFound = await new RecordOrganizationNote(
    unitContext,
    fake({ department: false }).context,
  ).execute({
    ...note,
    key: "key",
  })
  expect(departmentNotFound).toBeInstanceOf(NotFoundError)
  expect(departmentNotFound).toMatchObject({ code: "department_not_found" })
})

test("訂正の版では対象を確かめ直さず、対象の変更を拒否する", async () => {
  const { context, asked } = fake({ latest: note })
  expect(
    await new RecordOrganizationNote(unitContext, context).execute({
      ...note,
      expected_revision: 1,
      body: "Corrected",
      key: "key",
    }),
  ).toEqual({ id: note.id, revision: 2 })
  expect(asked).toEqual([])
  const organizationNoteSubjectFixed = await new RecordOrganizationNote(
    unitContext,
    context,
  ).execute({
    ...note,
    expected_revision: 1,
    department_id: null,
    key: "key",
  })
  expect(organizationNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(organizationNoteSubjectFixed).toMatchObject({ code: "organization_note_subject_fixed" })
})
