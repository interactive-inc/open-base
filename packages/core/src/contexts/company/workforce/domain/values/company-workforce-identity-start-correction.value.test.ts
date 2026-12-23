import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyWorkforceIdentityStartCorrectionValue } from "@open-base/core/company/workforce/domain/values/company-workforce-identity-start-correction.value"
import { describe, expect, test } from "vitest"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const initial: CompanyResourceDraft = {
  organizationId: CompanyOrganizationIdValue.DEFAULT,
  type: "employee",
  id: "employee:one",
  revision: 1,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2020-07-01"),
  effectiveTo: null,
  attributes: { personId: "person:one", employeeCode: "E001" },
}

describe("Person / Employee の開始期間の訂正", () => {
  test("元の資源を消さず、早い開始日と現在の資源を同じ変更で保つ", () => {
    const result = CompanyWorkforceIdentityStartCorrectionValue.create(
      [initial],
      CalendarDateValue.restore("2020-06-01"),
    )
    expect(result).not.toBeInstanceOf(Error)
    if (result instanceof Error) {
      return
    }
    expect(result.resources).toMatchObject([
      { revision: 2, effectiveFrom: "2020-06-01", attributes: initial.attributes },
    ])
    expect(result.corrections).toEqual([
      { type: "employee", id: "employee:one", revision: 2, correctsRevision: 1 },
    ])
  })

  test("後続の属性変更と現在のheadを保つ", () => {
    const later: CompanyResourceDraft = {
      ...initial,
      revision: 2,
      effectiveFrom: CalendarDateValue.restore("2024-01-01"),
      attributes: { ...initial.attributes, employeeCode: "E002" },
    }
    const result = CompanyWorkforceIdentityStartCorrectionValue.create(
      [initial, later],
      CalendarDateValue.restore("2020-06-01"),
    )
    expect(result).not.toBeInstanceOf(Error)
    if (result instanceof Error) {
      return
    }
    expect(result.resources).toMatchObject([
      { revision: 3, effectiveFrom: "2020-06-01", attributes: initial.attributes },
      { revision: 4, effectiveFrom: "2024-01-01", attributes: later.attributes },
    ])
    expect(result.corrections.map((correction) => correction.correctsRevision)).toEqual([1, 2])
  })

  test("既に期間が含まれるときは訂正を増やさない", () => {
    const result = CompanyWorkforceIdentityStartCorrectionValue.create(
      [initial],
      CalendarDateValue.restore("2020-08-01"),
    )
    expect(result).toMatchObject({ resources: [], corrections: [] })
  })
})
