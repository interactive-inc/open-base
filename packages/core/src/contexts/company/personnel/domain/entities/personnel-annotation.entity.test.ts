import { expect, test } from "vitest"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { PersonnelAnnotationEntity } from "@open-base/core/company/personnel/domain/entities/personnel-annotation.entity"

test.each([null, "", "  当時の記録\n  "])("旧注記の文字列を整形・推測せず復元する: %j", (note) => {
  const source = {
    id: "0190005c-0000-7000-8000-000000000001",
    employeeId: restoreOpaqueWorkforceId("employee", "employee:source"),
    kind: "legacy-kind",
    effectiveDate: "日付不明",
    fromDepartmentCode: " OLD ",
    toDepartmentCode: "",
    note,
    createdAt: "original timestamp",
  }
  expect(PersonnelAnnotationEntity.restore(source)).toEqual(source)
})
