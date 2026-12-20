import { expect, test } from "vitest"
import { saveOrganizationNote } from "@open-base/core/external/organization/application/save-organization-note"
import type { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { OrganizationNoteCommand } from "@open-base/core/external/organization/domain/organization-command"
import { organizationId } from "@open-base/core/external/organization/domain/organization.test-support"

const departmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const note: OrganizationNoteCommand = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  organization_id: organizationId,
  department_id: departmentId,
  body: "Decisions go through the purchasing manager.",
  status: "active",
  reason: "Meeting memo",
}

function fake(
  state: { latest?: OrganizationNoteCommand; organization?: boolean; department?: boolean } = {},
) {
  const saved: OrganizationNoteEntity[] = []
  const asked: string[] = []
  const context = {
    organizations: {
      exists: async () => {
        asked.push("organization")
        return state.organization ?? true
      },
    },
    departments: {
      exists: async () => {
        asked.push("department")
        return state.department ?? true
      },
    },
    notes: {
      load: async () => ({ replay: null, latest: state.latest ?? null }),
      save: async (entity: OrganizationNoteEntity) => {
        saved.push(entity)
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
  }
  return { context, saved, asked }
}

test("最初の版では対象の組織と部署を確かめる", async () => {
  const { context, asked } = fake()
  expect(await saveOrganizationNote(context, note, "key")).toEqual({ id: note.id, revision: 1 })
  expect(asked).toEqual(["organization", "department"])
  expect(await saveOrganizationNote(fake({ organization: false }).context, note, "key")).toBe(
    "organization_not_found",
  )
  expect(await saveOrganizationNote(fake({ department: false }).context, note, "key")).toBe(
    "department_not_found",
  )
})

test("訂正の版では対象を確かめ直さず、対象の変更を拒否する", async () => {
  const { context, asked } = fake({ latest: note })
  expect(
    await saveOrganizationNote(
      context,
      { ...note, expected_revision: 1, body: "Corrected" },
      "key",
    ),
  ).toEqual({ id: note.id, revision: 2 })
  expect(asked).toEqual([])
  expect(
    await saveOrganizationNote(
      context,
      { ...note, expected_revision: 1, department_id: null },
      "key",
    ),
  ).toBe("organization_note_subject_fixed")
})
