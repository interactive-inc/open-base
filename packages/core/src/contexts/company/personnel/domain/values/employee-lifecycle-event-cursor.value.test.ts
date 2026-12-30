import { EmployeeLifecycleEventCursorValue } from "@open-base/core/company/personnel/domain/values/employee-lifecycle-event-cursor.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { expect, test } from "vitest"

const input = {
  employeeId: "employee-1",
  from: "2028-02-01",
  to: null,
  anchorRowId: 19,
  eventOn: "2028-02-29",
  recordedAt: 12,
  id: "action-2",
  limit: 100,
}

test("保存した文字列から読み直し、同じ社員・期間・件数の場合だけ続ける", () => {
  const text = btoa(JSON.stringify({ version: 1, ...input }))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "")
  const cursor = EmployeeLifecycleEventCursorValue.decode(text)
  if (cursor instanceof Error) {
    throw cursor
  }
  expect(cursor.encode()).toBe(text)
  expect(cursor.anchorRowId).toBe(19)
  expect(cursor.matches(input)).toBe(true)
  for (const change of [
    { employeeId: "employee-2" },
    { from: null },
    { to: "2028-03-01" },
    { limit: 1 },
  ]) {
    expect(cursor.matches({ ...input, ...change })).toBe(false)
  }
})

test("未知の版、壊れた文字列、不正な位置と件数では続きを読めない", () => {
  for (const change of [
    { version: 2 },
    { anchorRowId: -1 },
    { limit: 0 },
    { limit: 101 },
    { employeeId: "" },
    { id: "" },
    { recordedAt: 1.5 },
  ]) {
    const result = EmployeeLifecycleEventCursorValue.parse({ version: 1, ...input, ...change })
    expect(result).toBeInstanceOf(CompanyValidationError)
  }
  for (const text of ["!", "", btoa("null"), btoa("{")]) {
    expect(EmployeeLifecycleEventCursorValue.decode(text)).toBeInstanceOf(CompanyValidationError)
  }
})
