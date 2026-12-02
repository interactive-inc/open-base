import { expect, test } from "bun:test"
import { restoreCalendarDate } from "@/contexts/company/domain/definitions/restore-calendar-date.definition"
import { AssignmentReportingAdoptionChangeValue } from "@/contexts/company/domain/values/assignment-reporting-adoption-change.value"
import { AssignmentResourceAdoptionSnapshotValue } from "@/contexts/company/domain/values/assignment-resource-adoption-snapshot.value"
import { CompanyReportingRelationTimelineValue } from "@/contexts/company/domain/values/company-reporting-relation-timeline.value"
import type { CompanyReportingRelationRevision } from "@/contexts/company/domain/values/company-reporting-relation-timeline.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/domain/definitions/company-organization-identity.definition"

const scope = {
  resourceId: "reporting:scope",
  employeeId: "employee",
  employmentId: "employment",
  organizationUnitId: "0190005f-0000-7000-8000-3d39a82ae356",
  assignmentType: "PRIMARY" as const,
}
const original: CompanyReportingRelationRevision = {
  organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
  type: "reporting-relation",
  id: scope.resourceId,
  revision: 1,
  state: "active",
  effectiveFrom: restoreCalendarDate("2030-01-01"),
  effectiveTo: null,
  attributes: {
    employeeId: scope.employeeId,
    managerEmployeeId: "manager:original",
    organizationUnitId: scope.organizationUnitId,
  },
}

async function snapshot() {
  const period = {
    periodId: "past",
    revision: 1,
    employeeId: scope.employeeId,
    employmentId: scope.employmentId,
    organizationUnitId: scope.organizationUnitId,
    assignmentType: scope.assignmentType,
    positionTitle: null,
    managerEmployeeId: "manager:original",
    startsOn: "2030-01-01",
    endsOn: "2030-02-01",
    isVoid: 0,
    recordedByActionId: "initial",
    recordedAt: 0,
    actorAccountId: null,
    reason: null,
    evidenceReferencesJson: null,
    requestFingerprint: null,
    operationStatus: null,
    resourceId: "assignment:past",
    periodRevision: 1,
  }
  const value = await AssignmentResourceAdoptionSnapshotValue.create(
    JSON.stringify({
      employeeId: scope.employeeId,
      organizationRevision: 2,
      lifecycleRevision: 1,
      pendingOperations: 0,
      employeeOrganizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      publicAssignments: [],
      periods: [
        period,
        {
          ...period,
          periodId: "future",
          startsOn: "2030-03-01",
          endsOn: null,
          resourceId: "assignment:future",
        },
        {
          ...period,
          periodId: "new",
          startsOn: "2030-02-01",
          endsOn: "2030-03-01",
          managerEmployeeId: "manager:new",
          resourceId: null,
          periodRevision: null,
        },
      ],
    }),
  )
  if (value instanceof Error) throw value
  return value
}

test.each(["postponed", "withdrawn"] as const)(
  "配属を取り込んでも開始日を訂正した上長期間を復活させない: %s",
  async (kind) => {
    const history: ReadonlyArray<CompanyReportingRelationRevision> = [
      original,
      {
        ...original,
        revision: 2,
        effectiveFrom: restoreCalendarDate(kind === "postponed" ? "2030-03-01" : "2030-01-01"),
        state: kind === "postponed" ? "active" : "void",
        correctsRevision: 1,
      },
    ]
    const change = await AssignmentReportingAdoptionChangeValue.create({
      snapshot: await snapshot(),
      history,
      scopes: [scope],
    })
    if (change instanceof Error) throw change
    const timeline = CompanyReportingRelationTimelineValue.create([...history, ...change.resources])
    if (timeline instanceof Error) throw timeline
    const at = (date: string) =>
      timeline
        .readPeriods()
        .filter(
          (period) => period.startsOn <= date && (period.endsOn === null || date < period.endsOn),
        )
    expect(at("2030-01-15")).toEqual([])
    expect(at("2030-02-15").map((period) => period.managerEmployeeId)).toEqual(["manager:new"])
    expect(at("2030-03-15").map((period) => period.managerEmployeeId)).toEqual(
      kind === "postponed" ? ["manager:original"] : [],
    )
    expect(change.resources[0]?.revision).toBe(3)
  },
)
