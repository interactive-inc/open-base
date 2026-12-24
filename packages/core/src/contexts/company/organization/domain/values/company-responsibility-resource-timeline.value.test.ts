import { expect, test } from "vitest"
import { CompanyResponsibilityResourceTimelineValue } from "@open-base/core/company/organization/domain/values/company-responsibility-resource-timeline.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const source = {
  responsibilityId: "responsibility:one",
  employeeId: WorkforceIdValue.restoreOpaque("employee", "employee:one"),
  employmentId: WorkforceIdValue.restoreOpaque("employment", "employment:one"),
  authorityScopeId: "scope:one",
  responsibilityType: new OrgResponsibilityTypeValue({ type: "DEPARTMENT_HEAD" }).type,
  organizationUnitId: WorkforceIdValue.restoreOpaque(
    "organization_unit",
    "0190005f-0000-7000-8000-c9ae95875c9c",
  ),
}

function version(revision: number, startsOn: string, state: "active" | "void" = "active") {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "responsibility-assignment",
    id: "responsibility-assignment:one",
    revision,
    state,
    effectiveFrom: CalendarDateValue.restore(startsOn),
    effectiveTo: null,
    attributes: {
      responsibilityId: source.responsibilityId,
      holderType: "employee",
      holderId: source.employeeId,
      authorityScopeId: source.authorityScopeId,
      delegationAllowed: false,
    },
  })
  if (resource instanceof Error) {
    throw resource
  }
  return resource
}

function segments(
  history: ReadonlyArray<ResourceRevisionValue>,
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  const timeline = CompanyResponsibilityResourceTimelineValue.create({
    history,
    corrections,
    source,
  })
  if (timeline instanceof Error) {
    throw timeline
  }
  return timeline.segments.map((segment) => [
    segment.startsOn,
    segment.endsOn,
    segment.resourceRevision,
  ])
}

test("後の版は前の期間を閉じ、取消の後は空ける", () => {
  expect(
    segments([
      version(1, "2030-03-01"),
      version(2, "2030-05-01"),
      version(3, "2030-07-01", "void"),
    ]),
  ).toEqual([
    ["2030-03-01", "2030-05-01", 1],
    ["2030-05-01", "2030-07-01", 2],
  ])
})

test("開始日を直した責務は、直す前の期間を残さない", () => {
  const history = [
    version(1, "2030-03-01"),
    version(2, "2030-03-01", "void"),
    version(3, "2030-05-01"),
  ]
  const corrections = [2, 3].map((revision) => ({
    type: "responsibility-assignment" as const,
    id: "responsibility-assignment:one",
    revision,
    correctsRevision: 1,
  }))
  expect(segments(history, corrections)).toEqual([["2030-05-01", null, 3]])
  expect(segments([version(1, "2030-03-01"), version(2, "2030-05-01")], [corrections[0]!])).toEqual(
    [["2030-05-01", null, 2]],
  )
})
