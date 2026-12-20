import { expect, test } from "vitest"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { OrganizationNoteCommand } from "@open-base/core/external/organization/domain/organization-command"
import {
  departmentOf,
  organizationId,
  organizationOf,
  otherOrganizationId,
  periodOf,
} from "@open-base/core/external/organization/domain/organization.test-support"

const departmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

test("組織の版は一つずつ足し、新しく持たせた法人番号だけを確かめ直す", () => {
  const first = OrganizationEntity.change(null, organizationOf())
  if (typeof first === "string") throw new Error(first)
  expect(first.claimedCorporateNumber(null)).toBe("9999999999990")
  const renamed = OrganizationEntity.change(
    first.snapshot,
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (typeof renamed === "string") throw new Error(renamed)
  expect(renamed.claimedCorporateNumber(first.snapshot)).toBeNull()
  expect(OrganizationEntity.change(first.snapshot, organizationOf())).toBe(
    "organization_revision_conflict",
  )
  expect(OrganizationEntity.change(null, organizationOf({ expected_revision: 1 }))).toBe(
    "organization_revision_conflict",
  )
})

test("部署の組織は最初の版から変えない", () => {
  const first = DepartmentEntity.change(
    null,
    departmentOf(departmentId, [periodOf("2027-04-01", null)]),
  )
  if (typeof first === "string") throw new Error(first)
  expect(
    DepartmentEntity.change(
      first.snapshot,
      departmentOf(departmentId, [periodOf("2027-04-01", null)], {
        expected_revision: 1,
        organization_id: otherOrganizationId,
      }),
    ),
  ).toBe("department_organization_fixed")
  expect(
    DepartmentEntity.change(
      first.snapshot,
      departmentOf(departmentId, [periodOf("2027-04-01", null)]),
    ),
  ).toBe("department_revision_conflict")
})

test("メモの対象は変えず、取り下げたメモには版を足さない", () => {
  const note: OrganizationNoteCommand = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expected_revision: 0,
    organization_id: organizationId,
    department_id: null,
    body: "Decisions go through the purchasing manager.",
    status: "active",
    reason: "Meeting memo",
  }
  const first = OrganizationNoteEntity.change(null, note)
  if (typeof first === "string") throw new Error(first)
  expect(
    OrganizationNoteEntity.change(first.snapshot, {
      ...note,
      expected_revision: 1,
      department_id: departmentId,
    }),
  ).toBe("organization_note_subject_fixed")
  const retracted = OrganizationNoteEntity.change(first.snapshot, {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (typeof retracted === "string") throw new Error(retracted)
  expect(OrganizationNoteEntity.change(retracted.snapshot, { ...note, expected_revision: 2 })).toBe(
    "organization_note_retracted",
  )
})
