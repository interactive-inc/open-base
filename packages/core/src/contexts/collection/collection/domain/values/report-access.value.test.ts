import { expect, test } from "vitest"
import { ReportAccessValue } from "@open-base/core/collection/collection/domain/values/report-access.value"

const query = new ReportAccessValue({
  dataset: "items",
  permission: "read",
  personalPermission: "read_all",
  selections: [
    { name: "member", permissions: ["read", "people"], personal: true },
    { name: "other", permissions: ["people", "terms"], personal: false },
  ],
})
const person = { employeeId: "A", active: true }
test("個人項目を使う集計で、項目ごとに最初に必要になった権限を伝え、列を落として続けない", () => {
  expect(query.scopeFor(new Set(["read", "read_all"]), person)).toEqual({
    scope: "denied",
    missing: [
      { permission: "people", requiredBy: "member" },
      { permission: "terms", requiredBy: "other" },
    ],
  })
})
test("再集計時の権限に応じて、全件、本人、実行不可を分ける", () => {
  const granted = new Set(["read", "people", "terms", "read_all"])
  expect(query.scopeFor(granted, person)).toEqual({ scope: "all" })
  granted.delete("read_all")
  expect(query.scopeFor(granted, person)).toEqual({ scope: "own", employeeId: "A" })
  expect(query.scopeFor(granted, null)).toMatchObject({
    scope: "denied",
    missing: [{ permission: "read_all", requiredBy: "items" }],
  })
  expect(query.scopeFor(granted, { ...person, active: false })).toEqual({ scope: "inactive" })
})
