import { test, expect } from "vitest"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

const person = {
  organizationId: "org",
  type: "person",
  id: "person",
  revision: 3,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2030-01-01"),
  effectiveTo: null,
  attributes: { officialName: "Example" },
} as const
const input = {
  commandId: "correction",
  expectedRevision: 5,
  actorAccountId: "actor",
  reason: "Correction",
  recordedAt: 1,
  resources: [person, { ...person, revision: 4 }],
}
test("一つの会社版でまとめて訂正し、資源版の欠落を検出する", () => {
  const change = CompanyChangeValue.createHistoryBatch(input)
  if (change instanceof Error) {
    throw change
  }
  const entry = CompanyRevisionEntity.create(change)
  if (entry instanceof Error) {
    throw entry
  }
  expect(entry.revision).toBe(6)
  expect(entry.conflict([{ ...person, revision: 2 }])).toBeNull()
  expect(entry.conflict([{ ...person, revision: 1 }])).toEqual({
    kind: "resource_conflict",
    type: "person",
    id: "person",
    actualRevision: 1,
  })
  expect(
    CompanyChangeValue.createHistoryBatch({
      ...input,
      resources: [person, { ...person, revision: 5 }],
    }),
  ).toBeInstanceOf(Error)
})
test("定義外の状態や種類を保存対象にしない", () => {
  for (const invalid of [
    { ...person, state: "unknown" },
    { ...person, type: "unknown" },
  ]) {
    // @ts-expect-error 型を伴わない入力も拒否する。
    expect(CompanyChangeValue.create({ ...input, resources: [invalid] })).toBeInstanceOf(Error)
  }
})
