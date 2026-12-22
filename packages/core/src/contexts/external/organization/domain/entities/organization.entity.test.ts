import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { OrganizationNoteCommand } from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  departmentOf,
  organizationId,
  organizationOf,
  otherOrganizationId,
  periodOf,
} from "@open-base/core/external/organization/test/organization.test-support"

const departmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

test("組織の版は一つずつ足し、新しく持たせた法人番号だけを確かめ直す", () => {
  const first = OrganizationEntity.change(null, organizationOf())
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  expect(first.claimedCorporateNumber(null)).toBe("9999999999990")
  const renamed = OrganizationEntity.change(
    toOrganizationRecord(first),
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (renamed instanceof ApplicationError) {
    throw new Error(renamed.code)
  }
  expect(renamed.claimedCorporateNumber(toOrganizationRecord(first))).toBeNull()
  const organizationRevisionConflict = OrganizationEntity.change(
    toOrganizationRecord(first),
    organizationOf(),
  )
  expect(organizationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict).toMatchObject({ code: "organization_revision_conflict" })
  const organizationRevisionConflict2 = OrganizationEntity.change(
    null,
    organizationOf({ expected_revision: 1 }),
  )
  expect(organizationRevisionConflict2).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict2).toMatchObject({ code: "organization_revision_conflict" })
})

test("部署の組織は最初の版から変えない", () => {
  const first = DepartmentEntity.change(
    null,
    departmentOf(departmentId, [periodOf("2027-04-01", null)]),
  )
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const departmentOrganizationFixed = DepartmentEntity.change(
    toDepartmentRecord(first),
    departmentOf(departmentId, [periodOf("2027-04-01", null)], {
      expected_revision: 1,
      organization_id: otherOrganizationId,
    }),
  )
  expect(departmentOrganizationFixed).toBeInstanceOf(ConflictError)
  expect(departmentOrganizationFixed).toMatchObject({ code: "department_organization_fixed" })
  const departmentRevisionConflict = DepartmentEntity.change(
    toDepartmentRecord(first),
    departmentOf(departmentId, [periodOf("2027-04-01", null)]),
  )
  expect(departmentRevisionConflict).toBeInstanceOf(ConflictError)
  expect(departmentRevisionConflict).toMatchObject({ code: "department_revision_conflict" })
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
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const organizationNoteSubjectFixed = OrganizationNoteEntity.change(
    toOrganizationNoteRecord(first),
    {
      ...note,
      expected_revision: 1,
      department_id: departmentId,
    },
  )
  expect(organizationNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(organizationNoteSubjectFixed).toMatchObject({ code: "organization_note_subject_fixed" })
  const retracted = OrganizationNoteEntity.change(toOrganizationNoteRecord(first), {
    ...note,
    expected_revision: 1,
    status: "retracted",
  })
  if (retracted instanceof ApplicationError) {
    throw new Error(retracted.code)
  }
  const organizationNoteRetracted = OrganizationNoteEntity.change(
    toOrganizationNoteRecord(retracted),
    {
      ...note,
      expected_revision: 2,
    },
  )
  expect(organizationNoteRetracted).toBeInstanceOf(ConflictError)
  expect(organizationNoteRetracted).toMatchObject({ code: "organization_note_retracted" })
})

test("外部リンクを省いた版は前の版の外部リンクを引き継ぎ、空の並びで外し、新しい外部リンクだけを確かめ直す", () => {
  const crm = { kind: "crm-account", id: "A-1" }
  const page = { kind: "doc-page", id: "p-1" }
  const first = OrganizationEntity.change(null, organizationOf({ links: [crm] }))
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  expect(first.claimedLinks(null)).toEqual([crm])
  const renamed = OrganizationEntity.change(
    toOrganizationRecord(first),
    organizationOf({ expected_revision: 1, name: "Renamed" }),
  )
  if (renamed instanceof ApplicationError) {
    throw new Error(renamed.code)
  }
  expect(renamed.links).toEqual([crm])
  const linked = OrganizationEntity.change(
    toOrganizationRecord(renamed),
    organizationOf({ expected_revision: 2, links: [crm, page] }),
  )
  if (linked instanceof ApplicationError) {
    throw new Error(linked.code)
  }
  expect(linked.claimedLinks(toOrganizationRecord(renamed))).toEqual([page])
  const cleared = OrganizationEntity.change(
    toOrganizationRecord(linked),
    organizationOf({ expected_revision: 3, links: [] }),
  )
  if (cleared instanceof ApplicationError) {
    throw new Error(cleared.code)
  }
  expect(cleared.links).toEqual([])
  expect(OrganizationEntity.isSameRequest(toOrganizationRecord(first), organizationOf())).toBe(true)
  expect(
    OrganizationEntity.isSameRequest(toOrganizationRecord(first), organizationOf({ links: [] })),
  ).toBe(false)
})

test("登録は名称を別名から除いて作り、名称の一致では足さず、足すものが無ければ版を足さない", () => {
  const crm = { kind: "crm-account", id: "A-1" }
  const registration = {
    name: "Example",
    aliases: ["Example", "Ex"],
    links: [crm],
    reason: "Import",
  }
  expect(
    toOrganizationRecord(OrganizationEntity.register(organizationId, registration)),
  ).toMatchObject({
    name: "Example",
    aliases: ["Ex"],
    links: [crm],
  })
  const current = organizationOf({ name: "Example", aliases: ["Ex"], links: [crm] })
  expect(OrganizationEntity.absorb(current, registration)).toBeNull()
  const absorbed = OrganizationEntity.absorb(organizationOf(), registration)
  if (absorbed === null || absorbed instanceof ApplicationError) {
    throw new Error("not absorbed")
  }
  expect(toOrganizationRecord(absorbed)).toMatchObject({
    name: "Example Holdings",
    aliases: ["Example", "Ex"],
    links: [crm],
    expected_revision: 1,
  })
})

function toOrganizationNoteRecord(value: OrganizationNoteEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    organization_id: value.organizationId,
    department_id: value.departmentId,
    body: value.body,
    status: value.status,
    reason: value.reason,
  }
}

function toDepartmentRecord(value: DepartmentEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    organization_id: value.organizationId,
    periods: value.periods,
    ending: value.ending,
    reason: value.reason,
  }
}

function toOrganizationRecord(value: OrganizationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    name: value.name,
    aliases: value.aliases,
    corporate_number: value.corporateNumber,
    status: value.status,
    links: value.links,
    reason: value.reason,
  }
}
