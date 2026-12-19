import { test, expect } from "vitest"
import { LedgerEntryEntity } from "@/contexts/company/ledger/domain/entities/ledger-entry.entity"
import { LedgerChangeValue } from "@/contexts/company/ledger/domain/values/ledger-change.value"
import { restoreCalendarDate } from "@/contexts/company/ledger/domain/definitions/restore-calendar-date.definition"

const person = {
  organizationId: "org",
  type: "person",
  id: "person",
  revision: 3,
  state: "active",
  effectiveFrom: restoreCalendarDate("2030-01-01"),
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
  const change = LedgerChangeValue.createHistoryBatch(input)
  if (change instanceof Error) throw change
  const entry = LedgerEntryEntity.create(change)
  if (entry instanceof Error) throw entry
  expect(entry.revision).toBe(6)
  expect(entry.conflict([{ ...person, revision: 2 }])).toBeNull()
  expect(entry.conflict([{ ...person, revision: 1 }])).toEqual({
    kind: "resource_conflict",
    type: "person",
    id: "person",
    actualRevision: 1,
  })
  expect(
    LedgerChangeValue.createHistoryBatch({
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
    expect(LedgerChangeValue.create({ ...input, resources: [invalid] })).toBeInstanceOf(Error)
  }
})
