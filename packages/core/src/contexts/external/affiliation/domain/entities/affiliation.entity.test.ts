import { expect, test } from "vitest"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import { AffiliationNoteEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-note.entity"
import {
  affiliationOf,
  departmentId,
  nextId,
  noteOf,
  roleOf,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

test("所属は版を一つずつ足し、人物、組織、部署を変えず、取り消した所属に版を足さない", () => {
  const affiliation = affiliationOf()
  const first = AffiliationEntity.change(null, affiliation)
  if (typeof first === "string") throw new Error(first)
  expect(AffiliationEntity.change(toAffiliationRecord(first), affiliation)).toBe(
    "affiliation_revision_conflict",
  )
  const next = { ...affiliation, expected_revision: 1 }
  for (const moved of [
    { person_id: nextId() },
    { organization_id: nextId() },
    { department_id: departmentId },
  ])
    expect(AffiliationEntity.change(toAffiliationRecord(first), { ...next, ...moved })).toBe(
      "affiliation_subject_fixed",
    )
  const ended = AffiliationEntity.change(toAffiliationRecord(first), {
    ...next,
    ends_on: "2027-10-01",
    ending: { type: "left" },
  })
  expect(ended).toBeInstanceOf(AffiliationEntity)
  const voided = { ...next, status: "voided" as const }
  expect(AffiliationEntity.change(voided, { ...affiliation, expected_revision: 2 })).toBe(
    "affiliation_voided",
  )
})

test("決裁の役割は所属と役割を変えず、確かめた日を未来に置かず、取り下げた役割に版を足さない", () => {
  const role = roleOf(nextId())
  const today = "2027-04-10"
  expect(AffiliationRoleEntity.change(null, { ...role, checked_on: "2027-04-11" }, today)).toBe(
    "affiliation_role_checked_in_future",
  )
  const first = AffiliationRoleEntity.change(null, role, today)
  if (typeof first === "string") throw new Error(first)
  const next = { ...role, expected_revision: 1 }
  expect(AffiliationRoleEntity.change(role, { ...next, role: "drafter" }, today)).toBe(
    "affiliation_role_subject_fixed",
  )
  expect(AffiliationRoleEntity.change(role, { ...next, affiliation_id: nextId() }, today)).toBe(
    "affiliation_role_subject_fixed",
  )
  expect(
    AffiliationRoleEntity.change(role, { ...next, evidence: "self_reported" }, today),
  ).toBeInstanceOf(AffiliationRoleEntity)
  const retracted = { ...next, status: "retracted" as const }
  expect(AffiliationRoleEntity.change(retracted, { ...role, expected_revision: 2 }, today)).toBe(
    "affiliation_role_retracted",
  )
})

test("所属のメモは所属を変えず、取り下げたメモに版を足さない", () => {
  const note = noteOf(nextId())
  const first = AffiliationNoteEntity.change(null, note)
  if (typeof first === "string") throw new Error(first)
  expect(
    AffiliationNoteEntity.change(note, { ...note, expected_revision: 1, affiliation_id: nextId() }),
  ).toBe("affiliation_note_subject_fixed")
  const retracted = { ...note, expected_revision: 1, status: "retracted" as const }
  expect(AffiliationNoteEntity.change(retracted, { ...note, expected_revision: 2 })).toBe(
    "affiliation_note_retracted",
  )
})

function toAffiliationRecord(value: AffiliationEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    person_id: value.personId,
    organization_id: value.organizationId,
    department_id: value.departmentId,
    title: value.title,
    starts_on: value.startsOn,
    ends_on: value.endsOn,
    ending: value.ending,
    status: value.status,
    reason: value.reason,
  }
}
