import { expect, test } from "vitest"
import { EmployeeChangeEntity } from "@open-base/core/company/change/domain/entities/employee-change.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

function plan(
  action: "create" | "update" | "delete",
  capabilities: CompanyActorValue["capabilities"],
  permissions: CompanyActorValue["permissions"],
) {
  return EmployeeChangeEntity.plan(
    action,
    CompanyActorValue.restore({
      accountId: "actor",
      employeeId: null,
      organizationIds: ["org"],
      capabilities,
      permissions,
    }),
    {
      commandId: "change",
      expectedRevision: 1,
      reason: "Confirmed employee",
      recordedAt: 1,
      resources: [
        {
          organizationId: "org",
          type: "employee",
          id: "employee-1",
          revision: action === "create" ? 1 : 2,
          state: action === "delete" ? "void" : "active",
          effectiveFrom: CalendarDateValue.restore("2030-01-01"),
          effectiveTo: null,
          attributes: { personId: "person-1", employeeCode: "E001" },
        },
      ],
    },
  )
}

test("従業員の登録と取消は会社の変更と人事発令の確定の両方、更新は従業員の編集だけでも通る", () => {
  for (const action of ["create", "update", "delete"] as const) {
    expect(plan(action, ["company:write"], [])).toBeInstanceOf(CompanyForbiddenError)
    expect(plan(action, ["company:write"], ["employee:write"])).toBeInstanceOf(EmployeeChangeEntity)
    expect(plan(action, ["company:admin"], [])).toBeInstanceOf(CompanyForbiddenError)
  }

  expect(plan("create", ["company:workforce:update"], [])).toBeInstanceOf(CompanyForbiddenError)
  expect(plan("update", ["company:workforce:update"], [])).toBeInstanceOf(EmployeeChangeEntity)
  expect(plan("delete", ["company:workforce:update"], [])).toBeInstanceOf(CompanyForbiddenError)
})
