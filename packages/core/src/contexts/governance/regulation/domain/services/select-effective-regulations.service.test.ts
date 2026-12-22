import { expect, test } from "vitest"
import { SelectEffectiveRegulationsService } from "@open-base/core/governance/regulation/domain/services/select-effective-regulations.service"
import {
  draftOf,
  establishedOf,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const selectEffectiveRegulationsService = new SelectEffectiveRegulationsService()

const draft = draftOf()
const { established: first } = establishedOf(draft)
const { established: second } = establishedOf(
  {
    ...draft,
    expected_revision: 2,
    effective_from: "2028-04-01",
    effective_until: "2029-03-31",
    amendment_summary: "Renew",
    reason: "Renew",
  },
  first,
)

test("その日に有効な確定の版を規程ごとに一つ選び、使った版と通し番号と上限の値を渡す", () => {
  const result = selectEffectiveRegulationsService.selectEffectiveRegulations(
    [
      { revision: 2, snapshot: first, notified_on: "2027-03-25" },
      { revision: 4, snapshot: second, notified_on: "2028-03-20" },
    ],
    "2027-05-01",
  )
  expect(result.withheld).toEqual([])
  expect(result.effective).toEqual([
    expect.objectContaining({
      regulation_id: draft.id,
      revision: 2,
      version: 1,
      application_number: 7,
      notified_on: "2027-03-25",
      limits: draft.limits,
    }),
  ])
  const later = selectEffectiveRegulationsService.selectEffectiveRegulations(
    [
      { revision: 2, snapshot: first, notified_on: "2027-03-25" },
      { revision: 4, snapshot: second, notified_on: "2028-03-20" },
    ],
    "2028-04-01",
  )
  expect(later.effective.map((item) => item.version)).toEqual([2])
})

test("終了日を過ぎた版と施行前の版は渡さない", () => {
  const rows = [{ revision: 2, snapshot: first, notified_on: "2027-03-25" }]
  expect(
    selectEffectiveRegulationsService.selectEffectiveRegulations(rows, "2027-03-31").effective,
  ).toEqual([])
  expect(
    selectEffectiveRegulationsService.selectEffectiveRegulations(rows, "2028-04-01").effective,
  ).toEqual([])
  expect(
    selectEffectiveRegulationsService.selectEffectiveRegulations(rows, "2028-03-31").effective,
  ).toHaveLength(1)
})

test("選んだ版に周知の記録が無ければ、前の版に戻さず施行済みとして渡さない", () => {
  const { established: rules } = establishedOf(
    draftOf({ kind: "work_rules", effective_until: null, limits: [], renewal: null }),
  )
  const { established: amended } = establishedOf(
    {
      ...draftOf({ kind: "work_rules", effective_until: null, limits: [], renewal: null }),
      id: rules.id,
      expected_revision: 2,
      effective_from: "2028-01-01",
      amendment_summary: "Change working hours",
    },
    rules,
  )
  const result = selectEffectiveRegulationsService.selectEffectiveRegulations(
    [
      { revision: 2, snapshot: rules, notified_on: "2027-03-25" },
      { revision: 4, snapshot: amended, notified_on: null },
    ],
    "2028-02-01",
  )
  expect(result.effective).toEqual([])
  expect(result.withheld).toEqual([
    { regulation_id: rules.id, revision: 4, version: 2, kind: "work_rules", title: rules.title },
  ])
  expect(
    selectEffectiveRegulationsService.selectEffectiveRegulations(
      [{ revision: 2, snapshot: rules, notified_on: "2028-03-01" }],
      "2028-02-01",
    ).withheld,
  ).toHaveLength(1)
})
