import { expect, test } from "vitest"
import { PersonChangeEntity } from "@open-base/core/company/change/domain/entities/person-change.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

function plan(
  action: "create" | "update" | "delete",
  capabilities: CompanyActorValue["capabilities"],
  permissions: CompanyActorValue["permissions"],
) {
  return PersonChangeEntity.plan(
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
      reason: "Confirmed person",
      recordedAt: 1,
      resources: [
        {
          organizationId: "org",
          type: "person",
          id: "person-1",
          revision: action === "create" ? 1 : 2,
          state: action === "delete" ? "void" : "active",
          effectiveFrom: CalendarDateValue.restore("2030-01-01"),
          effectiveTo: null,
          attributes: { officialName: "Example" },
        },
      ],
    },
  )
}

test("人の登録と取消は会社の変更と人事発令の確定の両方、更新は従業員の編集だけでも通る", () => {
  for (const action of ["create", "update", "delete"] as const) {
    expect(plan(action, ["company:write"], [])).toBeInstanceOf(CompanyForbiddenError)
    expect(plan(action, ["company:write"], ["employee:write"])).toBeInstanceOf(PersonChangeEntity)
    expect(plan(action, ["company:admin"], [])).toBeInstanceOf(CompanyForbiddenError)
  }

  expect(plan("create", ["company:workforce:update"], [])).toBeInstanceOf(CompanyForbiddenError)
  expect(plan("update", ["company:workforce:update"], [])).toBeInstanceOf(PersonChangeEntity)
  expect(plan("delete", ["company:workforce:update"], [])).toBeInstanceOf(CompanyForbiddenError)
})
