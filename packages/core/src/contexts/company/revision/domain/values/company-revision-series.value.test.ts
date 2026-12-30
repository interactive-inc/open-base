import { expect, test } from "vitest"
import { CompanyRevisionSeriesValue } from "@open-base/core/company/revision/domain/values/company-revision-series.value"
import { CompanyResourceHistoryIndexValue } from "@open-base/core/company/revision/domain/values/company-resource-history-index.value"

const initial = {
  organizationId: "one",
  type: "employment",
  id: "record",
  revision: 1,
  effectiveFrom: "2025-01-01",
  effectiveTo: null,
  state: "active",
  correctsRevision: null,
} as const

test("入力順によらず同日では最新版を選び、後の期間が終わっても前の版に戻さない", () => {
  const second = { ...initial, revision: 2 }
  const third = { ...initial, revision: 3, effectiveFrom: "2025-02-01", effectiveTo: "2025-03-01" }
  const series = new CompanyRevisionSeriesValue({
    versions: [third, second, initial],
    unit: "effective-date",
    correctsRevision: (version) => version.correctsRevision,
  })
  expect(series.at("2024-12-31")).toBeNull()
  expect(series.at("2025-01-01")).toBe(second)
  expect(series.at("2025-02-01")).toBe(third)
  expect(series.at("2025-03-01")).toBeNull()
})

test("未来の訂正は過去の版を除き、訂正のための取消と通常の取消を区別する", () => {
  const update = { ...initial, effectiveFrom: "2025-02-01", revision: 2 }
  const correction = {
    ...initial,
    effectiveFrom: "2025-03-01",
    revision: 3,
    state: "void" as const,
    correctsRevision: 2,
  }
  const stop = { ...initial, effectiveFrom: "2025-04-01", revision: 4, state: "void" as const }
  const series = new CompanyRevisionSeriesValue({
    versions: [correction, stop, update, initial],
    unit: "effective-date",
    correctsRevision: (version) => version.correctsRevision,
  })
  expect(series.versions).toEqual([stop, initial])
  expect(series.at("2025-02-01")).toBe(initial)
  expect(series.at("2025-03-01")).toBe(initial)
  expect(series.at("2025-04-01")).toBeNull()
})

test("記録全体を一つの期間として扱うと発効日が違っても一つだけを採る", () => {
  const latest = { ...initial, effectiveFrom: "2025-02-01", revision: 2 }
  const series = new CompanyRevisionSeriesValue({
    versions: [latest, initial],
    unit: "resource",
    correctsRevision: (version) => version.correctsRevision,
  })
  expect(series.versions).toEqual([latest])
  expect(series.at("2025-01-01")).toBeNull()
})

test("原履歴を法人、種別、記録ごとに照合し、欠番と重複を断る", () => {
  const other = { ...initial, organizationId: "two" }
  const second = { ...initial, revision: 2 }
  const next = { ...initial, revision: 3, effectiveFrom: "2025-03-01" }
  const history = [next, other, initial, second]
  const index = CompanyResourceHistoryIndexValue.create(history)
  expect(index?.groups).toEqual([[other], [initial, second, next]])
  const single = CompanyResourceHistoryIndexValue.create([next, initial, second])
  expect(single?.groups).toEqual([[initial, second, next]])
  expect(single?.latestOnSameDate({ ...initial })).toBe(second)
  expect(single?.latestOnSameDate(other)).toBeUndefined()
  expect(single?.latestOnSameDate({ ...initial, type: "other" })).toBeUndefined()
  expect(single?.latestOnSameDate({ ...initial, id: "other" })).toBeUndefined()
  expect(index?.latestOnSameDate(initial)).toBe(second)
  expect(index?.latestOnSameDate(other)).toBe(other)
  expect(index?.latestOnSameDate(next)).toBe(next)
  expect(history[0]).toBe(next)
  expect(CompanyResourceHistoryIndexValue.create([initial, next])).toBeNull()
  expect(CompanyResourceHistoryIndexValue.create([initial, initial])).toBeNull()
  expect(CompanyResourceHistoryIndexValue.create([other, second])).toBeNull()
})
