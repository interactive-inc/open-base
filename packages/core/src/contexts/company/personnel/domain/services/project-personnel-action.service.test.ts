import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { EmployeeHistoryEntity } from "@open-base/core/company/personnel/domain/entities/employee-history.entity"
import { ProjectPersonnelActionService } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"
import { PersonnelReferencesValue } from "@open-base/core/company/personnel/domain/values/personnel-references.value"
import { expect, test } from "vitest"

const employeeId = WorkforceIdValue.restore("employee", "employee:initial")

function project(initialStatus: "active" | "retired", employmentType: "PART_TIME" | null) {
  const input = PersonnelActionInputValue.create({
    kind: "initial_state",
    employeeCode: "INITIAL",
    eventOn: "2026-01-01",
    initialStatus,
    employmentType,
    departmentCode: null,
    positionTitle: null,
    managerEmployeeCode: null,
  })

  if (input instanceof Error) {
    throw input
  }

  return new ProjectPersonnelActionService().project({
    actionId: "0190005b-0000-7000-8000-000000000001",
    input,
    correctedActionIds: [],
    history: new EmployeeHistoryEntity({ employeeId, records: [] }),
    references: new PersonnelReferencesValue({
      units: [],
      employees: [{ id: employeeId, code: "INITIAL" }],
      definitions: [],
    }),
  })
}

test("有効な初期雇用には区分を要求し、その区分で雇用を始める", () => {
  expect(project("active", null)).toMatchObject({ code: "personnel_action_invalid_transition" })

  const projected = project("active", "PART_TIME")

  if (projected instanceof CompanyOperationError) {
    throw projected
  }

  expect(projected.after.changes).toMatchObject([
    {
      type: "employment",
      revision: 1,
      state: "active",
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      attributes: { employeeId, employmentType: "PART_TIME", status: "ACTIVE" },
    },
  ])
})

test("既に退職した初期状態では区分を捏造せず、雇用を作らない", () => {
  const projected = project("retired", null)

  if (projected instanceof CompanyOperationError) {
    throw projected
  }

  expect(projected.after.changes).toEqual([])
  expect(projected.summary).toMatchObject({ kind: "initial_state", status: "retired" })
})
