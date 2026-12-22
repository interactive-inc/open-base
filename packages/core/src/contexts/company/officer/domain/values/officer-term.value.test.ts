import { describe, expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { OfficerTermValue } from "@open-base/core/company/officer/domain/values/officer-term.value"
import { officerResource } from "@open-base/core/company/officer/test/officer.test-support"

function term(overrides: Parameters<typeof officerResource>[0] = {}) {
  const resource = ResourceRevisionValue.create(officerResource(overrides))
  if (resource instanceof Error) {
    throw resource
  }
  return resource
}

describe("validateOfficerTerm", () => {
  test("accepts an outside director who is not an employee", () => {
    expect(OfficerTermValue.validate(term())).toBeNull()
  })

  test("ends the half-open term on the day after the recorded end", () => {
    const ended = term({
      revision: 2,
      effectiveTo: CalendarDateValue.restore("2028-06-29"),
      attributes: { endedOn: "2028-06-28", endReason: "term-expired" },
    })
    expect(OfficerTermValue.validate(ended)).toBeNull()
    expect(ended.contains(CalendarDateValue.restore("2028-06-28"))).toBe(true)
    expect(ended.contains(CalendarDateValue.restore("2028-06-29"))).toBe(false)
  })

  test.each([
    [
      "an end date without a period end",
      { attributes: { endedOn: "2027-01-01", endReason: "resigned" } },
    ],
    ["a period end without an end date", { effectiveTo: CalendarDateValue.restore("2027-01-01") }],
    [
      "a period end that is the end date itself",
      {
        effectiveTo: CalendarDateValue.restore("2027-01-01"),
        attributes: { endedOn: "2027-01-01", endReason: "resigned" },
      },
    ],
    ["an appointment after the start", { attributes: { appointedOn: "2026-07-01" } }],
    [
      "a scheduled end before the start",
      {
        effectiveFrom: CalendarDateValue.restore("2026-07-01"),
        attributes: { scheduledEndOn: "2026-06-30" },
      },
    ],
  ] as const)("rejects %s", (_, overrides) => {
    const resource = ResourceRevisionValue.create(officerResource(overrides))
    const result = resource instanceof Error ? resource : OfficerTermValue.validate(resource)
    expect(result).toMatchObject({ name: "CompanyResourceValidationError" })
  })

  test.each([
    ["an outside representative director", { kind: "representative-director" as const }],
    [
      "a corporation as a director",
      {
        holderType: "corporation" as const,
        personId: null,
        corporateName: "Example Audit Corporation",
      },
    ],
    ["an end reason without an end date", { endReason: "resigned" as const }],
    ["an end resolution without an end", { endResolutionId: "resolution:x" }],
    ["a person without a person reference", { personId: null }],
    [
      "a short corporate number",
      {
        holderType: "corporation" as const,
        kind: "accounting-auditor" as const,
        outside: false,
        personId: null,
        corporateName: "Example Audit Corporation",
        corporateNumber: "123",
      },
    ],
  ])("rejects attributes with %s", (_, attributes) => {
    expect(ResourceRevisionValue.create(officerResource({ attributes }))).toMatchObject({
      name: "CompanyResourceValidationError",
    })
  })

  test("records an audit corporation as the accounting auditor by name and corporate number", () => {
    const auditor = term({
      id: "officer:accounting-auditor",
      attributes: {
        kind: "accounting-auditor",
        holderType: "corporation",
        personId: null,
        corporateName: "Example Audit Corporation",
        corporateNumber: "9999999999990",
        outside: false,
      },
    })
    expect(OfficerTermValue.validate(auditor)).toBeNull()
  })

  test("checks only the attribute shape of a void revision", () => {
    expect(
      OfficerTermValue.validate(
        term({ revision: 2, state: "void", attributes: { appointedOn: "2026-07-01" } }),
      ),
    ).toBeNull()
  })
})
