import { AffiliationNoteChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-note-change.value"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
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

const changeAffiliation = (
  previous: ReturnType<typeof affiliationOf> | null,
  next: ReturnType<typeof affiliationOf>,
) => {
  const command = new AffiliationChangeValue(next)

  return previous
    ? new AffiliationEntity({ version: new AffiliationChangeValue(previous) }).change(command)
    : AffiliationEntity.open(command)
}

const changeRole = (
  previous: ReturnType<typeof roleOf> | null,
  next: ReturnType<typeof roleOf>,
  today: string,
) => {
  const command = new AffiliationRoleChangeValue(next)

  return previous
    ? new AffiliationRoleEntity({ version: new AffiliationRoleChangeValue(previous) }).change(
        command,
        today,
      )
    : AffiliationRoleEntity.open(command, today)
}

const changeNote = (
  previous: ReturnType<typeof noteOf> | null,
  next: ReturnType<typeof noteOf>,
) => {
  const command = new AffiliationNoteChangeValue(next)

  return previous
    ? new AffiliationNoteEntity({ version: new AffiliationNoteChangeValue(previous) }).change(
        command,
      )
    : AffiliationNoteEntity.open(command)
}

test("所属は版を一つずつ足し、人物、組織、部署を変えず、取り消した所属に版を足さない", () => {
  const affiliation = affiliationOf()
  const first = changeAffiliation(null, affiliation)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const affiliationRevisionConflict = changeAffiliation(first.version, affiliation)
  expect(affiliationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(affiliationRevisionConflict).toMatchObject({ code: "affiliation_revision_conflict" })
  const next = { ...affiliation, expected_revision: 1 }
  for (const moved of [
    { person_id: nextId() },
    { organization_id: nextId() },
    { department_id: departmentId },
  ]) {
    const affiliationSubjectFixed = changeAffiliation(first.version, {
      ...next,
      ...moved,
    })
    expect(affiliationSubjectFixed).toBeInstanceOf(ConflictError)
    expect(affiliationSubjectFixed).toMatchObject({ code: "affiliation_subject_fixed" })
  }
  const ended = changeAffiliation(first.version, {
    ...next,
    ends_on: "2027-10-01",
    ending: { type: "left" },
  })
  expect(ended).toBeInstanceOf(AffiliationEntity)
  const voided = { ...next, status: "voided" as const }
  const affiliationVoided = changeAffiliation(voided, {
    ...affiliation,
    expected_revision: 2,
  })
  expect(affiliationVoided).toBeInstanceOf(ConflictError)
  expect(affiliationVoided).toMatchObject({ code: "affiliation_voided" })
})

test("決裁の役割は所属と役割を変えず、確かめた日を未来に置かず、取り下げた役割に版を足さない", () => {
  const role = roleOf(nextId())
  const today = "2027-04-10"
  const affiliationRoleCheckedInFuture = changeRole(
    null,
    { ...role, checked_on: "2027-04-11" },
    today,
  )
  expect(affiliationRoleCheckedInFuture).toBeInstanceOf(ConflictError)
  expect(affiliationRoleCheckedInFuture).toMatchObject({
    code: "affiliation_role_checked_in_future",
  })
  const first = changeRole(null, role, today)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const next = { ...role, expected_revision: 1 }
  const affiliationRoleSubjectFixed = changeRole(role, { ...next, role: "drafter" }, today)
  expect(affiliationRoleSubjectFixed).toBeInstanceOf(ConflictError)
  expect(affiliationRoleSubjectFixed).toMatchObject({ code: "affiliation_role_subject_fixed" })
  const affiliationRoleSubjectFixed2 = changeRole(
    role,
    { ...next, affiliation_id: nextId() },
    today,
  )
  expect(affiliationRoleSubjectFixed2).toBeInstanceOf(ConflictError)
  expect(affiliationRoleSubjectFixed2).toMatchObject({ code: "affiliation_role_subject_fixed" })
  expect(changeRole(role, { ...next, evidence: "self_reported" }, today)).toBeInstanceOf(
    AffiliationRoleEntity,
  )
  const retracted = { ...next, status: "retracted" as const }
  const affiliationRoleRetracted = changeRole(retracted, { ...role, expected_revision: 2 }, today)
  expect(affiliationRoleRetracted).toBeInstanceOf(ConflictError)
  expect(affiliationRoleRetracted).toMatchObject({ code: "affiliation_role_retracted" })
})

test("所属のメモは所属を変えず、取り下げたメモに版を足さない", () => {
  const note = noteOf(nextId())
  const first = changeNote(null, note)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const affiliationNoteSubjectFixed = changeNote(note, {
    ...note,
    expected_revision: 1,
    affiliation_id: nextId(),
  })
  expect(affiliationNoteSubjectFixed).toBeInstanceOf(ConflictError)
  expect(affiliationNoteSubjectFixed).toMatchObject({ code: "affiliation_note_subject_fixed" })
  const retracted = { ...note, expected_revision: 1, status: "retracted" as const }
  const affiliationNoteRetracted = changeNote(retracted, {
    ...note,
    expected_revision: 2,
  })
  expect(affiliationNoteRetracted).toBeInstanceOf(ConflictError)
  expect(affiliationNoteRetracted).toMatchObject({ code: "affiliation_note_retracted" })
})

test("部署の名前を省いた版は前の版の名前を引き継ぎ、null で外す", () => {
  const affiliation = affiliationOf({ department_name: "Sales Planning" })
  const first = changeAffiliation(null, affiliation)
  if (first instanceof ApplicationError) {
    throw new Error(first.code)
  }
  const { department_name: _, ...unaware } = { ...affiliation, expected_revision: 1 }
  const titled = changeAffiliation(first.version, { ...unaware, title: "Director" })
  if (titled instanceof ApplicationError) {
    throw new Error(titled.code)
  }
  expect(titled.version.department_name).toBe("Sales Planning")
  const repeated = new AffiliationChangeValue({ ...unaware, title: "Director" })
  expect(titled.isRecordOf(repeated)).toBe(true)
  expect(
    titled.isRecordOf(
      new AffiliationChangeValue({ ...unaware, title: "Director", department_name: "Other" }),
    ),
  ).toBe(false)
  // 同じ冪等キーで別の部署を指す依頼は、引き継がずに違う依頼と見分ける。
  expect(
    titled.isRecordOf(
      new AffiliationChangeValue({ ...unaware, title: "Director", department_id: departmentId }),
    ),
  ).toBe(false)
  const cleared = changeAffiliation(titled.version, {
    ...unaware,
    expected_revision: 2,
    department_name: null,
  })
  if (cleared instanceof ApplicationError) {
    throw new Error(cleared.code)
  }
  expect(cleared.version.department_name).toBeNull()
})
