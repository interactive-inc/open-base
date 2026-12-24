import { describe, expect, test } from "vitest"
import { CompanyReportingRelationTimelineValue } from "@open-base/core/company/organization/domain/values/company-reporting-relation-timeline.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const january = CalendarDateValue.restore("2030-01-01")
const february = CalendarDateValue.restore("2030-02-01")
const march = CalendarDateValue.restore("2030-03-01")

function relation(id: string, manager: string, overrides: Partial<CompanyResourceDraft> = {}) {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "reporting-relation",
    id,
    revision: 1,
    state: "active",
    effectiveFrom: january,
    effectiveTo: null,
    attributes: {
      employeeId: id,
      managerEmployeeId: manager,
      organizationUnitId: "0190005f-0000-7000-8000-3d39a82ae356",
    },
    ...overrides,
  })
  if (resource instanceof Error) {
    throw resource
  }
  return resource
}

function hasCycle(
  history: ReadonlyArray<ResourceRevisionValue>,
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  const timeline = CompanyReportingRelationTimelineValue.create({ history, corrections })
  if (timeline instanceof Error) {
    throw timeline
  }
  return timeline.hasManagementCycle()
}

describe("CompanyReportingRelationTimelineValue", () => {
  test("allows an empty history and rejects histories from different organizations", () => {
    expect(hasCycle([])).toBe(false)
    expect(
      CompanyReportingRelationTimelineValue.create({
        history: [
          relation("a", "b"),
          relation("b", "a", { organizationId: "01900060-0000-7000-8000-12268fccf2cc" }),
        ],
        corrections: [],
      }),
    ).toBeInstanceOf(CompanyResourceValidationError)
  })

  test("includes earlier versions when a future change replaces the head", () => {
    expect(
      hasCycle([
        relation("a", "b"),
        relation("a", "c", { revision: 2, effectiveFrom: march }),
        relation("b", "a", { effectiveTo: february }),
      ]),
    ).toBe(true)
  })

  test("preserves the earlier period of a future void", () => {
    expect(
      hasCycle([
        relation("a", "b"),
        relation("a", "b", { revision: 2, state: "void", effectiveFrom: march }),
        relation("b", "a", { effectiveTo: february }),
      ]),
    ).toBe(true)
  })

  test("prefers a later effective date even when an earlier correction has a higher revision", () => {
    const history = [
      relation("a", "b"),
      relation("a", "b", { revision: 2, effectiveFrom: march }),
      relation("a", "c", { revision: 3 }),
    ]
    expect(hasCycle([...history, relation("b", "a", { effectiveTo: march })])).toBe(false)
    expect(hasCycle([...history, relation("b", "a", { effectiveFrom: march })])).toBe(true)
  })

  test("uses the highest revision at the same start date regardless of input order", () => {
    const history = [relation("a", "b"), relation("a", "c", { revision: 2 }), relation("b", "a")]
    expect(hasCycle(history)).toBe(false)
    expect(hasCycle(history.toReversed())).toBe(false)
  })

  test("leaves out the period before a corrected start date", () => {
    const history = [
      relation("a", "b"),
      relation("a", "b", { revision: 2, state: "void" }),
      relation("a", "b", { revision: 3, effectiveFrom: february }),
      relation("a", "b", { revision: 4, state: "void", effectiveFrom: february }),
      relation("a", "b", { revision: 5, effectiveFrom: march }),
    ]
    const corrections = [
      [2, 1],
      [3, 1],
      [4, 3],
      [5, 3],
    ].map(([revision, correctsRevision]) => ({
      type: "reporting-relation" as const,
      id: "a",
      revision: revision!,
      correctsRevision: correctsRevision!,
    }))
    expect(hasCycle([...history, relation("b", "a", { effectiveTo: march })], corrections)).toBe(
      false,
    )
    expect(hasCycle([...history, relation("b", "a")], corrections)).toBe(true)
  })

  test("leaves out a corrected version even without a void for it", () => {
    const history = [
      relation("a", "b"),
      relation("a", "b", { revision: 2, effectiveFrom: march }),
      relation("b", "a", { effectiveTo: march }),
    ]
    expect(hasCycle(history)).toBe(true)
    expect(
      hasCycle(history, [
        { type: "reporting-relation", id: "a", revision: 2, correctsRevision: 1 },
      ]),
    ).toBe(false)
  })

  test("keeps a gap and does not extend a relation to the next version", () => {
    expect(
      hasCycle([
        relation("a", "b", { effectiveTo: february }),
        relation("a", "b", { revision: 2, effectiveFrom: march }),
        relation("b", "a", { effectiveFrom: february, effectiveTo: march }),
      ]),
    ).toBe(false)
  })

  test("does not revive an earlier version after a newer void or active version expires", () => {
    const states: ReadonlyArray<CompanyResourceDraft["state"]> = ["active", "void"]
    for (const state of states) {
      expect(
        hasCycle([
          relation("a", "b"),
          relation("a", "c", { revision: 2, state, effectiveFrom: february, effectiveTo: march }),
          relation("b", "a", { effectiveFrom: march }),
        ]),
      ).toBe(false)
    }
  })
})
