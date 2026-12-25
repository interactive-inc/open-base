import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

/** 従業員codeは投影tableではなく公開Company変更として準備する。 */
export async function createProcedureCandidatesTestContext(databaseOverride?: D1Database) {
  const fixture = await createGovernanceTaskTestContext(databaseOverride)
  const snapshot = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employee"],
  })
  if (!snapshot.ok) {
    throw snapshot.cause
  }
  await fixture.write(
    snapshot.resources.map((employee) => ({
      ...employee.toProps(),
      revision: employee.revision + 1,
      attributes: {
        ...employee.attributes,
        employeeCode:
          employee.id === fixture.creator.employeeId
            ? "APPLICANT"
            : `REVIEWER_${fixture.people.findIndex((person) => person.employeeId === employee.id)}`,
      },
    })),
  )
  const reviewer = fixture.people[1]
  if (reviewer === undefined) {
    throw new Error("reviewer fixture missing")
  }
  const startsOn = CalendarDateValue.restore(fixture.resources[0]!.effectiveFrom)
  const root = await publishCompanyRoot(fixture.database, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const rootScope: CompanyResourceDraft = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "authority-scope",
    id: "scope:root",
    revision: 1,
    state: "active",
    effectiveFrom: startsOn,
    effectiveTo: null,
    attributes: { scopeType: "organization-unit", scopeId: root.organizationUnitId },
  }
  const employments = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
  })

  if (!employments.ok) {
    throw employments.cause
  }

  await fixture.write([
    rootScope,
    ...[fixture.creator, reviewer].flatMap((person): CompanyResourceDraft[] => [
      {
        ...rootScope,
        type: "assignment",
        id: crypto.randomUUID(),
        attributes: {
          employeeId: person.employeeId,
          employmentId:
            employments.resources.find(
              (employment) => employment.readText("employeeId") === person.employeeId,
            )?.id ?? "",
          organizationUnitId: root.organizationUnitId,
          assignmentType: "PRIMARY",
          positionTitle: null,
        },
      },
      {
        ...rootScope,
        type: "responsibility-assignment",
        id: crypto.randomUUID(),
        attributes: {
          responsibilityId: "responsibility:approve",
          holderType: "employee",
          holderId: person.employeeId,
          authorityScopeId: rootScope.id,
          delegationAllowed: false,
        },
      },
    ]),
  ])

  return { ...fixture, reviewer, organizationUnitId: root.organizationUnitId }
}
