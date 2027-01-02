import { expect, test } from "vitest"
import { ReportDefinitionValue } from "@open-base/core/collection/collection/domain/values/report-definition.value"

const version = {
  ownerEmployeeId: "Employee",
  changedByAccountId: "writer",
  revision: 2,
  status: "active",
} as const

test("共有を編集できる人でも、他の人の定義は見えず変更もできない", () => {
  const own = new ReportDefinitionValue(version)
  expect(own.canEdit("Employee", false)).toBe(true)
  expect(own.isVisibleTo("employee")).toBe(false)
  expect(own.canEdit("employee", true)).toBe(false)
  const shared = new ReportDefinitionValue({ ...version, ownerEmployeeId: null })
  expect(shared.isVisibleTo(null)).toBe(true)
  expect(shared.canEdit("Employee", false)).toBe(false)
  expect(shared.canEdit("employee", true)).toBe(true)
  expect(() => new ReportDefinitionValue({ ...version, revision: 0 })).toThrow()
})

test("訂正直後の再送と版の競合、非表示の再送を分ける", () => {
  const own = new ReportDefinitionValue(version)
  const change = {
    action: "revise",
    accountId: "writer",
    sameContent: true,
    expectedRevision: 1,
  } as const
  expect(own.change(change)).toBe("replay")
  expect(own.change({ ...change, accountId: "other" })).toBe("conflict")
  expect(own.change({ ...change, sameContent: false })).toBe("conflict")
  expect(own.change({ ...change, expectedRevision: 2 })).toBe("apply")
  const hidden = new ReportDefinitionValue({ ...version, status: "archived" })
  expect(hidden.change(change)).toBe("archived")
  expect(hidden.change({ action: "archive", expectedRevision: 1 })).toBe("conflict")
  expect(hidden.change({ action: "archive", expectedRevision: 2 })).toBe("replay")
})
