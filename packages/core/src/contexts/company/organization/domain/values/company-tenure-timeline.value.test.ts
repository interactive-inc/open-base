import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyTenureTimelineValue } from "@open-base/core/company/organization/domain/values/company-tenure-timeline.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type Overrides = Readonly<{
  revision?: number
  state?: "active" | "void"
  from?: string
  to?: string
  attributes?: Readonly<Record<string, unknown>>
}>

const seats = {
  "office-assignment": {
    employeeId: "employee:first",
    employmentId: "employment:first",
    organizationalOfficeId: "office:lead",
  },
  "collective-body-membership": {
    collectiveBodyId: "body:board",
    employeeId: "employee:first",
    role: "member",
    voting: true,
  },
  "responsibility-assignment": {
    responsibilityId: "responsibility:approve",
    holderType: "employee",
    holderId: "employee:first",
    authorityScopeId: null,
    delegationAllowed: false,
  },
  assignment: {
    employeeId: "employee:first",
    employmentId: "employment:first",
    organizationUnitId: "unit:team",
    assignmentType: "PRIMARY",
    positionTitle: null,
  },
} as const

function tenure(type: keyof typeof seats, id: string, overrides: Overrides = {}) {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id,
    revision: overrides.revision ?? 1,
    state: overrides.state ?? "active",
    effectiveFrom: CalendarDateValue.restore(overrides.from ?? "2025-01-01"),
    effectiveTo: overrides.to === undefined ? null : CalendarDateValue.restore(overrides.to),
    attributes: { ...seats[type], ...overrides.attributes },
  })

  if (resource instanceof Error) {
    throw resource
  }

  return resource
}

/** 前からある版に変更を足したとき、新しい重なりができるか。 */
function overlaps(
  previous: ReadonlyArray<ResourceRevisionValue>,
  changed: ReadonlyArray<ResourceRevisionValue>,
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  return CompanyTenureTimelineValue.create({
    history: [...previous, ...changed],
    corrections,
  }).hasNewOverlap(CompanyTenureTimelineValue.create({ history: previous, corrections }))
}

const types = [
  "office-assignment",
  "collective-body-membership",
  "responsibility-assignment",
  "assignment",
] as const

test.each(types)("%sは、前の任期が終わる日から次の任期を始められる", (type) => {
  const previous = [
    tenure(type, "previous"),
    tenure(type, "previous", { revision: 2, to: "2026-01-01" }),
  ]

  expect(overlaps(previous, [tenure(type, "next", { from: "2026-01-01" })])).toBe(false)
  expect(overlaps(previous, [tenure(type, "next", { from: "2025-12-31" })])).toBe(true)
})

test.each(types)("%sは、取り消した記録の過去の任期との重なりを見つける", (type) => {
  const previous = [
    tenure(type, "previous"),
    tenure(type, "previous", { revision: 2, state: "void", from: "2026-01-01" }),
  ]

  expect(overlaps(previous, [tenure(type, "next", { from: "2025-06-01" })])).toBe(true)
  expect(overlaps(previous, [tenure(type, "next", { from: "2026-01-01" })])).toBe(false)
})

test("訂正で外れた任期は重なりに数えない", () => {
  const previous = [
    tenure("office-assignment", "previous"),
    tenure("office-assignment", "previous", { revision: 2, from: "2025-05-01" }),
  ]
  const changed = [tenure("office-assignment", "next", { to: "2025-05-01" })]
  const corrections = [
    { type: "office-assignment" as const, id: "previous", revision: 2, correctsRevision: 1 },
  ]

  expect(overlaps(previous, changed)).toBe(true)
  expect(overlaps(previous, changed, corrections)).toBe(false)
})

test("同じ記録の再任は、間に入った別の人の任期と比べる", () => {
  const previous = [
    tenure("office-assignment", "first", { to: "2026-01-01" }),
    tenure("office-assignment", "second", { from: "2026-01-01", to: "2026-04-01" }),
  ]
  const again = (from: string) => [tenure("office-assignment", "first", { revision: 2, from })]

  expect(overlaps(previous, again("2026-03-31"))).toBe(true)
  expect(overlaps(previous, again("2026-04-01"))).toBe(false)
})

test("一度に足した二つの記録の重なりも見つける", () => {
  expect(
    overlaps(
      [],
      [
        tenure("office-assignment", "first"),
        tenure("office-assignment", "second", { from: "2026-01-01" }),
      ],
    ),
  ).toBe(true)
})

test("別の役職、別の合議体、兼務の配属は重なりに数えない", () => {
  expect(
    overlaps(
      [
        tenure("office-assignment", "office:first"),
        tenure("collective-body-membership", "seat:first"),
        tenure("assignment", "assignment:first"),
      ],
      [
        tenure("office-assignment", "office:other", {
          attributes: { organizationalOfficeId: "office:other" },
        }),
        tenure("collective-body-membership", "seat:other", {
          attributes: { collectiveBodyId: "body:other" },
        }),
        tenure("assignment", "assignment:other", { attributes: { assignmentType: "CONCURRENT" } }),
      ],
    ),
  ).toBe(false)
})

test("前からある重なりは、その記録を終える変更を妨げず、重なる日を増やす変更だけを断る", () => {
  const previous = [
    tenure("office-assignment", "first", { to: "2026-01-01" }),
    tenure("office-assignment", "second", { from: "2025-06-01", to: "2025-09-01" }),
  ]
  const second = (to: string) => [
    tenure("office-assignment", "second", { revision: 2, from: "2025-06-01", to }),
  ]

  expect(
    overlaps(previous, [tenure("office-assignment", "first", { revision: 2, to: "2025-08-01" })]),
  ).toBe(false)
  expect(overlaps(previous, second("2025-08-01"))).toBe(false)
  expect(overlaps(previous, second("2025-10-01"))).toBe(true)
})
